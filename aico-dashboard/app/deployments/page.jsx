'use client';
import { useEffect, useState } from 'react';
import Pill from '@/components/Pill';
import { aico } from '@/lib/api';

export default function DeploymentsPage() {
  const [list, setList] = useState([]);
  const [sel, setSel] = useState(null);
  const [detail, setDetail] = useState(null);
  const [err, setErr] = useState('');

  useEffect(() => {
    let alive = true;
    async function load() {
      try {
        const { deployments } = await aico.deployments();
        if (alive) setList(deployments);
      } catch (e) { if (alive) setErr(e.message); }
    }
    load();
    const iv = setInterval(load, 5000);
    return () => { alive = false; clearInterval(iv); };
  }, []);

  useEffect(() => {
    if (!sel) return setDetail(null);
    aico.deployment(sel).then(setDetail).catch(e => setDetail({ error: e.message }));
  }, [sel]);

  if (err) return <div className="card"><div className="card-body text-rose-400">{err}</div></div>;

  const current = list.find(d => d.status === 'success') || list[0];

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold">Deployments</h1>
        <p className="text-sm text-slate-400 mt-1">Production lifecycle — gated by the approval chain.</p>
      </header>

      {current && (
        <div className="card">
          <div className="card-header">
            Current deployment
            <Pill kind={current.status === 'success' ? 'ok' : current.status === 'failed' ? 'fail' : 'warn'}>
              {current.status}
            </Pill>
          </div>
          <div className="card-body grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
            <div>
              <div className="text-xs uppercase text-slate-500">Task</div>
              <div className="font-mono text-xs mt-0.5">{current.task_id}</div>
            </div>
            <div>
              <div className="text-xs uppercase text-slate-500">Environment</div>
              <div className="mt-0.5"><Pill kind="info">{current.target_env}</Pill></div>
            </div>
            <div>
              <div className="text-xs uppercase text-slate-500">Image</div>
              <div className="font-mono text-xs mt-0.5">{current.image}</div>
            </div>
            <div className="md:col-span-2">
              <div className="text-xs uppercase text-slate-500">URL</div>
              <div className="font-mono text-xs mt-0.5">
                {current.url ? <a href={current.url} target="_blank" className="text-indigo-300 underline">{current.url}</a> : '—'}
              </div>
            </div>
            <div>
              <div className="text-xs uppercase text-slate-500">Approver</div>
              <div className="mt-0.5">{current.approver || '—'}</div>
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 card">
          <div className="card-header">History</div>
          <div>
            <div className="t-head t-row" style={{gridTemplateColumns: '120px 1fr 100px 90px'}}>
              <div>Task</div><div>Image</div><div className="text-right">Env</div><div className="text-right">Status</div>
            </div>
            {list.length === 0 && <div className="px-4 py-8 text-center text-sm text-slate-500">No deployments yet.</div>}
            {list.map(d => (
              <button
                key={d.task_id}
                onClick={() => setSel(d.task_id)}
                className={`t-row w-full text-left ${sel === d.task_id ? 'bg-indigo-500/10' : ''}`}
                style={{gridTemplateColumns: '120px 1fr 100px 90px'}}
              >
                <div className="font-mono text-xs text-indigo-300">{d.task_id.slice(0, 10)}…</div>
                <div className="text-xs font-mono truncate">{d.image}</div>
                <div className="text-right text-xs">{d.target_env}</div>
                <div className="text-right">
                  <Pill kind={d.status === 'success' ? 'ok' : d.status === 'failed' ? 'fail' : 'warn'}>
                    {d.status}
                  </Pill>
                </div>
              </button>
            ))}
          </div>
        </div>

        <div className="card sticky top-6 self-start">
          <div className="card-header">Deployment detail</div>
          <div className="card-body">
            {!sel && <div className="text-sm text-slate-500">Select a deployment to inspect plan + rollback.</div>}
            {sel && !detail && <div className="flex items-center gap-3 text-slate-400"><div className="spinner" /> Loading…</div>}
            {detail?.error && <div className="text-rose-400 text-sm">{detail.error}</div>}
            {detail && !detail.error && (
              <div className="space-y-3 text-sm">
                <div>
                  <div className="text-xs uppercase text-slate-500">Image</div>
                  <div className="font-mono text-xs">{detail.plan?.image || detail.result?.image || '—'}</div>
                </div>
                <div>
                  <div className="text-xs uppercase text-slate-500">Health checks</div>
                  <ul className="text-xs font-mono space-y-0.5 mt-1">
                    {(detail.plan?.health_checks || []).map((h, i) => (
                      <li key={i} className="text-slate-300 truncate">{h.url || h.cmd}</li>
                    ))}
                  </ul>
                </div>
                <div>
                  <div className="text-xs uppercase text-slate-500">Rollback steps</div>
                  <ul className="text-xs font-mono space-y-0.5 mt-1">
                    {(detail.plan?.rollback || []).map((s, i) => <li key={i} className="text-slate-300 truncate">{s}</li>)}
                  </ul>
                </div>
                {detail.rollback && (
                  <div className="border-t border-white/5 pt-3">
                    <div className="text-xs uppercase text-slate-500">Last rollback</div>
                    <div className="text-xs text-slate-300 mt-0.5">{detail.rollback.reason}</div>
                    <div className="text-xs text-slate-500">{detail.rollback.triggered_at}</div>
                  </div>
                )}
                <div className="pt-3 flex gap-2">
                  <button className="btn btn-danger" disabled title="Rollback API not yet exposed — use rollback-checkpoint.sh on the host">Rollback</button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
