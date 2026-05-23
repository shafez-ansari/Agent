'use client';
import { useEffect, useRef, useState } from 'react';
import Pill from '@/components/Pill';
import { aico, streamCommand } from '@/lib/api';

const AGENT_OPTIONS = [
  { id: '',           label: 'Auto',       color: 'slate' },
  { id: 'ceo',        label: 'CEO',        color: 'indigo' },
  { id: 'cto',        label: 'CTO',        color: 'indigo' },
  { id: 'backend',    label: 'Backend',    color: 'emerald' },
  { id: 'frontend',   label: 'Frontend',   color: 'emerald' },
  { id: 'qa',         label: 'QA',         color: 'emerald' },
  { id: 'security',   label: 'Security',   color: 'amber' },
  { id: 'devops',     label: 'DevOps',     color: 'amber' },
  { id: 'deployment', label: 'Deploy',     color: 'amber' },
  { id: 'broadcast',  label: 'Broadcast',  color: 'rose' },
];

const EXAMPLES = [
  'health',
  'list containers',
  'list deployments',
  'qa',
  'build CRM module',
  'create HRMS attendance module',
  'rollback',
  'broadcast: cutting release tomorrow at 10am UTC',
];

export default function CommandCenter() {
  const [prompt, setPrompt] = useState('');
  const [agent, setAgent] = useState('');
  const [history, setHistory] = useState([]);   // [{cmd, events:[], status}]
  const [active, setActive] = useState(null);   // current command id streaming
  const streamRef = useRef(null);
  const logRef = useRef(null);

  useEffect(() => {
    // Initial history fetch
    aico.commands().then(({ commands }) => {
      setHistory(commands.map(c => ({ cmd: c, events: [] })));
    }).catch(() => {});
  }, []);

  // Auto-scroll the active log
  useEffect(() => {
    if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [history, active]);

  async function submit(e) {
    e?.preventDefault();
    if (!prompt.trim()) return;
    const text = prompt.trim();
    setPrompt('');

    try {
      const c = await aico.command(text, agent || undefined);
      const cmd = { id: c.id, prompt: text, agent: c.agent, action: c.action, status: c.status, started_at: new Date().toISOString() };
      setHistory(prev => [{ cmd, events: [] }, ...prev]);
      setActive(c.id);
      // start stream
      if (streamRef.current) streamRef.current();
      streamRef.current = streamCommand(c.id, (ev) => {
        setHistory(prev => prev.map(h => h.cmd.id === c.id
          ? { ...h, events: [...h.events, ev], cmd: { ...h.cmd, status: ev.kind === 'done' ? (ev.ok ? 'succeeded' : 'failed') : (ev.kind === 'cancelled' ? 'cancelled' : h.cmd.status) } }
          : h));
      });
    } catch (e) {
      const errCmd = { id: 'err-' + Date.now(), prompt: text, agent: agent || 'auto', action: '—', status: 'failed' };
      setHistory(prev => [{ cmd: errCmd, events: [{ kind: 'error', error: e.body?.error || e.message }] }, ...prev]);
    }
  }

  async function control(id, op) {
    try {
      await aico.control(id, op);
    } catch (e) {
      console.error('control error', e);
    }
  }

  const current = history.find(h => h.cmd.id === active);

  return (
    <div className="space-y-6">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Command Center</h1>
          <p className="text-sm text-slate-400 mt-1">Type a command. AICO routes to an agent and streams execution back in real time.</p>
        </div>
        <Pill kind="ok">live</Pill>
      </header>

      {/* Composer */}
      <form onSubmit={submit} className="card">
        <div className="card-body">
          <div className="flex flex-wrap gap-2 mb-3">
            {AGENT_OPTIONS.map(a => (
              <button key={a.id || 'auto'} type="button" onClick={() => setAgent(a.id)}
                className={`pill ${agent === a.id ? `pill-info` : `pill-idle`} cursor-pointer hover:bg-white/10`}>
                {a.label}
              </button>
            ))}
          </div>
          <div className="flex gap-2">
            <input
              value={prompt} onChange={e => setPrompt(e.target.value)}
              placeholder='Try: "build CRM module" · "deploy" · "qa" · "list containers" · "broadcast: ..."'
              className="flex-1 bg-black/40 border border-white/10 rounded-lg px-4 py-2.5 text-sm font-mono focus:outline-none focus:border-indigo-400"
              autoFocus
            />
            <button type="submit" className="btn btn-primary px-6">Run</button>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {EXAMPLES.map(ex => (
              <button key={ex} type="button" onClick={() => setPrompt(ex)}
                className="text-xs px-2.5 py-1 rounded-md bg-white/5 hover:bg-white/10 text-slate-300 font-mono border border-white/5">
                {ex}
              </button>
            ))}
          </div>
        </div>
      </form>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* History */}
        <div className="lg:col-span-4 card">
          <div className="card-header">History<Pill kind="info">{history.length}</Pill></div>
          <div className="max-h-[60vh] overflow-y-auto">
            {history.length === 0 && <div className="p-4 text-xs text-slate-500">No commands yet. Type one above.</div>}
            {history.map(h => (
              <button
                key={h.cmd.id}
                onClick={() => setActive(h.cmd.id)}
                className={`w-full text-left px-4 py-3 hover:bg-white/5 border-b border-white/5 ${active === h.cmd.id ? 'bg-indigo-500/10' : ''}`}
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-mono text-indigo-300">{h.cmd.id}</span>
                  <Pill kind={h.cmd.status === 'succeeded' ? 'ok' : h.cmd.status === 'failed' ? 'fail' : h.cmd.status === 'cancelled' ? 'warn' : 'info'}>
                    {h.cmd.status}
                  </Pill>
                </div>
                <div className="mt-1 text-sm text-slate-200 truncate font-mono">{h.cmd.prompt}</div>
                <div className="mt-1 flex items-center gap-2 text-[11px] text-slate-500">
                  <span>{h.cmd.agent}</span>
                  <span>·</span>
                  <span>{h.cmd.action}</span>
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Live stream */}
        <div className="lg:col-span-8 card flex flex-col">
          <div className="card-header">
            <div className="flex items-center gap-2">
              Live execution
              {active && <span className="font-mono text-xs text-indigo-300">{active}</span>}
            </div>
            {current && (
              <div className="flex gap-1">
                {current.cmd.status === 'running' && (
                  <>
                    <button className="btn text-xs" onClick={() => control(current.cmd.id, 'pause')}>Pause</button>
                    <button className="btn btn-danger text-xs" onClick={() => control(current.cmd.id, 'cancel')}>Cancel</button>
                  </>
                )}
                {current.cmd.status === 'paused' && (
                  <button className="btn text-xs" onClick={() => control(current.cmd.id, 'resume')}>Resume</button>
                )}
                {(current.cmd.status === 'failed' || current.cmd.status === 'cancelled') && (
                  <button className="btn btn-primary text-xs" onClick={() => control(current.cmd.id, 'retry')}>Retry</button>
                )}
              </div>
            )}
          </div>
          <div ref={logRef} className="card-body p-0 flex-1 max-h-[60vh] overflow-y-auto font-mono text-xs">
            {!current && <div className="px-4 py-8 text-center text-slate-500">Select a command to see its live stream.</div>}
            {current && current.events.length === 0 && (
              <div className="px-4 py-8 text-center text-slate-500 flex items-center justify-center gap-2">
                <div className="spinner" /> Waiting for events…
              </div>
            )}
            {current && current.events.map((ev, i) => <EventLine key={i} ev={ev} />)}
          </div>
        </div>
      </div>
    </div>
  );
}

function EventLine({ ev }) {
  const kindColor = {
    start:     'text-indigo-300',
    log:       'text-slate-200',
    error:     'text-rose-400',
    done:      'text-emerald-400',
    cancelled: 'text-amber-400',
    paused:    'text-amber-400',
    resumed:   'text-emerald-400',
  }[ev.kind] || 'text-slate-400';

  const ts = (ev.t || '').slice(11, 19);
  const text = ev.line
    || ev.error
    || (ev.kind === 'done' ? `✓ done · ok=${ev.ok}${ev.exit_code != null ? ` · exit=${ev.exit_code}` : ''}` : null)
    || (ev.kind === 'start' ? `→ agent=${ev.agent} action=${ev.action}` : null)
    || JSON.stringify(ev);

  return (
    <div className="px-4 py-1 flex gap-3 hover:bg-white/5">
      <span className="text-slate-600 shrink-0 w-16 tabular-nums">{ts}</span>
      <span className={`shrink-0 w-14 text-[10px] uppercase tracking-wide ${kindColor}`}>{ev.kind}</span>
      <span className={`flex-1 whitespace-pre-wrap break-all ${ev.stream === 'stderr' ? 'text-amber-200' : ''}`}>
        {text}
      </span>
    </div>
  );
}
