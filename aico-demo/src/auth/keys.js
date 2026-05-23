import { createSecretKey, randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync, chmodSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

// JWT signing keys — MUST be stable across container restarts, otherwise every
// browser session is invalidated the moment the backend recycles.
//
// Resolution order:
//   1. AICO_ACCESS_SECRET / AICO_REFRESH_SECRET env vars (preferred for prod)
//   2. AICO_SECRETS_PATH file (default /aico-state/secrets.json) — created on
//      first start, reused on subsequent restarts
//   3. Ephemeral per-process secrets (LOUD warning) — only when both the env
//      vars are missing AND the secrets path is unwritable
//
// Switching from in-memory `generateSecret()` to env/file-backed `createSecretKey()`
// because the prior implementation rebuilt the key every process start and
// silently invalidated every outstanding JWT.

const SECRETS_PATH = process.env.AICO_SECRETS_PATH || '/aico-state/secrets.json';

function resolveSecrets() {
  if (process.env.AICO_ACCESS_SECRET && process.env.AICO_REFRESH_SECRET) {
    return {
      source: 'env',
      access: process.env.AICO_ACCESS_SECRET,
      refresh: process.env.AICO_REFRESH_SECRET,
    };
  }
  try {
    const raw = readFileSync(SECRETS_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed.access && parsed.refresh) {
      return { source: `file:${SECRETS_PATH}`, ...parsed };
    }
  } catch { /* fall through to generation */ }

  // Try to generate and persist
  const fresh = {
    access:  randomBytes(48).toString('hex'),
    refresh: randomBytes(48).toString('hex'),
    created_at: new Date().toISOString(),
  };
  try {
    mkdirSync(dirname(SECRETS_PATH), { recursive: true });
    writeFileSync(SECRETS_PATH, JSON.stringify(fresh, null, 2));
    chmodSync(SECRETS_PATH, 0o600);
    return { source: `generated-and-persisted:${SECRETS_PATH}`, ...fresh };
  } catch (e) {
    // Cannot persist — emit a loud warning. Tokens will die on next restart.
    console.warn(`[aico-auth] EPHEMERAL SECRETS — cannot write ${SECRETS_PATH}: ${e.message}. Set AICO_ACCESS_SECRET + AICO_REFRESH_SECRET env vars, or grant write access.`);
    return { source: 'ephemeral', ...fresh };
  }
}

const SECRETS = resolveSecrets();
console.log(`[aico-auth] secrets source: ${SECRETS.source}`);

const accessKey  = createSecretKey(Buffer.from(SECRETS.access,  'hex'));
const refreshKey = createSecretKey(Buffer.from(SECRETS.refresh, 'hex'));

export async function getAccessSecret()  { return accessKey; }
export async function getRefreshSecret() { return refreshKey; }
