// Client-side AICO API helper.
// - Bearer token persists in localStorage (aico_access / aico_refresh / aico_user)
// - request() auto-attaches the Bearer header
// - On 401, request() tries POST /auth/refresh ONCE; if that succeeds the
//   original request retries. If refresh fails too, the session is cleared
//   and the browser is redirected to /login.
// - SSE streamers use fetch+ReadableStream (not EventSource) so they can
//   carry the Bearer header.

export const API = process.env.NEXT_PUBLIC_AICO_API || 'http://192.168.251.122:7001';

const TOKEN_KEY = 'aico_access';
const REFRESH_KEY = 'aico_refresh';
const USER_KEY = 'aico_user';

export function getToken()   { if (typeof window === 'undefined') return null; return localStorage.getItem(TOKEN_KEY); }
export function getRefresh() { if (typeof window === 'undefined') return null; return localStorage.getItem(REFRESH_KEY); }
export function getUser() {
  if (typeof window === 'undefined') return null;
  try { return JSON.parse(localStorage.getItem(USER_KEY) || 'null'); } catch { return null; }
}
export function setSession({ access, refresh, sub, roles }) {
  if (access)  localStorage.setItem(TOKEN_KEY, access);
  if (refresh) localStorage.setItem(REFRESH_KEY, refresh);
  if (sub)     localStorage.setItem(USER_KEY, JSON.stringify({ sub, roles: roles || [] }));
}
export function clearSession() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(REFRESH_KEY);
  localStorage.removeItem(USER_KEY);
}

// Single in-flight refresh promise — multiple concurrent 401s share one
// refresh attempt rather than stampeding /auth/refresh.
let inflightRefresh = null;

async function attemptRefresh() {
  if (inflightRefresh) return inflightRefresh;
  const rt = getRefresh();
  if (!rt) return Promise.resolve(false);

  inflightRefresh = (async () => {
    try {
      const r = await fetch(`${API}/auth/refresh`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ refresh: rt }),
      });
      if (!r.ok) return false;
      const j = await r.json();
      if (!j.access) return false;
      localStorage.setItem(TOKEN_KEY, j.access);
      // refresh response also returns sub + roles → keep the user record fresh
      if (j.sub) localStorage.setItem(USER_KEY, JSON.stringify({ sub: j.sub, roles: j.roles || [] }));
      return true;
    } catch { return false; }
    finally { inflightRefresh = null; }
  })();
  return inflightRefresh;
}

function redirectToLogin() {
  if (typeof window === 'undefined') return;
  clearSession();
  const here = window.location.pathname + window.location.search;
  // avoid loops if already on /login
  if (!here.startsWith('/login')) {
    window.location.href = '/login?next=' + encodeURIComponent(here);
  }
}

async function rawFetch(path, opts, withToken) {
  const headers = { 'content-type': 'application/json', ...(opts.headers || {}) };
  if (withToken) {
    const t = getToken();
    if (t) headers.authorization = `Bearer ${t}`;
  }
  return fetch(`${API}${path}`, { ...opts, headers });
}

async function request(path, opts = {}) {
  const _retried = opts._retried;
  delete opts._retried;

  let r = await rawFetch(path, opts, true);

  if (r.status === 401 && !_retried) {
    const refreshed = await attemptRefresh();
    if (refreshed) {
      // Retry original
      return request(path, { ...opts, _retried: true });
    }
    // Refresh failed → clear and redirect (only for browser contexts)
    redirectToLogin();
  }

  let body;
  const ct = r.headers.get('content-type') || '';
  if (ct.includes('application/json')) body = await r.json();
  else body = await r.text();
  if (!r.ok) {
    const err = new Error(`HTTP ${r.status} on ${path}`);
    err.status = r.status; err.body = body;
    throw err;
  }
  return body;
}

