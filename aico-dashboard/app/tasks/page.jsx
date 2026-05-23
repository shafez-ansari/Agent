'use client';
import { useEffect, useState } from 'react';
import Pill from '@/components/Pill';
import { aico } from '@/lib/api';

const STAGE_TONE = {
  vision: 'info', plan: 'info', build: 'info',
  security: 'warn', devops: 'warn', deploy: 'warn', done: 'ok',
};

export default function TasksPage() {
  const [tasks, setTasks] = useState([]);
  const [sel, setSel] = useState(null);
  const [detail, setDetail] = useState(null);
  const [err, setErr] = useState('');

  useEffect(() => {
    let alive = true;
    async function load() {
      try {
        const { tasks } = await aico.tasks();
        if (alive) setTasks(tasks);
      } catch (e) { if (alive) setErr(e.message); }
    }
    load();
    const iv = setInterval(load, 5000);
    return () => { alive = false; clearInterval(iv); };
  }, []);

  useEffect(() => {
    if (!sel) return setDetail(null);
    let alive = true;
    aico.task(sel).then(d => alive && setDetail(d)).catch(e => alive && setDetail({ error: e.message }));
    return () => { alive = false; };
  }, [sel]);

  if (err) return <div className="card"><div className="card-body text-rose-400">{err}</div></div>;

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold">Tasks</h1>
        <p className="text-sm text-slate-400 mt-1">Every AICO task — driven by <code className="text-indigo-300">aico:ceo:goal:*</code> records.</p>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 card">
          <div className="card-header">
            All tasks
            <Pill kind="info">{tasks.length}</Pill>
          </div>
          <div>
            <div className="t-head t-row" style={{gridTemplateColumns: '120px 1fr 90px 90px 90px'}}>
              <div>Task</div><div>Title</div><div className="text-right">QA</div><div className="text-right">Sec</div><div className="text-right">Stage</div>
            </div>
            {tasks.length === 0 && <div className="px-4 py-8 text-center text-sm text-slate-500">No tasks yet.</div>}
            {tasks.map(t => (
              <button
                key={t.task_id}
                onClick={() => setSel(t.task_id)}
                className={`t-row w-full text-left ${sel === t.task_id ? 'bg-indigo-500/10' : ''}`}
                style={{gridTemplateColumns: '120px 1fr 90px 90px 90px'}}
              >
                <div className="font-mono text-xs text-indigo-300">{t.task_id.slice(0, 10)}…</div>
                <div className="text-sm truncate pr-2">{t.title}</div>
                <div className="text-right"><Pill kind={t.qa === 'pass' ? 'ok' : t.qa === 'fail' ? 'fail' : 'idle'}>{t.qa || '—'}</Pill></div>
                <div className="text-right"><Pill kind={t.security === 'clean' ? 'ok' : t.security === 'block' ? 'fail' : t.security === 'warn' ? 'warn' : 'idle'}>{t.security || '—'}</Pill></div>
                <div className="text-right"><Pill kind={STAGE_TONE[t.stage] || 'idle'}>{t.stage}</Pill></div>
              </button>
            ))}
          </div>
        </div>

        <div className="card sticky top-6 self-start">
          <div className="card-header">Task detail</div>
          <div className="card-body">
            {!sel && <div className="text-sm text-slate-500">Select a task to inspect its full lifecycle.</div>}
            {sel && !detail && <div className="flex items-center gap-3 text-slate-400"><div className="spinner" /> Loading…</div>}
            {detail?.error && <div className="text-rose-400 text-sm">{detail.error}</div>}
            {detail && !detail.error && <DetailView d={detail} />}
          </div>
        </div>
      </div>
    </div>
  );
}

function DetailView({ d }) {
  return (
    <div className="space-y-3 text-sm">
      <div>
        <div className="text-xs uppercase text-slate-500">Task ID</div>
        <div className="font-mono text-xs">{d.task_id}</div>
      </div>
      <div>
        <div className="text-xs uppercase text-slate-500">Title</div>
        <div className="font-semibold">{d.goal?.title}</div>
      </div>
      <Row label="Vision"          value={d.goal?.vision} />
      <Row label="Success criteria" list={d.goal?.success_criteria} />
      <Row label="Acceptance" list={d.acceptance?.map(a => `${a.scenario}: ${a.then}`)} />
      <Row label="QA result" value={d.qa?.result} extra={`${d.qa?.passing || 0} pass / ${d.qa?.failing || 0} fail`} />
      <Row label="Security" value={d.security?.verdict} extra={d.security?.findings && JSON.stringify(d.security.findings)} />
      <Row label="PR" value={d.devops_pr?.url || d.devops_pr?.pr_url} extra={d.devops_pr ? `${d.devops_pr.commit_count} commits` : null} />
      <Row label="Approval" value={d.approval?.approver} extra={d.approval?.expires_at && `expires ${d.approval.expires_at}`} />
      <Row label="Deploy" value={d.deploy_result?.status} extra={d.deploy_result?.image} />
    </div>
  );
}

function Row({ label, value, list, extra }) {
  if (value == null && !list) return null;
  return (
    <div>
      <div className="text-xs uppercase text-slate-500">{label}</div>
      {value != null && <div className="text-slate-200 break-words">{String(value)}</div>}
      {list && (
        <ul className="list-disc pl-4 text-slate-300 text-xs space-y-0.5">
          {list.map((s, i) => <li key={i}>{s}</li>)}
        </ul>
      )}
      {extra && <div className="text-xs text-slate-500 mt-0.5">{extra}</div>}
    </div>
  );
}
