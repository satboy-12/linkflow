import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Edit2, Trash2, RotateCcw, XCircle, Calendar as CalIcon, List } from 'lucide-react';
import { api, Post } from '../lib/api';
import { StatusBadge } from '../components/StatusBadge';

export function ScheduledPostsPage() {
  const [posts, setPosts] = useState<Post[]>([]);
  const [statusFilter, setStatusFilter] = useState('scheduled');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [rescheduleId, setRescheduleId] = useState<string | null>(null);
  const [newDateTime, setNewDateTime] = useState('');

  const load = () => {
    setLoading(true);
    const params: Record<string, string> = {};
    if (statusFilter !== 'all') params.status = statusFilter;
    if (search.trim()) params.search = search.trim();
    api.posts
      .list(params)
      .then((res) => setPosts(res.posts))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, [statusFilter]);

  const handleCancel = async (id: string) => {
    await api.posts.cancel(id);
    load();
  };

  const handleRetry = async (id: string) => {
    await api.posts.retry(id);
    load();
  };

  const handleDelete = async (id: string) => {
    await api.posts.delete(id);
    load();
  };

  const handleReschedule = async (id: string) => {
    if (!newDateTime) return;
    await api.posts.reschedule(id, new Date(newDateTime).toISOString());
    setRescheduleId(null);
    setNewDateTime('');
    load();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Scheduled Posts</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Manage upcoming, failed, and cancelled LinkedIn posts.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            to="/calendar"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-300 bg-white hover:bg-slate-50 rounded-md"
          >
            <CalIcon className="h-3.5 w-3.5" />
            Calendar View
          </Link>
          <Link
            to="/compose"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#0A66C2] text-white rounded-md hover:bg-[#004182]"
          >
            <List className="h-3.5 w-3.5" />
            New Post
          </Link>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3 bg-white border border-slate-200 rounded-md p-3">
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
        >
          <option value="scheduled">Scheduled</option>
          <option value="failed">Failed</option>
          <option value="cancelled">Cancelled</option>
          <option value="all">All Statuses</option>
        </select>

        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && load()}
          placeholder="Search post content..."
          className="flex-1 min-w-[200px] px-3 py-1.5 text-xs border border-slate-300 rounded-md"
        />
        <button
          onClick={load}
          className="px-3 py-1.5 text-xs font-medium bg-slate-100 hover:bg-slate-200 rounded-md"
        >
          Filter
        </button>
      </div>

      {/* Table */}
      <div className="bg-white border border-slate-200 rounded-md overflow-hidden">
        {loading ? (
          <p className="p-6 text-xs text-slate-500">Loading posts...</p>
        ) : posts.length === 0 ? (
          <p className="p-6 text-xs text-slate-500">No posts match this filter.</p>
        ) : (
          <div className="divide-y divide-slate-200">
            {posts.map((post) => (
              <div
                key={post.id}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 mb-1">
                    <StatusBadge status={post.status} />
                    <span className="text-xs font-medium text-slate-700">
                      {post.destination_name || 'Unassigned Destination'}
                    </span>
                    {post.scheduled_at && (
                      <span className="text-xs text-slate-500">
                        • {new Date(post.scheduled_at).toLocaleString()}
                      </span>
                    )}
                  </div>
                  <p className="text-sm text-slate-900 line-clamp-2">
                    {post.content || '(Media post)'}
                  </p>
                  {post.error_message && (
                    <p className="text-xs text-red-600 mt-1">{post.error_message}</p>
                  )}
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {rescheduleId === post.id ? (
                    <div className="flex items-center gap-1.5">
                      <input
                        type="datetime-local"
                        value={newDateTime}
                        onChange={(e) => setNewDateTime(e.target.value)}
                        className="px-2 py-1 text-xs border border-slate-300 rounded"
                      />
                      <button
                        onClick={() => handleReschedule(post.id)}
                        className="px-2 py-1 text-xs bg-[#0A66C2] text-white rounded"
                      >
                        Save
                      </button>
                      <button
                        onClick={() => setRescheduleId(null)}
                        className="px-2 py-1 text-xs border border-slate-300 rounded"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <>
                      <Link
                        to={`/compose?edit=${post.id}`}
                        className="p-1.5 text-slate-500 hover:text-slate-900 rounded hover:bg-slate-100"
                        title="Edit"
                      >
                        <Edit2 className="h-4 w-4" />
                      </Link>
                      <button
                        onClick={() => setRescheduleId(post.id)}
                        className="px-2 py-1 text-xs font-medium border border-slate-300 rounded hover:bg-slate-50"
                      >
                        Reschedule
                      </button>
                      {post.status === 'scheduled' && (
                        <button
                          onClick={() => handleCancel(post.id)}
                          className="p-1.5 text-slate-500 hover:text-amber-600 rounded hover:bg-slate-100"
                          title="Cancel Schedule"
                        >
                          <XCircle className="h-4 w-4" />
                        </button>
                      )}
                      {post.status === 'failed' && (
                        <button
                          onClick={() => handleRetry(post.id)}
                          className="p-1.5 text-slate-500 hover:text-[#0A66C2] rounded hover:bg-slate-100"
                          title="Retry Publish"
                        >
                          <RotateCcw className="h-4 w-4" />
                        </button>
                      )}
                      <button
                        onClick={() => handleDelete(post.id)}
                        className="p-1.5 text-slate-500 hover:text-red-600 rounded hover:bg-slate-100"
                        title="Delete"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