export async function login(username, password) {
  // Don't add Bearer for login itself
  const r = await fetch(`${API}/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  let body;
  try { body = await r.json(); } catch { body = {}; }
  if (!r.ok) { const err = new Error(`HTTP ${r.status}`); err.status = r.status; err.body = body; throw err; }
  setSession(body);
  return body;
}

export async function logout() {
  const t = getToken();
  if (t) {
    try { await request('/auth/logout', { method: 'POST' }); } catch { /* ignore */ }
  }
  clearSession();
}

export const aico = {
  summary:      () => request('/api/aico/summary'),
  agents:       () => request('/api/aico/agents'),
  agent:        (id) => request(`/api/aico/agents/${encodeURIComponent(id)}`),
  tasks:        () => request('/api/aico/tasks'),
  task:         (id) => request(`/api/aico/tasks/${encodeURIComponent(id)}`),
  deployments:  () => request('/api/aico/deployments'),
  deployment:   (id) => request(`/api/aico/deployments/${encodeURIComponent(id)}`),
  namespaces:   () => request('/api/aico/memory/namespaces'),
  namespace:    (ns) => request(`/api/aico/memory/${encodeURIComponent(ns)}`),
  entry:        (ns, key) => request(`/api/aico/memory/${encodeURIComponent(ns)}/${encodeURIComponent(key)}`),
  audit:        () => request('/api/aico/audit'),
  health:       () => fetch(`${API}/health`).then(r => r.json()),  // public; no Bearer

  // command center
  commandPreview: (prompt, agent) => request('/api/aico/command/preview', { method: 'POST', body: JSON.stringify({ prompt, agent }) }),
  command:        (prompt, agent) => request('/api/aico/command',         { method: 'POST', body: JSON.stringify({ prompt, agent }) }),
  commands:       () => request('/api/aico/commands'),
  commandDetail:  (id) => request(`/api/aico/commands/${encodeURIComponent(id)}`),
  control:        (commandId, op) => request('/api/aico/task/control', { method: 'POST', body: JSON.stringify({ command_id: commandId, op }) }),
  agentMessage:   (agent, message) => request('/api/aico/agent/message', { method: 'POST', body: JSON.stringify({ agent, message }) }),

  // session probe — used by AuthGuard to verify the token is actually valid
  // before showing the app shell (otherwise the shell flashes with 401s).
  me:           () => request('/me'),
};

// ─── SSE helpers: fetch + ReadableStream + Bearer ──────────────────────
// Refresh-aware: if the initial connection 401s, attempt refresh once.

// IMPORTANT: this function is NOT async. It synchronously returns the abort
// callback (used as the useEffect cleanup in components). Marking it `async`
// made it return Promise<() => abort>, so React's cleanup `stop()` invoked
// a Promise as a function → `TypeError: n is not a function` in the bundle.
function openSseStream(path, onEvent, onError, opts = {}) {
  const ctrl = new AbortController();
  let _retried = false;

  const connect = async () => {
    try {
      const t = getToken();
      const r = await fetch(`${API}${path}`, {
        headers: t ? { authorization: `Bearer ${t}` } : {},
        signal: ctrl.signal,
        ...opts,
      });
      if (r.status === 401 && !_retried) {
        _retried = true;
        const ok = await attemptRefresh();
        if (ok) return connect();
        redirectToLogin();
        return;
      }
      if (!r.ok || !r.body) throw new Error(`SSE HTTP ${r.status}`);
      const reader = r.body.getReader();
      const dec = new TextDecoder();
      let buf = '';
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let idx;
        while ((idx = buf.indexOf('\n\n')) !== -1) {
          const chunk = buf.slice(0, idx);
          buf = buf.slice(idx + 2);
          const m = chunk.match(/^data:\s*(.+)$/m);
          if (m) { try { onEvent(JSON.parse(m[1])); } catch {} }
        }
      }
    } catch (e) { if (e.name !== 'AbortError') onError?.(e); }
  };

  connect();                       // fire and forget — runs async in background
  return () => ctrl.abort();       // sync return → safe useEffect cleanup
}

export function streamLogs(onEvent, onError) {
  return openSseStream('/api/aico/logs/stream', onEvent, onError);
}
export function streamCommand(commandId, onEvent, onError) {
  return openSseStream(`/api/aico/commands/${encodeURIComponent(commandId)}/stream`, onEvent, onError);
}
export function streamCommands(onEvent, onError) {
  return openSseStream('/api/aico/commands/stream', onEvent, onError);
}
