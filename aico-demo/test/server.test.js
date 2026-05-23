import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';

// Lightweight HTTP test against an in-process server started on a random port.
import { app } from '../src/server.js';

let server, base;

test('starts test server', async () => {
  server = http.createServer(app);
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();
  base = `http://127.0.0.1:${port}`;
});

async function j(path, opts = {}) {
  const r = await fetch(base + path, opts);
  let body; try { body = await r.json(); } catch { body = await r.text(); }
  return { status: r.status, body };
}

test('GET /health → 200 ok', async () => {
  const r = await j('/health');
  assert.equal(r.status, 200);
  assert.equal(r.body.status, 'ok');
});

test('POST /auth/login alice → 200 with tokens', async () => {
  const r = await j('/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'alice', password: 'alice-pw' }) });
  assert.equal(r.status, 200);
  assert.ok(r.body.access);
  assert.ok(r.body.refresh);
});

test('POST /auth/login bad pw → 401', async () => {
  const r = await j('/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'alice', password: 'wrong' }) });
  assert.equal(r.status, 401);
});

test('GET /admin/audit as viewer carol → 403', async () => {
  const login = await j('/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'carol', password: 'carol-pw' }) });
  const r = await j('/admin/audit', { headers: { authorization: `Bearer ${login.body.access}` } });
  assert.equal(r.status, 403);
  assert.equal(r.body.required, 'admin:read');
});

test('POST /auth/refresh round-trip', async () => {
  const login = await j('/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'bob', password: 'bob-pw' }) });
  const r = await j('/auth/refresh', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ refresh: login.body.refresh }) });
  assert.equal(r.status, 200, `body: ${JSON.stringify(r.body)}`);
  assert.ok(r.body.access);
  assert.deepEqual(r.body.roles, ['member']);
});

test('POST /auth/logout revokes access', async () => {
  const login = await j('/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'alice', password: 'alice-pw' }) });
  const access = login.body.access;
  const logout = await j('/auth/logout', { method: 'POST', headers: { authorization: `Bearer ${access}` } });
  assert.equal(logout.status, 200);
  const me = await j('/me', { headers: { authorization: `Bearer ${access}` } });
  assert.equal(me.status, 401);
  assert.equal(me.body.detail, 'TOKEN_REVOKED');
});

test('shuts down test server', () => server.close());
