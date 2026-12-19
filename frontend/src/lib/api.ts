export interface User {
  id: string;
  email: string;
  fullName: string;
  timezone: string;
}

export interface LinkedInAccount {
  id: string;
  linkedin_sub: string;
  display_name: string;
  email: string | null;
  avatar_url: string | null;
  token_expires_at: string;
  scopes: string;
  status: string;
  last_error: string | null;
  isExpired: boolean;
}

export interface LinkedInOrganization {
  id: string;
  linkedin_account_id: string;
  organization_urn: string;
  name: string;
  vanity_name: string | null;
  role: string;
}

export interface PostMedia {
  id: string;
  media_type: 'image' | 'video' | 'document';
  original_name: string;
  mime_type: string;
  file_size: number;
  public_url: string;
  created_at: string;
}

export interface Post {
  id: string;
  linkedin_account_id: string | null;
  destination_type: 'person' | 'organization';
  destination_urn: string | null;
  destination_name: string | null;
  content: string;
  hashtags: string[];
  status: 'draft' | 'scheduled' | 'publishing' | 'published' | 'failed' | 'cancelled';
  scheduled_at: string | null;
  timezone: string;
  published_at: string | null;
  linkedin_post_id: string | null;
  error_message: string | null;
  retry_count: number;
  created_at: string;
  updated_at: string;
  media?: PostMedia[];
}

export interface PostTemplate {
  id: string;
  title: string;
  category: string;
  content: string;
  hashtags: string[];
  created_at: string;
}

export interface HashtagCollection {
  id: string;
  name: string;
  hashtags: string[];
  created_at: string;
}

import { firebaseAuth } from './firebase';

