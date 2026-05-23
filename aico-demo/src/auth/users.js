import { createHash } from 'node:crypto';

// In-memory user store for the demo. Real impl would talk to a DB.
const USERS = new Map([
  ['alice', { sub: 'u-alice', password_sha256: sha256('alice-pw'),  roles: ['admin'] }],
  ['bob',   { sub: 'u-bob',   password_sha256: sha256('bob-pw'),    roles: ['member'] }],
  ['carol', { sub: 'u-carol', password_sha256: sha256('carol-pw'),  roles: ['viewer'] }],
]);

export function sha256(s) { return createHash('sha256').update(s).digest('hex'); }

export function authenticate(username, password) {
  const u = USERS.get(username);
  if (!u) return null;
  if (u.password_sha256 !== sha256(password)) return null;
  return { sub: u.sub, roles: u.roles };
}
