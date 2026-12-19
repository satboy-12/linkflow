import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import multer from 'multer';
import AdmZip from 'adm-zip';
import fs from 'node:fs';
import path from 'node:path';
import { env } from '../config/env.js';
import { getDb } from '../db/index.js';
import { requireAuth } from '../middleware/auth.js';
import { executePostPublish } from '../services/publisher.js';
import {
  enqueueScheduledPost,
  cancelScheduledJobsForPost,
} from '../services/scheduler.js';
import { logAudit } from '../utils/audit.js';

export const postsRouter = Router();
postsRouter.use(requireAuth);

const zipUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 100 * 1024 * 1024 },
});

function parseCalendarMarkdown(md: string, postTime = '09:00', tzOffset = '+05:30') {
  const blocks = md.split(/^##\s+Day\s+\d+\s*-\s*/m).slice(1);
  const items: Array<{
    dateLabel: string;
    scheduledAt: string;
    fileName: string | null;
    content: string;
    hashtags: string[];
  }> = [];

  for (const block of blocks) {
    const lines = block.split(/\r?\n/);
    const dateLine = (lines[0] || '').trim();
    const parsedDate = new Date(`${dateLine} ${postTime}:00 GMT${tzOffset}`);
    const scheduledAt = Number.isNaN(parsedDate.getTime())
      ? new Date().toISOString()
      : parsedDate.toISOString();

    let fileName: string | null = null;
    const bodyLines: string[] = [];
    const hashtags: string[] = [];

    for (let i = 1; i < lines.length; i++) {
      const line = lines[i].trim();
      if (line.startsWith('File:')) {
        fileName = line.replace(/^File:\s*/i, '').trim();
      } else if (line.startsWith('#') && !line.startsWith('##')) {
        const tags = line.split(/\s+/).filter((t) => t.startsWith('#'));
        hashtags.push(...tags);
      } else {
        bodyLines.push(lines[i]);
      }
    }

    items.push({
      dateLabel: dateLine,
      scheduledAt,
      fileName,
      content: bodyLines.join('\n').trim(),
      hashtags,
    });
  }
  return items;
}

postsRouter.post('/bulk-import', zipUpload.single('zipFile'), async (req, res) => {
  const { calendarMarkdown, postTime, timezone } = req.body as {
    calendarMarkdown?: string;
    postTime?: string;
    timezone?: string;
  };

  if (!calendarMarkdown || !calendarMarkdown.trim()) {
    res.status(400).json({ error: 'Calendar markdown is required' });
    return;
  }

  const db = await getDb();
  const extractedFiles = new Map<
    string,
    { id: string; originalName: string; storagePath: string; publicUrl: string }
  >();

  if (req.file) {
    fs.mkdirSync(env.uploadDir, { recursive: true });
    const zip = new AdmZip(req.file.buffer);
    for (const entry of zip.getEntries()) {
      if (entry.isDirectory) continue;
      const baseName = path.basename(entry.entryName);
      if (!baseName.toLowerCase().endsWith('.pdf')) continue;

      const savedName = `${uuidv4()}.pdf`;
      const storagePath = path.join(env.uploadDir, savedName);
      fs.writeFileSync(storagePath, entry.getData());

      const mediaId = uuidv4();
      const now = new Date().toISOString();
      const publicUrl = `/uploads/${savedName}`;

      await db.run(
        `INSERT INTO post_media (id, user_id, post_id, media_type, original_name, mime_type, file_size, storage_path, public_url, created_at)
         VALUES (?, ?, NULL, 'document', ?, 'application/pdf', ?, ?, ?, ?)`,
        [
          mediaId,
          req.user!.id,
          baseName,
          entry.header.size || entry.getData().length,
          storagePath,
          publicUrl,
          now,
        ]
      );

      extractedFiles.set(baseName.toLowerCase(), {
        id: mediaId,
        originalName: baseName,
        storagePath,
        publicUrl,
      });
    }
  }

  const parsedItems = parseCalendarMarkdown(
    calendarMarkdown,
    postTime || '09:00',
    '+05:30'
  );

  const createdIds: string[] = [];
  const now = new Date().toISOString();

  for (const item of parsedItems) {
    const postId = uuidv4();
    await db.run(
      `INSERT INTO posts
       (id, user_id, destination_type, content, hashtags, approval_status, status, scheduled_at, timezone, idempotency_key, created_at, updated_at)
       VALUES (?, ?, 'person', ?, ?, 'approved', 'scheduled', ?, ?, ?, ?, ?)`,
      [
        postId,
        req.user!.id,
        item.content,
        JSON.stringify(item.hashtags),
        item.scheduledAt,
        timezone || 'Asia/Kolkata',
        uuidv4(),
        now,
        now,
      ]
    );

    if (item.fileName) {
      const media = extractedFiles.get(item.fileName.toLowerCase());
      if (media) {
        await db.run('UPDATE post_media SET post_id = ? WHERE id = ?', [
          postId,
          media.id,
        ]);
      }
    }

    await enqueueScheduledPost(postId, req.user!.id, item.scheduledAt);
    createdIds.push(postId);
  }

  res.status(201).json({
    importedCount: createdIds.length,
    pdfsExtracted: extractedFiles.size,
  });
});

const postSchema = z.object({
  content: z.string().max(3000),
  hashtags: z.array(z.string().max(60)).max(30).optional(),
  linkedinAccountId: z.string().uuid().nullable().optional(),
  destinationType: z.enum(['person', 'organization']).optional(),
  destinationUrn: z.string().max(255).nullable().optional(),
  destinationName: z.string().max(255).nullable().optional(),
  status: z.enum(['draft', 'scheduled']).optional(),
  scheduledAt: z.string().datetime().nullable().optional(),
  timezone: z.string().max(64).optional(),
  mediaIds: z.array(z.string().uuid()).max(10).optional(),
});

postsRouter.get('/', async (req, res) => {
  const { status, destinationUrn, from, to, search } = req.query as Record<
    string,
    string | undefined
  >;

  const db = await getDb();
  const conditions = ['p.user_id = ?'];
  const params: unknown[] = [req.user!.id];

  if (status && status !== 'all') {
    conditions.push('p.status = ?');
    params.push(status);
  }
  if (destinationUrn) {
    conditions.push('p.destination_urn = ?');
    params.push(destinationUrn);
  }
  if (from) {
    conditions.push('COALESCE(p.scheduled_at, p.created_at) >= ?');
    params.push(from);
  }
  if (to) {
    conditions.push('COALESCE(p.scheduled_at, p.created_at) <= ?');
    params.push(to);
  }
  if (search) {
    conditions.push('LOWER(p.content) LIKE ?');
    params.push(`%${search.toLowerCase()}%`);
  }

  const posts = await db.query<Record<string, unknown>>(
    `SELECT p.* FROM posts p
     WHERE ${conditions.join(' AND ')}
     ORDER BY COALESCE(p.scheduled_at, p.published_at, p.created_at) DESC`,
    params
  );

  const postIds = posts.map((p) => p.id as string);
  let mediaByPost: Record<string, unknown[]> = {};
  if (postIds.length > 0) {
    const placeholders = postIds.map(() => '?').join(',');
    const mediaRows = await db.query<Record<string, unknown>>(
      `SELECT * FROM post_media WHERE post_id IN (${placeholders})`,
      postIds
    );
    for (const m of mediaRows) {
      const pid = m.post_id as string;
      if (!mediaByPost[pid]) mediaByPost[pid] = [];
      mediaByPost[pid].push(m);
    }
  }

  res.json({
    posts: posts.map((p) => ({
      ...p,
      hashtags: safeJsonParse(p.hashtags as string, []),
      media: mediaByPost[p.id as string] || [],
    })),
  });
});

postsRouter.post('/', async (req, res) => {
  const parsed = postSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid post data', details: parsed.error.flatten() });
    return;
  }

  const data = parsed.data;
  const db = await getDb();
  const id = uuidv4();
  const now = new Date().toISOString();
  const status = data.scheduledAt ? 'scheduled' : data.status || 'draft';

  await db.run(
    `INSERT INTO posts
     (id, user_id, linkedin_account_id, destination_type, destination_urn, destination_name, content, hashtags, status, scheduled_at, timezone, idempotency_key, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      req.user!.id,
      data.linkedinAccountId ?? null,
      data.destinationType || 'person',
      data.destinationUrn ?? null,
      data.destinationName ?? null,
      data.content,
      JSON.stringify(data.hashtags || []),
      status,
      data.scheduledAt ?? null,
      data.timezone || 'UTC',
      uuidv4(),
      now,
      now,
    ]
  );

  if (data.mediaIds && data.mediaIds.length > 0) {
    for (const mediaId of data.mediaIds) {
      await db.run(
        'UPDATE post_media SET post_id = ? WHERE id = ? AND user_id = ?',
        [id, mediaId, req.user!.id]
      );
    }
  }

  if (status === 'scheduled' && data.scheduledAt) {
    await enqueueScheduledPost(id, req.user!.id, data.scheduledAt);
  }

  await logAudit({
    userId: req.user!.id,
    eventType: 'post.create',
    resourceType: 'post',
    resourceId: id,
    details: { status },
  });

  const created = await db.get<Record<string, unknown>>(
    'SELECT * FROM posts WHERE id = ?',
    [id]
  );
  res.status(201).json({
    post: {
      ...created,
      hashtags: safeJsonParse(created?.hashtags as string, []),
    },
  });
});

postsRouter.patch('/:id', async (req, res) => {
  const parsed = postSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid update data', details: parsed.error.flatten() });
    return;
  }

  const db = await getDb();
  const existing = await db.get<Record<string, unknown>>(
    'SELECT * FROM posts WHERE id = ? AND user_id = ?',
    [req.params.id, req.user!.id]
  );
  if (!existing) {
    res.status(404).json({ error: 'Post not found' });
    return;
  }

  if (existing.status === 'published' || existing.status === 'publishing') {
    res.status(409).json({ error: 'Published or publishing posts cannot be edited.' });
    return;
  }

  const d = parsed.data;
  const now = new Date().toISOString();
  const nextScheduledAt =
    d.scheduledAt !== undefined ? d.scheduledAt : (existing.scheduled_at as string | null);
  const nextStatus =
    d.status ?? (nextScheduledAt ? 'scheduled' : (existing.status as string));

  await db.run(
    `UPDATE posts
     SET content = ?, hashtags = ?, linkedin_account_id = ?, destination_type = ?,
         destination_urn = ?, destination_name = ?, status = ?, scheduled_at = ?,
         timezone = ?, updated_at = ?
     WHERE id = ? AND user_id = ?`,
    [
      d.content ?? existing.content,
      d.hashtags ? JSON.stringify(d.hashtags) : existing.hashtags,
      d.linkedinAccountId !== undefined
        ? d.linkedinAccountId
        : existing.linkedin_account_id,
      d.destinationType ?? existing.destination_type,
      d.destinationUrn !== undefined ? d.destinationUrn : existing.destination_urn,
      d.destinationName !== undefined ? d.destinationName : existing.destination_name,
      nextStatus,
      nextScheduledAt,
      d.timezone ?? existing.timezone,
      now,
      req.params.id,
      req.user!.id,
    ]
  );

  if (nextStatus === 'scheduled' && nextScheduledAt) {
    await enqueueScheduledPost(req.params.id, req.user!.id, nextScheduledAt);
  } else {
    await cancelScheduledJobsForPost(req.params.id);
  }

  const updated = await db.get<Record<string, unknown>>(
    'SELECT * FROM posts WHERE id = ?',
    [req.params.id]
  );
  res.json({
    post: {
      ...updated,
      hashtags: safeJsonParse(updated?.hashtags as string, []),
    },
  });
});

postsRouter.post('/:id/reschedule', async (req, res) => {
  const schema = z.object({
    scheduledAt: z.string().datetime(),
    timezone: z.string().max(64).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid ISO scheduledAt timestamp required' });
    return;
  }

  const db = await getDb();
  const now = new Date().toISOString();
  const result = await db.run(
    `UPDATE posts SET status = 'scheduled', scheduled_at = ?, timezone = COALESCE(?, timezone), updated_at = ?
     WHERE id = ? AND user_id = ? AND status IN ('draft', 'scheduled', 'failed', 'cancelled')`,
    [
      parsed.data.scheduledAt,
      parsed.data.timezone ?? null,
      now,
      req.params.id,
      req.user!.id,
    ]
  );

  if (result.changes === 0) {
    res.status(404).json({ error: 'Post not found or cannot be rescheduled' });
    return;
  }

  await enqueueScheduledPost(req.params.id, req.user!.id, parsed.data.scheduledAt);
  res.json({ ok: true, scheduledAt: parsed.data.scheduledAt });
});

postsRouter.post('/:id/cancel', async (req, res) => {
  const db = await getDb();
  const now = new Date().toISOString();
  const result = await db.run(
    `UPDATE posts SET status = 'cancelled', updated_at = ? WHERE id = ? AND user_id = ? AND status = 'scheduled'`,
    [now, req.params.id, req.user!.id]
  );
  if (result.changes === 0) {
    res.status(404).json({ error: 'Scheduled post not found' });
    return;
  }
  await cancelScheduledJobsForPost(req.params.id);
  res.json({ ok: true });
});

postsRouter.post('/:id/publish', async (req, res) => {
  const outcome = await executePostPublish(req.params.id, req.user!.id);
  if (!outcome.success) {
    res.status(400).json({ error: outcome.error });
    return;
  }
  res.json({ ok: true, linkedinPostId: outcome.linkedinPostId });
});

postsRouter.post('/:id/retry', async (req, res) => {
  const outcome = await executePostPublish(req.params.id, req.user!.id);
  if (!outcome.success) {
    res.status(400).json({ error: outcome.error });
    return;
  }
  res.json({ ok: true, linkedinPostId: outcome.linkedinPostId });
});

postsRouter.get('/:id/logs', async (req, res) => {
  const db = await getDb();
  const logs = await db.query(
    'SELECT * FROM publishing_logs WHERE post_id = ? AND user_id = ? ORDER BY created_at DESC',
    [req.params.id, req.user!.id]
  );
  res.json({ logs });
});

postsRouter.delete('/:id', async (req, res) => {
  const db = await getDb();
  await cancelScheduledJobsForPost(req.params.id);
  const result = await db.run(
    'DELETE FROM posts WHERE id = ? AND user_id = ?',
    [req.params.id, req.user!.id]
  );
  if (result.changes === 0) {
    res.status(404).json({ error: 'Post not found' });
    return;
  }
  res.json({ ok: true });
});

function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}
