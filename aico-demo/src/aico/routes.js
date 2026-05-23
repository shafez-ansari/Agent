// /api/aico/* routes — read-only AICO state surface for the dashboard.
// All routes require Bearer auth (preserves the existing JWT/RBAC chain).
import { Router } from 'express';
import { requireAuth } from '../auth/middleware.js';
import { requirePermission } from '../auth/rbac.js';
import { AGENTS, agentById } from './agents.js';
import { listNamespaces, listKeys, readEntry, recentEntries, stats } from './db.js';
import {
  startCommand, controlCommand, listCommands, getCommand,
  streamCommand, streamAll, parseCommand,
} from './commands.js';

const r = Router();

// All endpoints below require auth. Most require `user:read`; sensitive
// audit / approval reads require `admin:read`.
r.use(requireAuth);

// ---- top-level summary --------------------------------------------------
r.get('/summary', requirePermission('user:read'), (_req, res) => {
  const ns = listNamespaces();
  const lookup = Object.fromEntries(ns.map(n => [n.namespace, n]));
  const s = stats();

  const agent_summaries = AGENTS.map(a => ({
    ...a,
    record_count: lookup[a.namespace]?.count || 0,
    last_update: lookup[a.namespace]?.last_update || null,
  }));

  const tasks = listKeys('aico:ceo', 'goal:');
  const deploys = listKeys('aico:deploy', 'result:');
  const approvals = listKeys('aico:approval');

  res.json({
    totals: {
      total_records: s.total || 0,
      total_namespaces: s.namespaces || 0,
      total_bytes: s.bytes || 0,
      total_agents: AGENTS.length,
      total_tasks: tasks.length,
      total_deploys: deploys.length,
      pending_approvals: approvals.length,
    },
    agents_summary: agent_summaries,
    db_path: s.db_path,
  });
});

// ---- agents -------------------------------------------------------------
r.get('/agents', requirePermission('user:read'), (_req, res) => {
  const ns = Object.fromEntries(listNamespaces().map(n => [n.namespace, n]));
  res.json({
    agents: AGENTS.map(a => ({
      ...a,
      record_count: ns[a.namespace]?.count || 0,
      last_update: ns[a.namespace]?.last_update || null,
      health: agentHealth(ns[a.namespace]),
    })),
  });
});

r.get('/agents/:id', requirePermission('user:read'), (req, res) => {
  const a = agentById(req.params.id);
  if (!a) return res.status(404).json({ error: 'unknown agent' });
  const keys = listKeys(a.namespace);
  res.json({
    ...a,
    record_count: keys.length,
    recent_keys: keys.slice(0, 20),
  });
});

// ---- tasks (driven by aico:ceo:goal:* records) --------------------------
r.get('/tasks', requirePermission('user:read'), (_req, res) => {
  const goals = listKeys('aico:ceo', 'goal:');
  const tasks = goals.map(g => {
    const tid = g.key.replace(/^goal:/, '');
    const goal = readEntry('aico:ceo', g.key);
    const qa = readEntry('aico:qa', `result:${tid}`);
    const sec = readEntry('aico:sec', `scan:${tid}`);
    const appr = readEntry('aico:approval', tid);
    const dep = readEntry('aico:deploy', `result:${tid}`);

    let stage = 'vision';
    if (readEntry('aico:cto', `arch:${tid}`)) stage = 'plan';
    if (readEntry('aico:plan', tid))          stage = 'build';
    if (qa?.value?.result === 'pass')         stage = 'security';
    if (sec?.value?.verdict === 'clean' || sec?.value?.verdict === 'warn') stage = 'devops';
    if (appr)                                  stage = 'deploy';
    if (dep?.value?.status === 'success')      stage = 'done';

    return {
      task_id: tid,
      title: goal?.value?.title || tid,
      vision: goal?.value?.vision || '',
      stage,
      qa: qa?.value?.result || null,
      security: sec?.value?.verdict || null,
      deploy: dep?.value?.status || null,
      approved: !!appr,
      updated_at: g.updated_at,
    };
  });
  res.json({ tasks: tasks.sort((a, b) => b.updated_at - a.updated_at) });
});

