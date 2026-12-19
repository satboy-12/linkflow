import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Sparkles, Wand2, Save, CheckCircle2 } from 'lucide-react';
import { api } from '../lib/api';

export function AiStudioPage() {
  const navigate = useNavigate();
  const [topic, setTopic] = useState('');
  const [postType, setPostType] = useState('Technical');
  const [tone, setTone] = useState('professional');
  const [instructions, setInstructions] = useState('');
  const [variations, setVariations] = useState<
    Array<{
      hook: string;
      content: string;
      hashtags: string[];
      cta: string;
      suggestedTime: string;
    }>
  >([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await api.ai.generate({ topic, postType, tone, instructions });
      setVariations(res.variations || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Generation failed');
    } finally {
      setLoading(false);
    }
  };

  const handleSaveDraft = async (v: {
    hook: string;
    content: string;
    hashtags: string[];
    cta: string;
  }, approve = false) => {
    const fullText = [v.hook, v.content, v.cta].filter(Boolean).join('\n\n');
    const created = await api.posts.create({
      content: fullText,
      hashtags: v.hashtags,
      status: 'draft',
    });
    if (approve) {
      await api.approvals.approve(created.post.id, 'Approved from AI Studio');
      navigate('/scheduled');
    } else {
      navigate(`/compose?edit=${created.post.id}`);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">AI Content Studio</h1>
        <p className="text-xs text-slate-500 mt-0.5">
          Generate, optimize, and approve LinkedIn post variations powered by your AI agents.
        </p>
      </div>

      {error && (
        <div className="p-3 rounded-md bg-red-50 border border-red-200 text-xs text-red-700">
          {error}
        </div>
      )}

      <form
        onSubmit={handleGenerate}
        className="bg-white border border-slate-200 rounded-md p-5 space-y-4"
      >
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="md:col-span-1">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Post Category
            </label>
            <select
              value={postType}
              onChange={(e) => setPostType(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
            >
              <option>Professional</option>
              <option>Educational</option>
              <option>Technical</option>
              <option>Cybersecurity Awareness</option>
              <option>Career Development</option>
              <option>Industry Update</option>
              <option>Storytelling</option>
              <option>Project Announcement</option>
            </select>
          </div>

          <div className="md:col-span-1">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Tone
            </label>
            <select
              value={tone}
              onChange={(e) => setTone(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
            >
              <option value="professional">Professional</option>
              <option value="analytical">Analytical</option>
              <option value="conversational">Conversational</option>
              <option value="direct">Direct &amp; Concise</option>
            </select>
          </div>

          <div className="md:col-span-1">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Topic or Keyword
            </label>
            <input
              type="text"
              required
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="e.g. Zero-Trust API Security"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Additional Instructions (optional)
          </label>
          <input
            type="text"
            value={instructions}
            onChange={(e) => setInstructions(e.target.value)}
            placeholder="Target engineering managers, include a practical takeaway..."
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
          />
        </div>

        <button
          type="submit"
          disabled={loading}
          className="inline-flex items-center gap-2 px-4 py-2 bg-[#0A66C2] hover:bg-[#004182] text-white text-xs font-medium rounded-md disabled:opacity-50"
        >
          <Sparkles className="h-3.5 w-3.5" />
          <span>{loading ? 'Generating Variations...' : 'Generate LinkedIn Posts'}</span>
        </button>
      </form>

      {variations.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {variations.map((v, idx) => (
            <div
              key={idx}
              className="bg-white border border-slate-200 rounded-md p-4 flex flex-col justify-between space-y-3"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-[#0A66C2] uppercase">
                    Variation {idx + 1}
                  </span>
                  <span className="text-[11px] text-slate-500">
                    Suggested: {v.suggestedTime}
                  </span>
                </div>
                <p className="text-sm font-semibold text-slate-900">{v.hook}</p>
                <p className="text-xs text-slate-700 whitespace-pre-wrap">{v.content}</p>
                {v.cta && <p className="text-xs font-medium text-slate-800">{v.cta}</p>}
                <p className="text-xs text-[#0A66C2]">{(v.hashtags || []).join(' ')}</p>
              </div>

              <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
                <button
                  onClick={() => handleSaveDraft(v, false)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-300 rounded hover:bg-slate-50"
                >
                  <Save className="h-3.5 w-3.5" />
                  Edit in Composer
                </button>
                <button
                  onClick={() => handleSaveDraft(v, true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-emerald-600 hover:bg-emerald-700 text-white rounded ml-auto"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Approve
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {variations.length === 0 && !loading && (
        <div className="bg-white border border-slate-200 rounded-md p-6 flex items-center gap-3 text-xs text-slate-500">
          <Wand2 className="h-4 w-4 text-slate-400" />
          <span>
            Enter a topic above to generate structured LinkedIn post variations. Requires{' '}
            <code className="font-mono">OPENAI_API_KEY</code> in your environment.
          </span>
        </div>
      )}
    </div>
  );
}
