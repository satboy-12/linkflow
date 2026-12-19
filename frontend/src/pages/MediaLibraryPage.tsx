import React, { useEffect, useState } from 'react';
import { Trash2, Upload, Plus } from 'lucide-react';
import { api, PostMedia, PostTemplate, HashtagCollection } from '../lib/api';

export function MediaLibraryPage() {
  const [tab, setTab] = useState<'media' | 'templates' | 'hashtags'>('media');
  const [media, setMedia] = useState<PostMedia[]>([]);
  const [templates, setTemplates] = useState<PostTemplate[]>([]);
  const [collections, setCollections] = useState<HashtagCollection[]>([]);

  const [tplTitle, setTplTitle] = useState('');
  const [tplContent, setTplContent] = useState('');
  const [colName, setColName] = useState('');
  const [colTags, setColTags] = useState('');

  const load = () => {
    api.media.list().then((r) => setMedia(r.media));
    api.library.templates().then((r) => setTemplates(r.templates));
    api.library.hashtags().then((r) => setCollections(r.collections));
  };

  useEffect(() => {
    load();
  }, []);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    await api.media.upload(file);
    load();
    e.target.value = '';
  };

  const handleCreateTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    await api.library.createTemplate({ title: tplTitle, content: tplContent });
    setTplTitle('');
    setTplContent('');
    load();
  };

  const handleCreateCollection = async (e: React.FormEvent) => {
    e.preventDefault();
    const tags = colTags
      .split(/[\s,]+/)
      .map((t) => t.trim())
      .filter(Boolean);
    if (tags.length === 0) return;
    await api.library.createHashtagCollection({ name: colName, hashtags: tags });
    setColName('');
    setColTags('');
    load();
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Content &amp; Media Library</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Manage uploaded media, reusable post templates, and hashtag collections.
          </p>
        </div>
        {tab === 'media' && (
          <label className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#0A66C2] text-white text-xs font-medium rounded-md cursor-pointer hover:bg-[#004182]">
            <Upload className="h-3.5 w-3.5" />
            <span>Upload Media</span>
            <input type="file" onChange={handleUpload} className="hidden" />
          </label>
        )}
      </div>

      <div className="flex gap-1 border-b border-slate-200">
        {(['media', 'templates', 'hashtags'] as const).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`px-4 py-2 text-xs font-medium border-b-2 capitalize ${
              tab === t
                ? 'border-[#0A66C2] text-[#0A66C2]'
                : 'border-transparent text-slate-500 hover:text-slate-900'
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      {tab === 'media' && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
          {media.length === 0 ? (
            <p className="text-xs text-slate-500 col-span-full">No media uploaded yet.</p>
          ) : (
            media.map((m) => (
              <div
                key={m.id}
                className="bg-white border border-slate-200 rounded-md overflow-hidden flex flex-col"
              >
                <div className="h-36 bg-slate-100 flex items-center justify-center overflow-hidden">
                  {m.media_type === 'image' ? (
                    <img
                      src={m.public_url}
                      alt={m.original_name}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span className="text-xs font-medium text-slate-500 uppercase">
                      {m.media_type}
                    </span>
                  )}
                </div>
                <div className="p-2.5 flex items-center justify-between gap-2">
                  <span className="text-xs text-slate-700 truncate">
                    {m.original_name}
                  </span>
                  <button
                    onClick={async () => {
                      await api.media.delete(m.id);
                      load();
                    }}
                    className="text-slate-400 hover:text-red-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'templates' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <form
            onSubmit={handleCreateTemplate}
            className="lg:col-span-4 bg-white border border-slate-200 rounded-md p-4 space-y-3 self-start"
          >
            <h2 className="text-sm font-semibold text-slate-900">New Template</h2>
            <input
              type="text"
              required
              value={tplTitle}
              onChange={(e) => setTplTitle(e.target.value)}
              placeholder="Template title"
              className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-md"
            />
            <textarea
              required
              rows={5}
              value={tplContent}
              onChange={(e) => setTplContent(e.target.value)}
              placeholder="Template body..."
              className="w-full p-2.5 text-sm border border-slate-300 rounded-md"
            />
            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-1.5 py-2 bg-[#0A66C2] text-white text-xs font-medium rounded-md"
            >
              <Plus className="h-3.5 w-3.5" />
              Save Template
            </button>
          </form>
          <div className="lg:col-span-8 space-y-3">
            {templates.map((t) => (
              <div
                key={t.id}
                className="bg-white border border-slate-200 rounded-md p-4 flex items-start justify-between gap-3"
              >
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">{t.title}</h3>
                  <p className="text-xs text-slate-600 mt-1 whitespace-pre-wrap">
                    {t.content}
                  </p>
                </div>
                <button
                  onClick={async () => {
                    await api.library.deleteTemplate(t.id);
                    load();
                  }}
                  className="text-slate-400 hover:text-red-600"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'hashtags' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <form
            onSubmit={handleCreateCollection}
            className="lg:col-span-4 bg-white border border-slate-200 rounded-md p-4 space-y-3 self-start"
          >
            <h2 className="text-sm font-semibold text-slate-900">
              New Hashtag Collection
            </h2>
            <input
              type="text"
              required
              value={colName}
              onChange={(e) => setColName(e.target.value)}
              placeholder="Collection name (e.g. SaaS Growth)"
              className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-md"
            />
            <input
              type="text"
              required
              value={colTags}
              onChange={(e) => setColTags(e.target.value)}
              placeholder="#saas #b2b #product"
              className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-md"
            />
            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-1.5 py-2 bg-[#0A66C2] text-white text-xs font-medium rounded-md"
            >
              <Plus className="h-3.5 w-3.5" />
              Save Collection
            </button>
          </form>
          <div className="lg:col-span-8 space-y-3">
            {collections.map((c) => (
              <div
                key={c.id}
                className="bg-white border border-slate-200 rounded-md p-4 flex items-center justify-between gap-3"
              >
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">{c.name}</h3>
                  <p className="text-xs text-[#0A66C2] mt-1">
                    {c.hashtags.join(' ')}
                  </p>
                </div>
                <button
                  onClick={async () => {
                    await api.library.deleteHashtagCollection(c.id);
                    load();
                  }}
                  className="text-slate-400 hover:text-red-600"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
