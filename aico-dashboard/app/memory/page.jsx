'use client';
import { useEffect, useState } from 'react';
import Pill from '@/components/Pill';
import { aico, streamLogs } from '@/lib/api';

export default function MemoryPage() {
  const [ns, setNs] = useState([]);
  const [selNs, setSelNs] = useState(null);
  const [keys, setKeys] = useState([]);
  const [selKey, setSelKey] = useState(null);
  const [entry, setEntry] = useState(null);
  const [stream, setStream] = useState([]);
  const [streaming, setStreaming] = useState(true);

  useEffect(() => {
    aico.namespaces().then(r => setNs(r.namespaces));
  }, []);

  useEffect(() => {
    if (!selNs) return;
    setEntry(null); setSelKey(null);
    aico.namespace(selNs).then(r => setKeys(r.keys));
  }, [selNs]);

  useEffect(() => {
    if (!selNs || !selKey) return;
    aico.entry(selNs, selKey).then(setEntry).catch(e => setEntry({ error: e.message }));
  }, [selNs, selKey]);

  useEffect(() => {
    if (!streaming) return;
    const stop = streamLogs(
      (ev) => setStream(prev => [ev, ...prev].slice(0, 200)),
      (e) => console.error(e)
    );
    return stop;
  }, [streaming]);

  return (
    <div className="space-y-6">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Memory &amp; Logs</h1>
          <p className="text-sm text-slate-400 mt-1">Direct read of the AICO AgentDB (SQLite-backed) and live SSE event stream.</p>
        </div>
        <Pill kind={streaming ? 'ok' : 'idle'}>SSE {streaming ? 'live' : 'paused'}</Pill>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Namespaces */}
        <div className="card lg:col-span-3">
          <div className="card-header">Namespaces<Pill kind="info">{ns.length}</Pill></div>
          <div className="max-h-[60vh] overflow-y-auto">
            {ns.length === 0 && <div className="p-4 text-xs text-slate-500">No namespaces.</div>}
            {ns.map(n => (
              <button key={n.namespace} onClick={() => setSelNs(n.namespace)}
                className={`w-full text-left px-4 py-2 text-xs font-mono hover:bg-white/5 ${selNs === n.namespace ? 'bg-indigo-500/10 text-indigo-200' : 'text-slate-300'}`}>
                <div className="flex items-center justify-between">
                  <span>{n.namespace}</span>
                  <span className="text-slate-500 tabular-nums">{n.count}</span>
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Keys */}
        <div className="card lg:col-span-3">
          <div className="card-header">Keys<Pill kind="info">{keys.length}</Pill></div>
          <div className="max-h-[60vh] overflow-y-auto">
            {!selNs && <div className="p-4 text-xs text-slate-500">Pick a namespace.</div>}
            {selNs && keys.length === 0 && <div className="p-4 text-xs text-slate-500">No keys.</div>}
            {keys.map(k => (
              <button key={k.key} onClick={() => setSelKey(k.key)}
                className={`w-full text-left px-4 py-2 text-xs font-mono hover:bg-white/5 ${selKey === k.key ? 'bg-indigo-500/10 text-indigo-200' : 'text-slate-300'}`}>
                <div className="truncate">{k.key}</div>
                <div className="text-[10px] text-slate-500">{k.bytes} B · {new Date(k.updated_at).toISOString().slice(11,19)}</div>
              </button>
            ))}
          </div>
        </div>

        {/* Entry viewer */}
        <div className="card lg:col-span-6">
          <div className="card-header">Entry viewer</div>
          <div className="card-body">
            {!entry && <div className="text-sm text-slate-500">Pick a key to see its content.</div>}
            {entry?.error && <div className="text-sm text-rose-400">{entry.error}</div>}
            {entry && !entry.error && (
              <>
                <div className="text-xs text-slate-500 mb-2">
                  <span className="text-indigo-300">{entry.namespace}</span>:<span className="text-slate-200">{entry.key}</span> · {new Date(entry.updated_at).toISOString().slice(0,19)}Z
                </div>
                <pre className="text-xs font-mono bg-black/30 border border-white/5 rounded-lg p-3 overflow-auto max-h-[55vh] text-slate-200">
{typeof entry.value === 'string' ? entry.value : JSON.stringify(entry.value, null, 2)}
                </pre>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Live SSE stream */}
      <div className="card">
        <div className="card-header">
          Live event stream
          <div className="flex items-center gap-2">
            <Pill kind={streaming ? 'ok' : 'idle'}>SSE</Pill>
            <button className="btn" onClick={() => setStreaming(!streaming)}>{streaming ? 'Pause' : 'Resume'}</button>
          </div>
        </div>
        <div className="max-h-[40vh] overflow-y-auto">
          {stream.length === 0 && <div className="p-4 text-xs text-slate-500">Waiting for events…</div>}
          <ul className="divide-y divide-white/5">
            {stream.map((ev, i) => (
              <li key={i} className="px-4 py-1.5 text-xs font-mono flex items-center gap-4 hover:bg-white/5">
                <span className="text-slate-500 w-16 shrink-0">{ev.kind}</span>
                {ev.namespace ? (
                  <>
                    <span className="text-indigo-300 truncate">{ev.namespace}</span>
                    <span className="text-slate-200 truncate flex-1">{ev.key}</span>
                    <span className="text-slate-500 tabular-nums">{new Date(ev.updated_at).toISOString().slice(11,19)}</span>
                  </>
                ) : (
                  <span className="text-slate-500">{new Date(ev.t || Date.now()).toISOString().slice(11,19)}</span>
                )}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
