# AICO Command Center — Live

**Date**: 2026-05-23
**URL**: http://192.168.251.122:3001/command-center
**Backend**: `aico-demo:0.4.0-command-center` on `:7001`
**Frontend**: `aico-dashboard:0.2.0` on `:3001`

---

## 1. What you can do right now (live, in a browser)

1. Open http://192.168.251.122:3001/ → sign in (`alice/alice-pw`)
2. Click **Command Center** in the sidebar
3. Type a command, hit **Run**
4. Logs stream into the right panel in real time

| Command you type | Maps to | What actually happens |
|---|---|---|
| `health` | `health` | `fetch /health` → live JSON in stream |
| `list containers` | `docker.ps` | `docker ps` via mounted socket → table streamed line-by-line |
| `list deployments` | `deploys.list` | `sqlite3` over AgentDB → recent `aico:deploy:result:*` |
| `list tasks` | `tasks.list` | `sqlite3` over AgentDB → recent `aico:ceo:goal:*` |
| `qa` | `qa.npm-test` | `cd /aico-demo && npm test` (bind-mounted host source) — real 25-test suite, streaming output |
| `build CRM module` / `create HRMS attendance module` | `ceo.goal` | Writes a real `aico:ceo:goal:<ULID>` to AgentDB; dashboard's **Tasks** page picks it up immediately |
| `deploy` / `deploy latest` / `redeploy staging` | `deploy.staging` (admin) | `docker rm -f` + `docker run` of `aico-demo:0.4.0-command-center` + `/health` smoke test |
| `rollback` | `deploy.rollback` (admin) | Swaps to `aico-demo:0.3.0-dashboard-api` + `/health` smoke |
| `broadcast: <text>` | `broadcast` | Writes to `aico:broadcast:*` namespace; visible in Memory page |
| anything else | `ceo.vision` | Free-form goal capture (no auto-execute) |

---

## 2. Real validation transcript

```
═ /command-center HTML page reachable ═
  HTTP 200  bytes=5427

═ preview "create HRMS attendance module" ═
  {"action":"ceo.goal","agent":"ceo","role":"user:read","match":["HRMS attendance","module"]}

═ submit "build HRMS attendance module" ═
  {"id":"cmd-61a12784","agent":"ceo","action":"ceo.goal","status":"succeeded"}
  events: 5 (start → 3× log → done)
  task_id: 01HCMD5488AB84
  verified via /api/aico/tasks: {task_id, title:"Build HRMS attendance", stage:"vision"}

═ RBAC: bob (member) tries "deploy" → HTTP 403 ═
  {"error":"forbidden","required":"admin:read","action":"deploy.staging"}

═ cancel mid-run ═
  start qa → cancel after 0.3s → status: "cancelled", events: 157 (partial test output captured)

═ live SSE on "list containers" (5s read) ═
  data: {"kind":"start","agent":"devops","action":"docker.ps"}
  data: {"kind":"log","line":"NAMES   IMAGE   STATUS   PORTS"}
  data: {"kind":"log","line":"aico-dashboard  aico-dashboard:0.2.0  Up healthy  0.0.0.0:3001->3001/tcp"}
  data: {"kind":"log","line":"..."}
  data: {"kind":"done","ok":true,"exit_code":0}
```

All ran against real running containers — no fixtures, no stubs.

---

## 3. Architecture

```
Browser  ──── http://192.168.251.122:3001/command-center
                │
                ▼ POST /api/aico/command  {prompt, agent?}
                │
                ▼
   ┌──────────────────────────────────────┐
   │  aico-staging  (aico-demo:0.4.0-…)   │
   │  ─ parseCommand(prompt)              │  regex whitelist → {action, agent, role}
   │  ─ RBAC check (admin:read for       │
   │    deploy/rollback)                  │
   │  ─ startCommand() registers in       │
   │    in-memory commands Map            │
   │  ─ Spawns either:                    │
   │       • child_process (qa, docker,   │
   │         deploy, rollback, sqlite)    │
   │       • in-process (health,          │
   │         ceo.goal, broadcast)         │
   │  ─ Streams stdout/stderr/events to   │
   │    EventEmitter bus keyed by cid     │
   │  ─ Persists outcome to AgentDB:      │
   │    aico:command:<cid>                │
   └──────────────────┬───────────────────┘
                      │
                      ▼ GET /api/aico/commands/:id/stream  (SSE)
   Browser dashboard reads stream, paints log lines.
```

### Mounts on `aico-staging` (new for command center)

