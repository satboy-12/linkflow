import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { getDb } from '../db/index.js';
import { requireAuth } from '../middleware/auth.js';
import {
  isAiConfigured,
  researchTopics,
  generatePostVariations,
  optimizePost,
  generateWeeklyCalendar,
} from '../services/ai.js';
import { ensureUserAutomationDefaults } from '../services/n8n.js';

export const aiRouter = Router();
aiRouter.use(requireAuth);

aiRouter.get('/status', (_req, res) => {
  res.json({ configured: isAiConfigured() });
});

aiRouter.get('/agents', async (req, res) => {
  await ensureUserAutomationDefaults(req.user!.id);
  const db = await getDb();
  const agents = await db.query(
    'SELECT * FROM ai_agents WHERE user_id = ? ORDER BY name ASC',
    [req.user!.id]
  );
  res.json({ agents, aiConfigured: isAiConfigured() });
});

aiRouter.patch('/agents/:id', async (req, res) => {
  const schema = z.object({
    enabled: z.boolean().optional(),
    model: z.string().max(80).optional(),
    systemPrompt: z.string().max(2000).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid agent configuration' });
    return;
  }

  const db = await getDb();
  const now = new Date().toISOString();
  const d = parsed.data;
  await db.run(
    `UPDATE ai_agents
     SET enabled = COALESCE(?, enabled),
         model = COALESCE(?, model),
         system_prompt = COALESCE(?, system_prompt),
         updated_at = ?
     WHERE id = ? AND user_id = ?`,
    [
      d.enabled !== undefined ? (d.enabled ? 1 : 0) : null,
      d.model ?? null,
      d.systemPrompt ?? null,
      now,
      req.params.id,
      req.user!.id,
    ]
  );

  const updated = await db.get('SELECT * FROM ai_agents WHERE id = ? AND user_id = ?', [
    req.params.id,
    req.user!.id,
  ]);
  res.json({ agent: updated });
});

aiRouter.get('/topics', async (req, res) => {
  const db = await getDb();
  const topics = await db.query(
    'SELECT * FROM content_topics WHERE user_id = ? ORDER BY created_at DESC LIMIT 30',
    [req.user!.id]
  );
  res.json({ topics });
});

aiRouter.post('/research', async (req, res) => {
  const schema = z.object({
    industry: z.string().min(2).max(120),
    audience: z.string().min(2).max(200),
    goals: z.string().min(2).max(200),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Industry, audience, and goals are required' });
    return;
  }

  try {
    const db = await getDb();
    const existing = await db.query<{ title: string }>(
      'SELECT title FROM content_topics WHERE user_id = ? ORDER BY created_at DESC LIMIT 30',
      [req.user!.id]
    );
    const result = await researchTopics({
      ...parsed.data,
      existingTopics: existing.map((t) => t.title),
    });

    const now = new Date().toISOString();
    for (const t of result.topics) {
      await db.run(
        `INSERT INTO content_topics (id, user_id, title, category, summary, source, status, created_at)
         VALUES (?, ?, ?, ?, ?, 'ai_research', 'recommended', ?)`,
        [uuidv4(), req.user!.id, t.title, t.category, t.summary, now]
      );
    }

    res.json({ topics: result.topics });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'AI research failed',
    });
  }
});

aiRouter.post('/generate', async (req, res) => {
  const schema = z.object({
    topic: z.string().min(2).max(500),
    postType: z.string().max(60).default('Professional'),
    tone: z.string().max(60).default('professional'),
    instructions: z.string().max(1000).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Topic is required' });
    return;
  }

  try {
    const result = await generatePostVariations(parsed.data);
    res.json(result);
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'AI generation failed',
    });
  }
});

aiRouter.post('/optimize', async (req, res) => {
  const schema = z.object({
    content: z.string().min(5).max(3000),
    action: z.enum(['analyze', 'shorten', 'expand', 'rewrite']),
    tone: z.string().max(60).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Content and action are required' });
    return;
  }

  try {
    const result = await optimizePost(parsed.data);
    res.json(result);
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'AI optimization failed',
    });
  }
});

aiRouter.post('/calendar', async (req, res) => {
  const schema = z.object({
    industry: z.string().min(2).max(120),
    audience: z.string().min(2).max(200),
    goals: z.string().min(2).max(200),
    frequency: z.number().int().min(1).max(7).default(3),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid calendar parameters' });
    return;
  }

  try {
    const db = await getDb();
    const existing = await db.query<{ title: string }>(
      'SELECT title FROM content_topics WHERE user_id = ? LIMIT 20',
      [req.user!.id]
    );
    const result = await generateWeeklyCalendar({
      ...parsed.data,
      existingTopics: existing.map((t) => t.title),
    });
    res.json(result);
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'AI calendar generation failed',
    });
  }
});
