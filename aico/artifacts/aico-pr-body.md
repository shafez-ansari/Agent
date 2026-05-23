## Summary
JWT auth module with refresh tokens + RBAC for the aico-demo target repo. Generated and validated autonomously by AICO.

## Implementation
- HS256-signed JWTs with `iss`/`aud`/`jti` claims
- Access TTL 15 min, refresh TTL 14 days (env-overridable)
- In-memory `jti` revocation set (POST /auth/logout invalidates the access token)
- 3-tier RBAC: `admin` (full) / `member` (`user:*`) / `viewer` (`user:read`)
- Express middleware: `requireAuth` + `requirePermission(perm)`
- Docker: `node:20-alpine`, non-root user, `HEALTHCHECK` directive

## Endpoints
| Method | Path | Auth |
|---|---|---|
| POST | /auth/login    | none |
| POST | /auth/refresh  | none (consumes refresh token) |
| POST | /auth/logout   | requireAuth |
| GET  | /me            | requireAuth |
| GET  | /users         | requireAuth + `user:read` |
| GET  | /admin/audit   | requireAuth + `admin:read` |
| GET  | /health        | none |

## Test plan
- [x] 10 unit tests (authenticate, RBAC perms, JWT round-trip, revocation, tamper) — `test/auth.test.js`
- [x] 7 HTTP tests via in-process server (login, refresh round-trip, RBAC 403, logout revocation) — `test/server.test.js`
- [x] 3 real curl health checks against staging container `aico-staging:7001` (`/health`, `/auth/login`, RBAC 403 enforcement)
- [x] Rollback verified: docker swap to `aico-demo:0.1.0-baseline` + `/health` returns `v0.1.0`, swap back to JWT + `/health` returns `v0.2.0-jwt`
- [x] AgentDB persistence verified across CLI process boundaries (file-backed `.swarm/memory.db` + `ruvector.db`)

## AICO audit trail
- task_id: `01HJWT6A117C6C`
- audit dump: `/tmp/aico-audit-jwt/audit-*.jsonl` (SHA-256 sidecar verified)
- approval record: `aico:approval:01HJWT6A117C6C` (TTL 1h, target=staging)
- checkpoints: `ckpt-001` (pre-deploy), `ckpt-002` (post-deploy)

## Bugs caught and fixed during the live workflow
1. `/auth/refresh` 401'd because the route called `authenticate(username, undefined)` which threw `ERR_INVALID_ARG_TYPE` from `sha256(undefined)`. Fix: skip `authenticate`, use `rolesFromSub` directly. Regression test added.
2. `node --test test/` doesn't auto-walk the directory on this node version. Fix: switch to glob `test/*.test.js`.
3. `app.listen()` runs at import time → test file failed with `EADDRINUSE`. Fix: guard with `import.meta.url === ...argv[1]`.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
