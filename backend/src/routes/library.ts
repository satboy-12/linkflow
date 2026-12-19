import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { getDb } from '../db/index.js';
import { requireAuth } from '../middleware/auth.js';

export const libraryRouter = Router();
libraryRouter.use(requireAuth);

// --- Post Templates ---
libraryRouter.get('/templates', async (req, res) => {
  const db = await getDb();
  const rows = await db.query<Record<string, unknown>>(
    'SELECT * FROM post_templates WHERE user_id = ? ORDER BY updated_at DESC',
    [req.user!.id]
  );
  res.json({
    templates: rows.map((r) => ({
      ...r,
      hashtags: safeJson(r.hashtags as string, []),
    })),
  });
});

libraryRouter.post('/templates', async (req, res) => {
  const schema = z.object({
    title: z.string().min(1).max(120),
    category: z.string().max(60).optional(),
    content: z.string().min(1).max(3000),
    hashtags: z.array(z.string().max(60)).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid template data' });
    return;
  }
  const db = await getDb();
  const id = uuidv4();
  const now = new Date().toISOString();
  await db.run(
    `INSERT INTO post_templates (id, user_id, title, category, content, hashtags, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      req.user!.id,
      parsed.data.title.trim(),
      parsed.data.category || 'General',
      parsed.data.content,
      JSON.stringify(parsed.data.hashtags || []),
      now,
      now,
    ]
  );
  res.status(201).json({
    template: {
      id,
      title: parsed.data.title.trim(),
      category: parsed.data.category || 'General',
      content: parsed.data.content,
      hashtags: parsed.data.hashtags || [],
      created_at: now,
    },
  });
});

libraryRouter.delete('/templates/:id', async (req, res) => {
  const db = await getDb();
  const result = await db.run(
    'DELETE FROM post_templates WHERE id = ? AND user_id = ?',
    [req.params.id, req.user!.id]
  );
  if (result.changes === 0) {
    res.status(404).json({ error: 'Template not found' });
    return;
  }
  res.json({ ok: true });
});

// --- Hashtag Collections ---
libraryRouter.get('/hashtags', async (req, res) => {
  const db = await getDb();
  const rows = await db.query<Record<string, unknown>>(
    'SELECT * FROM hashtag_collections WHERE user_id = ? ORDER BY updated_at DESC',
    [req.user!.id]
  );
  res.json({
    collections: rows.map((r) => ({
      ...r,
      hashtags: safeJson(r.hashtags as string, []),
    })),
  });
});

libraryRouter.post('/hashtags', async (req, res) => {
  const schema = z.object({
    name: z.string().min(1).max(100),
    hashtags: z.array(z.string().min(1).max(60)).min(1).max(30),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid hashtag collection' });
    return;
  }
  const normalized = parsed.data.hashtags.map((h) =>
    h.startsWith('#') ? h : `#${h}`
  );
  const db = await getDb();
  const id = uuidv4();
  const now = new Date().toISOString();
  await db.run(
    `INSERT INTO hashtag_collections (id, user_id, name, hashtags, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [id, req.user!.id, parsed.data.name.trim(), JSON.stringify(normalized), now, now]
  );
  res.status(201).json({
    collection: {
      id,
      name: parsed.data.name.trim(),
      hashtags: normalized,
      created_at: now,
    },
  });
});

libraryRouter.delete('/hashtags/:id', async (req, res) => {
  const db = await getDb();
  const result = await db.run(
    'DELETE FROM hashtag_collections WHERE id = ? AND user_id = ?',
    [req.params.id, req.user!.id]
  );
  if (result.changes === 0) {
    res.status(404).json({ error: 'Hashtag collection not found' });
    return;
  }
  res.json({ ok: true });
});

function safeJson<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}