r.get('/tasks/:id', requirePermission('user:read'), (req, res) => {
  const tid = req.params.id;
  const goal = readEntry('aico:ceo', `goal:${tid}`);
  if (!goal) return res.status(404).json({ error: 'task not found', task_id: tid });
  res.json({
    task_id: tid,
    goal: goal.value,
    arch: readEntry('aico:cto', `arch:${tid}`)?.value || null,
    acceptance: readEntry('aico:pm', `acceptance:${tid}`)?.value || null,
    qa: readEntry('aico:qa', `result:${tid}`)?.value || null,
    security: readEntry('aico:sec', `scan:${tid}`)?.value || null,
    devops_pr: readEntry('aico:devops', `pr:${tid}`)?.value || null,
    devops_ci: readEntry('aico:devops', `ci:${tid}`)?.value || null,
    approval: readEntry('aico:approval', tid)?.value || null,
    deploy_plan: readEntry('aico:deploy:plan', tid)?.value || null,
    deploy_result: readEntry('aico:deploy', `result:${tid}`)?.value || null,
  });
});

// ---- deployments --------------------------------------------------------
r.get('/deployments', requirePermission('user:read'), (_req, res) => {
  const results = listKeys('aico:deploy', 'result:');
  const deployments = results.map(d => {
    const tid = d.key.replace(/^result:/, '');
    const result = readEntry('aico:deploy', d.key)?.value || {};
    const plan = readEntry('aico:deploy:plan', tid)?.value || {};
    const approval = readEntry('aico:approval', tid)?.value || null;
    const rollback = readEntry('aico:deploy', `rollback:${tid}`)?.value || null;
    return {
      task_id: tid,
      status: result.status || 'unknown',
      target_env: plan.target_env || result.target_env || 'unknown',
      image: plan.image || result.image || 'unknown',
      url: result.url || null,
      completed_at: result.completed_at || null,
      approver: approval?.approver || null,
      rollback,
      updated_at: d.updated_at,
    };
  });
  res.json({ deployments: deployments.sort((a, b) => b.updated_at - a.updated_at) });
});

r.get('/deployments/:id', requirePermission('user:read'), (req, res) => {
  const tid = req.params.id;
  const result = readEntry('aico:deploy', `result:${tid}`);
  if (!result) return res.status(404).json({ error: 'no deployment', task_id: tid });
  res.json({
    task_id: tid,
    plan: readEntry('aico:deploy:plan', tid)?.value || null,
    result: result.value,
    checkpoint_head: readEntry('aico:deploy:checkpoint-head', tid)?.value || null,
    rollback: readEntry('aico:deploy', `rollback:${tid}`)?.value || null,
    verify: readEntry('aico:deploy', `verify:${tid}`)?.value || null,
  });
});

// ---- memory browser -----------------------------------------------------
r.get('/memory/namespaces', requirePermission('user:read'), (_req, res) => {
  res.json({ namespaces: listNamespaces() });
});

r.get('/memory/:namespace', requirePermission('user:read'), (req, res) => {
  res.json({
    namespace: req.params.namespace,
    keys: listKeys(req.params.namespace),
  });
});

r.get('/memory/:namespace/:key(*)', requirePermission('user:read'), (req, res) => {
  const entry = readEntry(req.params.namespace, req.params.key);
  if (!entry) return res.status(404).json({ error: 'not found' });
  res.json(entry);
});

// ---- live log stream (SSE) ---------------------------------------------
r.get('/logs/stream', requirePermission('user:read'), (req, res) => {
  res.set({
    'content-type': 'text/event-stream',
    'cache-control': 'no-cache, no-transform',
    'connection': 'keep-alive',
    'x-accel-buffering': 'no',
  });
  res.flushHeaders();

  let lastTs = Date.now() - 5 * 60 * 1000; // start with 5min back-fill
  const sendEvent = (data) => {
    res.write(`data: ${JSON.stringify(data)}\n\n`);
  };

  // Initial back-fill
  for (const e of recentEntries(20, 0).reverse()) sendEvent({ kind: 'event', ...e });
  sendEvent({ kind: 'ready' });

  // Poll every 2s for new entries
  const iv = setInterval(() => {
    const fresh = recentEntries(50, lastTs);
    if (fresh.length > 0) {
      for (const e of fresh.reverse()) sendEvent({ kind: 'event', ...e });
      lastTs = Math.max(...fresh.map(e => e.updated_at), lastTs);
    } else {
      sendEvent({ kind: 'heartbeat', t: Date.now() });
    }
  }, 2000);

  req.on('close', () => clearInterval(iv));
});

// ---- COMMAND CENTER ----------------------------------------------------

