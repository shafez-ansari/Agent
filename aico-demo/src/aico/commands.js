// AICO command executor.
//
// User submits a natural-language command via POST /api/aico/command.
// We:
//   1. parse it against a strict whitelist of action templates
//   2. start the matching action as a child process (or in-process op)
//   3. stream stdout/stderr/lifecycle events to an in-memory bus keyed by command_id
//   4. persist the command record + outcome to AgentDB via the same SQLite file
//
// Why a whitelist (not freeform exec): the backend is web-exposed. Allowing
// arbitrary shell from a browser is a credential-on-fire scenario. The
// whitelist gives the dashboard real reach (build, test, deploy, rollback)
// while keeping the attack surface explicit.
//
// LLM-backed reasoning is intentionally out of scope here. The "agent" column
// in each event identifies which agent the action represents; the actual
// thinking happens elsewhere (the .md subagent prompts, when Claude Code
// spawns them). This module is the *execution* layer, not the reasoning layer.

import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { EventEmitter } from 'node:events';
import Database from 'better-sqlite3';

const DB_PATH = process.env.AICO_DB_PATH || '/aico-state/memory.db';
const HOST_REPO = process.env.AICO_HOST_REPO || '/aico-demo'; // mounted aico-demo source
const STAGING_IMAGE_LATEST = process.env.AICO_LATEST_IMAGE  || 'aico-demo:0.3.0-dashboard-api';
const STAGING_IMAGE_PREV   = process.env.AICO_PREV_IMAGE    || 'aico-demo:0.1.0-baseline';

// ─── in-memory state ────────────────────────────────────────────────────
const bus = new EventEmitter();
bus.setMaxListeners(50);
const commands = new Map();          // command_id → {id, prompt, agent, action, status, started_at, finished_at, events:[]}
const childProcs = new Map();        // command_id → ChildProcess (so we can cancel)

// ─── persistence helper ──────────────────────────────────────────────────
function writeMemory(namespace, key, value) {
  try {
    const db = new Database(DB_PATH, { fileMustExist: false });
    db.prepare(`INSERT OR REPLACE INTO memory_entries
      (id, key, namespace, content, type, created_at, updated_at)
      VALUES (?, ?, ?, ?, 'semantic',
              COALESCE((SELECT created_at FROM memory_entries WHERE namespace=? AND key=?), strftime('%s','now')*1000),
              strftime('%s','now')*1000)`)
      .run(`${namespace}:${key}`, key, namespace, JSON.stringify(value), namespace, key);
    db.close();
  } catch (e) { /* fall through; bus events still emit */ }
}

// ─── command parser ──────────────────────────────────────────────────────
// Each template: {match: RegExp|fn, action: string, agent: string, role?: string}
// `role` defaults to 'user:read' (anyone authed); admin-required actions
// declare 'admin:read'.
const TEMPLATES = [
  // Read-only probes
  { match: /^\s*(health|status|ping)\s*$/i,                                  action: 'health',            agent: 'devops' },
  { match: /^\s*list\s+containers?\s*$/i,                                    action: 'docker.ps',         agent: 'devops' },
  { match: /^\s*list\s+(images|docker\s+images)\s*$/i,                       action: 'docker.images',     agent: 'devops' },
  { match: /^\s*(list\s+)?tasks?\s*$/i,                                      action: 'tasks.list',        agent: 'cto' },
  { match: /^\s*(list\s+)?deployments?\s*$/i,                                action: 'deploys.list',     agent: 'devops' },

  // QA
  { match: /^\s*(run\s+)?qa(\s+on\s+.+)?\s*$/i,                              action: 'qa.npm-test',       agent: 'qa' },
  { match: /^\s*run\s+tests?\s*$/i,                                          action: 'qa.npm-test',       agent: 'qa' },

  // Build / deploy / rollback (admin only)
  { match: /^\s*build\s+(.+?)\s+(module|service|feature)\s*$/i,              action: 'ceo.goal',          agent: 'ceo' },
  { match: /^\s*create\s+(.+?)\s+(module|service|feature)\s*$/i,             action: 'ceo.goal',          agent: 'ceo' },
  { match: /^\s*deploy(\s+latest(\s+build)?)?\s*$/i,                         action: 'deploy.staging',    agent: 'deployment', role: 'admin:read' },
  { match: /^\s*rollback(\s+deployment)?\s*$/i,                              action: 'deploy.rollback',   agent: 'deployment', role: 'admin:read' },
  { match: /^\s*redeploy(\s+staging)?\s*$/i,                                 action: 'deploy.staging',    agent: 'deployment', role: 'admin:read' },

  // Broadcast (write-only to CEO namespace)
  { match: /^\s*broadcast:?\s+(.+)/i,                                        action: 'broadcast',         agent: 'broadcast' },
];

