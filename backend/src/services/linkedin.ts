import fs from 'node:fs';
import { env } from '../config/env.js';

const LINKEDIN_VERSION = '202411';

export function isLinkedInConfigured(): boolean {
  return Boolean(env.linkedinClientId && env.linkedinClientSecret);
}

export function getAuthorizationUrl(state: string): string {
  const params = new URLSearchParams({
    response_type: 'code',
    client_id: env.linkedinClientId,
    redirect_uri: env.linkedinRedirectUri,
    state,
    scope: env.linkedinScopes.join(' '),
  });
  return `https://www.linkedin.com/oauth/v2/authorization?${params.toString()}`;
}

export interface LinkedInTokenResponse {
  access_token: string;
  expires_in: number;
  refresh_token?: string;
  refresh_token_expires_in?: number;
  scope?: string;
}

export async function exchangeCodeForTokens(
  code: string
): Promise<LinkedInTokenResponse> {
  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    code,
    client_id: env.linkedinClientId,
    client_secret: env.linkedinClientSecret,
    redirect_uri: env.linkedinRedirectUri,
  });

  const res = await fetch('https://www.linkedin.com/oauth/v2/accessToken', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`LinkedIn token exchange failed (${res.status}): ${text}`);
  }
  return (await res.json()) as LinkedInTokenResponse;
}

export async function refreshAccessToken(
  refreshToken: string
): Promise<LinkedInTokenResponse> {
  const body = new URLSearchParams({
    grant_type: 'refresh_token',
    refresh_token: refreshToken,
    client_id: env.linkedinClientId,
    client_secret: env.linkedinClientSecret,
  });

  const res = await fetch('https://www.linkedin.com/oauth/v2/accessToken', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`LinkedIn token refresh failed (${res.status}): ${text}`);
  }
  return (await res.json()) as LinkedInTokenResponse;
}

export interface LinkedInUserInfo {
  sub: string;
  name: string;
  email?: string;
  picture?: string;
}

export async function fetchUserProfile(
  accessToken: string
): Promise<LinkedInUserInfo> {
  const res = await fetch('https://api.linkedin.com/v2/userinfo', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Failed to fetch LinkedIn profile (${res.status}): ${text}`);
  }
  return (await res.json()) as LinkedInUserInfo;
}

export interface LinkedInOrg {
  organizationUrn: string;
  name: string;
  vanityName?: string;
  logoUrl?: string;
  role: string;
}

export async function fetchAuthorizedOrganizations(
  accessToken: string
): Promise<LinkedInOrg[]> {
  const res = await fetch(
    'https://api.linkedin.com/v2/organizationalEntityAcls?q=roleAssignee&role=ADMINISTRATOR&state=APPROVED',
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'X-Restli-Protocol-Version': '2.0.0',
      },
    }
  );

  if (!res.ok) {
    // Organization permissions (rw_organization_admin / r_organization_social) may not be approved on the app
    return [];
  }

  const data = (await res.json()) as {
    elements?: Array<{ organizationalTarget?: string; role?: string }>;
  };

  const orgs: LinkedInOrg[] = [];
  for (const el of data.elements ?? []) {
    if (!el.organizationalTarget) continue;
    const orgId = el.organizationalTarget.split(':').pop();
    if (!orgId) continue;

    let name = `Organization ${orgId}`;
    let vanityName: string | undefined;
    try {
      const orgRes = await fetch(
        `https://api.linkedin.com/v2/organizations/${orgId}`,
        {
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'X-Restli-Protocol-Version': '2.0.0',
          },
        }
      );
      if (orgRes.ok) {
        const orgData = (await orgRes.json()) as {
          localizedName?: string;
          vanityName?: string;
        };
        name = orgData.localizedName || name;
        vanityName = orgData.vanityName;
      }
    } catch {
      // Fallback to URN-derived name
    }

    orgs.push({
      organizationUrn: el.organizationalTarget,
      name,
      vanityName,
      role: el.role || 'ADMINISTRATOR',
    });
  }
  return orgs;
}

