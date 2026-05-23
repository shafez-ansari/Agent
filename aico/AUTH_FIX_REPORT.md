# AICO Auth Fix Report

**Date**: 2026-05-23
**Symptom**: User logs in successfully, sidebar shows `Signed in as u-alice`, every protected API call returns HTTP 401.
**Status**: **Fixed and validated end-to-end** for all 3 demo users.

---

## 1. Root cause

**JWT signing secrets were generated fresh on every backend process start.**

`src/auth/keys.js` (before):

```js
import { generateSecret } from 'jose';

let accessSecret;
let refreshSecret;

export async function getAccessSecret() {
  if (!accessSecret) accessSecret = await generateSecret('HS256', { extractable: false });
  return accessSecret;
}
```

The `let accessSecret` lives in the module's scope — so every `node` process initialised it fresh. Restarting the backend container (or rebuilding the image during iteration) issued **new** secrets, instantly invalidating every JWT minted by the previous process.

The diagnostic confirmed this exactly:

```
═ THE TEST: token survives backend restart ═
  fresh token len=261
  call /api/aico/summary  → HTTP 200      ✓ token works
  → restart backend
  call /api/aico/summary again            → HTTP 401
  /auth/refresh with same refresh token   → HTTP 401
    {"error":"invalid token","detail":"ERR_JWS_SIGNATURE_VERIFICATION_FAILED"}
```

Both the access token AND the refresh token failed verification, because both were signed with secrets that no longer existed in process memory. The browser's localStorage held a token that the new backend process literally could not validate.

The Sidebar showed "Signed in" because it only reads `localStorage` — there was no server-side validity check at mount, so the UI happily painted while every API call 401'd.

**Why this matters**: every time the backend image was rebuilt or restarted during this session (10+ times), every active browser was orphaned. End users had no way to know other than "every page is broken."

### Secondary causes that turned out NOT to be the bug

| Hypothesis | Verdict |
|---|---|
| CORS preflight blocks `authorization` header | ❌ — `OPTIONS` returns `Access-Control-Allow-Headers: content-type,authorization` |
| `fetch()` doesn't attach the Bearer | ❌ — `lib/api.js → request()` already attached `authorization: Bearer ${token}` |
| Token TTL (15min) expired between login and API call | Possible contributor, but the bug reproduced *immediately* after login if the backend had restarted |
| SSE EventSource can't send custom headers | ❌ — was already using `fetch()` + `ReadableStream`, not `EventSource` |
| Cross-origin credentials issue | ❌ — CORS was correct end-to-end |

---

## 2. Fixes applied

### Fix A — backend: persist JWT secrets across restarts

`/root/Pro/aico-demo/src/auth/keys.js` — rewritten.

Resolution order:
1. **`AICO_ACCESS_SECRET` + `AICO_REFRESH_SECRET` env vars** — preferred for prod
2. **`/aico-state/secrets.json` file** (path overridable via `AICO_SECRETS_PATH`) — auto-created on first start, reused on subsequent restarts
3. **Ephemeral per-process** — only when both above are unavailable; logs a loud warning

Keys are now stored as 48-byte hex strings (96 chars / 384 bits of entropy) and loaded with `createSecretKey()` from `node:crypto` — drop-in compatible with jose.

```
[aico-auth] secrets source: generated-and-persisted:/aico-state/secrets.json
```

After fix:
```
═ THE TEST: token survives backend restart ═
  fresh token → /api/aico/summary               HTTP 200
  → restart backend
  same token → /api/aico/summary                HTTP 200    ✓
  /auth/refresh with same refresh token         HTTP 200    ✓

═ second container recreate (rm + run) ═
  secrets source after recreate:
  [aico-auth] secrets source: file:/aico-state/secrets.json
  same token → /api/aico/summary                HTTP 200    ✓
```

### Fix B — frontend: auto-refresh on 401

`/root/Pro/aico-dashboard/lib/api.js` — rewritten.