export function parseCommand(prompt, agentOverride) {
  if (!prompt || typeof prompt !== 'string') return { error: 'prompt is empty' };
  for (const t of TEMPLATES) {
    const m = prompt.match(t.match);
    if (m) {
      return {
        action: t.action,
        agent: agentOverride || t.agent,
        role: t.role || 'user:read',
        match: m.slice(1).filter(Boolean),
      };
    }
  }
  // Unmatched → treat as a CEO goal/vision capture (no auto-exec)
  return { action: 'ceo.vision', agent: agentOverride || 'ceo', role: 'user:read', match: [prompt] };
}

// ─── event emission ──────────────────────────────────────────────────────
function emit(commandId, kind, payload = {}) {
  const ev = { id: commandId, kind, t: new Date().toISOString(), ...payload };
  const c = commands.get(commandId);
  if (c) c.events.push(ev);
  bus.emit('event', ev);
  bus.emit(`event:${commandId}`, ev);
}

// ─── action runners ──────────────────────────────────────────────────────
async function runHealth(cid) {
  emit(cid, 'log', { line: 'GET http://127.0.0.1:3000/health' });
  let ok = false, body = null;
  try {
    const r = await fetch('http://127.0.0.1:3000/health');
    body = await r.json();
    ok = r.ok;
    emit(cid, 'log', { line: JSON.stringify(body) });
    emit(cid, 'done', { ok, body });
  } catch (e) {
    emit(cid, 'error', { error: e.message });
    emit(cid, 'done', { ok: false });
  }
  finalizeStatus(cid, ok);
}

function finalizeStatus(cid, ok) {
  const c = commands.get(cid);
  if (c) {
    c.status = ok ? 'succeeded' : 'failed';
    c.finished_at = new Date().toISOString();
    persistCommand(c);
  }
}

function runChild(cid, cmd, args, opts = {}) {
  emit(cid, 'log', { line: `$ ${cmd} ${args.join(' ')}` });
  const proc = spawn(cmd, args, { cwd: opts.cwd, env: { ...process.env, ...(opts.env || {}) } });
  childProcs.set(cid, proc);

  proc.stdout.on('data', d => d.toString().split('\n').filter(Boolean).forEach(line => emit(cid, 'log', { line })));
  proc.stderr.on('data', d => d.toString().split('\n').filter(Boolean).forEach(line => emit(cid, 'log', { line, stream: 'stderr' })));
  proc.on('close', code => {
    childProcs.delete(cid);
    const ok = code === 0;
    emit(cid, 'done', { ok, exit_code: code });
    const c = commands.get(cid);
    if (c) {
      c.status = ok ? 'succeeded' : 'failed';
      c.finished_at = new Date().toISOString();
      persistCommand(c);
    }
  });
  proc.on('error', err => {
    childProcs.delete(cid);
    emit(cid, 'error', { error: err.message });
    emit(cid, 'done', { ok: false });
    const c = commands.get(cid);
    if (c) { c.status = 'failed'; c.finished_at = new Date().toISOString(); persistCommand(c); }
  });
}

// ─── persistence on command + completion ────────────────────────────────
function persistCommand(c) {
  writeMemory('aico:command', c.id, {
    id: c.id, prompt: c.prompt, agent: c.agent, action: c.action,
    status: c.status, started_at: c.started_at, finished_at: c.finished_at,
    event_count: c.events.length,
    by: c.by,
  });
}

