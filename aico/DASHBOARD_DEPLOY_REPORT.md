# Dashboard Deploy Report

**Date**: 2026-05-23
**Trigger**: browser `/` was returning 404 against staging
**Outcome**: `/` now returns service JSON; `/status` renders HTML dashboard; container healthy

---

## Container

| | |
|---|---|
| Name | `aico-staging` |
| Image | `aico-demo:0.2.1-dashboard` (also tagged `aico-demo:0.2.1-dashboard-c5428c1`) |
| Digest | `sha256:a94bc542e35a12a5a128fb01488246553f41a3aa9b93e68ddf868d8546aa12bb` |
| Status | `Up, healthy` (Docker HEALTHCHECK passes) |
| Ports | `0.0.0.0:7001 → 3000` |
| Restart | `unless-stopped` |
| Logs | `docker logs aico-staging` — JSON-line access log |

---

## Live endpoints (validated this run)

| Method | Path | Status | Body type | Notes |
|---|---|---|---|---|
| GET  | `/`              | 200 | JSON | `{service, status, version, links}` |
| GET  | `/health`        | 200 | JSON | unchanged contract; `features` now includes `dashboard` |
| GET  | `/status`        | 200 | HTML | minimal dashboard (no JS, no CDN); uptime, version, features, endpoints list |
| GET  | `/me`            | 401/200 | JSON | Bearer required |
| POST | `/auth/login`    | 200/401 | JSON | unchanged |
| POST | `/auth/refresh`  | 200/401 | JSON | unchanged |
| POST | `/auth/logout`   | 200 | JSON | unchanged |
| GET  | `/users`         | 200/401/403 | JSON | RBAC `user:read` |
| GET  | `/admin/audit`   | 200/401/403 | JSON | RBAC `admin:read` |
| GET  | `/<anything-else>` | 404 | **JSON** (was: HTML) | new fallback: `{error: not_found, method, path, hint}` |
| POST | `/<anything-else>` | 404 | **JSON** | same fallback covers all methods |

Live validation transcript (from the container at `http://127.0.0.1:7001`):

```
GET  /                    → 200  ct=application/json
                            {"service":"aico-demo","status":"running","version":"0.2.1-dashboard",
                             "links":{"health":"/health","status":"/status","login":"/auth/login"}}

GET  /health              → 200  features=[jwt, refresh-tokens, rbac, dashboard]

GET  /status              → 200  ct=text/html  bytes=1724

GET  /totally-not-a-route → 404  ct=application/json
                            {"error":"not_found","method":"GET","path":"/totally-not-a-route",
                             "hint":"see GET / for available endpoints"}

GET  /robots.txt          → 404  ct=application/json

POST /no-such             → 404  ct=application/json  (method="POST" in body)

POST /auth/login alice    → 200  {sub:"u-alice", roles:["admin"]}
GET  /admin/audit (alice) → 200
GET  /admin/audit (bob)   → 403  (RBAC enforced; bob = member)
```

---

## Tests

```
node --test test/auth.test.js test/server.test.js test/dashboard.test.js
   25 pass / 0 fail / 0 skipped
```

Breakdown:
- `test/auth.test.js`: 10 — unit (authenticate, RBAC perms, JWT round-trip, revocation, tamper)
- `test/server.test.js`: 8 — HTTP (login, refresh, RBAC 403, logout revocation, etc.)
- `test/dashboard.test.js`: **7 new** — `/`, `/status` (uptime present, features include `dashboard`), `/health` regression, GET 404, POST 404

---

## Request-log middleware

Every request emits one JSON line on stdout, captured by `docker logs aico-staging`. Sample from the live container:

```
{"t":"2026-05-23T10:32:38.590Z","method":"GET","path":"/robots.txt","status":404,"dur_ms":0,"ip":"172.17.0.1"}
{"t":"2026-05-23T10:32:38.604Z","method":"POST","path":"/no-such","status":404,"dur_ms":1,"ip":"172.17.0.1"}
{"t":"2026-05-23T10:32:38.623Z","method":"POST","path":"/auth/login","status":200,"dur_ms":2,"ip":"172.17.0.1"}
{"t":"2026-05-23T10:32:38.647Z","method":"GET","path":"/admin/audit","status":200,"dur_ms":4,"ip":"172.17.0.1"}
{"t":"2026-05-23T10:32:38.677Z","method":"GET","path":"/admin/audit","status":403,"dur_ms":1,"ip":"172.17.0.1"}
```

Fields: `t` (ISO8601), `method`, `path`, `status`, `dur_ms`, `ip`.

---

## Git changes

```
On branch aico/01HJWT6A117C6C
  c5428c1  feat(server): add GET / + GET /status dashboard + JSON 404 + request log
+ src/server.js                          (modified — 1 file)
+ test/dashboard.test.js                 (new — 7 tests)
```

Patch bundle still valid; regenerate with:
```
cd /root/Pro/aico-demo
git format-patch main --stdout > /root/Pro/agent/aico/artifacts/aico-jwt-feature.patch
```

---

## Architecture / contract preservation

- **JWT/RBAC/auth flow**: untouched. Same `requireAuth`, `requirePermission`, same `/auth/*` semantics.
- **Health endpoint**: same contract; `features` array grew by one (`dashboard`).
- **Tests**: all prior 18 still pass alongside the 7 new ones.
- **Rollback path**: `aico-demo:0.1.0-baseline` still in `docker images`. To revert: `docker rm -f aico-staging && docker run -d --name aico-staging -p 7001:3000 aico-demo:0.1.0-baseline`. Verified live both ways earlier this session.
- **Fail-closed**: 404 still returns 4xx, RBAC still returns 403, missing token still returns 401. No new bypass paths.

---

## Active Docker images

| Tag | Digest (short) | Purpose |
|---|---|---|
| `aico-demo:0.1.0-baseline` | 732734670c29 | rollback target |
| `aico-demo:0.2.0-jwt` | 145395a1c106 | initial JWT (pre-refresh-fix) |
| `aico-demo:0.2.0-jwt-fixed` | e3de6844a0b5 | JWT with refresh bug fix |
| **`aico-demo:0.2.1-dashboard`** | **a94bc542e35a** | **current `aico-staging`** |
| `aico-demo:0.2.1-dashboard-c5428c1` | a94bc542e35a | same image, sha-pinned tag |

---

## Browser check

```
$ open http://192.168.251.122:7001/
$ open http://192.168.251.122:7001/status
```

Both render in any browser. No more 404 at root.

---

## Operator commands

```bash
# tail live logs
docker logs -f aico-staging

# rollback to baseline
docker rm -f aico-staging
docker run -d --name aico-staging -p 7001:3000 --restart unless-stopped \
  aico-demo:0.1.0-baseline

# rollback to JWT-without-dashboard
docker rm -f aico-staging
docker run -d --name aico-staging -p 7001:3000 --restart unless-stopped \
  aico-demo:0.2.0-jwt-fixed

# forward again to dashboard
docker rm -f aico-staging
docker run -d --name aico-staging -p 7001:3000 --restart unless-stopped \
  aico-demo:0.2.1-dashboard
```
