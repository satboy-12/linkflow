import { Router } from 'express';
import jwt from 'jsonwebtoken';
import { v4 as uuidv4 } from 'uuid';
import { env } from '../config/env.js';
import { getDb } from '../db/index.js';
import { requireAuth } from '../middleware/auth.js';
import { encryptToken, decryptToken } from '../utils/crypto.js';
import { logAudit } from '../utils/audit.js';
import {
  isLinkedInConfigured,
  getAuthorizationUrl,
  exchangeCodeForTokens,
  fetchUserProfile,
  fetchAuthorizedOrganizations,
  refreshAccessToken,
} from '../services/linkedin.js';

export const linkedinRouter = Router();

linkedinRouter.get('/status', requireAuth, async (req, res) => {
  const db = await getDb();
  const accounts = await db.query<{
    id: string;
    linkedin_sub: string;
    display_name: string;
    email: string | null;
    avatar_url: string | null;
    token_expires_at: string;
    scopes: string;
    status: string;
    last_error: string | null;
    created_at: string;
  }>(
    `SELECT id, linkedin_sub, display_name, email, avatar_url, token_expires_at, scopes, status, last_error, created_at
     FROM linkedin_accounts WHERE user_id = ? ORDER BY created_at DESC`,
    [req.user!.id]
  );

  const organizations = await db.query<{
    id: string;
    linkedin_account_id: string;
    organization_urn: string;
    name: string;
    vanity_name: string | null;
    role: string;
  }>(
    `SELECT id, linkedin_account_id, organization_urn, name, vanity_name, role
     FROM linkedin_organizations WHERE user_id = ? ORDER BY name ASC`,
    [req.user!.id]
  );

  res.json({
    oauthConfigured: isLinkedInConfigured(),
    requiredScopes: env.linkedinScopes,
    redirectUri: env.linkedinRedirectUri,
    accounts: accounts.map((a) => ({
      ...a,
      isExpired: new Date(a.token_expires_at).getTime() <= Date.now(),
    })),
    organizations,
  });
});

linkedinRouter.get('/connect', requireAuth, (req, res) => {
  if (!isLinkedInConfigured()) {
    res.status(400).json({
      error:
        'LinkedIn OAuth is not configured on the server. Set LINKEDIN_CLIENT_ID and LINKEDIN_CLIENT_SECRET in your environment.',
      oauthConfigured: false,
    });
    return;
  }

  const state = jwt.sign(
    { userId: req.user!.id, nonce: uuidv4() },
    env.jwtSecret,
    { expiresIn: '10m' }
  );

  const url = getAuthorizationUrl(state);
  res.json({ url });
});

