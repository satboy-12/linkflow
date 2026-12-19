import { Router } from 'express';
import { getDb } from '../db/index.js';
import { requireAuth } from '../middleware/auth.js';
import { decryptToken } from '../utils/crypto.js';
import { fetchOrganizationShareStatistics } from '../services/linkedin.js';

export const analyticsRouter = Router();
analyticsRouter.use(requireAuth);

analyticsRouter.get('/dashboard', async (req, res) => {
  const db = await getDb();
  const userId = req.user!.id;

  const counts = await db.query<{ status: string; count: number }>(
    'SELECT status, COUNT(*) as count FROM posts WHERE user_id = ? GROUP BY status',
    [userId]
  );

  const countMap: Record<string, number> = {
    published: 0,
    scheduled: 0,
    draft: 0,
    failed: 0,
    publishing: 0,
    cancelled: 0,
  };
  for (const row of counts) {
    countMap[row.status] = Number(row.count);
  }

  const upcoming = await db.query(
    `SELECT id, content, destination_name, destination_type, scheduled_at, timezone, status
     FROM posts
     WHERE user_id = ? AND status = 'scheduled'
     ORDER BY scheduled_at ASC
     LIMIT 5`,
    [userId]
  );

  const recentActivity = await db.query(
    `SELECT l.id, l.post_id, l.action, l.status, l.linkedin_post_id, l.error_message, l.created_at,
            p.content, p.destination_name
     FROM publishing_logs l
     JOIN posts p ON p.id = l.post_id
     WHERE l.user_id = ?
     ORDER BY l.created_at DESC
     LIMIT 8`,
    [userId]
  );

  res.json({
    counts: countMap,
    upcoming,
    recentActivity,
  });
});

analyticsRouter.get('/linkedin', async (req, res) => {
  const db = await getDb();
  const userId = req.user!.id;

  const orgs = await db.query<{
    id: string;
    organization_urn: string;
    name: string;
    access_token_encrypted: string;
  }>(
    `SELECT o.id, o.organization_urn, o.name, a.access_token_encrypted
     FROM linkedin_organizations o
     JOIN linkedin_accounts a ON a.id = o.linkedin_account_id
     WHERE o.user_id = ? AND a.status = 'connected'`,
    [userId]
  );

  if (orgs.length === 0) {
    res.json({
      available: false,
      reason:
        'No connected LinkedIn Organization Pages found. Personal profile analytics are not exposed by LinkedIn public APIs; connect an Organization Page with Community Management API (r_organization_social) to view share statistics.',
      organizations: [],
      snapshots: [],
    });
    return;
  }

  const results = [];
  for (const org of orgs) {
    const token = decryptToken(org.access_token_encrypted);
    const stat = await fetchOrganizationShareStatistics(token, org.organization_urn);
    results.push({
      organizationId: org.id,
      organizationUrn: org.organization_urn,
      name: org.name,
      ...stat,
    });
  }

  const snapshots = await db.query(
    'SELECT * FROM analytics_snapshots WHERE user_id = ? ORDER BY captured_at ASC LIMIT 30',
    [userId]
  );

  res.json({
    available: results.some((r) => r.available),
    organizations: results,
    snapshots,
  });
});