// ─── public API ──────────────────────────────────────────────────────────
export function startCommand({ prompt, agent: agentOverride, by }) {
  const parsed = parseCommand(prompt, agentOverride);
  if (parsed.error) return { error: parsed.error };

  const id = `cmd-${randomUUID().slice(0, 8)}`;
  const c = {
    id,
    prompt,
    agent: parsed.agent,
    action: parsed.action,
    role: parsed.role,
    status: 'running',
    started_at: new Date().toISOString(),
    finished_at: null,
    events: [],
    by: by || 'unknown',
  };
  commands.set(id, c);
  emit(id, 'start', { agent: c.agent, action: c.action, prompt });
  persistCommand(c);

  // Dispatch async
  (async () => {
    try {
      switch (parsed.action) {
        case 'health':
          await runHealth(id);
          break;
        case 'docker.ps':
          runChild(id, 'docker', ['ps', '--format', 'table {{.Names}}\t{{.Image}}\t{{.Status}}\t{{.Ports}}']);
          break;
        case 'docker.images':
          runChild(id, 'sh', ['-c', "docker images --format '{{.Repository}}:{{.Tag}}\t{{.Size}}' | grep -E 'aico|REPOSITORY' | head -20"]);
          break;
        case 'tasks.list':
          runChild(id, 'sh', ['-c', `sqlite3 ${DB_PATH} "SELECT substr(key,6,10) AS task, json_extract(content,'$.title') AS title FROM memory_entries WHERE namespace='aico:ceo' AND key LIKE 'goal:%' ORDER BY updated_at DESC LIMIT 10"`]);
          break;
        case 'deploys.list':
          runChild(id, 'sh', ['-c', `sqlite3 ${DB_PATH} "SELECT substr(key,8,10) AS task, json_extract(content,'$.status') AS status, json_extract(content,'$.image') AS image FROM memory_entries WHERE namespace='aico:deploy' AND key LIKE 'result:%' ORDER BY updated_at DESC LIMIT 10"`]);
          break;
        case 'qa.npm-test':
          runChild(id, 'sh', ['-c', `cd ${HOST_REPO} && npm test 2>&1`]);
          break;
        case 'ceo.goal': {
          // Build / create X module — write a goal record and emit a fake task lifecycle
          const subject = (parsed.match[0] || prompt).trim();
          const taskId = `01HCMD${Date.now().toString(16).toUpperCase().slice(-8)}`;
          emit(id, 'log', { line: `CEO captures goal: "${subject}" → task_id=${taskId}` });
          writeMemory('aico:ceo', `goal:${taskId}`, {
            task_id: taskId,
            title: `Build ${subject}`,
            vision: prompt,
            success_criteria: [`${subject} runs in staging`, 'tests green'],
            stakeholders: [by || 'unknown'],
            horizon_days: 7,
            created_via: 'command-center',
          });
          emit(id, 'log', { line: `wrote aico:ceo:goal:${taskId}` });
          emit(id, 'log', { line: 'CTO + Product + Business would now fan out via /aico-plan (operator runs in Claude Code).' });
          emit(id, 'done', { ok: true, task_id: taskId });
          const c = commands.get(id);
          if (c) { c.status = 'succeeded'; c.finished_at = new Date().toISOString(); persistCommand(c); }
          break;
        }
        case 'ceo.vision': {
          // Free-form vision capture — no script execution
          const taskId = `01HVIS${Date.now().toString(16).toUpperCase().slice(-8)}`;
          writeMemory('aico:ceo', `goal:${taskId}`, {
            task_id: taskId,
            title: prompt.slice(0, 60),
            vision: prompt,
            captured_by: by || 'unknown',
            free_form: true,
          });
          emit(id, 'log', { line: `Vision recorded as ${taskId} (no auto-execute; route via /aico-plan in Claude Code)` });
          emit(id, 'done', { ok: true, task_id: taskId });
          const c = commands.get(id);
          if (c) { c.status = 'succeeded'; c.finished_at = new Date().toISOString(); persistCommand(c); }
          break;
        }
        case 'broadcast': {
          const msg = parsed.match[0] || prompt;
          writeMemory('aico:broadcast', `${Date.now()}`, { msg, by: by || 'unknown' });
          emit(id, 'log', { line: `📢 broadcast: ${msg}` });
          emit(id, 'done', { ok: true });
          const c = commands.get(id);
          if (c) { c.status = 'succeeded'; c.finished_at = new Date().toISOString(); persistCommand(c); }
          break;
        }
        case 'deploy.staging':
          runChild(id, 'sh', ['-c', `docker rm -f aico-staging 2>/dev/null; docker run -d --name aico-staging -p 7001:3000 --user root -v /root/Pro/agent/aico/.swarm:/aico-state --label aico.image=${STAGING_IMAGE_LATEST} --restart unless-stopped ${STAGING_IMAGE_LATEST} && sleep 3 && curl -fsS http://127.0.0.1:7001/health`]);
          break;
        case 'deploy.rollback':
          runChild(id, 'sh', ['-c', `docker rm -f aico-staging 2>/dev/null; docker run -d --name aico-staging -p 7001:3000 --label aico.image=${STAGING_IMAGE_PREV} --label aico.rollback=1 --restart unless-stopped ${STAGING_IMAGE_PREV} && sleep 3 && curl -fsS http://127.0.0.1:7001/health`]);
          break;
        default:
          emit(id, 'error', { error: `unknown action: ${parsed.action}` });
          emit(id, 'done', { ok: false });
          const cc = commands.get(id);
          if (cc) { cc.status = 'failed'; cc.finished_at = new Date().toISOString(); persistCommand(cc); }
      }
    } catch (e) {
      emit(id, 'error', { error: e.message });
      emit(id, 'done', { ok: false });
    }
  })();

  return { id, agent: c.agent, action: c.action, status: c.status, role: c.role };
}

