import { useEffect, useState } from 'react';
import { Play, Power, CheckCircle2, AlertTriangle } from 'lucide-react';
import { api } from '../lib/api';

export function AutomationCenterPage() {
  const [workflows, setWorkflows] = useState<
    Array<{
      id: string;
      workflow_key: string;
      name: string;
      description: string;
      trigger_type: string;
      enabled: number;
      last_executed_at: string | null;
      last_status: string | null;
    }>
  >([]);
  const [executions, setExecutions] = useState<
    Array<{
      id: string;
      workflow_name: string;
      status: string;
      trigger_source: string;
      error_message: string | null;
      started_at: string;
    }>
  >([]);
  const [n8n, setN8n] = useState<{ reachable: boolean; url: string }>({
    reachable: false,
    url: 'http://localhost:5678',
  });

  const load = () => {
    api.workflows.list().then((res) => {
      setWorkflows(res.workflows);
      setExecutions(res.executions);
      setN8n(res.n8n);
    });
  };

  useEffect(() => {
    load();
  }, []);

  const handleToggle = async (id: string) => {
    await api.workflows.toggle(id);
    load();
  };

  const handleTrigger = async (id: string) => {
    await api.workflows.trigger(id);
    load();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">
            n8n Automation Center
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Orchestrate, trigger, and monitor your 7 modular n8n workflows.
          </p>
        </div>
        <div
          className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-md text-xs font-medium border ${
            n8n.reachable
              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
              : 'bg-amber-50 text-amber-800 border-amber-200'
          }`}
        >
          {n8n.reachable ? (
            <CheckCircle2 className="h-3.5 w-3.5" />
          ) : (
            <AlertTriangle className="h-3.5 w-3.5" />
          )}
          <span>
            n8n Engine: {n8n.reachable ? `Connected (${n8n.url})` : `Offline (${n8n.url})`}
          </span>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-md divide-y divide-slate-200">
        {workflows.map((wf) => (
          <div
            key={wf.id}
            className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold text-slate-900">{wf.name}</h2>
                <span className="px-2 py-0.5 text-[10px] font-medium uppercase bg-slate-100 text-slate-600 rounded">
                  {wf.trigger_type}
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">{wf.description}</p>
              {wf.last_executed_at && (
                <p className="text-[11px] text-slate-400 mt-1">
                  Last run: {new Date(wf.last_executed_at).toLocaleString()} ({wf.last_status})
                </p>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                onClick={() => handleToggle(wf.id)}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded border ${
                  wf.enabled
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-slate-50 text-slate-500 border-slate-200'
                }`}
              >
                <Power className="h-3.5 w-3.5" />
                {wf.enabled ? 'Enabled' : 'Disabled'}
              </button>
              <button
                onClick={() => handleTrigger(wf.id)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-[#0A66C2] hover:bg-[#004182] text-white rounded"
              >
                <Play className="h-3.5 w-3.5" />
                Run Now
              </button>
            </div>
          </div>
        ))}
      </div>

      <div className="bg-white border border-slate-200 rounded-md">
        <div className="px-4 py-3 border-b border-slate-200">
          <h2 className="text-sm font-semibold text-slate-900">
            Recent Workflow Executions
          </h2>
        </div>
        <div className="divide-y divide-slate-100">
          {executions.length === 0 ? (
            <p className="p-4 text-xs text-slate-500">No workflow executions recorded yet.</p>
          ) : (
            executions.map((ex) => (
              <div key={ex.id} className="p-3.5 flex items-center justify-between text-xs">
                <div>
                  <span className="font-medium text-slate-900">{ex.workflow_name}</span>
                  {ex.error_message && (
                    <span className="text-red-600 ml-2">— {ex.error_message}</span>
                  )}
                </div>
                <span className="text-slate-500">
                  {ex.status} • {new Date(ex.started_at).toLocaleString()}
                </span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