// Submit a natural-language command. The parser maps to a whitelisted action;
// admin-only actions (deploy / rollback) require admin:read.
r.post('/command', (req, res) => {
  const prompt = String(req.body?.prompt || '').trim();
  const agent = req.body?.agent ? String(req.body.agent) : null;
  if (!prompt) return res.status(400).json({ error: 'prompt required' });

  const preview = parseCommand(prompt, agent);
  if (preview.error) return res.status(400).json({ error: preview.error });

  // RBAC: admin-only templates require admin:read
  const userRoles = req.user?.roles || [];
  if (preview.role === 'admin:read' && !userRoles.includes('admin')) {
    return res.status(403).json({ error: 'forbidden', required: 'admin:read', action: preview.action });
  }

  const c = startCommand({ prompt, agent, by: req.user?.sub || 'unknown' });
  if (c.error) return res.status(400).json(c);
  res.json(c);
});

// Just preview the parse without executing
r.post('/command/preview', (req, res) => {
  const prompt = String(req.body?.prompt || '').trim();
  const agent = req.body?.agent ? String(req.body.agent) : null;
  res.json(parseCommand(prompt, agent));
});

// List recent commands (in-memory; survives only within the server process)
r.get('/commands', requirePermission('user:read'), (_req, res) => {
  res.json({ commands: listCommands(30) });
});

// Get a single command with its event history
r.get('/commands/:id', requirePermission('user:read'), (req, res) => {
  const c = getCommand(req.params.id);
  if (!c) return res.status(404).json({ error: 'unknown command id' });
  res.json(c);
});

// SSE per-command stream (replays back-fill + live)
r.get('/commands/:id/stream', requireAuth, (req, res) => {
  streamCommand(req.params.id, res);
});

// SSE global firehose (all commands, all events)
r.get('/commands/stream', requireAuth, (req, res) => {
  streamAll(res);
});

// Control a running command: cancel / pause / resume / retry
r.post('/task/control', requirePermission('user:read'), (req, res) => {
  const { command_id, op } = req.body || {};
  if (!command_id || !op) return res.status(400).json({ error: 'command_id + op required' });
  // pause/resume/cancel of deploy/rollback require admin
  const userRoles = req.user?.roles || [];
  const cmd = getCommand(command_id);
  if (cmd?.role === 'admin:read' && !userRoles.includes('admin')) {
    return res.status(403).json({ error: 'forbidden — admin-only command' });
  }
  res.json(controlCommand(command_id, op));
});

// Direct task creation (skips parsing — caller supplies action explicitly)
r.post('/task/create', requirePermission('user:read'), (req, res) => {
  const { agent, prompt } = req.body || {};
  if (!prompt) return res.status(400).json({ error: 'prompt required' });
  const c = startCommand({ prompt, agent, by: req.user?.sub || 'unknown' });
  res.json(c);
});

// Direct agent message (recorded to that agent's namespace; no execution).
// `require` is undefined in ESM modules; previous version crashed on first call.
r.post('/agent/message', requirePermission('user:read'), async (req, res) => {
  const { agent, message } = req.body || {};
  if (!agent || !message) return res.status(400).json({ error: 'agent + message required' });
  const a = agentById(agent);
  if (!a) return res.status(400).json({ error: 'unknown agent', agent });
  try {
    const Db = (await import('better-sqlite3')).default;
    const db = new Db(process.env.AICO_DB_PATH || '/aico-state/memory.db', { fileMustExist: false });
    const key = `msg:${Date.now()}`;
    db.prepare(`INSERT OR REPLACE INTO memory_entries (id, key, namespace, content, type, created_at, updated_at)
                VALUES (?, ?, ?, ?, 'semantic', strftime('%s','now')*1000, strftime('%s','now')*1000)`)
      .run(`${a.namespace}:${key}`, key, a.namespace, JSON.stringify({ from: req.user?.sub, message }));
    db.close();
    res.json({ ok: true, agent: a.id, namespace: a.namespace, key });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ---- audit log (admin-only) --------------------------------------------
r.get('/audit', requirePermission('admin:read'), (_req, res) => {
  const approvals = listKeys('aico:approval').map(k => readEntry('aico:approval', k.key));
  const deploys = listKeys('aico:deploy', 'result:').map(k => readEntry('aico:deploy', k.key));
  const incidents = listKeys('aico:sec', 'incident:').map(k => readEntry('aico:sec', k.key));
  res.json({ approvals, deploys, incidents });
});

// ---- helpers ----
function agentHealth(nsRow) {
  if (!nsRow) return 'idle';
  const ageMs = Date.now() - nsRow.last_update;
  if (ageMs < 5 * 60 * 1000) return 'active';
  if (ageMs < 60 * 60 * 1000) return 'recent';
  return 'idle';
}

export default r;
