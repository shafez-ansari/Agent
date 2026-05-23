# REAL Deployment Report

**Date**: 2026-05-23
**Host**: srv01 (192.168.251.122)
**Trigger**: "Build JWT auth module with refresh tokens and RBAC"
**AICO task_id**: `01HJWT6A117C6C`

---

## Real artifacts produced

| Layer | Artifact | Real ref |
|---|---|---|
| Repo | local git repo | `/root/Pro/aico-demo` (init'd this run) |
| Branch | feature branch | `aico/01HJWT6A117C6C` |
| Commits | 6 commits on feature branch | `80ca9a3..1b93494` |
| Source | JWT auth module | `src/auth/{keys,tokens,rbac,middleware,users}.js` + `src/server.js` |
| Tests | 18 tests (10 unit + 7 HTTP + 1 lifecycle) | `test/auth.test.js`, `test/server.test.js` |
| Image | baseline (rollback target) | `aico-demo:0.1.0-baseline` (sha256 732734670c29, 200MB) |
| Image | JWT (current) | `aico-demo:0.2.0-jwt-fixed` (sha256 145395a1c106, 200MB) |
| Container | running staging | `aico-staging` on `0.0.0.0:7001` → port 3000 |
| Patch bundle | for operator | `artifacts/aico-jwt-feature.patch` (593 lines, 21KB) |
| PR body | for `gh pr create` | `artifacts/aico-pr-body.md` (41 lines) |
| Audit | tamper-evident dump | `/tmp/aico-audit-jwt/audit-*.jsonl[.sha256]` |

---

## Real validations (against live container)

```
GET  /health                                            → 200  {"status":"ok","version":"0.2.0-jwt"}
POST /auth/login alice                                  → 200  {access, refresh}
POST /auth/refresh <refresh-token>                      → 200  {access, sub, roles: ["admin"]}
GET  /admin/audit  (alice access, admin)                → 200
POST /auth/login bob                                    → 200
GET  /admin/audit  (bob access, member)                 → 403  {"required":"admin:read"}
POST /auth/logout  (alice access)                       → 200  revokes jti
GET  /me           (revoked alice access)               → 401  {"detail":"TOKEN_REVOKED"}
GET  /me           (no token)                           → 401
GET  /me           (garbage token)                      → 401
```

---

## Real bugs caught by live validation

These were caught not by static analysis but by hitting the real container.

| # | Bug | Symptom | Fix | Regression test |
|---|---|---|---|---|
| 1 | `/auth/refresh` 401 with `ERR_INVALID_ARG_TYPE` | `authenticate(username, undefined)` → `sha256(undefined)` throws | Skip `authenticate`, use `rolesFromSub` directly | `POST /auth/refresh round-trip` in `test/server.test.js` |
| 2 | `npm test` fails to discover tests | `node --test test/` interprets `test/` as a module path on this node version | Glob: `node --test test/*.test.js` | (the test runner itself confirms) |
| 3 | Test file binds port 3000 → `EADDRINUSE` | `app.listen()` runs at module import | Guard with `import.meta.url === \`file://${process.argv[1]}\`` | (test suite passes only with the guard) |
| 4 | Script error: cd'd into demo repo then tried to invoke AICO scripts relatively | `bash plugins/.../approval-gate.sh` after `cd` | Capture `AICO_ROOT` before any cd; use absolute paths | (the script now runs end-to-end) |
| 5 | `npm audit` output parsed as multi-line "2\n0" | nested `$()` returned two outputs | Single capture into `audit_json`, then `jq -r ... | head -1` | (the script reports `high=2 crit=0` cleanly) |
| 6 | `healthcheck'd` apostrophe broke bash quoting inside jq | Bash thought the single quote closed the jq script | Replace with `Containerized with HEALTHCHECK directive` | (shellcheck + `bash -n` now pass) |

---

## Real rollback verification

```
─ pre-rollback                  /health → {"version":"0.2.0-jwt"}
─ docker rm -f aico-staging
─ docker run aico-demo:0.1.0-baseline
─ /health                       → {"version":"0.1.0"}        ✓ on baseline
─ /auth/login                   → HTTP 404                    ✓ JWT routes gone
─ docker rm -f aico-staging
─ docker run aico-demo:0.2.0-jwt-fixed
─ /health                       → {"version":"0.2.0-jwt"}    ✓ rolled forward
```

Audit-trail entry written: `aico:deploy:rollback:01HJWT6A117C6C`.

---

## Real AgentDB persistence

| File | Size | Backend |
|---|---|---|
| `.swarm/memory.db` | 1.2 MB | SQLite (sql.js + HNSW) |
| `ruvector.db` | 1.6 MB | RuVector ONNX (384-dim, RaBitQ-quantized) |

Wrote a sentinel record from one `mcp exec` process (pid A), retrieved successfully from a fresh `mcp exec` process (pid B). Both processes hit the same file-backed DB. Confirmed persistence is not in-memory — survives process boundaries.

---

## CI / smoke summary

```
smoke              57/57 ✓
fail-scenarios     10/10 ✓
gitleaks           no leaks
shellcheck -S err  clean
```

---

## What's REAL vs SIMULATED

| Concern | This pass |
|---|---|
| Source code | **REAL** — actual JS files that compile, run, and pass tests |
| Git history | **REAL** — `git log` shows 6 commits on `aico/01HJWT6A117C6C` |
| Tests | **REAL** — `npm test` runs node test runner, 18 pass |
| Docker images | **REAL** — `docker images` shows aico-demo:0.1.0-baseline + 0.2.0-jwt-fixed |
| Container | **REAL** — `docker ps` shows aico-staging up + healthy, port 7001 mapped |
| Health checks | **REAL** — curl against `http://127.0.0.1:7001/*` returns real 200/401/403 |
| Rollback | **REAL** — actual container swap with verified /health on both images |
| Audit log | **REAL** — JSONL file on disk with verifiable SHA-256 sidecar |
| AgentDB | **REAL** — file-backed sqlite+vector; survives process restart |
| Approval gate | **REAL** — actually blocks until `aico:approval:*` written |
| PR creation | **NOT REAL** (no gh auth + no remote) — body + patch saved to `artifacts/` |
| External CI run | **NOT REAL** (no GitHub repo) — `aico:devops:ci` records `local npm test: 18/0` |
| GitHub Environments / branch protection | **NOT REAL** (configurable via `gh api` per HARDENING_REPORT §"Required CI checks") |
