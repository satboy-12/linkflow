import { v4 as uuidv4 } from 'uuid';
import { getDb } from '../db/index.js';
import { executePostPublish } from './publisher.js';

let intervalHandle: NodeJS.Timeout | null = null;
let isProcessing = false;

export async function enqueueScheduledPost(
  postId: string,
  userId: string,
  runAt: string
): Promise<string> {
  const db = await getDb();
  const now = new Date().toISOString();

  // Cancel any existing pending jobs for this post
  await db.run(
    `UPDATE scheduled_jobs SET status = 'cancelled', updated_at = ? WHERE post_id = ? AND status = 'pending'`,
    [now, postId]
  );

  const jobId = uuidv4();
  await db.run(
    `INSERT INTO scheduled_jobs (id, post_id, user_id, run_at, status, attempts, max_attempts, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'pending', 0, 3, ?, ?)`,
    [jobId, postId, userId, runAt, now, now]
  );

  return jobId;
}

export async function cancelScheduledJobsForPost(postId: string): Promise<void> {
  const db = await getDb();
  const now = new Date().toISOString();
  await db.run(
    `UPDATE scheduled_jobs SET status = 'cancelled', updated_at = ? WHERE post_id = ? AND status = 'pending'`,
    [now, postId]
  );
}

export async function processDueJobs(): Promise<number> {
  if (isProcessing) return 0;
  isProcessing = true;
  let processed = 0;

  try {
    const db = await getDb();
    const now = new Date().toISOString();

    const dueJobs = await db.query<{
      id: string;
      post_id: string;
      user_id: string;
      attempts: number;
      max_attempts: number;
    }>(
      `SELECT id, post_id, user_id, attempts, max_attempts
       FROM scheduled_jobs
       WHERE status = 'pending' AND run_at <= ?
       ORDER BY run_at ASC
       LIMIT 10`,
      [now]
    );

    for (const job of dueJobs) {
      const lockTime = new Date().toISOString();
      const locked = await db.run(
        `UPDATE scheduled_jobs
         SET status = 'running', locked_at = ?, attempts = attempts + 1, updated_at = ?
         WHERE id = ? AND status = 'pending'`,
        [lockTime, lockTime, job.id]
      );

      if (locked.changes === 0) continue;

      const outcome = await executePostPublish(job.post_id, job.user_id);
      const doneAt = new Date().toISOString();

      if (outcome.success) {
        await db.run(
          `UPDATE scheduled_jobs SET status = 'completed', completed_at = ?, updated_at = ? WHERE id = ?`,
          [doneAt, doneAt, job.id]
        );
      } else {
        await db.run(
          `UPDATE scheduled_jobs SET status = 'failed', last_error = ?, completed_at = ?, updated_at = ? WHERE id = ?`,
          [outcome.error || 'Publishing failed', doneAt, doneAt, job.id]
        );
      }
      processed++;
    }
  } finally {
    isProcessing = false;
  }

  return processed;
}

export function startSchedulerLoop(intervalMs = 15000): void {
  if (intervalHandle) return;
  intervalHandle = setInterval(() => {
    processDueJobs().catch((err) => {
      console.error('[Scheduler] Error processing due jobs:', err);
    });
  }, intervalMs);
}

export function stopSchedulerLoop(): void {
  if (intervalHandle) {
    clearInterval(intervalHandle);
    intervalHandle = null;
  }
}
