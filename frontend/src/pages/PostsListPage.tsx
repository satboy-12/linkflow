import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Edit2, Trash2, Send } from 'lucide-react';
import { api, Post } from '../lib/api';
import { StatusBadge } from '../components/StatusBadge';

export function PostsListPage({
  status,
  title,
  subtitle,
}: {
  status: 'draft' | 'published';
  title: string;
  subtitle: string;
}) {
  const [posts, setPosts] = useState<Post[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = () => {
    setLoading(true);
    api.posts
      .list({ status })
      .then((res) => setPosts(res.posts))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, [status]);

  const handleDelete = async (id: string) => {
    await api.posts.delete(id);
    load();
  };

  const handlePublish = async (id: string) => {
    setError('');
    try {
      await api.posts.publishNow(id);
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Publish failed');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">{title}</h1>
          <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>
        </div>
        <Link
          to="/compose"
          className="px-3.5 py-2 bg-[#0A66C2] text-white text-xs font-medium rounded-md hover:bg-[#004182]"
        >
          Create Post
        </Link>
      </div>

      {error && (
        <div className="p-3 rounded-md bg-red-50 border border-red-200 text-xs text-red-700">
          {error}
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-md divide-y divide-slate-200">
        {loading ? (
          <p className="p-6 text-xs text-slate-500">Loading...</p>
        ) : posts.length === 0 ? (
          <p className="p-6 text-xs text-slate-500">No {status} posts yet.</p>
        ) : (
          posts.map((post) => (
            <div
              key={post.id}
              className="p-4 flex items-start justify-between gap-4"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 mb-1">
                  <StatusBadge status={post.status} />
                  <span className="text-xs text-slate-500">
                    {post.destination_name || 'No destination'} •{' '}
                    {new Date(post.published_at || post.updated_at).toLocaleString()}
                  </span>
                  {post.linkedin_post_id && (
                    <span className="text-[11px] font-mono text-slate-500">
                      ID: {post.linkedin_post_id}
                    </span>
                  )}
                </div>
                <p className="text-sm text-slate-900 whitespace-pre-wrap line-clamp-3">
                  {post.content || '(Media post)'}
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {status === 'draft' && (
                  <>
                    <Link
                      to={`/compose?edit=${post.id}`}
                      className="p-1.5 text-slate-500 hover:text-slate-900 rounded hover:bg-slate-100"
                      title="Edit"
                    >
                      <Edit2 className="h-4 w-4" />
                    </Link>
                    <button
                      onClick={() => handlePublish(post.id)}
                      className="p-1.5 text-slate-500 hover:text-[#0A66C2] rounded hover:bg-slate-100"
                      title="Publish Now"
                    >
                      <Send className="h-4 w-4" />
                    </button>
                  </>
                )}
                <button
                  onClick={() => handleDelete(post.id)}
                  className="p-1.5 text-slate-500 hover:text-red-600 rounded hover:bg-slate-100"
                  title="Delete"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
