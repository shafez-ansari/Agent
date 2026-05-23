import test from 'node:test';
import assert from 'node:assert/strict';
import {
  mintAccessToken, mintRefreshToken,
  verifyAccessToken, verifyRefreshToken,
  revokeJti, _resetRevocations,
} from '../src/auth/tokens.js';
import { authenticate } from '../src/auth/users.js';
import { permissionsForRoles } from '../src/auth/rbac.js';

test('authenticate: known user with correct password', () => {
  const u = authenticate('alice', 'alice-pw');
  assert.equal(u.sub, 'u-alice');
  assert.deepEqual(u.roles, ['admin']);
});

test('authenticate: known user with wrong password fails', () => {
  assert.equal(authenticate('alice', 'wrong'), null);
});

test('authenticate: unknown user fails', () => {
  assert.equal(authenticate('mallory', 'x'), null);
});

test('rbac: admin gets all admin perms', () => {
  const p = permissionsForRoles(['admin']);
  assert.ok(p.has('admin:write'));
  assert.ok(p.has('user:read'));
});

test('rbac: viewer cannot write', () => {
  const p = permissionsForRoles(['viewer']);
  assert.ok(p.has('user:read'));
  assert.ok(!p.has('user:write'));
});

test('rbac: empty roles → empty perms', () => {
  assert.equal(permissionsForRoles([]).size, 0);
});

test('jwt: round-trip access token', async () => {
  const t = await mintAccessToken({ sub: 'u-alice', roles: ['admin'] });
  const payload = await verifyAccessToken(t);
  assert.equal(payload.sub, 'u-alice');
  assert.deepEqual(payload.roles, ['admin']);
  assert.equal(payload.iss, 'aico-demo');
});

test('jwt: round-trip refresh token', async () => {
  const t = await mintRefreshToken({ sub: 'u-bob' });
  const payload = await verifyRefreshToken(t);
  assert.equal(payload.sub, 'u-bob');
});

test('jwt: revoked jti throws TOKEN_REVOKED', async () => {
  _resetRevocations();
  const t = await mintAccessToken({ sub: 'u-alice', roles: ['admin'] });
  const payload = await verifyAccessToken(t);
  revokeJti(payload.jti);
  await assert.rejects(() => verifyAccessToken(t), e => e.code === 'TOKEN_REVOKED');
});

test('jwt: tampered token throws', async () => {
  const t = await mintAccessToken({ sub: 'u-alice', roles: ['admin'] });
  const tampered = t.slice(0, -3) + 'xxx';
  await assert.rejects(() => verifyAccessToken(tampered));
});