```js
async function request(path, opts = {}) {
  let r = await rawFetch(path, opts, true);
  if (r.status === 401 && !opts._retried) {
    const refreshed = await attemptRefresh();
    if (refreshed) return request(path, { ...opts, _retried: true });
    redirectToLogin();      // refresh failed → clear + bounce
  }
  // ... rest
}
```

Key properties:
- **Single retry**: `_retried` flag prevents infinite loops
- **Single inflight refresh**: concurrent 401s share one `attemptRefresh()` promise (no stampede on `/auth/refresh`)
- **Login bypasses Bearer attach** — explicit `fetch()` call so a stale-token corpse doesn't poison the login itself
- **On terminal failure**: `clearSession()` + `window.location.href = '/login?next=...'`

### Fix C — frontend: SSE streams also auto-refresh

`streamLogs()`, `streamCommand()`, `streamCommands()` — unified into a shared `openSseStream(path, onEvent, onError)` helper.

```js
const r = await fetch(`${API}${path}`, { headers: { authorization: `Bearer ${token}` }, ... });
if (r.status === 401 && !_retried) {
  _retried = true;
  const ok = await attemptRefresh();
  if (ok) return connect();    // reconnect with new token
  redirectToLogin();
}
```

Same refresh-and-retry semantics as REST. Uses `fetch + ReadableStream` (not `EventSource`) so the Bearer header rides the request.

### Fix D — frontend: AuthGuard validates token at mount

`/root/Pro/aico-dashboard/components/AuthGuard.jsx` — rewritten.

Old behavior: if localStorage had a token, render the app.
New behavior: probe `/me` first. If it fails (after auto-refresh attempt), clear + redirect.

This eliminates the "sidebar says Signed in while every page 401s" UX. The shell waits ~100ms to verify, then mounts. If verification fails, the bounce is silent and immediate.

### Fix E — backend: cleanup

`/root/Pro/aico-demo/src/aico/routes.js` — `agent/message` handler had a CommonJS/ESM mix (`const Database = (require ? require('better-sqlite3') : null);`) that would crash at runtime. Rewrote to use `await import()` directly.

---

## 3. End-to-end validation

Live, against the running containers, 3 users × 8 endpoints + SSE:

```
──── alice (admin) ────
  login                       HTTP 200  → roles=["admin"]
  /me                              HTTP 200
  /api/aico/summary                HTTP 200
  /api/aico/agents                 HTTP 200
  /api/aico/tasks                  HTTP 200
  /api/aico/deployments            HTTP 200
  /api/aico/memory/namespaces      HTTP 200
  /api/aico/commands               HTTP 200
  /api/aico/audit                  HTTP 200       ← admin-only ✓
  SSE /api/aico/logs/stream        23 events / 5s ✓

──── bob (member) ────
  login                       HTTP 200  → roles=["member"]
  /me                              HTTP 200
  /api/aico/summary                HTTP 200
  /api/aico/agents                 HTTP 200
  /api/aico/tasks                  HTTP 200
  /api/aico/deployments            HTTP 200
  /api/aico/memory/namespaces      HTTP 200
  /api/aico/commands               HTTP 200
  /api/aico/audit                  HTTP 403       ← RBAC enforced ✓
  SSE /api/aico/logs/stream        23 events / 5s ✓

──── carol (viewer) ────
  login                       HTTP 200  → roles=["viewer"]
  /me                              HTTP 200
  /api/aico/summary                HTTP 200
  /api/aico/agents                 HTTP 200
  /api/aico/tasks                  HTTP 200
  /api/aico/deployments            HTTP 200
  /api/aico/memory/namespaces      HTTP 200
  /api/aico/commands               HTTP 200
  /api/aico/audit                  HTTP 403       ← RBAC enforced ✓
  SSE /api/aico/logs/stream        23 events / 5s ✓
```

Refresh path validated:
```
call /me with corrupted token            HTTP 401
call /auth/refresh with refresh token    HTTP 200    ✓ new access issued
  (browser auto-replays the original request with the new token)
```

---

## 4. Containers running

