import { useEffect, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { AlertCircle } from 'lucide-react';
import { api } from '../lib/api';

export function AnalyticsPage() {
  const [data, setData] = useState<{
    available: boolean;
    reason?: string;
    organizations: Array<{
      organizationId: string;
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
  } | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.analytics
      .linkedin()
      .then(setData)
      .finally(() => setLoading(false));
  }, []);

  const chartData =
    data?.organizations
      .filter((o) => o.available && o.stats)
      .map((o) => ({
        name: o.name,
        Impressions: o.stats!.impressions,
        Reactions: o.stats!.reactions,
        Comments: o.stats!.comments,
        Reposts: o.stats!.reposts,
      })) || [];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">Analytics</h1>
        <p className="text-xs text-slate-500 mt-0.5">
          Real-time metrics returned by authorized LinkedIn APIs.
        </p>
      </div>

      {loading ? (
        <div className="bg-white border border-slate-200 rounded-md p-6 text-xs text-slate-500">
          Querying LinkedIn Analytics API...
        </div>
      ) : !data?.available ? (
        <div className="bg-white border border-slate-200 rounded-md p-6 flex items-start gap-3">
          <AlertCircle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              LinkedIn Analytics API Unavailable
            </h2>
            <p className="text-xs text-slate-600 mt-1 max-w-2xl">
              {data?.reason ||
                'LinkedIn share statistics require an authorized Organization Page with Community Management API (r_organization_social) permissions. LINKFLOW never simulates or fabricates analytics.'}
            </p>
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {data.organizations.map((org) =>
              org.stats ? (
                <div
                  key={org.organizationId}
                  className="bg-white border border-slate-200 rounded-md p-4"
                >
                  <p className="text-xs font-semibold text-slate-900 truncate">
                    {org.name}
                  </p>
                  <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                    <div>
                      <span className="text-slate-500">Impressions</span>
                      <p className="font-semibold text-slate-900">
                        {org.stats.impressions.toLocaleString()}
                      </p>
                    </div>
                    <div>
                      <span className="text-slate-500">Engagement</span>
                      <p className="font-semibold text-slate-900">
                        {org.stats.engagementRate}%
                      </p>
                    </div>
                    <div>
                      <span className="text-slate-500">Reactions</span>
                      <p className="font-semibold text-slate-900">
                        {org.stats.reactions.toLocaleString()}
                      </p>
                    </div>
                    <div>
                      <span className="text-slate-500">Comments</span>
                      <p className="font-semibold text-slate-900">
                        {org.stats.comments.toLocaleString()}
                      </p>
                    </div>
                  </div>
                </div>
              ) : null
            )}
          </div>

          {chartData.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-md p-5">
              <h2 className="text-sm font-semibold text-slate-900 mb-4">
                Organization Share Performance
              </h2>
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                    <YAxis tick={{ fontSize: 12 }} />
                    <Tooltip />
                    <Bar dataKey="Impressions" fill="#0A66C2" radius={[3, 3, 0, 0]} />
                    <Bar dataKey="Reactions" fill="#059669" radius={[3, 3, 0, 0]} />
                    <Bar dataKey="Comments" fill="#0F172A" radius={[3, 3, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
