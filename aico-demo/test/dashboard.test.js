import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { app } from '../src/server.js';

let server, base;

test('dashboard test server up', async () => {
  server = http.createServer(app);
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();
  base = `http://127.0.0.1:${port}`;
});

async function get(path, headers = {}) {
  const r = await fetch(base + path, { headers });
  const ct = r.headers.get('content-type') || '';
  const body = ct.includes('application/json') ? await r.json() : await r.text();
  return { status: r.status, ct, body };
}

test('GET / → 200 JSON with service+status+version', async () => {
  const r = await get('/');
  assert.equal(r.status, 200);
  assert.ok(r.ct.includes('application/json'));
  assert.equal(r.body.service, 'aico-demo');
  assert.equal(r.body.status, 'running');
  assert.match(r.body.version, /^\d+\.\d+\.\d+/);
  assert.ok(r.body.links?.health);
});

test('GET /status → 200 HTML with uptime + features', async () => {
  const r = await get('/status');
  assert.equal(r.status, 200);
  assert.ok(r.ct.includes('text/html'));
  assert.match(r.body, /aico-demo/);
  assert.match(r.body, /Uptime/);
  assert.match(r.body, /jwt/);
  assert.match(r.body, /dashboard/);
});

test('GET /health still works (no regression)', async () => {
  const r = await get('/health');
  assert.equal(r.status, 200);
  assert.equal(r.body.status, 'ok');
  assert.ok(r.body.features.includes('dashboard'));
});

test('GET /nope → 404 JSON (not HTML)', async () => {
  const r = await get('/totally-not-a-route');
  assert.equal(r.status, 404);
  assert.ok(r.ct.includes('application/json'));
  assert.equal(r.body.error, 'not_found');
  assert.equal(r.body.path, '/totally-not-a-route');
});

test('POST /nope → 404 JSON', async () => {
  const r = await fetch(base + '/post-nope', { method: 'POST' });
  assert.equal(r.status, 404);
  const j = await r.json();
  assert.equal(j.method, 'POST');
});

test('dashboard test server down', () => server.close());