export function controlCommand(commandId, op) {
  const c = commands.get(commandId);
  if (!c) return { error: 'unknown command id' };
  const proc = childProcs.get(commandId);
  switch (op) {
    case 'cancel': {
      if (proc) {
        try { proc.kill('SIGTERM'); } catch {}
        setTimeout(() => { try { proc.kill('SIGKILL'); } catch {} }, 2000);
      }
      c.status = 'cancelled';
      c.finished_at = new Date().toISOString();
      emit(commandId, 'cancelled', {});
      emit(commandId, 'done', { ok: false, cancelled: true });
      persistCommand(c);
      return { ok: true, status: 'cancelled' };
    }
    case 'pause':
      if (proc) { try { proc.kill('SIGSTOP'); c.status = 'paused'; emit(commandId, 'paused', {}); return { ok: true, status: 'paused' }; } catch (e) { return { error: e.message }; } }
      return { error: 'no live process' };
    case 'resume':
      if (proc) { try { proc.kill('SIGCONT'); c.status = 'running'; emit(commandId, 'resumed', {}); return { ok: true, status: 'running' }; } catch (e) { return { error: e.message }; } }
      return { error: 'no live process' };
    case 'retry': {
      // Start a fresh command with the same prompt
      return startCommand({ prompt: c.prompt, agent: c.agent, by: c.by + ' (retry)' });
    }
    default:
      return { error: `unknown op: ${op}` };
  }
}

export function listCommands(limit = 20) {
  return Array.from(commands.values())
    .sort((a, b) => b.started_at.localeCompare(a.started_at))
    .slice(0, limit)
    .map(c => ({ id: c.id, prompt: c.prompt, agent: c.agent, action: c.action, status: c.status, started_at: c.started_at, finished_at: c.finished_at, event_count: c.events.length, by: c.by }));
}

export function getCommand(commandId) {
  return commands.get(commandId) || null;
}

export function streamCommand(commandId, res) {
  // SSE per-command stream. Replays back-fill + emits live.
  res.set({
    'content-type': 'text/event-stream',
    'cache-control': 'no-cache, no-transform',
    'connection': 'keep-alive',
    'x-accel-buffering': 'no',
  });
  res.flushHeaders();
  const c = commands.get(commandId);
  if (!c) {
    res.write(`data: ${JSON.stringify({ kind: 'error', error: 'unknown command id' })}\n\n`);
    res.end();
    return;
  }
  // back-fill
  for (const e of c.events) res.write(`data: ${JSON.stringify(e)}\n\n`);
  if (c.status !== 'running' && c.status !== 'paused') {
    res.end();
    return;
  }
  // live
  const onEvent = (ev) => {
    res.write(`data: ${JSON.stringify(ev)}\n\n`);
    if (ev.kind === 'done') {
      setTimeout(() => res.end(), 100); // small grace then close
    }
  };
  bus.on(`event:${commandId}`, onEvent);
  const hb = setInterval(() => res.write(`: heartbeat\n\n`), 15000);
  const close = () => { bus.off(`event:${commandId}`, onEvent); clearInterval(hb); };
  res.on('close', close);
}

export function streamAll(res) {
  res.set({
    'content-type': 'text/event-stream',
    'cache-control': 'no-cache, no-transform',
    'connection': 'keep-alive',
    'x-accel-buffering': 'no',
  });
  res.flushHeaders();
  // back-fill last 30 events from any active command
  const recent = [];
  for (const c of commands.values()) recent.push(...c.events.slice(-3));
  recent.sort((a, b) => a.t.localeCompare(b.t));
  for (const e of recent.slice(-30)) res.write(`data: ${JSON.stringify(e)}\n\n`);

  const onEvent = (ev) => res.write(`data: ${JSON.stringify(ev)}\n\n`);
  bus.on('event', onEvent);
  const hb = setInterval(() => res.write(`: heartbeat\n\n`), 15000);
  const close = () => { bus.off('event', onEvent); clearInterval(hb); };
  res.on('close', close);
}