const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const isFormData = options.body instanceof FormData;
  const firebaseToken = firebaseAuth?.currentUser
    ? await firebaseAuth.currentUser.getIdToken()
    : null;

  const res = await fetch(`${API_BASE}/api${path}`, {
    ...options,
    credentials: 'include',
    headers: {
      ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
      ...(firebaseToken ? { Authorization: `Bearer ${firebaseToken}` } : {}),
      ...(options.headers || {}),
    },
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export const api = {
  auth: {
    me: () => request<{ user: User }>('/auth/me'),
    login: (email: string, password: string) =>
      request<{ user: User; token: string }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      }),
    register: (email: string, password: string, fullName: string, timezone?: string) =>
      request<{ user: User; token: string }>('/auth/register', {
        method: 'POST',
        body: JSON.stringify({ email, password, fullName, timezone }),
      }),
    logout: () => request<{ ok: boolean }>('/auth/logout', { method: 'POST' }),
    updateProfile: (data: { fullName?: string; timezone?: string }) =>
      request<{ user: User }>('/auth/me', {
        method: 'PATCH',
        body: JSON.stringify(data),
      }),
  },
  linkedin: {
    status: () =>
      request<{
        oauthConfigured: boolean;
        requiredScopes: string[];
        redirectUri: string;
        accounts: LinkedInAccount[];
        organizations: LinkedInOrganization[];
      }>('/linkedin/status'),
    connectUrl: () => request<{ url: string }>('/linkedin/connect'),
    connectByLink: (profileUrl: string, displayName?: string) =>
      request<{ ok: boolean; accountId: string; displayName: string; profileUrl: string }>(
        '/linkedin/connect-link',
        {
          method: 'POST',
          body: JSON.stringify({ profileUrl, displayName }),
        }
      ),
    refresh: (id: string) =>
      request<{ ok: boolean; tokenExpiresAt: string }>(`/linkedin/accounts/${id}/refresh`, {
        method: 'POST',
      }),
    disconnect: (id: string) =>
      request<{ ok: boolean }>(`/linkedin/accounts/${id}`, { method: 'DELETE' }),
  },
  posts: {
    list: (params?: Record<string, string>) => {
      const qs = params ? '?' + new URLSearchParams(params).toString() : '';
      return request<{ posts: Post[] }>(`/posts${qs}`);
    },
    create: (payload: Record<string, unknown>) =>
      request<{ post: Post }>('/posts', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    update: (id: string, payload: Record<string, unknown>) =>
      request<{ post: Post }>(`/posts/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),
    reschedule: (id: string, scheduledAt: string, timezone?: string) =>
      request<{ ok: boolean }>(`/posts/${id}/reschedule`, {
        method: 'POST',
        body: JSON.stringify({ scheduledAt, timezone }),
      }),
    cancel: (id: string) =>
      request<{ ok: boolean }>(`/posts/${id}/cancel`, { method: 'POST' }),
    publishNow: (id: string) =>
      request<{ ok: boolean; linkedinPostId: string }>(`/posts/${id}/publish`, {
        method: 'POST',
      }),
    retry: (id: string) =>
      request<{ ok: boolean; linkedinPostId: string }>(`/posts/${id}/retry`, {
        method: 'POST',
      }),
    delete: (id: string) =>
      request<{ ok: boolean }>(`/posts/${id}`, { method: 'DELETE' }),
    bulkImport: (zipFile: File | null, calendarMarkdown: string, postTime = '09:00', timezone = 'Asia/Kolkata') => {
      const fd = new FormData();
      if (zipFile) fd.append('zipFile', zipFile);
      fd.append('calendarMarkdown', calendarMarkdown);
      fd.append('postTime', postTime);
      fd.append('timezone', timezone);
      return request<{ importedCount: number; pdfsExtracted: number }>('/posts/bulk-import', {
        method: 'POST',
        body: fd,
      });
    },
  },
  media: {
    list: () => request<{ media: PostMedia[] }>('/media'),
    upload: (file: File) => {
      const fd = new FormData();
      fd.append('file', file);
      return request<{ media: PostMedia }>('/media/upload', {
        method: 'POST',
        body: fd,
      });
    },
    delete: (id: string) =>
      request<{ ok: boolean }>(`/media/${id}`, { method: 'DELETE' }),
  },
  library: {
    templates: () => request<{ templates: PostTemplate[] }>('/library/templates'),
    createTemplate: (payload: {
      title: string;
      category?: string;
      content: string;
      hashtags?: string[];
    }) =>
      request<{ template: PostTemplate }>('/library/templates', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    deleteTemplate: (id: string) =>
      request<{ ok: boolean }>(`/library/templates/${id}`, { method: 'DELETE' }),
    hashtags: () => request<{ collections: HashtagCollection[] }>('/library/hashtags'),
    createHashtagCollection: (payload: { name: string; hashtags: string[] }) =>
      request<{ collection: HashtagCollection }>('/library/hashtags', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    deleteHashtagCollection: (id: string) =>
      request<{ ok: boolean }>(`/library/hashtags/${id}`, { method: 'DELETE' }),
  },
  analytics: {
    dashboard: () =>
      request<{
        counts: Record<string, number>;
        upcoming: Post[];
        recentActivity: Array<{
          id: string;
          post_id: string;
          action: string;
          status: string;
          linkedin_post_id: string | null;
          error_message: string | null;
          created_at: string;
          content: string;
          destination_name: string | null;
        }>;
      }>('/analytics/dashboard'),
    linkedin: () =>
      request<{
        available: boolean;
        reason?: string;
        organizations: Array<{
          organizationId: string;
          organizationUrn: string;
          name: string;
          available: boolean;
          reason?: string;
          stats?: {
            impressions: number;
            reactions: number;
            comments: number;
            reposts: number;
            engagementRate: number;
          };
        }>;
        snapshots: Array<Record<string, unknown>>;
      }>('/analytics/linkedin'),
  },
  ai: {
    agents: () =>
      request<{
        agents: Array<{
          id: string;
          agent_key: string;
          name: string;
          description: string;
          enabled: number;
          model: string;
          system_prompt: string | null;
        }>;
        aiConfigured: boolean;
      }>('/ai/agents'),
    updateAgent: (
      id: string,
      payload: { enabled?: boolean; model?: string; systemPrompt?: string }
    ) =>
      request<{ agent: Record<string, unknown> }>(`/ai/agents/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),
    topics: () =>
      request<{
        topics: Array<{
          id: string;
          title: string;
          category: string;
          summary: string | null;
          created_at: string;
        }>;
      }>('/ai/topics'),
    research: (payload: { industry: string; audience: string; goals: string }) =>
      request<{
        topics: Array<{ title: string; category: string; summary: string }>;
      }>('/ai/research', { method: 'POST', body: JSON.stringify(payload) }),
    generate: (payload: {
      topic: string;
      postType: string;
      tone: string;
      instructions?: string;
    }) =>
      request<{
        variations: Array<{
          hook: string;
          content: string;
          hashtags: string[];
          cta: string;
          suggestedTime: string;
        }>;
      }>('/ai/generate', { method: 'POST', body: JSON.stringify(payload) }),
    optimize: (payload: {
      content: string;
      action: 'analyze' | 'shorten' | 'expand' | 'rewrite';
      tone?: string;
    }) =>
      request<{
        optimizedContent: string;
        score: number;
        feedback: string[];
        hashtags: string[];
      }>('/ai/optimize', { method: 'POST', body: JSON.stringify(payload) }),
  },
  workflows: {
    list: () =>
      request<{
        workflows: Array<{
          id: string;
          workflow_key: string;
          name: string;
          description: string;
          trigger_type: string;
          webhook_path: string | null;
          enabled: number;
          last_executed_at: string | null;
          last_status: string | null;
        }>;
        executions: Array<{
          id: string;
          workflow_name: string;
          status: string;
          trigger_source: string;
          error_message: string | null;
          started_at: string;
        }>;
        n8n: { reachable: boolean; url: string };
      }>('/workflows'),
    toggle: (id: string) =>
      request<{ ok: boolean; enabled: boolean }>(`/workflows/${id}/toggle`, {
        method: 'POST',
      }),
    trigger: (id: string) =>
      request<{ ok: boolean; status: string; error?: string }>(
        `/workflows/${id}/trigger`,
        { method: 'POST' }
      ),
  },
  approvals: {
    approve: (postId: string, notes?: string) =>
      request<{ ok: boolean }>(`/posts/${postId}/approve`, {
        method: 'POST',
        body: JSON.stringify({ notes }),
      }),
    reject: (postId: string, notes?: string) =>
      request<{ ok: boolean }>(`/posts/${postId}/reject`, {
        method: 'POST',
        body: JSON.stringify({ notes }),
      }),
  },
  campaigns: {
    list: () => request<{ campaigns: Array<Record<string, unknown>> }>('/campaigns'),
    create: (payload: {
      name: string;
      linkedinAccountId?: string | null;
      destinationType?: string;
      destinationUrn?: string | null;
      destinationName?: string | null;
      timezone?: string;
    }) =>
      request<{ campaign: Record<string, unknown> }>('/campaigns', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    get: (id: string) =>
      request<{
        campaign: Record<string, unknown>;
        days: Array<Record<string, unknown>>;
        packages: Array<Record<string, unknown>>;
        schedules: Array<Record<string, unknown>>;
        logs: Array<Record<string, unknown>>;
      }>(`/campaigns/${id}`),
    uploadPdf: (id: string, file: File) => {
      const fd = new FormData();
      fd.append('pdf', file);
      return request<{
        ok: boolean;
        pages: number;
        packagesDetected: number;
        packages: Array<Record<string, unknown>>;
      }>(`/campaigns/${id}/upload-pdf`, { method: 'POST', body: fd });
    },
    uploadTxt: (id: string, file: File | null, txtContent?: string) => {
      const fd = new FormData();
      if (file) fd.append('txt', file);
      if (txtContent) fd.append('txtContent', txtContent);
      return request<{
        ok: boolean;
        timezone: string;
        totalSchedules: number;
        validSchedules: number;
        invalidSchedules: number;
        entries: Array<Record<string, unknown>>;
      }>(`/campaigns/${id}/upload-txt`, { method: 'POST', body: fd });
    },
    activate: (id: string) =>
      request<{ ok: boolean; scheduledCount: number; status: string }>(
        `/campaigns/${id}/activate`,
        { method: 'POST' }
      ),
    pause: (id: string) =>
      request<{ ok: boolean; status: string }>(`/campaigns/${id}/pause`, {
        method: 'POST',
      }),
    resume: (id: string) =>
      request<{ ok: boolean; status: string }>(`/campaigns/${id}/resume`, {
        method: 'POST',
      }),
  },
};
