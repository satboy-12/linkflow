import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { getDb } from '../db/index.js';
import { env } from '../config/env.js';
import { requireAuth } from '../middleware/auth.js';
import {
  ensureUserAutomationDefaults,
  checkN8nHealth,
  triggerN8nWebhook,
} from '../services/n8n.js';
import { processDueJobs } from '../services/scheduler.js';

export const workflowsRouter = Router();

// n8n Webhook Callback (authenticated via shared secret header)
workflowsRouter.post('/webhook/callback', async (req, res) => {
  const secret = req.headers['x-linkflow-webhook-secret'];
  if (secret !== env.n8nWebhookSecret) {
    res.status(401).json({ error: 'Invalid webhook secret' });
    return;
  }

  const { workflowKey } = req.body as { workflowKey?: string };
  if (workflowKey === 'automated_publishing') {
    const processed = await processDueJobs();
    res.json({ ok: true, processed });
    return;
  }

  res.json({ ok: true, received: workflowKey || 'unknown' });
});

workflowsRouter.use(requireAuth);

workflowsRouter.get('/', async (req, res) => {
  await ensureUserAutomationDefaults(req.user!.id);
  const db = await getDb();
  const [workflows, executions, n8n] = await Promise.all([
    db.query(
      'SELECT * FROM automation_workflows WHERE user_id = ? ORDER BY name ASC',
      [req.user!.id]
    ),
    db.query(
      `SELECT e.*, w.name as workflow_name
       FROM workflow_executions e
       JOIN automation_workflows w ON w.id = e.workflow_id
       WHERE e.user_id = ?
       ORDER BY e.started_at DESC
       LIMIT 25`,
      [req.user!.id]
    ),
    checkN8nHealth(),
  ]);

  res.json({ workflows, executions, n8n });
});

workflowsRouter.post('/:id/toggle', async (req, res) => {
  const db = await getDb();
  const wf = await db.get<{ id: string; enabled: number }>(
    'SELECT id, enabled FROM automation_workflows WHERE id = ? AND user_id = ?',
    [req.params.id, req.user!.id]
  );
  if (!wf) {
    res.status(404).json({ error: 'Workflow not found' });
    return;
  }

  const next = wf.enabled ? 0 : 1;
  await db.run(
    'UPDATE automation_workflows SET enabled = ?, updated_at = ? WHERE id = ?',
    [next, new Date().toISOString(), wf.id]
  );
  res.json({ ok: true, enabled: Boolean(next) });
});

workflowsRouter.post('/:id/trigger', async (req, res) => {
  const db = await getDb();
  const wf = await db.get<{
    id: string;
    workflow_key: string;
    webhook_path: string | null;
    enabled: number;
  }>(
    'SELECT id, workflow_key, webhook_path, enabled FROM automation_workflows WHERE id = ? AND user_id = ?',
    [req.params.id, req.user!.id]
  );
  if (!wf) {
    res.status(404).json({ error: 'Workflow not found' });
    return;
  }

  const execId = uuidv4();
  const startedAt = new Date().toISOString();
  const n8nResult = wf.webhook_path
    ? await triggerN8nWebhook(wf.webhook_path, {
        userId: req.user!.id,
        workflowKey: wf.workflow_key,
        triggeredAt: startedAt,
      })
    : { triggered: false, error: 'No webhook path configured' };

  const status = n8nResult.triggered ? 'success' : 'n8n_unreachable';
  const finishedAt = new Date().toISOString();

  await db.run(
    `INSERT INTO workflow_executions (id, workflow_id, user_id, status, trigger_source, error_message, started_at, finished_at)
     VALUES (?, ?, ?, ?, 'manual', ?, ?, ?)`,
    [
      execId,
      wf.id,
      req.user!.id,
      status,
      n8nResult.error ?? null,
      startedAt,
      finishedAt,
    ]
  );

  await db.run(
    'UPDATE automation_workflows SET last_executed_at = ?, last_status = ?, updated_at = ? WHERE id = ?',
    [finishedAt, status, finishedAt, wf.id]
  );

  res.json({
    ok: n8nResult.triggered,
    status,
    error: n8nResult.error,
  });
});
