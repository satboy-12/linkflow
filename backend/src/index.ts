import { env } from './config/env.js';
import { getDb } from './db/index.js';
import { createApp } from './app.js';
import { startSchedulerLoop } from './services/scheduler.js';

async function main() {
  await getDb();
  const app = createApp();

  app.listen(env.port, () => {
    console.log(`[LINKFLOW API] Listening on http://localhost:${env.port}`);
  });

  startSchedulerLoop(15000);
  console.log('[LINKFLOW Scheduler] Background job poller started (15s interval)');
}

main().catch((err) => {
  console.error('Failed to start LINKFLOW backend:', err);
  process.exit(1);
});
