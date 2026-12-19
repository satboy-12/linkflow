import { useEffect, useState } from 'react';
import { Bot } from 'lucide-react';
import { api } from '../lib/api';

export function AiAgentsPage() {
  const [agents, setAgents] = useState<
    Array<{
      id: string;
      agent_key: string;
      name: string;
      description: string;
      enabled: number;
      model: string;
    }>
  >([]);
  const [aiConfigured, setAiConfigured] = useState(false);

  const load = () => {
    api.ai.agents().then((res) => {
      setAgents(res.agents);
      setAiConfigured(res.aiConfigured);
    });
  };

  useEffect(() => {
    load();
  }, []);

  const toggleAgent = async (id: string, current: number) => {
    await api.ai.updateAgent(id, { enabled: !current });
    load();
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">AI Agents</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Configure individual specialized agents for research, writing, optimization, and analytics.
          </p>
        </div>
        <span
          className={`px-2.5 py-1 rounded text-xs font-medium border ${
            aiConfigured
              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
              : 'bg-amber-50 text-amber-800 border-amber-200'
          }`}
        >
          {aiConfigured ? 'AI Provider Connected' : 'OPENAI_API_KEY Not Set'}
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {agents.map((agent) => (
          <div
            key={agent.id}
            className="bg-white border border-slate-200 rounded-md p-4 flex flex-col justify-between space-y-4"
          >
            <div>
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2">
                  <Bot className="h-4 w-4 text-[#0A66C2]" />
                  <h2 className="text-sm font-semibold text-slate-900">{agent.name}</h2>
                </div>
              </div>
              <p className="text-xs text-slate-600">{agent.description}</p>
            </div>

            <div className="flex items-center justify-between pt-3 border-t border-slate-100">
              <span className="text-[11px] font-mono text-slate-500">{agent.model}</span>
              <button
                onClick={() => toggleAgent(agent.id, agent.enabled)}
                className={`px-2.5 py-1 text-xs font-medium rounded border ${
                  agent.enabled
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-slate-100 text-slate-500 border-slate-200'
                }`}
              >
                {agent.enabled ? 'Active' : 'Paused'}
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
