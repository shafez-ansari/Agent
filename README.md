# Agent — AICO Autonomous Engineering System

Real autonomous AI engineering system built on top of [Ruflo / claude-flow](https://github.com/ruvnet/ruflo).

## Three components

| Dir | Stack | Purpose |
|---|---|---|
| [`aico/`](./aico) | Claude Code plugin marketplace | The AICO system — 4 plugins (executive, delivery, ops, dashboard), 11 agents, 11 slash commands, 9 skills, hooks, scripts, CI workflows, hardening reports |
| [`aico-demo/`](./aico-demo) | Node 20 + Express + jose | Real JWT auth backend with refresh + RBAC. Also exposes `/api/aico/*` state + SSE for the dashboard, and `/api/aico/command*` for the Command Center. Backed by SQLite-stored AgentDB. |
| [`aico-dashboard/`](./aico-dashboard) | Next.js 14 + Tailwind | Web ops console — 8 pages (Dashboard, Command Center, Agents, Tasks, Deployments, Memory/Logs, Settings, Login). Dark glassmorphism. JWT login with auto-refresh. SSE live event stream. |

## Architecture (one-liner)

```
Browser  ──── Next.js dashboard (3001)  ──── Express API + AgentDB SQLite (7001)
                                              │
                                              └── /api/aico/* reads AICO memory namespaces
                                                  written by the AICO plugin agents
                                                  (which run inside Claude Code sessions)
```

The AICO plugin (`aico/`) defines the **agents and lifecycle** (CEO → CTO → Product/Business → FE/BE/UX/QA → Security/DevOps → Deploy, gated by the approval workflow). The plugin's agents write to AgentDB namespaces (`aico:ceo:*`, `aico:cto:*`, ...). The backend (`aico-demo/`) exposes those namespaces as a REST + SSE API. The frontend (`aico-dashboard/`) renders them.

## Quick start (full stack, local)

```bash
# 0. Prerequisites: node 20, docker, gh (optional), jq
#    Plus a Claude Code session to actually spawn the AICO agents.

# 1. Backend (JWT auth + AICO state API)
cd aico-demo
npm install
npm test                                    # 25/25 unit + HTTP tests
docker build -t aico-demo:dev .
docker run -d --name aico-staging -p 7001:3000 --user root \
  -v $(pwd)/.swarm:/aico-state \
  -v /var/run/docker.sock:/var/run/docker.sock \
  aico-demo:dev

# 2. Frontend (Next.js dashboard)
cd ../aico-dashboard
npm install
NEXT_PUBLIC_AICO_API=http://localhost:7001 npm run build
docker build -t aico-dashboard:dev \
  --build-arg NEXT_PUBLIC_AICO_API=http://localhost:7001 .
docker run -d --name aico-dashboard -p 3001:3001 aico-dashboard:dev

# 3. Open http://localhost:3001 — sign in with alice/alice-pw (admin)

# 4. Install the AICO plugin in your Claude Code session
cd ../aico
# /plugin marketplace add ruvnet/ruflo
# /plugin install ruflo-core@ruflo ruflo-swarm@ruflo ruflo-agentdb@ruflo
# /plugin marketplace add <path-to-this-repo>/aico
# /plugin install aico-executive@aico aico-delivery@aico aico-ops@aico aico-dashboard@aico
```

## Documentation (in `aico/`)

- [`docs/ARCHITECTURE.md`](./aico/docs/ARCHITECTURE.md) — full layer diagram + module map
- [`docs/memory-namespaces.md`](./aico/docs/memory-namespaces.md) — per-agent namespace contract
- [`docs/ROADMAP.md`](./aico/docs/ROADMAP.md) — phase-by-phase delivery
- [`RUNTIME_REPORT.md`](./aico/RUNTIME_REPORT.md) — original operationalization (75% readiness)
- [`HARDENING_REPORT.md`](./aico/HARDENING_REPORT.md) — readiness 75% → 95% (rate limit, audit, rollback, verify)
- [`SECURITY_REPORT.md`](./aico/SECURITY_REPORT.md) — fail-closed chain, secrets, RBAC
- [`PRODUCTION_READINESS.md`](./aico/PRODUCTION_READINESS.md) — 57/60 score breakdown
- [`REAL_DEPLOYMENT_REPORT.md`](./aico/REAL_DEPLOYMENT_REPORT.md) — JWT module built + deployed via AICO
- [`LIVE_STAGING_STATUS.md`](./aico/LIVE_STAGING_STATUS.md) — staging container ops
- [`AUTONOMOUS_EXECUTION_REPORT.md`](./aico/AUTONOMOUS_EXECUTION_REPORT.md) — autonomous workflow log
- [`DASHBOARD_DEPLOY_REPORT.md`](./aico/DASHBOARD_DEPLOY_REPORT.md) — root URL / status / 404 / request log
- [`DASHBOARD_UI_REPORT.md`](./aico/DASHBOARD_UI_REPORT.md) — Next.js dashboard buildout
- [`COMMAND_CENTER_REPORT.md`](./aico/COMMAND_CENTER_REPORT.md) — natural-language command execution
- [`AUTH_FIX_REPORT.md`](./aico/AUTH_FIX_REPORT.md) — persistent JWT secrets + auto-refresh
- [`artifacts/aico-jwt-feature.patch`](./aico/artifacts/aico-jwt-feature.patch) — applicable patch
- [`artifacts/aico-pr-body.md`](./aico/artifacts/aico-pr-body.md) — PR body template

## What's NOT in this repo

- `ruflo-source/` — the upstream [Ruflo](https://github.com/ruvnet/ruflo) marketplace; clone separately when you want it
- `node_modules/`, `.next/`, `dist/` — install with `npm install`
- AgentDB files (`.swarm/memory.db`, `*.rvf`) — runtime state, created on first run
- `secrets.json` — JWT secrets file (auto-created or set `AICO_ACCESS_SECRET`/`AICO_REFRESH_SECRET` env vars)
- `.env` — never committed

## Demo credentials

| User | Password | Roles |
|---|---|---|
| `alice` | `alice-pw` | `admin` (all access incl. `/api/aico/audit`, deploy/rollback commands) |
| `bob` | `bob-pw` | `member` (no audit, no deploy) |
| `carol` | `carol-pw` | `viewer` (read-only) |

## License

MIT (inherits from upstream Ruflo).