async function uploadMediaToLinkedIn(
  accessToken: string,
  authorUrn: string,
  media: { mediaType: string; storagePath: string; mimeType: string }
): Promise<string> {
  const endpointMap: Record<string, string> = {
    image: 'https://api.linkedin.com/rest/images?action=initializeUpload',
    video: 'https://api.linkedin.com/rest/videos?action=initializeUpload',
    document: 'https://api.linkedin.com/rest/documents?action=initializeUpload',
  };

  const initUrl = endpointMap[media.mediaType];
  if (!initUrl) {
    throw new Error(`Unsupported LinkedIn media type: ${media.mediaType}`);
  }

  const initBody =
    media.mediaType === 'video'
      ? {
          initializeUploadRequest: {
            owner: authorUrn,
            fileSizeBytes: fs.statSync(media.storagePath).size,
            uploadCaptions: false,
            uploadThumbnail: false,
          },
        }
      : {
          initializeUploadRequest: {
            owner: authorUrn,
          },
        };

  const initRes = await fetch(initUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      'LinkedIn-Version': LINKEDIN_VERSION,
      'X-Restli-Protocol-Version': '2.0.0',
    },
    body: JSON.stringify(initBody),
  });

  if (!initRes.ok) {
    const errText = await initRes.text();
    throw new Error(
      `LinkedIn media initializeUpload failed (${initRes.status}): ${errText}`
    );
  }

  const initData = (await initRes.json()) as {
    value: { uploadUrl: string; image?: string; video?: string; document?: string };
  };

  const assetUrn =
    initData.value.image || initData.value.video || initData.value.document;
  if (!assetUrn || !initData.value.uploadUrl) {
    throw new Error('LinkedIn did not return an uploadUrl or asset URN');
  }

  const fileBuffer = fs.readFileSync(media.storagePath);
  const putRes = await fetch(initData.value.uploadUrl, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': media.mimeType,
    },
    body: fileBuffer,
  });

  if (!putRes.ok) {
    const errText = await putRes.text();
    throw new Error(`LinkedIn media binary upload failed (${putRes.status}): ${errText}`);
  }

  return assetUrn;
}

export interface PublishResult {
  linkedinPostId: string;
  httpStatus: number;
  rawResponse: string;
}

export async function publishPostToLinkedIn(params: {
  accessToken: string;
  authorUrn: string;
  text: string;
  media?: Array<{ mediaType: string; storagePath: string; mimeType: string; originalName: string }>;
}): Promise<PublishResult> {
  let contentPayload: Record<string, unknown> | undefined;

  if (params.media && params.media.length > 0) {
    const primary = params.media[0];
    const assetUrn = await uploadMediaToLinkedIn(
      params.accessToken,
      params.authorUrn,
      primary
    );
    contentPayload = {
      media: {
        id: assetUrn,
        title: primary.originalName,
      },
    };
  }

  const body: Record<string, unknown> = {
    author: params.authorUrn,
    commentary: params.text,
    visibility: 'PUBLIC',
    distribution: {
      feedDistribution: 'MAIN_FEED',
      targetEntities: [],
      thirdPartyDistributionChannels: [],
    },
    lifecycleState: 'PUBLISHED',
    isReshareDisabledByAuthor: false,
  };

  if (contentPayload) {
    body.content = contentPayload;
  }

  const res = await fetch('https://api.linkedin.com/rest/posts', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${params.accessToken}`,
      'Content-Type': 'application/json',
      'LinkedIn-Version': LINKEDIN_VERSION,
      'X-Restli-Protocol-Version': '2.0.0',
    },
    body: JSON.stringify(body),
  });

  const rawResponse = await res.text();
  if (!res.ok) {
    const err = new Error(
      `LinkedIn API error (${res.status}): ${rawResponse || res.statusText}`
    ) as Error & { httpStatus?: number };
    err.httpStatus = res.status;
    throw err;
  }

  const linkedinPostId =
    res.headers.get('x-restli-id') ||
    res.headers.get('x-linkedin-id') ||
    `urn:li:share:created-${Date.now()}`;

  return {
    linkedinPostId,
    httpStatus: res.status,
    rawResponse,
  };
}

export async function fetchOrganizationShareStatistics(
  accessToken: string,
  organizationUrn: string
): Promise<{
  available: boolean;
  reason?: string;
  stats?: {
    impressions: number;
    reactions: number;
    comments: number;
    reposts: number;
    engagementRate: number;
  };
}> {
  const url = `https://api.linkedin.com/rest/organizationalEntityShareStatistics?q=organizationalEntity&organizationalEntity=${encodeURIComponent(
    organizationUrn
  )}`;

  const res = await fetch(url, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'LinkedIn-Version': LINKEDIN_VERSION,
      'X-Restli-Protocol-Version': '2.0.0',
    },
  });

  if (!res.ok) {
    return {
      available: false,
      reason: `LinkedIn Analytics API returned ${res.status}. Organization analytics require Community Management API (r_organization_social) approval.`,
    };
  }

  const data = (await res.json()) as {
    elements?: Array<{
      totalShareStatistics?: {
        impressionCount?: number;
        likeCount?: number;
        commentCount?: number;
        shareCount?: number;
        engagement?: number;
      };
    }>;
  };

  const stats = data.elements?.[0]?.totalShareStatistics;
  if (!stats) {
    return { available: false, reason: 'No share statistics returned by LinkedIn.' };
  }

  return {
    available: true,
    stats: {
      impressions: stats.impressionCount ?? 0,
      reactions: stats.likeCount ?? 0,
      comments: stats.commentCount ?? 0,
      reposts: stats.shareCount ?? 0,
      engagementRate: Number(((stats.engagement ?? 0) * 100).toFixed(2)),
    },
  };
}
