import { getDb } from './db/index.js';
import { processDueJobs, startSchedulerLoop } from './services/scheduler.js';

async function main() {
  await getDb();
  console.log('[LINKFLOW Worker] Connected to database. Running initial due-job check...');
  await processDueJobs();
  startSchedulerLoop(10000);
  console.log('[LINKFLOW Worker] Polling for scheduled jobs every 10s');
}

main().catch((err) => {
  console.error('Worker failed to start:', err);
  process.exit(1);
});
