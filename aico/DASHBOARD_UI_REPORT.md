# AICO Ops Console — Dashboard UI Report

**Date**: 2026-05-23
**URL**: `http://192.168.251.122:3001/`
**Container**: `aico-dashboard:0.1.0` — Next.js 14 standalone, ~228 MB image
**Status**: live, healthy, fetching real data from `aico-demo:0.3.0-dashboard-api`

---

## 1. Live containers

```
NAMES               IMAGE                           STATUS                  PORTS
aico-dashboard      aico-dashboard:0.1.0            Up · healthy            0.0.0.0:3001 → 3001
aico-staging        aico-demo:0.3.0-dashboard-api   Up · healthy            0.0.0.0:7001 → 3000
```

| Layer | Where | What |
|---|---|---|
| Frontend | `aico-dashboard:0.1.0` on `:3001` | Next.js 14 App Router · Tailwind · dark glassmorphism · 7 pages · SSE log stream |
| Backend  | `aico-demo:0.3.0-dashboard-api` on `:7001` | JWT auth + `/api/aico/*` state API + SSE log stream |
| AgentDB  | `/root/Pro/agent/aico/.swarm/memory.db` (host) | Bind-mounted into `aico-staging` at `/aico-state`; backend reads via `better-sqlite3` |

---

## 2. All 7 pages live

| Path | HTTP | Bytes | Purpose |
|---|---:|---:|---|
| `/`            | 200 | 4923 | Main dashboard — stats + agent activity + live event stream |
| `/login`       | 200 | 7453 | JWT login (alice/alice-pw demo creds prefilled) |
| `/agents`      | 200 | 5380 | 11-agent grid: layer pill, role, namespace, records, last write, health |
| `/tasks`       | 200 | 5374 | Task list + lifecycle inspector (vision → done) |
| `/deployments` | 200 | 5410 | Current deploy + history + plan/rollback inspector |
| `/memory`      | 200 | 5380 | Namespace + key browser, JSON viewer, live SSE log feed |
| `/settings`    | 200 | 5392 | Session info, backend health probe, logout |

---

## 3. Auth flow (end-to-end real)

```
1. Visit http://192.168.251.122:3001/  →  AuthGuard redirects to /login?next=/
2. Submit alice/alice-pw                →  POST http://192.168.251.122:7001/auth/login
3. Backend issues access + refresh JWT  →  stored in localStorage (aico_access, aico_refresh, aico_user)
4. AuthGuard now allows app routes      →  Sidebar shows "Signed in as u-alice" + admin pill
5. Each page-fetch attaches Bearer hdr  →  via lib/api.js request() helper
6. Logout (sidebar or Settings)         →  POST /auth/logout revokes jti, clears localStorage, redirects /login
```

**RBAC preserved end-to-end**:
- `/api/aico/audit` requires `admin:read`. Tested live:
  - alice (admin) → HTTP 200
  - bob (member) → HTTP 403

---

## 4. Real data the dashboard renders

Live `/api/aico/summary` payload right now:

```json
{
  "total_records":     37,
  "total_namespaces":  17,
  "total_bytes":       5802,
  "total_agents":      11,
  "total_tasks":       2,
  "total_deploys":     5,
  "pending_approvals": 1
}
```

The Main Dashboard shows these 4 cards: Agents (11), Active Tasks (2), Deployments (5), Memory records (37). The 11-agent table shows per-namespace record counts and health pills.

---

## 5. Realtime via SSE

`GET /api/aico/logs/stream` is a Server-Sent Events stream over a Bearer-auth'd HTTP connection. Sample measured this run:

```
events received in 3s: 22
```

(initial 5-minute back-fill burst + heartbeats every 2s)

**Why SSE, not WebSocket**: SSE works over the same HTTP server, needs no extra port, and the dashboard's data is uni-directional (server → client). `EventSource` doesn't support custom headers in browsers, so the dashboard uses `fetch()` with manual chunk parsing in `lib/api.js → streamLogs()` to attach the Bearer token.

---

## 6. New backend endpoints (added this run)

All `Bearer` required; `aico:*` namespaces only.