linkedinRouter.get('/callback', async (req, res) => {
  const { code, state, error, error_description } = req.query as Record<
    string,
    string | undefined
  >;

  if (error) {
    res.redirect(
      `${env.frontendUrl}/accounts?error=${encodeURIComponent(
        error_description || error
      )}`
    );
    return;
  }

  if (!code || !state) {
    res.redirect(
      `${env.frontendUrl}/accounts?error=${encodeURIComponent(
        'Missing OAuth code or state'
      )}`
    );
    return;
  }

  try {
    const decoded = jwt.verify(state, env.jwtSecret) as { userId: string };
    const tokens = await exchangeCodeForTokens(code);
    const profile = await fetchUserProfile(tokens.access_token);
    const orgs = await fetchAuthorizedOrganizations(tokens.access_token);

    const db = await getDb();
    const now = new Date().toISOString();
    const expiresAt = new Date(
      Date.now() + (tokens.expires_in || 5184000) * 1000
    ).toISOString();

    const existing = await db.get<{ id: string }>(
      'SELECT id FROM linkedin_accounts WHERE user_id = ? AND linkedin_sub = ?',
      [decoded.userId, profile.sub]
    );

    const accountId = existing?.id || uuidv4();
    const encryptedAccess = encryptToken(tokens.access_token);
    const encryptedRefresh = tokens.refresh_token
      ? encryptToken(tokens.refresh_token)
      : null;

    if (existing) {
      await db.run(
        `UPDATE linkedin_accounts
         SET display_name = ?, email = ?, avatar_url = ?, access_token_encrypted = ?,
             refresh_token_encrypted = COALESCE(?, refresh_token_encrypted),
             token_expires_at = ?, scopes = ?, status = 'connected', last_error = NULL, updated_at = ?
         WHERE id = ?`,
        [
          profile.name,
          profile.email ?? null,
          profile.picture ?? null,
          encryptedAccess,
          encryptedRefresh,
          expiresAt,
          tokens.scope || env.linkedinScopes.join(' '),
          now,
          accountId,
        ]
      );
    } else {
      await db.run(
        `INSERT INTO linkedin_accounts
         (id, user_id, linkedin_sub, display_name, email, avatar_url, access_token_encrypted, refresh_token_encrypted, token_expires_at, scopes, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'connected', ?, ?)`,
        [
          accountId,
          decoded.userId,
          profile.sub,
          profile.name,
          profile.email ?? null,
          profile.picture ?? null,
          encryptedAccess,
          encryptedRefresh,
          expiresAt,
          tokens.scope || env.linkedinScopes.join(' '),
          now,
          now,
        ]
      );
    }

    for (const org of orgs) {
      const existingOrg = await db.get<{ id: string }>(
        'SELECT id FROM linkedin_organizations WHERE linkedin_account_id = ? AND organization_urn = ?',
        [accountId, org.organizationUrn]
      );
      if (existingOrg) {
        await db.run(
          'UPDATE linkedin_organizations SET name = ?, vanity_name = ?, role = ?, updated_at = ? WHERE id = ?',
          [org.name, org.vanityName ?? null, org.role, now, existingOrg.id]
        );
      } else {
        await db.run(
          `INSERT INTO linkedin_organizations (id, linkedin_account_id, user_id, organization_urn, name, vanity_name, role, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            uuidv4(),
            accountId,
            decoded.userId,
            org.organizationUrn,
            org.name,
            org.vanityName ?? null,
            org.role,
            now,
            now,
          ]
        );
      }
    }

    await logAudit({
      userId: decoded.userId,
      eventType: 'linkedin.connect',
      resourceType: 'linkedin_account',
      resourceId: accountId,
    });

    res.redirect(`${env.frontendUrl}/accounts?connected=1`);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'LinkedIn connection failed';
    res.redirect(`${env.frontendUrl}/accounts?error=${encodeURIComponent(msg)}`);
  }
});

linkedinRouter.post('/accounts/:id/refresh', requireAuth, async (req, res) => {
  const db = await getDb();
  const account = await db.get<{
    id: string;
    refresh_token_encrypted: string | null;
  }>(
    'SELECT id, refresh_token_encrypted FROM linkedin_accounts WHERE id = ? AND user_id = ?',
    [req.params.id, req.user!.id]
  );

  if (!account) {
    res.status(404).json({ error: 'LinkedIn account not found' });
    return;
  }
  if (!account.refresh_token_encrypted) {
    res.status(400).json({
      error:
        'No refresh token is available for this account. Please reconnect via LinkedIn OAuth.',
    });
    return;
  }

  try {
    const refreshToken = decryptToken(account.refresh_token_encrypted);
    const tokens = await refreshAccessToken(refreshToken);
    const now = new Date().toISOString();
    const expiresAt = new Date(
      Date.now() + (tokens.expires_in || 5184000) * 1000
    ).toISOString();

    await db.run(
      `UPDATE linkedin_accounts
       SET access_token_encrypted = ?, token_expires_at = ?, status = 'connected', last_error = NULL, updated_at = ?
       WHERE id = ?`,
      [encryptToken(tokens.access_token), expiresAt, now, account.id]
    );

    res.json({ ok: true, tokenExpiresAt: expiresAt });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Token refresh failed';
    await db.run(
      `UPDATE linkedin_accounts SET status = 'error', last_error = ?, updated_at = ? WHERE id = ?`,
      [msg, new Date().toISOString(), account.id]
    );
    res.status(502).json({ error: msg });
  }
});

linkedinRouter.delete('/accounts/:id', requireAuth, async (req, res) => {
  const db = await getDb();
  const result = await db.run(
    'DELETE FROM linkedin_accounts WHERE id = ? AND user_id = ?',
    [req.params.id, req.user!.id]
  );
  if (result.changes === 0) {
    res.status(404).json({ error: 'LinkedIn account not found' });
    return;
  }

  await logAudit({
    userId: req.user!.id,
    eventType: 'linkedin.disconnect',
    resourceType: 'linkedin_account',
    resourceId: String(req.params.id),
    ipAddress: req.ip,
  });

  res.json({ ok: true });
});

linkedinRouter.post('/connect-link', requireAuth, async (req, res) => {
  const { profileUrl, displayName } = req.body as {
    profileUrl?: string;
    displayName?: string;
  };

  if (!profileUrl || !/^https?:\/\/(www\.)?linkedin\.com\/in\/[a-zA-Z0-9_-]+\/?/i.test(profileUrl.trim())) {
    res.status(400).json({
      error: 'Please enter a valid LinkedIn profile URL (e.g. https://www.linkedin.com/in/your-name)',
    });
    return;
  }

  const cleanUrl = profileUrl.trim().replace(/\/+$/, '');
  const handle = cleanUrl.split('/in/')[1]?.split(/[/?#]/)[0] || 'linkedin-user';
  const name = (displayName || handle).trim();
  const db = await getDb();
  const now = new Date().toISOString();
  const sub = `link:${handle.toLowerCase()}`;

  const existing = await db.get<{ id: string }>(
    'SELECT id FROM linkedin_accounts WHERE user_id = ? AND linkedin_sub = ?',
    [req.user!.id, sub]
  );

  const accountId = existing?.id || uuidv4();
  const placeholderToken = encryptToken('profile-link-only');
  const expiresAt = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString();

  if (existing) {
    await db.run(
      `UPDATE linkedin_accounts
       SET display_name = ?, profile_url = ?, status = 'profile_linked', updated_at = ?
       WHERE id = ?`,
      [name, cleanUrl, now, accountId]
    );
  } else {
    await db.run(
      `INSERT INTO linkedin_accounts
       (id, user_id, linkedin_sub, display_name, profile_url, access_token_encrypted, token_expires_at, scopes, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'profile_link', 'profile_linked', ?, ?)`,
      [accountId, req.user!.id, sub, name, cleanUrl, placeholderToken, expiresAt, now, now]
    );
  }

  await logAudit({
    userId: req.user!.id,
    eventType: 'linkedin.connect_link',
    resourceType: 'linkedin_account',
    resourceId: accountId,
    details: { profileUrl: cleanUrl },
  });

  res.status(201).json({ ok: true, accountId, displayName: name, profileUrl: cleanUrl });
});