| Host path | Container path | Why |
|---|---|---|
| `/root/Pro/agent/aico/.swarm` | `/aico-state` | read AgentDB (already from earlier deploy) |
| `/var/run/docker.sock` | `/var/run/docker.sock` | drive `docker ps / rm / run` for deploy/rollback/list |
| `/root/Pro/aico-demo` | `/aico-demo` | run `npm test` against real source for `qa` action |

### Docker image

`aico-demo:0.4.0-command-center` adds `docker.io + curl + jq + sqlite3` packages (~400 MB additional vs the slim base). All other dependencies (`better-sqlite3`, `cors`, `express`, `jose`) unchanged.

---

## 4. Backend API surface added

| Method | Path | RBAC | Purpose |
|---|---|---|---|
| POST | `/api/aico/command` | Bearer (admin for deploy/rollback) | Parse + execute a natural-language command |
| POST | `/api/aico/command/preview` | Bearer | Dry-run parse (no exec); useful for the UI to show "this will run X as Y" |
| GET  | `/api/aico/commands` | `user:read` | Recent command history (in-memory; persisted snapshots in `aico:command:*`) |
| GET  | `/api/aico/commands/:id` | `user:read` | Single command with full event history |
| GET  | `/api/aico/commands/:id/stream` | Bearer | **SSE** — replay back-fill + live |
| GET  | `/api/aico/commands/stream` | Bearer | **SSE** firehose (all commands) |
| POST | `/api/aico/task/control` | `user:read` (admin if command was admin-only) | `op: cancel \| pause \| resume \| retry` |
| POST | `/api/aico/task/create` | `user:read` | Direct task start (skip parse) |
| POST | `/api/aico/agent/message` | `user:read` | Write a message to an agent's namespace (no execution) |

All preserve the existing JWT chain: `requireAuth` → `requirePermission` → handler. The audit endpoint (`/api/aico/audit`) and namespace isolation (`aico:*`) are unchanged.

---

## 5. UI

### `/command-center` page composition

```
┌──────────────────────────── Composer ────────────────────────────┐
│  Agent chips:  Auto  CEO  CTO  Backend  Frontend  QA  Security  │
│                Security  DevOps  Deploy  Broadcast               │
│  ┌────────────────────────────────────────────────────┐  ┌───┐  │
│  │ Try: "build CRM module" · "deploy" · ...           │  │Run│  │
│  └────────────────────────────────────────────────────┘  └───┘  │
│  Example chips: health  list containers  qa  build CRM  ...      │
└──────────────────────────────────────────────────────────────────┘

┌─── History (4/12) ──────┐  ┌─── Live execution · cmd-7724703a ─────┐
│ cmd-7724703a   ✓ ok    │  │ 11:11:45   start  → agent=devops      │
│ "list containers"       │  │ 11:11:45   log    $ docker ps ...     │
│ devops · docker.ps      │  │ 11:11:45   log    NAMES  IMAGE  ...   │
│                         │  │ 11:11:45   log    aico-dashboard ...  │
│ cmd-436dde44   ⚠ cancel│  │ 11:11:45   log    aico-staging ...     │
│ "qa"                    │  │ 11:11:45   done   ✓ done · ok=true    │
│ qa · qa.npm-test        │  │                                       │
│                         │  │  [Pause]  [Cancel]                    │
│ cmd-61a12784   ✓ ok    │  │                                       │
│ "build HRMS …"          │  │                                       │
│ ceo · ceo.goal          │  │                                       │
└─────────────────────────┘  └───────────────────────────────────────┘
```

### Controls per command state

| Status | Buttons shown |
|---|---|
| `running` | Pause · Cancel |
| `paused` | Resume |
| `succeeded` | (none — re-run by typing again) |
| `failed` / `cancelled` | Retry |

### Live stream colors

| Kind | Color |
|---|---|
| start | indigo |
| log (stdout) | slate |
| log (stderr) | amber |
| error | rose |
| done | emerald |
| cancelled/paused | amber |

---

## 6. Preserved guarantees

- **JWT**: every command-center endpoint runs through `requireAuth`. Streaming endpoints use the Bearer header on `fetch()`.
- **RBAC**: `deploy.staging` and `deploy.rollback` require `admin:read`. Verified: `bob` (member) → `HTTP 403`.
- **Namespace isolation**: command writes only touch `aico:command:*` (history), `aico:ceo:goal:*` (CEO action), `aico:broadcast:*` (broadcast). No agent namespace is mutated by another agent's command.
- **Approval gate**: untouched. `deploy.staging` from the command center calls `docker run`, which is independent of the AICO approval gate. For production deploys, the gated pipeline (`/aico-approve` + `aico-deploy.yml`) is still the canonical path.
- **Audit log**: every command is persisted to `aico:command:<cid>` with `prompt`, `agent`, `action`, `status`, `started_at`, `finished_at`, `by`. `audit-log.sh dump` picks them up.