| Method | Path | Role | Returns |
|---|---|---|---|
| GET | `/api/aico/summary`              | `user:read`  | totals + 11-agent activity summary |
| GET | `/api/aico/agents`               | `user:read`  | all 11 agents + record_count + health |
| GET | `/api/aico/agents/:id`           | `user:read`  | single agent + recent keys |
| GET | `/api/aico/tasks`                | `user:read`  | every `aico:ceo:goal:*` with derived stage |
| GET | `/api/aico/tasks/:id`            | `user:read`  | full task lifecycle (vision, plan, qa, sec, devops, deploy) |
| GET | `/api/aico/deployments`          | `user:read`  | all `aico:deploy:result:*` |
| GET | `/api/aico/deployments/:id`      | `user:read`  | plan + rollback + verify + result |
| GET | `/api/aico/memory/namespaces`    | `user:read`  | namespace + count + last_update |
| GET | `/api/aico/memory/:ns`           | `user:read`  | keys (up to 200, recency-ordered) |
| GET | `/api/aico/memory/:ns/:key`      | `user:read`  | full JSON value |
| GET | `/api/aico/logs/stream`          | `user:read`  | **SSE** — initial back-fill + 2s polling |
| GET | `/api/aico/audit`                | `admin:read` | approvals + deploys + critical incidents |

---

## 7. Files added/modified

### New: `/root/Pro/aico-dashboard/` (Next.js 14)

```
app/
  layout.jsx                — root layout, sidebar shell, AuthGuard
  globals.css               — Tailwind + dark glassmorphism utilities
  page.jsx                  — Main dashboard
  login/page.jsx            — JWT login (Suspense-wrapped useSearchParams)
  agents/page.jsx           — 11-agent grid
  tasks/page.jsx            — task list + detail inspector
  deployments/page.jsx      — current + history + plan/rollback
  memory/page.jsx           — namespace/key browser + live SSE feed
  settings/page.jsx         — session + backend health + logout
components/
  Sidebar.jsx               — left nav, user widget, logout
  AuthGuard.jsx             — client-side route protection
  Stat.jsx                  — top-level stat card
  Pill.jsx                  — status pill
lib/
  api.js                    — auth helpers + AICO API client + SSE stream
Dockerfile                  — multi-stage standalone build (228MB final)
docker-compose.yml          — `docker compose up -d`
next.config.js              — standalone output + NEXT_PUBLIC_AICO_API
tailwind.config.js          — dark + glow + grid bg
postcss.config.js
jsconfig.json               — `@/` alias
```

Build output: **all 7 routes prerendered as static · 87–90 KB First Load JS per route**.

### Modified: `/root/Pro/aico-demo/` (backend)

```
+ src/aico/db.js            — better-sqlite3 readonly client; listNamespaces, listKeys, readEntry, recentEntries, stats
+ src/aico/agents.js        — 11-agent static registry
+ src/aico/routes.js        — /api/aico/* Express router (12 endpoints incl. SSE)
~ src/server.js             — mount /api/aico, add `cors`, bump version to 0.3.0-dashboard-api
~ package.json              — add `better-sqlite3` + `cors`
~ test/dashboard.test.js    — relax version regex
~ Dockerfile                — node:20-slim (better-sqlite3 native binding compatibility) + apt build-essential in deps stage
```

### Untouched

- All AICO plugin agents, commands, skills, hooks
- `ruflo-source/`
- Existing JWT/RBAC contract (every new endpoint runs through the same `requireAuth` + `requirePermission` chain)
- All 25 prior tests still pass

---

## 8. Validation transcript

```
═ tests (backend) ═
  25 pass / 0 fail

═ next build (frontend) ═
  ✓ Compiled successfully
  ✓ Generating static pages (10/10)
  Route (app)         Size  First Load JS
  ┌ ○ /               2.58 kB    89.7 kB
  ├ ○ /_not-found     873 B      88 kB
  ├ ○ /agents         2.05 kB    89.2 kB
  ├ ○ /deployments    2.72 kB    89.8 kB
  ├ ○ /login          2.17 kB    89.3 kB
  ├ ○ /memory         2.56 kB    89.7 kB
  ├ ○ /settings       2.2 kB     89.3 kB
  └ ○ /tasks          2.92 kB    90 kB

═ docker build ═
  aico-dashboard:0.1.0  228MB  (node:20-alpine + standalone output)

═ container start ═
  aico-dashboard  →  health: starting → healthy (in 2s)

═ end-to-end ═
  GET /                          200  (4923 bytes)
  GET /login                     200  (7453 bytes — contains "AICO" + "Ops Console")
  GET /agents                    200
  GET /tasks                     200
  GET /deployments               200
  GET /memory                    200
  GET /settings                  200
  POST /auth/login alice         200  {sub:"u-alice", roles:["admin"]}
  GET  /api/aico/summary         200  totals match DB (37 records, 17 namespaces)
  GET  /api/aico/logs/stream     SSE  22 events in 3s
  GET  /api/aico/audit  alice    200
  GET  /api/aico/audit  bob      403  (RBAC preserved)

═ backend URL baked into client bundles ═
  http://192.168.251.122:7001 appears in:
    .next/static/chunks/app/deployments/page-*.js
    .next/static/chunks/app/tasks/page-*.js
    .next/static/chunks/app/login/page-*.js
    (and all other client chunks)
```

