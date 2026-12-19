import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Image as ImageIcon,
  Video,
  FileText,
  Hash,
  Send,
  Clock,
  Save,
  Trash2,
} from 'lucide-react';
import {
  api,
  LinkedInAccount,
  LinkedInOrganization,
  PostMedia,
  PostTemplate,
  HashtagCollection,
} from '../lib/api';

export function ComposerPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const editId = searchParams.get('edit');
  const prefillDate = searchParams.get('date');

  const [content, setContent] = useState('');
  const [hashtags, setHashtags] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState('');
  const [media, setMedia] = useState<PostMedia[]>([]);
  const [accounts, setAccounts] = useState<LinkedInAccount[]>([]);
  const [orgs, setOrgs] = useState<LinkedInOrganization[]>([]);
  const [selectedDest, setSelectedDest] = useState('');
  const [scheduledDate, setScheduledDate] = useState(prefillDate || '');
  const [scheduledTime, setScheduledTime] = useState('09:00');
  const [timezone, setTimezone] = useState(
    Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  );
  const [templates, setTemplates] = useState<PostTemplate[]>([]);
  const [collections, setCollections] = useState<HashtagCollection[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    Promise.all([
      api.linkedin.status(),
      api.library.templates(),
      api.library.hashtags(),
    ]).then(([li, tpl, col]) => {
      setAccounts(li.accounts);
      setOrgs(li.organizations);
      setTemplates(tpl.templates);
      setCollections(col.collections);
      if (li.accounts.length > 0 && !selectedDest) {
        setSelectedDest(`person:${li.accounts[0].id}`);
      }
    });
  }, []);

  useEffect(() => {
    if (!editId) return;
    api.posts.list().then((res) => {
      const found = res.posts.find((p) => p.id === editId);
      if (!found) return;
      setContent(found.content);
      setHashtags(found.hashtags || []);
      setMedia(found.media || []);
      if (found.scheduled_at) {
        const d = new Date(found.scheduled_at);
        setScheduledDate(d.toISOString().slice(0, 10));
        setScheduledTime(d.toISOString().slice(11, 16));
      }
      if (found.linkedin_account_id) {
        setSelectedDest(
          found.destination_type === 'organization' && found.destination_urn
            ? `org:${found.linkedin_account_id}:${found.destination_urn}`
            : `person:${found.linkedin_account_id}`
        );
      }
    });
  }, [editId]);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    try {
      const res = await api.media.upload(file);
      setMedia((prev) => [...prev, res.media]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed');
    }
    e.target.value = '';
  };

  const addHashtag = () => {
    const clean = tagInput.trim().replace(/^#/, '');
    if (!clean) return;
    const formatted = `#${clean}`;
    if (!hashtags.includes(formatted)) {
      setHashtags([...hashtags, formatted]);
    }
    setTagInput('');
  };

  const parseDestination = () => {
    if (!selectedDest) return {};
    if (selectedDest.startsWith('person:')) {
      const accId = selectedDest.slice(7);
      const acc = accounts.find((a) => a.id === accId);
      return {
        linkedinAccountId: accId,
        destinationType: 'person',
        destinationUrn: acc ? `urn:li:person:${acc.linkedin_sub}` : null,
        destinationName: acc?.display_name || 'Personal Profile',
      };
    }
    if (selectedDest.startsWith('org:')) {
      const [, accId, ...urnParts] = selectedDest.split(':');
      const urn = urnParts.join(':');
      const org = orgs.find((o) => o.organization_urn === urn);
      return {
        linkedinAccountId: accId,
        destinationType: 'organization',
        destinationUrn: urn,
        destinationName: org?.name || 'Organization Page',
      };
    }
    return {};
  };

  const submitPost = async (action: 'draft' | 'schedule' | 'publish') => {
    setError('');
    setSuccess('');
    setSaving(true);
    try {
      let scheduledAt: string | null = null;
      if (action === 'schedule') {
        if (!scheduledDate) {
          throw new Error('Please select a publishing date.');
        }
        scheduledAt = new Date(`${scheduledDate}T${scheduledTime || '09:00'}:00`).toISOString();
      }

      const payload = {
        content,
        hashtags,
        ...parseDestination(),
        status: action === 'schedule' ? 'scheduled' : 'draft',
        scheduledAt,
        timezone,
        mediaIds: media.map((m) => m.id),
      };

      const saved = editId
        ? await api.posts.update(editId, payload)
        : await api.posts.create(payload);

      if (action === 'publish') {
        await api.posts.publishNow(saved.post.id);
        setSuccess('Post published to LinkedIn!');
        setTimeout(() => navigate('/published'), 800);
      } else if (action === 'schedule') {
        setSuccess('Post scheduled!');
        setTimeout(() => navigate('/scheduled'), 800);
      } else {
        setSuccess('Draft saved!');
        setTimeout(() => navigate('/drafts'), 800);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save post');
    } finally {
      setSaving(false);
    }
  };

  const fullPreviewText = [content.trim(), hashtags.join(' ')].filter(Boolean).join('\n\n');
  const charCount = fullPreviewText.length;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">
          {editId ? 'Edit Post' : 'Create Post'}
        </h1>
        <p className="text-xs text-slate-500 mt-0.5">
          Compose, attach media, preview, and schedule or publish to LinkedIn.
        </p>
      </div>

      {error && (
        <div className="p-3 rounded-md bg-red-50 border border-red-200 text-xs text-red-700">
          {error}
        </div>
      )}
      {success && (
        <div className="p-3 rounded-md bg-emerald-50 border border-emerald-200 text-xs text-emerald-700">
          {success}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Editor Column */}
        <div className="lg:col-span-7 space-y-4 bg-white border border-slate-200 rounded-md p-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Publishing Destination
              </label>
              <select
                value={selectedDest}
                onChange={(e) => setSelectedDest(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
              >
                <option value="">Select LinkedIn destination...</option>
                {accounts.map((acc) => (
                  <option key={acc.id} value={`person:${acc.id}`}>
                    {acc.display_name} (Personal Profile)
                  </option>
                ))}
                {orgs.map((org) => (
                  <option
                    key={org.id}
                    value={`org:${org.linkedin_account_id}:${org.organization_urn}`}
                  >
                    {org.name} (Organization Page)
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Load Template
              </label>
              <select
                onChange={(e) => {
                  const tpl = templates.find((t) => t.id === e.target.value);
                  if (tpl) {
                    setContent(tpl.content);
                    setHashtags(tpl.hashtags || []);
                  }
                }}
                defaultValue=""
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
              >
                <option value="">Choose a saved template...</option>
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title} ({t.category})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-medium text-slate-700">
                Post Content
              </label>
              <span
                className={`text-xs font-medium ${
                  charCount > 3000 ? 'text-red-600' : 'text-slate-500'
                }`}
              >
                {charCount} / 3,000
              </span>
            </div>
            <textarea
              rows={8}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Write your LinkedIn post..."
              className="w-full p-3 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0A66C2]/20 focus:border-[#0A66C2]"
            />
          </div>

          {/* Hashtags */}
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Hashtags
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={tagInput}
                onChange={(e) => setTagInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addHashtag();
                  }
                }}
                placeholder="Add hashtag (e.g. SaaS)"
                className="flex-1 px-3 py-1.5 text-sm border border-slate-300 rounded-md"
              />
              <button
                type="button"
                onClick={addHashtag}
                className="px-3 py-1.5 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-md"
              >
                Add
              </button>
              {collections.length > 0 && (
                <select
                  onChange={(e) => {
                    const col = collections.find((c) => c.id === e.target.value);
                    if (col) {
                      setHashtags((prev) =>
                        Array.from(new Set([...prev, ...col.hashtags]))
                      );
                    }
                  }}
                  defaultValue=""
                  className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                >
                  <option value="">+ Collection</option>
                  {collections.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              )}
            </div>
            {hashtags.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mt-2">
                {hashtags.map((tag) => (
                  <span
                    key={tag}
                    className="inline-flex items-center gap-1 px-2 py-0.5 bg-blue-50 text-[#0A66C2] text-xs rounded border border-blue-200"
                  >
                    <Hash className="h-3 w-3" />
                    {tag.replace(/^#/, '')}
                    <button
                      type="button"
                      onClick={() =>
                        setHashtags(hashtags.filter((t) => t !== tag))
                      }
                      className="ml-0.5 hover:text-red-600"
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Media Upload */}
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Attachments (Image, Video, or PDF Document)
            </label>
            <div className="flex flex-wrap gap-2">
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-300 rounded-md cursor-pointer hover:bg-slate-50">
                <ImageIcon className="h-3.5 w-3.5 text-slate-600" />
                <span>Image</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/gif,image/webp"
                  onChange={handleFileUpload}
                  className="hidden"
                />
              </label>
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-300 rounded-md cursor-pointer hover:bg-slate-50">
                <Video className="h-3.5 w-3.5 text-slate-600" />
                <span>Video</span>
                <input
                  type="file"
                  accept="video/mp4,video/quicktime"
                  onChange={handleFileUpload}
                  className="hidden"
                />
              </label>
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-300 rounded-md cursor-pointer hover:bg-slate-50">
                <FileText className="h-3.5 w-3.5 text-slate-600" />
                <span>PDF Document</span>
                <input
                  type="file"
                  accept="application/pdf"
                  onChange={handleFileUpload}
                  className="hidden"
                />
              </label>
            </div>
            {media.length > 0 && (
              <div className="mt-2.5 space-y-1.5">
                {media.map((m) => (
                  <div
                    key={m.id}
                    className="flex items-center justify-between px-3 py-1.5 bg-slate-50 border border-slate-200 rounded text-xs"
                  >
                    <span className="truncate">
                      {m.original_name} ({m.media_type})
                    </span>
                    <button
                      type="button"
                      onClick={() => setMedia(media.filter((x) => x.id !== m.id))}
                      className="text-slate-400 hover:text-red-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Schedule Controls */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-200">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Schedule Date
              </label>
              <input
                type="date"
                value={scheduledDate}
                onChange={(e) => setScheduledDate(e.target.value)}
                className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Time
              </label>
              <input
                type="time"
                value={scheduledTime}
                onChange={(e) => setScheduledTime(e.target.value)}
                className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Timezone
              </label>
              <input
                type="text"
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded-md"
              />
            </div>
          </div>

          {/* Actions */}
          <div className="flex flex-wrap items-center gap-2.5 pt-2">
            <button
              type="button"
              disabled={saving}
              onClick={() => submitPost('draft')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 rounded-md"
            >
              <Save className="h-3.5 w-3.5" />
              Save Draft
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => submitPost('schedule')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-slate-900 hover:bg-slate-800 text-white rounded-md"
            >
              <Clock className="h-3.5 w-3.5" />
              Schedule Post
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => submitPost('publish')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#0A66C2] hover:bg-[#004182] text-white rounded-md ml-auto"
            >
              <Send className="h-3.5 w-3.5" />
              Publish Now
            </button>
          </div>
        </div>

        {/* Live LinkedIn Preview */}
        <div className="lg:col-span-5">
          <div className="bg-white border border-slate-200 rounded-md p-5 sticky top-5">
            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-3">
              LinkedIn Post Preview
            </p>
            <div className="border border-slate-200 rounded-md p-4 bg-white">
              <div className="flex items-center gap-2.5 mb-3">
                <div className="h-10 w-10 rounded-full bg-slate-200 flex items-center justify-center text-slate-600 font-semibold text-sm">
                  {(parseDestination().destinationName || 'LI').slice(0, 2).toUpperCase()}
                </div>
                <div>
                  <p className="text-sm font-semibold text-slate-900">
                    {parseDestination().destinationName || 'Your LinkedIn Profile'}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {scheduledDate ? `Scheduled • ${scheduledDate} ${scheduledTime}` : 'Just now • Public'}
                  </p>
                </div>
              </div>
              <div className="text-sm text-slate-800 whitespace-pre-wrap break-words min-h-[80px]">
                {fullPreviewText || (
                  <span className="text-slate-400">
                    Your post preview will appear here...
                  </span>
                )}
              </div>
              {media.length > 0 && (
                <div className="mt-3 rounded border border-slate-200 overflow-hidden bg-slate-50">
                  {media[0].media_type === 'image' ? (
                    <img
                      src={media[0].public_url}
                      alt={media[0].original_name}
                      className="w-full max-h-64 object-cover"
                    />
                  ) : (
                    <div className="p-4 text-xs text-slate-600">
                      Attached {media[0].media_type}: {media[0].original_name}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
