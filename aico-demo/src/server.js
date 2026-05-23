import express from 'express';
import cors from 'cors';
import { authenticate } from './auth/users.js'; // used by /auth/login
import {
  mintAccessToken, mintRefreshToken,
  verifyAccessToken, verifyRefreshToken,
  revokeJti,
} from './auth/tokens.js';
import { requireAuth } from './auth/middleware.js';
import { requirePermission } from './auth/rbac.js';
import aicoRoutes from './aico/routes.js';

const VERSION = '0.3.0-dashboard-api';
const STARTED_AT = Date.now();
const FEATURES = ['jwt', 'refresh-tokens', 'rbac', 'dashboard', 'aico-api', 'sse-logs'];

const app = express();
// Permissive CORS — the dashboard origin is configurable per-environment; for
// local LAN deployment we allow any. Locked down in prod via reverse proxy.
app.use(cors({
  origin: true,
  credentials: true,
  methods: ['GET', 'POST', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['content-type', 'authorization'],
}));
app.use(express.json());

// Mount /api/aico/* routes (Bearer-protected internally)
app.use('/api/aico', aicoRoutes);

// Request-logging middleware (very small, structured-ish; goes to stdout so
// `docker logs aico-staging` is the canonical access log)
app.use((req, res, next) => {
  const start = Date.now();
  res.on('finish', () => {
    const dur = Date.now() - start;
    console.log(JSON.stringify({
      t: new Date().toISOString(),
      method: req.method, path: req.path,
      status: res.statusCode, dur_ms: dur,
      ip: req.ip || req.socket?.remoteAddress || '',
    }));
  });
  next();
});

// Root: machine-readable service summary
app.get('/', (_req, res) => res.json({
  service: 'aico-demo',
  status: 'running',
  version: VERSION,
  links: { health: '/health', status: '/status', login: '/auth/login' },
}));

app.get('/health', (_req, res) => res.json({
  status: 'ok',
  service: 'aico-demo',
  version: VERSION,
  features: FEATURES,
}));

// Status page: minimal HTML dashboard. No JS, no external CSS — works in any
// browser, including curl-rendered. Uptime is computed from STARTED_AT.
app.get('/status', (_req, res) => {
  const uptimeSec = Math.floor((Date.now() - STARTED_AT) / 1000);
  const h = Math.floor(uptimeSec / 3600);
  const m = Math.floor((uptimeSec % 3600) / 60);
  const s = uptimeSec % 60;
  const uptimeStr = `${h}h ${m}m ${s}s`;
  res.set('content-type', 'text/html; charset=utf-8');
  res.send(`<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>aico-demo status</title>
<style>
  body { font: 14px/1.5 system-ui, -apple-system, sans-serif; max-width: 640px; margin: 2rem auto; padding: 0 1rem; color: #1e293b; }
  h1 { font-size: 1.4rem; margin: 0 0 1rem; }
  .pill { display: inline-block; padding: 2px 8px; border-radius: 999px; font-size: 12px; background: #d1fae5; color: #065f46; }
  table { border-collapse: collapse; width: 100%; margin: 1rem 0; }
  th, td { padding: 6px 8px; text-align: left; border-bottom: 1px solid #e2e8f0; }
  th { font-weight: 600; color: #475569; width: 30%; }
  code { background: #f1f5f9; padding: 1px 6px; border-radius: 3px; font-size: 13px; }
  .endpoints li { font-family: ui-monospace, monospace; font-size: 13px; }
</style></head>
<body>
  <h1>aico-demo <span class="pill">healthy</span></h1>
  <table>
    <tr><th>Service</th><td>aico-demo</td></tr>
    <tr><th>Version</th><td><code>${VERSION}</code></td></tr>
    <tr><th>Uptime</th><td>${uptimeStr}</td></tr>
    <tr><th>Started at</th><td>${new Date(STARTED_AT).toISOString()}</td></tr>
    <tr><th>Features</th><td>${FEATURES.map(f => `<code>${f}</code>`).join(' ')}</td></tr>
    <tr><th>Health endpoint</th><td><a href="/health">/health</a></td></tr>
    <tr><th>Root (JSON)</th><td><a href="/">/</a></td></tr>
  </table>
  <h2 style="font-size:1.1rem">Endpoints</h2>
  <ul class="endpoints">
    <li>POST /auth/login</li>
    <li>POST /auth/refresh</li>
    <li>POST /auth/logout <em>(Bearer)</em></li>
    <li>GET /me <em>(Bearer)</em></li>
    <li>GET /users <em>(Bearer + user:read)</em></li>
    <li>GET /admin/audit <em>(Bearer + admin:read)</em></li>
  </ul>
</body></html>`);
});

// POST /auth/login → { access, refresh }
app.post('/auth/login', async (req, res) => {
  const { username, password } = req.body || {};
  if (!username || !password) return res.status(400).json({ error: 'username + password required' });
  const user = authenticate(username, password);
  if (!user) return res.status(401).json({ error: 'invalid credentials' });
  const [access, refresh] = await Promise.all([
    mintAccessToken({ sub: user.sub, roles: user.roles }),
    mintRefreshToken({ sub: user.sub }),
  ]);
  res.json({ access, refresh, sub: user.sub, roles: user.roles });
});

// POST /auth/refresh → { access }
app.post('/auth/refresh', async (req, res) => {
  const token = req.body?.refresh;
  if (!token) return res.status(400).json({ error: 'refresh token required' });
  try {
    const payload = await verifyRefreshToken(token);
    const username = payload.sub.replace(/^u-/, '');
    const roles = rolesFromSub(username);
    const access = await mintAccessToken({ sub: payload.sub, roles });
    res.json({ access, sub: payload.sub, roles });
  } catch (e) {
    res.status(401).json({ error: 'invalid refresh', detail: e.code || e.message });
  }
});

// POST /auth/logout → revoke the presented access token's jti
app.post('/auth/logout', requireAuth, (req, res) => {
  if (req.user?.jti) revokeJti(req.user.jti);
  res.json({ revoked: req.user?.jti || null });
});

// Protected example routes
app.get('/me', requireAuth, (req, res) => res.json({ user: req.user }));
app.get('/users', requireAuth, requirePermission('user:read'), (_req, res) => {
  res.json({ users: [{ sub: 'u-alice' }, { sub: 'u-bob' }, { sub: 'u-carol' }] });
});
app.get('/admin/audit', requireAuth, requirePermission('admin:read'), (_req, res) => {
  res.json({ audit: 'placeholder — admin-only endpoint' });
});

// JSON 404 fallback — must be after every other route
app.use((req, res) => {
  res.status(404).json({
    error: 'not_found',
    method: req.method,
    path: req.path,
    hint: 'see GET / for available endpoints',
  });
});

function rolesFromSub(username) {
  if (username === 'alice') return ['admin'];
  if (username === 'bob') return ['member'];
  if (username === 'carol') return ['viewer'];
  return [];
}

// Auto-start only when invoked as the entry point (not when imported by tests).
if (import.meta.url === `file://${process.argv[1]}`) {
  const port = Number(process.env.PORT || 3000);
  const server = app.listen(port, '0.0.0.0', () => console.log(`aico-demo (${VERSION}) listening on ${port}`));
  process.on('SIGTERM', () => server.close());
  process.on('SIGINT',  () => server.close());
}

export { app };
