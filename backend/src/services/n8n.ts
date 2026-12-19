import { v4 as uuidv4 } from 'uuid';
import { env } from '../config/env.js';
import { getDb } from '../db/index.js';

export const DEFAULT_AGENTS = [
  {
    agentKey: 'research_agent',
    name: 'Content Research Agent',
    description: 'Researches industry trends, removes duplicate topics, and recommends weekly LinkedIn themes.',
    model: env.openaiModel,
  },
  {
    agentKey: 'generation_agent',
    name: 'Content Generation Agent',
    description: 'Generates structured LinkedIn posts with hooks, formatting, CTAs, and hashtags.',
    model: env.openaiModel,
  },
  {
    agentKey: 'optimization_agent',
    name: 'Content Optimization Agent',
    description: 'Analyzes readability, grammar, hook strength, and rewrites or adjusts tone.',
    model: env.openaiModel,
  },
  {
    agentKey: 'calendar_agent',
    name: 'Content Calendar Agent',
    description: 'Plans weekly/monthly schedules, assigns categories, and prevents excessive posting.',
    model: env.openaiModel,
  },
  {
    agentKey: 'publishing_agent',
    name: 'Publishing Agent',
    description: 'Validates approved posts, publishes via official LinkedIn API, and prevents duplicates.',
    model: env.openaiModel,
  },
  {
    agentKey: 'analytics_agent',
    name: 'Performance Analysis Agent',
    description: 'Analyzes authorized LinkedIn impressions, reactions, comments, and category trends.',
    model: env.openaiModel,
  },
];

export const DEFAULT_WORKFLOWS = [
  {
    workflowKey: 'daily_content_research',
    name: '01: Daily Content Research',
    description: 'Scheduled daily research of industry topics and duplicate filtering.',
    triggerType: 'schedule',
    webhookPath: 'linkflow-daily-research',
  },
  {
    workflowKey: 'ai_post_generation',
    name: '02: AI Post Generation',
    description: 'Webhook-triggered post generation, optimization, and draft saving.',
    triggerType: 'webhook',
    webhookPath: 'linkflow-ai-generate',
  },
  {
    workflowKey: 'weekly_content_planning',
    name: '03: Weekly Content Planning',
    description: 'Weekly schedule to generate calendar ideas and draft posts.',
    triggerType: 'schedule',
    webhookPath: 'linkflow-weekly-planning',
  },
  {
    workflowKey: 'post_approval',
    name: '04: Post Approval',
    description: 'Processes user approval/rejection and queues approved posts.',
    triggerType: 'webhook',
    webhookPath: 'linkflow-post-approval',
  },
  {
    workflowKey: 'automated_publishing',
    name: '05: Automated Publishing',
    description: 'Publishes approved scheduled posts through the official LinkedIn API.',
    triggerType: 'schedule',
    webhookPath: 'linkflow-automated-publishing',
  },
  {
    workflowKey: 'publishing_failure_recovery',
    name: '06: Publishing Failure Recovery',
    description: 'Categorizes publishing errors, retries with backoff, and notifies user.',
    triggerType: 'webhook',
    webhookPath: 'linkflow-failure-recovery',
  },
  {
    workflowKey: 'weekly_analytics',
    name: '07: Weekly Analytics',
    description: 'Retrieves authorized LinkedIn analytics and generates weekly summaries.',
    triggerType: 'schedule',
    webhookPath: 'linkflow-weekly-analytics',
  },
];

export async function ensureUserAutomationDefaults(userId: string): Promise<void> {
  const db = await getDb();
  const now = new Date().toISOString();

  for (const agent of DEFAULT_AGENTS) {
    const existing = await db.get<{ id: string }>(
      'SELECT id FROM ai_agents WHERE user_id = ? AND agent_key = ?',
      [userId, agent.agentKey]
    );
    if (!existing) {
      await db.run(
        `INSERT INTO ai_agents (id, user_id, agent_key, name, description, enabled, model, updated_at)
         VALUES (?, ?, ?, ?, ?, 1, ?, ?)`,
        [uuidv4(), userId, agent.agentKey, agent.name, agent.description, agent.model, now]
      );
    }
  }

  for (const wf of DEFAULT_WORKFLOWS) {
    const existing = await db.get<{ id: string }>(
      'SELECT id FROM automation_workflows WHERE user_id = ? AND workflow_key = ?',
      [userId, wf.workflowKey]
    );
    if (!existing) {
      await db.run(
        `INSERT INTO automation_workflows (id, user_id, workflow_key, name, description, trigger_type, webhook_path, enabled, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
        [
          uuidv4(),
          userId,
          wf.workflowKey,
          wf.name,
          wf.description,
          wf.triggerType,
          wf.webhookPath,
          now,
          now,
        ]
      );
    }
  }
}

export async function checkN8nHealth(): Promise<{ reachable: boolean; url: string }> {
  try {
    const res = await fetch(`${env.n8nBaseUrl}/healthz`, {
      signal: AbortSignal.timeout(2000),
    });
    return { reachable: res.ok, url: env.n8nBaseUrl };
  } catch {
    return { reachable: false, url: env.n8nBaseUrl };
  }
}

export async function triggerN8nWebhook(
  webhookPath: string,
  payload: Record<string, unknown>
): Promise<{ triggered: boolean; status?: number; error?: string }> {
  try {
    const res = await fetch(`${env.n8nBaseUrl}/webhook/${webhookPath}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-linkflow-webhook-secret': env.n8nWebhookSecret,
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(5000),
    });
    return { triggered: res.ok, status: res.status };
  } catch (err) {
    return {
      triggered: false,
      error: err instanceof Error ? err.message : 'n8n unreachable',
    };
  }
}
