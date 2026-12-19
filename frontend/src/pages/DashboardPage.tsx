import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  PenSquare,
  CheckCircle2,
  Clock,
  FileText,
  AlertTriangle,
  ArrowRight,
} from 'lucide-react';
import { api, Post } from '../lib/api';
import { StatusBadge } from '../components/StatusBadge';

export function DashboardPage() {
  const [counts, setCounts] = useState<Record<string, number>>({
    published: 0,
    scheduled: 0,
    draft: 0,
    failed: 0,
  });
  const [upcoming, setUpcoming] = useState<Post[]>([]);
  const [recentActivity, setRecentActivity] = useState<
    Array<{
      id: string;
      post_id: string;
      action: string;
      status: string;
      linkedin_post_id: string | null;
      error_message: string | null;
      created_at: string;
      content: string;
      destination_name: string | null;
    }>
  >([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.analytics
      .dashboard()
      .then((data) => {
        setCounts(data.counts);
        setUpcoming(data.upcoming);
        setRecentActivity(data.recentActivity);
      })
      .finally(() => setLoading(false));
  }, []);

  const stats = [
    {
      label: 'Published Posts',
      value: counts.published ?? 0,
      icon: CheckCircle2,
      color: 'text-emerald-600',
    },
    {
      label: 'Scheduled Posts',
      value: counts.scheduled ?? 0,
      icon: Clock,
      color: 'text-[#0A66C2]',
    },
    {
      label: 'Drafts',
      value: counts.draft ?? 0,
      icon: FileText,
      color: 'text-slate-600',
    },
    {
      label: 'Failed Attempts',
      value: counts.failed ?? 0,
      icon: AlertTriangle,
      color: 'text-red-600',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Dashboard</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Overview of your LinkedIn publishing pipeline and recent activity.
          </p>
        </div>
        <Link
          to="/compose"
          className="inline-flex items-center gap-2 px-3.5 py-2 bg-[#0A66C2] hover:bg-[#004182] text-white text-sm font-medium rounded-md transition-colors self-start"
        >
          <PenSquare className="h-4 w-4" />
          <span>Create Post</span>
        </Link>
      </div>

      {/* KPI Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        {stats.map((s) => {
          const Icon = s.icon;
          return (
            <div
              key={s.label}
              className="bg-white border border-slate-200 rounded-md p-4"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-500">
                  {s.label}
                </span>
                <Icon className={`h-4 w-4 ${s.color}`} />
              </div>
              <p className="text-2xl font-semibold text-slate-900 mt-2">
                {loading ? '—' : s.value}
              </p>
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Upcoming Scheduled */}
        <div className="bg-white border border-slate-200 rounded-md">
          <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200">
            <h2 className="text-sm font-semibold text-slate-900">
              Upcoming Scheduled Posts
            </h2>
            <Link
              to="/scheduled"
              className="text-xs font-medium text-[#0A66C2] hover:underline inline-flex items-center gap-1"
            >
              View all <ArrowRight className="h-3 w-3" />
            </Link>
          </div>
          <div className="divide-y divide-slate-100">
            {upcoming.length === 0 ? (
              <p className="p-4 text-xs text-slate-500">
                No upcoming scheduled posts.
              </p>
            ) : (
              upcoming.map((post) => (
                <div key={post.id} className="p-3.5 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm text-slate-900 truncate">
                      {post.content || '(Media post)'}
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {post.destination_name || 'LinkedIn'} •{' '}
                      {post.scheduled_at
                        ? new Date(post.scheduled_at).toLocaleString()
                        : ''}
                    </p>
                  </div>
                  <StatusBadge status={post.status} />
                </div>
              ))
            )}
          </div>
        </div>

        {/* Recent Publishing Activity */}
        <div className="bg-white border border-slate-200 rounded-md">
          <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200">
            <h2 className="text-sm font-semibold text-slate-900">
              Recent Publishing Activity
            </h2>
            <Link
              to="/published"
              className="text-xs font-medium text-[#0A66C2] hover:underline inline-flex items-center gap-1"
            >
              History <ArrowRight className="h-3 w-3" />
            </Link>
          </div>
          <div className="divide-y divide-slate-100">
            {recentActivity.length === 0 ? (
              <p className="p-4 text-xs text-slate-500">
                No publishing activity recorded yet.
              </p>
            ) : (
              recentActivity.map((act) => (
                <div key={act.id} className="p-3.5 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm text-slate-900 truncate">
                      {act.content || '(Media post)'}
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {new Date(act.created_at).toLocaleString()}
                      {act.error_message ? ` — ${act.error_message}` : ''}
                    </p>
                  </div>
                  <StatusBadge
                    status={act.status === 'success' ? 'published' : 'failed'}
                  />
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