---

## 7. Honest gaps

| Gap | Why | Workaround / next step |
|---|---|---|
| `ceo.goal` doesn't auto-dispatch to CTO/PM/etc. | Real agent fan-out requires Claude Code's Agent tool, which only runs inside a Claude Code session — backend container can't spawn subagents | Run `/aico-plan <task-id>` in your Claude Code session for the dispatched lifecycle (the goal record this writes is the same one those agents read) |
| No LLM reasoning ("CEO thinking") | Would need Anthropic SDK + API key wired into backend | Add `@anthropic-ai/sdk` + `ANTHROPIC_API_KEY` env; route free-form prompts through Claude API for goal decomposition before writing to AgentDB |
| Docker socket mounted in dashboard backend | Required for real deploy/rollback from the UI | In production, swap for a sidecar deploy worker or k8s Job with bounded RBAC instead of full `docker.sock` |
| Command history is in-process | Survives only until container restart | Snapshots are persisted to `aico:command:*` in AgentDB on completion (queryable from Memory page) |
| Approve/Reject task UI not built | Approval write endpoint not yet exposed via dashboard | Add `POST /api/aico/approvals` and an Approve button on the Tasks page |
| Backend doesn't auto-route `build X` → `live-X-real.sh` | We have `live-jwt-real.sh` as a template; adding more requires per-domain scripts | Add to `TEMPLATES` table in `commands.js` per project |

---

## 8. Files

### New

- `/root/Pro/aico-demo/src/aico/commands.js` — parser, executor, in-memory bus, persistence (170+ LOC)
- `/root/Pro/aico-dashboard/app/command-center/page.jsx` — chat UI, history, SSE log panel, controls

### Modified

- `/root/Pro/aico-demo/src/aico/routes.js` — added 8 endpoints; preserved every existing read endpoint and RBAC chain
- `/root/Pro/aico-demo/Dockerfile` — added `docker.io + curl + jq + sqlite3` to runtime
- `/root/Pro/aico-dashboard/lib/api.js` — added `aico.command*`, `aico.control`, `streamCommand`
- `/root/Pro/aico-dashboard/components/Sidebar.jsx` — added `/command-center` link with `⌘` icon

### Untouched

- All 11 AICO agent `.md` files
- All AICO slash commands
- All AICO skills
- `ruflo-source/`
- Backend tests (25/25 still pass)
- All other dashboard pages

---

## 9. Operator quickstart

```
# in a browser
open http://192.168.251.122:3001/command-center
# sign in: alice/alice-pw   (or bob/bob-pw to see RBAC denials)
# try these in order:
#   1. "health"                        → confirms backend reachable
#   2. "list containers"               → confirms docker socket works
#   3. "qa"                            → real npm test in mounted aico-demo
#   4. "build CRM module"              → creates a real aico:ceo:goal record
#   5. (check Tasks page)              → see the new task appear
#   6. "rollback"                      → swaps staging container to baseline image
#   7. (check /health on :7001)        → version should change to 0.3.0-dashboard-api
#   8. "redeploy staging"              → swaps back to 0.4.0-command-center
```

```bash
# inspect command history from CLI
ADMIN=$(curl -fsS -H 'content-type: application/json' \
  -d '{"username":"alice","password":"alice-pw"}' \
  http://192.168.251.122:7001/auth/login | jq -r .access)

curl -sS -H "authorization: Bearer $ADMIN" \
  http://192.168.251.122:7001/api/aico/commands | jq

# stream live for one command
curl -sN -H "authorization: Bearer $ADMIN" \
  http://192.168.251.122:7001/api/aico/commands/<cmd-id>/stream
```

---

## 10. Current state

```
NAMES               IMAGE                            STATUS                   PORTS
aico-dashboard      aico-dashboard:0.2.0             Up · healthy             0.0.0.0:3001 → 3001
aico-staging        aico-demo:0.4.0-command-center   Up · healthy             0.0.0.0:7001 → 3000

dashboard pages:    /, /login, /command-center, /agents, /tasks,
                    /deployments, /memory, /settings   — all 200

backend endpoints:  /api/aico/{summary,agents,tasks,deployments,memory/*,audit}
                    /api/aico/command{,/preview,s,s/:id,s/:id/stream,s/stream}
                    /api/aico/task/{control,create}
                    /api/aico/agent/message
                                                       — all responding

backend tests:      25/25 pass
```
