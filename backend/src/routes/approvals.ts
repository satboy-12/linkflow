import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { getDb } from '../db/index.js';
import { requireAuth } from '../middleware/auth.js';

export const approvalsRouter = Router();
approvalsRouter.use(requireAuth);

approvalsRouter.post('/posts/:id/approve', async (req, res) => {
  const schema = z.object({ notes: z.string().max(500).optional() });
  const parsed = schema.safeParse(req.body || {});
  const db = await getDb();
  const now = new Date().toISOString();

  const result = await db.run(
    `UPDATE posts SET approval_status = 'approved', updated_at = ? WHERE id = ? AND user_id = ?`,
    [now, req.params.id, req.user!.id]
  );
  if (result.changes === 0) {
    res.status(404).json({ error: 'Post not found' });
    return;
  }

  await db.run(
    `INSERT INTO approval_history (id, post_id, user_id, decision, notes, created_at)
     VALUES (?, ?, ?, 'approved', ?, ?)`,
    [uuidv4(), req.params.id, req.user!.id, parsed.success ? parsed.data.notes ?? null : null, now]
  );

  await db.run(
    `INSERT INTO notifications (id, user_id, type, title, message, is_read, created_at)
     VALUES (?, ?, 'approval', 'Post Approved', 'A LinkedIn post was approved for publishing.', 0, ?)`,
    [uuidv4(), req.user!.id, now]
  );

  res.json({ ok: true, approvalStatus: 'approved' });
});

approvalsRouter.post('/posts/:id/reject', async (req, res) => {
  const schema = z.object({ notes: z.string().max(500).optional() });
  const parsed = schema.safeParse(req.body || {});
  const db = await getDb();
  const now = new Date().toISOString();

  const result = await db.run(
    `UPDATE posts SET approval_status = 'rejected', status = 'draft', updated_at = ? WHERE id = ? AND user_id = ?`,
    [now, req.params.id, req.user!.id]
  );
  if (result.changes === 0) {
    res.status(404).json({ error: 'Post not found' });
    return;
  }

  await db.run(
    `INSERT INTO approval_history (id, post_id, user_id, decision, notes, created_at)
     VALUES (?, ?, ?, 'rejected', ?, ?)`,
    [uuidv4(), req.params.id, req.user!.id, parsed.success ? parsed.data.notes ?? null : null, now]
  );

  res.json({ ok: true, approvalStatus: 'rejected' });
});

approvalsRouter.get('/notifications', async (req, res) => {
  const db = await getDb();
  const notifications = await db.query(
    'SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 20',
    [req.user!.id]
  );
  res.json({ notifications });
});

approvalsRouter.post('/notifications/read-all', async (req, res) => {
  const db = await getDb();
  await db.run('UPDATE notifications SET is_read = 1 WHERE user_id = ?', [
    req.user!.id,
  ]);
  res.json({ ok: true });
});