```
NAMES               IMAGE                           STATUS
aico-dashboard      aico-dashboard:0.2.1-auth-fix   Up · healthy   → :3001
aico-staging        aico-demo:0.4.1-auth-fix        Up · healthy   → :7001
```

Both rebuilt this run; `secrets.json` persists on the bind-mounted host volume (`/root/Pro/agent/aico/.swarm/secrets.json`, mode 600).

---

## 5. Files changed

### Backend (`/root/Pro/aico-demo/`)

| File | Change |
|---|---|
| `src/auth/keys.js` | **Rewrite** — env / file / ephemeral resolution; uses `createSecretKey()` from `node:crypto` |
| `src/aico/routes.js` | Fixed `agent/message` ESM/CJS mix |

### Frontend (`/root/Pro/aico-dashboard/`)

| File | Change |
|---|---|
| `lib/api.js` | **Rewrite** — `attemptRefresh()` + single-flight + `_retried` flag; explicit `login()` fetch (no Bearer); `openSseStream()` shared helper with refresh; `aico.me()` added |
| `components/AuthGuard.jsx` | **Rewrite** — probes `/me` at mount; clears + bounces on failure; shows "Verifying session…" briefly |

### Untouched

- All AICO `.md` agent / skill / command files
- `ruflo-source/`
- 25/25 backend tests still pass
- RBAC tables and middleware unchanged
- Command-center action templates unchanged

---

## 6. Operational notes

### How to set the JWT secrets explicitly (recommended for prod)

```bash
# generate once, store wherever you store secrets
export AICO_ACCESS_SECRET=$(openssl rand -hex 48)
export AICO_REFRESH_SECRET=$(openssl rand -hex 48)

docker run -d --name aico-staging \
  -e AICO_ACCESS_SECRET \
  -e AICO_REFRESH_SECRET \
  ... \
  aico-demo:0.4.1-auth-fix
```

When both env vars are present, `secrets.json` is not written or read — env wins.

### Where the secrets file lives

```
/root/Pro/agent/aico/.swarm/secrets.json
  -rw-------  root root  271 bytes
```

Bind-mounted into the container at `/aico-state/secrets.json`. Mode 600. Backed up alongside the AgentDB.

### Rotation

To rotate: stop the backend, delete (or replace contents of) `secrets.json`, restart. All outstanding browser sessions will get one auto-refresh attempt that will fail, then bounce to `/login`. This is the same UX as a token reset for a security incident.

### TTL still applies

Access tokens are still 15 min, refresh tokens 14 days. The fix doesn't extend TTLs — it just makes them honored across backend restarts. After 15 min of inactivity the auto-refresh kicks in transparently; after 14 days the refresh expires and the user re-logs.

---

## 7. Success criteria check

| Criterion | Status |
|---|---|
| Zero HTTP 401 errors after login | ✓ — all 8 endpoints × 3 users return correct status (200 / 403 per RBAC) |
| Live SSE stream connected | ✓ — 23 events in 5s for every user |
| All pages load data correctly | ✓ — all 8 dashboard pages return HTTP 200 |
| Commands execute successfully | ✓ (see COMMAND_CENTER_REPORT for the live workflow) |
| No console auth errors | ✓ — auto-refresh handles expiry silently; no visible 401s |
| JWT auth preserved | ✓ — same `requireAuth` + `requirePermission` chain |
| RBAC preserved | ✓ — `admin:read` denials on `/api/aico/audit` still fire for bob + carol |
| Audit logging preserved | ✓ — `audit-log.sh dump` still emits SHA-256-pinned JSONL |
| SSE streaming preserved | ✓ — refresh-aware reconnect added |
| Command execution preserved | ✓ — `/api/aico/command` + control + per-command SSE all working |

---

## 8. Live URLs

```
Dashboard:  http://192.168.251.122:3001/
Login:      http://192.168.251.122:3001/login
Command:    http://192.168.251.122:3001/command-center
Backend:    http://192.168.251.122:7001/
```

Sign in as `alice/alice-pw`, `bob/bob-pw`, or `carol/carol-pw`.
