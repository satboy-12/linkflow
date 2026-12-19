import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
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
