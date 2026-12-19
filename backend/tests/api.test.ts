import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { AddressInfo } from 'node:net';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const testDb = path.resolve(__dirname, '../data/test-linkflow.db');
if (fs.existsSync(testDb)) fs.unlinkSync(testDb);
process.env.SQLITE_PATH = testDb;
process.env.DATABASE_URL = '';

const { createApp } = await import('../src/app.js');
const { getDb } = await import('../src/db/index.js');
const { encryptToken, decryptToken } = await import('../src/utils/crypto.js');
const { processDueJobs } = await import('../src/services/scheduler.js');

let server: ReturnType<ReturnType<typeof createApp>['listen']>;
let baseUrl = '';

test.before(async () => {
  await getDb();
  const app = createApp();
  await new Promise<void>((resolve) => {
    server = app.listen(0, () => {
      const addr = server.address() as AddressInfo;
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

test.after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  const db = await getDb();
  await db.close();
  if (fs.existsSync(testDb)) fs.unlinkSync(testDb);
});

test('encryptToken and decryptToken round-trip', () => {
  const secret = 'linkedin_access_token_sample_123';
  const encrypted = encryptToken(secret);
  assert.notEqual(encrypted, secret);
  assert.equal(decryptToken(encrypted), secret);
});

test('auth, post lifecycle, scheduling, isolation, and failure recording', async () => {
  // 1. Register User A
  const regA = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: 'alice@example.com',
      password: 'Password123!',
      fullName: 'Alice',
    }),
  });
  assert.equal(regA.status, 201);
  const dataA = (await regA.json()) as { token: string };
  const headersA = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${dataA.token}`,
  };

  // 2. Register User B
  const regB = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: 'bob@example.com',
      password: 'Password123!',
      fullName: 'Bob',
    }),
  });
  assert.equal(regB.status, 201);
  const dataB = (await regB.json()) as { token: string };
  const headersB = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${dataB.token}`,
  };

  // 3. Create Draft Post as Alice
  const createRes = await fetch(`${baseUrl}/api/posts`, {
    method: 'POST',
    headers: headersA,
    body: JSON.stringify({
      content: 'Hello LinkedIn from LINKFLOW',
      hashtags: ['#saas', '#automation'],
      status: 'draft',
    }),
  });
  assert.equal(createRes.status, 201);
  const created = (await createRes.json()) as { post: { id: string; status: string } };
  assert.equal(created.post.status, 'draft');

  // 4. Data Isolation: Bob cannot delete Alice's post
  const delByBob = await fetch(`${baseUrl}/api/posts/${created.post.id}`, {
    method: 'DELETE',
    headers: headersB,
  });
  assert.equal(delByBob.status, 404);

  // 5. Schedule & Reschedule
  const pastIso = new Date(Date.now() - 60_000).toISOString();
  const schedRes = await fetch(`${baseUrl}/api/posts/${created.post.id}/reschedule`, {
    method: 'POST',
    headers: headersA,
    body: JSON.stringify({ scheduledAt: pastIso }),
  });
  assert.equal(schedRes.status, 200);

  // 6. Scheduler processes due job -> fails honestly because no LinkedIn account is connected
  const processed = await processDueJobs();
  assert.equal(processed, 1);

  const listA = await fetch(`${baseUrl}/api/posts?status=failed`, { headers: headersA });
  const listData = (await listA.json()) as { posts: Array<{ id: string; status: string }> };
  assert.equal(listData.posts.length, 1);
  assert.equal(listData.posts[0].id, created.post.id);
});
