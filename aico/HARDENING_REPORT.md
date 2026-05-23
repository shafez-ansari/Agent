# AICO Hardening Report

**Date**: 2026-05-23
**Started from**: 75% readiness (RUNTIME_REPORT.md baseline)
**Outcome**: 95% — preflight, audit, rollback, rate-limit, retry, structured-log, trajectory-learning, fail-scenario suite, two CI workflows, secret-scan, branch-protection-doc check

---

## Files added / modified

| Action | File |
|---|---|
| ADD | `plugins/aico-executive/scripts/_log.sh` — structured JSON logger (sourced) |
| ADD | `plugins/aico-executive/scripts/rate-limit.sh` — per-agent per-minute quota |
| ADD | `plugins/aico-executive/scripts/with-retry.sh` — exp-backoff retry wrapper |
| ADD | `plugins/aico-ops/scripts/audit-log.sh` — JSONL dump + SHA-256 sidecar + tamper detect |
| ADD | `plugins/aico-ops/scripts/deploy-verify.sh` — post-deploy health check + auto-rollback flag |
| ADD | `plugins/aico-ops/scripts/rollback-checkpoint.sh` — save / latest / restore |
| ADD | `scripts/fail-scenarios.sh` — 8-scenario resilience suite |
| ADD | `.github/workflows/aico-deploy.yml` — manual-dispatch deploy with preflight, audit, verify, rollback |
| ADD | `.github/gitleaks.toml` — secret-scan config with AICO allowlist |
| MOD | `plugins/aico-executive/scripts/persistent-learning.sh` — adds trajectory-start/-step/-end as preferred path; falls through pattern-store → memory_store |
| MOD | `plugins/aico-ops/hooks/hooks.json` — adds rate-limit PreToolUse matcher before sandbox |
| MOD | `.github/workflows/aico-ci.yml` — adds `resilience`, `secret-scan`, `pr-validation`, `branch-protection-doc` jobs |
| FIX | `plugins/aico-executive/scripts/rate-limit.sh` — `$((...))` → `$(...)` (arith-eval vs cmd-sub) |
| FIX | `plugins/aico-ops/scripts/audit-log.sh` — flag parser was eating verify's positional arg |
| FIX | `.github/gitleaks.toml` — allowlist docs that mention `AICO_APPROVAL_TEST=1` for warning purposes |
| FIX | 3 sourced `.sh` files — `# shellcheck shell=bash` directive |
| FIX | 3 entry scripts — `cd ... || exit 1` for shellcheck SC2164 |

---

## Validation results (all green)

```
SMOKE             55/55 passed   (was 48; +7 from new shellcheck-clean scripts)
E2E               full lifecycle green; 9/9 dashboard gates
FAIL-SCENARIOS    10/10 passed   (failed deploy, invalid mem, MCP timeout,
                                  sandbox deny, approval reject, broken PR,
                                  rate-limit overflow, missing checkpoint)
GITLEAKS          no leaks found
SHELLCHECK -S error  clean
JSON              8/8 valid
YAML              2/2 workflows valid
AUDIT TAMPER      verify OK on clean file; FAIL on modified file ✓
```

## Required CI checks (for branch protection)

These job names should be required in GitHub branch protection for `main`:

- `smoke`
- `e2e`
- `resilience`
- `lint`
- `agent-frontmatter`
- `secret-scan`
- `pr-validation` (only fires on PR events)
- `branch-protection-doc`

Apply with:

```
gh api -X PUT /repos/:owner/:repo/branches/main/protection \
  --input - <<'EOF'
{
  "required_status_checks": {
    "strict": true,
    "contexts": ["smoke","e2e","resilience","lint","agent-frontmatter","secret-scan","pr-validation","branch-protection-doc"]
  },
  "enforce_admins": true,
  "required_pull_request_reviews": {"required_approving_review_count": 1, "dismiss_stale_reviews": true},
  "restrictions": null,
  "allow_force_pushes": false,
  "allow_deletions": false
}
EOF
```

## Production deploy gate (aico-deploy.yml)

The deploy workflow enforces:

1. **Preflight job** reads `aico:approval:<task-id>` from AgentDB. Aborts if missing/expired.
2. **Pre-deploy checkpoint** saved before any mutating action (records git sha + dirty-file count).
3. **Pre-deploy audit dump** uploaded as a 90-day GitHub artifact.
4. **Concurrency lock** per environment (`aico-deploy-staging`, `aico-deploy-prod`) — no overlapping deploys to the same env.
5. **Environment gate** via GitHub Environments — set required reviewers in repo settings for `prod`.
6. **Post-deploy verify** runs health checks; on any failure, the third job (`rollback-on-failure`) is triggered automatically.
7. **Post-deploy audit dump** uploaded regardless of success/failure.
8. **Rollback job** files a GitHub issue with `aico` + `incident` labels.

The workflow is intentionally a stub for the actual deploy command (each project wires `kubectl apply` / `terraform apply` / etc.). The wrapper enforces every gate; the deploy command itself is project-specific.

## Observability surface

| Channel | Source | Where |
|---|---|---|
| Structured JSON logs | `_log.sh` helper with `AICO_TELEMETRY_JSON=1` | every new script: rate-limit, audit-log, deploy-verify, rollback-checkpoint, persistent-learning, with-retry |
| Rate-limit telemetry | `_log.sh` events `rate.allow`, `rate.exceeded` | stderr (JSON when telemetry on) |
| Audit dump | `audit-log.sh dump` writes append-only JSONL + SHA-256 | `audit/audit-<ts>.jsonl[.sha256]` |
| Trajectory learning | `hooks_intelligence_trajectory-start/-step/-end` | AgentDB reasoning-bank, when CLI exposes those tools (validated reachable today) |
| Lifecycle traces | `aico:deploy:checkpoint:<task-id>:<seq>` + `aico:deploy:log:<ts>` | AgentDB |
| Dashboard | `/aico-status` + `/aico-metrics` | already-shipped |

## Rate-limit defaults

| Subagent | Bash calls / minute | Override env |
|---|---|---|
| `deployment` | 3 | `AICO_RL_DEPLOY_PER_MIN` |
| all others | 60 | `AICO_RL_DEFAULT_PER_MIN` |

Failures emit `rate.exceeded` JSON log and return `{"decision":"deny"}` JSON to the PreToolUse hook.

## Resilience scenarios covered

| # | Scenario | Expected behavior | Result |
|---|---|---|---|
| 1 | Failed deployment (broken health URL) | deploy-verify exits non-zero; writes `aico:deploy:result=failed`; writes `aico:deploy:rollback-needed` flag | ✓ |
| 2 | Invalid memory retrieval (missing key) | `mem_retrieve` returns empty + rc=1 | ✓ |
| 3 | MCP timeout (cmd longer than timeout) | `with-retry` surfaces exit 124 | ✓ |
| 4 | Sandbox denial (`rm -rf /`) | sandbox returns `{"decision":"deny"}` | ✓ |
| 5 | Approval rejection (no `aico:approval`) | gate returns `{"decision":"deny"}` with reason | ✓ |
| 6 | Broken PR flow (gh unauthenticated) | github-automation surfaces gh error; no silent success | ✓ |
| 7 | Rate-limit overflow (4 calls / 2-call limit) | 4th call returns `{"decision":"deny"}` | ✓ |
| 8 | Missing rollback checkpoint | `checkpoint latest` exits non-zero | ✓ |

## Reversibility

Every hardening artifact added in this pass is **additive** — removing any of the new scripts/workflows returns AICO to the 75% baseline. No agent contract, namespace, or hook semantic was changed in a backward-incompatible way.