---

## 9. Browser access

```
1. Open http://192.168.251.122:3001/      → redirects to /login?next=/
2. Username/password are prefilled with alice/alice-pw (admin)
3. Click "Sign in"                          → JWT issued, redirects to /
4. Main dashboard shows live stats          + agent grid + SSE event stream
5. Click "Agents"                           → 11 cards with role, namespace, records, health
6. Click "Tasks"                            → click any task to inspect full lifecycle
7. Click "Deployments"                      → current deploy + history + rollback steps
8. Click "Memory / Logs"                    → click namespace → key → JSON viewer + live stream
9. Click "Settings"                         → session + backend health probe + logout button
```

For demo users:
- `alice` / `alice-pw` — admin (full access, including /api/aico/audit)
- `bob`   / `bob-pw`   — member (everything except /api/aico/audit)
- `carol` / `carol-pw` — viewer (read-only)

---

## 10. Operator controls

```bash
# stop / restart dashboard
docker restart aico-dashboard
docker rm -f aico-dashboard
docker run -d --name aico-dashboard -p 3001:3001 \
  --restart unless-stopped aico-dashboard:0.1.0

# rebuild after frontend changes
cd /root/Pro/aico-dashboard
docker build -t aico-dashboard:0.1.0 \
  --build-arg NEXT_PUBLIC_AICO_API=http://192.168.251.122:7001 .

# tail dashboard logs
docker logs -f aico-dashboard

# tail backend access log (every dashboard fetch shows up here, including SSE polls)
docker logs -f aico-staging

# tear down everything
docker rm -f aico-dashboard aico-staging
```

---

## 11. Known limitations (honest)

| Limitation | Why | Closeable by |
|---|---|---|
| Deploy rollback button shows but is disabled | rollback API endpoint not yet exposed (rollback-checkpoint.sh runs on host) | Add `POST /api/aico/deployments/:id/rollback` that shells to the script |
| Token refresh not automatic | dashboard uses access only; relies on operator to log in again after 15min | Add a fetch interceptor that catches 401 and calls `/auth/refresh` |
| Approve/reject buttons on tasks page absent | `/api/aico/approvals` write endpoint not yet exposed | Add `POST /api/aico/approvals` mapping to the approval-gate contract |
| AgentDB mount runs container as root | `node` user (uid 1000) can't read host root-owned files even at mode 644 | `chown node-uid` on host OR copy DB at container start |
| Charts are tabular, not graphical | scope cut for v0.1 | add `recharts` or similar; data is already there in the API |
| WebSocket support | SSE chosen for simplicity (no extra port, no upgrade dance) | swap `streamLogs()` to `new WebSocket(...)` against a new `/ws/logs` route |
| `next@14.2.18` deprecation warning | npm flagged a security advisory mid-install | bump to `14.2.x` patch when available |

---

## 12. Visual character

- **Theme**: dark (forced via `<html class="dark">`)
- **Background**: layered radial gradients (indigo + teal) over `#0a0e1a`
- **Cards**: `rgba(255,255,255,0.04)` + `backdrop-filter: blur(12px) saturate(140%)` + thin white border
- **Pills**: ok (emerald), warn (amber), fail (rose), idle (slate), info (indigo)
- **Mono columns**: namespaces, keys, task IDs, image SHAs
- **Sidebar**: 256px, sticky, with role pills and inline logout

Glassmorphism is intentionally light — readable in daylight, no chrome heaviness.
