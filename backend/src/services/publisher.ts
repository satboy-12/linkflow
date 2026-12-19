import { v4 as uuidv4 } from 'uuid';
import { getDb } from '../db/index.js';
import { decryptToken, encryptToken } from '../utils/crypto.js';
import {
  publishPostToLinkedIn,
  refreshAccessToken,
} from './linkedin.js';

export interface PublishOutcome {
  success: boolean;
  linkedinPostId?: string;
  error?: string;
}

export async function executePostPublish(
  postId: string,
  userId: string
): Promise<PublishOutcome> {
  const db = await getDb();
  const now = new Date().toISOString();

  // Atomic lock: prevent duplicate publishing
  const lockResult = await db.run(
    `UPDATE posts
     SET status = 'publishing', updated_at = ?
     WHERE id = ? AND user_id = ? AND status IN ('draft', 'scheduled', 'failed')`,
    [now, postId, userId]
  );

  if (lockResult.changes === 0) {
    return {
      success: false,
      error: 'Post is already publishing, published, or does not exist.',
    };
  }

  const post = await db.get<{
    id: string;
    user_id: string;
    linkedin_account_id: string | null;
    destination_type: string;
    destination_urn: string | null;
    content: string;
    hashtags: string;
    retry_count: number;
  }>('SELECT * FROM posts WHERE id = ? AND user_id = ?', [postId, userId]);

  if (!post) {
    return { success: false, error: 'Post not found.' };
  }

  const mediaRows = await db.query<{
    media_type: string;
    storage_path: string;
    mime_type: string;
    original_name: string;
  }>(
    'SELECT media_type, storage_path, mime_type, original_name FROM post_media WHERE post_id = ?',
    [postId]
  );

  // Build full commentary with hashtags
  let fullText = post.content.trim();
  try {
    const tags = JSON.parse(post.hashtags || '[]') as string[];
    if (Array.isArray(tags) && tags.length > 0) {
      const formattedTags = tags
        .map((t) => (t.startsWith('#') ? t : `#${t}`))
        .join(' ');
      if (!fullText.includes(formattedTags)) {
        fullText = fullText ? `${fullText}\n\n${formattedTags}` : formattedTags;
      }
    }
  } catch {
    // ignore malformed hashtags JSON
  }

  if (!fullText && mediaRows.length === 0) {
    const errMsg = 'Post content and media are both empty.';
    await recordFailure(postId, userId, errMsg, 400);
    return { success: false, error: errMsg };
  }

  if (fullText.length > 3000) {
    const errMsg = 'Post exceeds LinkedIn 3,000 character limit.';
    await recordFailure(postId, userId, errMsg, 400);
    return { success: false, error: errMsg };
  }

  if (!post.linkedin_account_id) {
    const errMsg =
      'No LinkedIn account selected for this post. Connect a LinkedIn account in LinkedIn Accounts.';
    await recordFailure(postId, userId, errMsg, 400);
    return { success: false, error: errMsg };
  }

  const account = await db.get<{
    id: string;
    linkedin_sub: string;
    access_token_encrypted: string;
    refresh_token_encrypted: string | null;
    token_expires_at: string;
  }>('SELECT * FROM linkedin_accounts WHERE id = ? AND user_id = ?', [
    post.linkedin_account_id,
    userId,
  ]);

  if (!account) {
    const errMsg = 'Connected LinkedIn account not found.';
    await recordFailure(postId, userId, errMsg, 404);
    return { success: false, error: errMsg };
  }

  let accessToken = decryptToken(account.access_token_encrypted);

  // Refresh token if expired and refresh token is available
  if (new Date(account.token_expires_at).getTime() <= Date.now()) {
    if (!account.refresh_token_encrypted) {
      const errMsg =
        'LinkedIn access token has expired. Please reconnect your LinkedIn account.';
      await db.run(
        `UPDATE linkedin_accounts SET status = 'expired', last_error = ?, updated_at = ? WHERE id = ?`,
        [errMsg, new Date().toISOString(), account.id]
      );
      await recordFailure(postId, userId, errMsg, 401);
      return { success: false, error: errMsg };
    }

    try {
      const refreshed = await refreshAccessToken(
        decryptToken(account.refresh_token_encrypted)
      );
      accessToken = refreshed.access_token;
      const newExpiry = new Date(
        Date.now() + (refreshed.expires_in || 5184000) * 1000
      ).toISOString();
      await db.run(
        `UPDATE linkedin_accounts SET access_token_encrypted = ?, token_expires_at = ?, status = 'connected', last_error = NULL, updated_at = ? WHERE id = ?`,
        [encryptToken(accessToken), newExpiry, new Date().toISOString(), account.id]
      );
    } catch (err) {
      const errMsg =
        err instanceof Error ? err.message : 'Failed to refresh LinkedIn token.';
      await recordFailure(postId, userId, errMsg, 401);
      return { success: false, error: errMsg };
    }
  }

  const authorUrn =
    post.destination_urn || `urn:li:person:${account.linkedin_sub}`;

  try {
    const result = await publishPostToLinkedIn({
      accessToken,
      authorUrn,
      text: fullText,
      media: mediaRows.map((m) => ({
        mediaType: m.media_type,
        storagePath: m.storage_path,
        mimeType: m.mime_type,
        originalName: m.original_name,
      })),
    });

    const publishedAt = new Date().toISOString();
    await db.run(
      `UPDATE posts
       SET status = 'published', published_at = ?, linkedin_post_id = ?, error_message = NULL, updated_at = ?
       WHERE id = ?`,
      [publishedAt, result.linkedinPostId, publishedAt, postId]
    );

    await db.run(
      `INSERT INTO publishing_logs (id, post_id, user_id, action, status, linkedin_post_id, http_status, response_payload, created_at)
       VALUES (?, ?, ?, 'publish', 'success', ?, ?, ?, ?)`,
      [
        uuidv4(),
        postId,
        userId,
        result.linkedinPostId,
        result.httpStatus,
        result.rawResponse.slice(0, 2000),
        publishedAt,
      ]
    );

    return { success: true, linkedinPostId: result.linkedinPostId };
  } catch (err) {
    const errWithStatus = err as Error & { httpStatus?: number };
    const errMsg = errWithStatus.message || 'LinkedIn publishing failed';
    await recordFailure(postId, userId, errMsg, errWithStatus.httpStatus ?? 502);
    return { success: false, error: errMsg };
  }
}

async function recordFailure(
  postId: string,
  userId: string,
  errorMessage: string,
  httpStatus: number
): Promise<void> {
  const db = await getDb();
  const now = new Date().toISOString();

  await db.run(
    `UPDATE posts
     SET status = 'failed', error_message = ?, retry_count = retry_count + 1, updated_at = ?
     WHERE id = ?`,
    [errorMessage, now, postId]
  );

  await db.run(
    `INSERT INTO publishing_logs (id, post_id, user_id, action, status, http_status, error_message, created_at)
     VALUES (?, ?, ?, 'publish', 'failed', ?, ?, ?)`,
    [uuidv4(), postId, userId, httpStatus, errorMessage, now]
  );
}
