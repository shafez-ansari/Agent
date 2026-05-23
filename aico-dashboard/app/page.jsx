'use client';
import { useEffect, useState } from 'react';
import Stat from '@/components/Stat';
import Pill from '@/components/Pill';
import { aico, streamLogs } from '@/lib/api';

export default function Dashboard() {
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const [events, setEvents] = useState([]);

  useEffect(() => {
    let alive = true;
    async function load() {
      try {
        const s = await aico.summary();
        if (alive) setData(s);
      } catch (e) { if (alive) setErr(e.message); }
    }
    load();
    const iv = setInterval(load, 5000);
    return () => { alive = false; clearInterval(iv); };
  }, []);

  useEffect(() => {
    const stop = streamLogs(
      (ev) => setEvents(prev => [ev, ...prev].slice(0, 30)),
      (e) => console.error('SSE error', e)
    );
    return stop;
  }, []);

  if (err) return <div className="card"><div className="card-body text-rose-400">{err}</div></div>;
  if (!data) return <div className="flex items-center gap-3 text-slate-400"><div className="spinner" /> Loading…</div>;

  const t = data.totals;

  return (
    <div className="space-y-6">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">AICO Dashboard</h1>
          <p className="text-sm text-slate-400 mt-1">Live overview of agents, tasks, and deployments.</p>
        </div>
        <Pill kind="ok">Live</Pill>
      </header>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <Stat label="Agents"          value={t.total_agents}      hint={`across ${data.agents_summary.filter(a => a.record_count > 0).length} active`} tone="info" />
        <Stat label="Active Tasks"    value={t.total_tasks}       hint={`pending approvals: ${t.pending_approvals}`} tone={t.pending_approvals ? 'warn' : 'info'} />
        <Stat label="Deployments"     value={t.total_deploys}     hint="running history" tone="info" />
        <Stat label="Memory records"  value={t.total_records}     hint={`${Math.round((t.total_bytes||0)/1024)} KB · ${t.total_namespaces} namespaces`} tone="info" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Agent activity */}
        <div className="card">
          <div className="card-header">Agent activity</div>
          <div className="divide-y divide-white/5">
            <div className="t-head t-row" style={{gridTemplateColumns: '120px 1fr 90px 90px'}}>
              <div>Layer</div><div>Agent</div><div className="text-right">Records</div><div className="text-right">Health</div>
            </div>
            {data.agents_summary.map(a => (
              <div key={a.id} className="t-row" style={{gridTemplateColumns: '120px 1fr 90px 90px'}}>
                <div><span className="pill pill-info">{a.layer}</span></div>
                <div>
                  <div className="font-semibold text-sm">{a.name}</div>
                  <div className="text-xs text-slate-500">{a.namespace}</div>
                </div>
                <div className="text-right text-sm tabular-nums">{a.record_count}</div>
                <div className="text-right">
                  <Pill kind={a.record_count > 0 ? 'ok' : 'idle'}>{a.record_count > 0 ? 'active' : 'idle'}</Pill>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Live event stream */}
        <div className="card">
          <div className="card-header">
            Live event stream
            <Pill kind="ok">SSE</Pill>
          </div>
          <div className="card-body p-0">
            {events.length === 0 ? (
              <div className="px-5 py-8 text-center text-sm text-slate-500">Waiting for events…</div>
            ) : (
              <ul className="divide-y divide-white/5">
                {events.map((ev, i) => (
                  <li key={i} className="px-4 py-2 text-xs font-mono flex items-center gap-3 hover:bg-white/5">
                    <span className="text-slate-500 shrink-0 w-16">{ev.kind}</span>
                    {ev.namespace
                      ? <span className="truncate">
                          <span className="text-indigo-300">{ev.namespace}</span>
                          <span className="text-slate-500">:</span>
                          <span className="text-slate-200">{ev.key}</span>
                        </span>
                      : <span className="text-slate-500">{new Date(ev.t || Date.now()).toISOString().slice(11, 19)}</span>}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
