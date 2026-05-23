'use client';
import { useEffect, useState } from 'react';
import Pill from '@/components/Pill';
import { aico } from '@/lib/api';

const LAYER_TONE = { executive: 'info', delivery: 'ok', ops: 'warn' };

export default function AgentsPage() {
  const [agents, setAgents] = useState([]);
  const [err, setErr] = useState('');

  useEffect(() => {
    let alive = true;
    async function load() {
      try {
        const { agents } = await aico.agents();
        if (alive) setAgents(agents);
      } catch (e) { if (alive) setErr(e.message); }
    }
    load();
    const iv = setInterval(load, 5000);
    return () => { alive = false; clearInterval(iv); };
  }, []);

  if (err) return <div className="card"><div className="card-body text-rose-400">{err}</div></div>;
  if (agents.length === 0) return <div className="flex items-center gap-3 text-slate-400"><div className="spinner" /> Loading…</div>;

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold">Agents</h1>
        <p className="text-sm text-slate-400 mt-1">The 11 enterprise agents. Activity reflects last writes to each agent&apos;s reserved namespace.</p>
      </header>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {agents.map(a => (
          <div key={a.id} className="card">
            <div className="card-header">
              <div className="flex items-center gap-2">
                <span className={`pill pill-${LAYER_TONE[a.layer] || 'idle'}`}>{a.layer}</span>
                <span className="font-bold text-sm">{a.name}</span>
              </div>
              <Pill kind={a.health === 'active' ? 'ok' : a.health === 'recent' ? 'warn' : 'idle'}>
                {a.health}
              </Pill>
            </div>
            <div className="card-body">
              <p className="text-sm text-slate-300 mb-3 min-h-[40px]">{a.role}</p>

              <dl className="grid grid-cols-2 gap-2 text-xs">
                <div><dt className="text-slate-500 uppercase">Namespace</dt><dd className="font-mono text-indigo-300 mt-0.5">{a.namespace}</dd></div>
                <div><dt className="text-slate-500 uppercase">Records</dt><dd className="font-mono text-slate-200 tabular-nums mt-0.5">{a.record_count}</dd></div>
                <div className="col-span-2">
                  <dt className="text-slate-500 uppercase">Last write</dt>
                  <dd className="font-mono text-slate-200 mt-0.5">
                    {a.last_update ? new Date(a.last_update).toISOString().replace('T', ' ').slice(0, 19) + ' UTC' : '—'}
                  </dd>
                </div>
              </dl>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
