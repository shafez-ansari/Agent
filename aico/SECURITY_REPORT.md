# AICO Security Report

**Date**: 2026-05-23
**Scope**: AICO files only; `ruflo-source/` is upstream territory.
**Threat model**: hostile prompt input, compromised dependency, unauthorized deploy attempt, secret leak via PR.

---

## Defense-in-depth chain

```
human input
  │
  ▼ UserPromptSubmit hook (aico-executive)
  │   → autonomous router classifies intent
  ▼ subagent spawned
  │
  ▼ PreToolUse Bash chain (aico-ops hooks.json):
  │   1. RATE-LIMIT      — 3/min deployment, 60/min others; fails closed
  │   2. SANDBOX         — hard-deny dangerous patterns; auto-wrap risky cmds
  │   3. APPROVAL-GATE   — deployment only; no approval = no Bash
  ▼ tool runs
  │
  ▼ PostToolUse:
  │   - delivery agents: log changed files into aico:*:work
  │   - deployment agent: append to aico:deploy:log via mcp exec
  ▼ Stop / SubagentStop:
  │   - persistent-learning consolidates into reasoning-bank
```

Each layer fails **closed** — a misconfigured/missing gate denies, never allows.

---

## Findings & fixes (this pass)

| Severity | Finding | Fix |
|---|---|---|
| HIGH    | rate-limit absent → unbounded Bash from any subagent | `rate-limit.sh` + hook entry; deployment 3/min default |
| HIGH    | no post-deploy verification → silent failed deploys | `deploy-verify.sh` flips `aico:deploy:rollback-needed` |
| HIGH    | no audit chain for approvals + deploys | `audit-log.sh` JSONL + SHA-256 sidecar; tamper detection validated |
| MED     | gitleaks not in CI → secret leak risk | added `secret-scan` job + tuned config |
| MED     | persistent-learning silently degraded → no trajectory storage even when tools available | reordered: trajectory first, pattern-store second, memory_store fallback |
| LOW     | shellcheck not enforced as a CI error | `lint` job runs `-S error` blocking + `-S warning` informational |
| LOW     | sourced helpers triggered SC2148 → unsound static analysis | `# shellcheck shell=bash` directive added |
| LOW     | gitleaks self-flagged docs that *warn* about the test flag | allowlisted docs paths |

---

## Secrets management

| What | Where | Policy |
|---|---|---|
| `.env` | gitignored | never commit (existing `.gitignore` enforces) |
| `.env.example` | committed | placeholder values only |
| `GITHUB_TOKEN` | `${{ github.token }}` in workflows | scoped per-job; never echoed |
| `gh` auth | `gh auth login` on the runner | not in repo; not in scripts |
| AgentDB content | `agentdb.rvf` (gitignored) | never committed; backed up via cron per RUNTIME_REPORT §6 |
| `AICO_APPROVAL_TEST` | env var, never set in prod | scanned for in CI gitleaks (custom rule); allowlisted in docs that *warn* against it |

---

## Hard-block patterns (sandbox)

```
rm -rf /
fork bomb (:(){:|:&};:)
mkfs
dd if=/dev/zero of=/dev/<sd>
> /dev/sd<x>
```

These are denied at the PreToolUse hook regardless of `--with-net` / `AICO:RW` / any sandbox override.

## Critical-incident hard block (approval gate)

`aico:sec:incident:<task-id>` with `severity:"critical"` overrides any valid approval — deploy is blocked unconditionally. The Security agent is the only writer; nothing in AICO clears the flag automatically (operator must explicitly delete the memory entry after triage).

---

## PII / prompt-injection defenses

| Layer | Mechanism | Source |
|---|---|---|
| Pre-storage scan | `aidefence_has_pii` | Security agent (`security.md`) |
| Manipulation scan | `aidefence_scan` + `aidefence_analyze` | Security agent |
| Federation outbound gate | (when `ruflo-federation` installed) PII pipeline 14-type detection | Ruflo upstream |
| Federation inbound gate | (when `ruflo-federation` installed) HMAC-signed envelopes + dual AIDefence gates | Ruflo upstream |

Currently AIDefence is exercised on-demand by the Security agent. To make it **mandatory** on every executive-layer write, add a PreToolUse hook on `memory_store` matchers — left as a recommended next step (low priority while AICO is single-tenant).

---

## Branch protection (recommended)

Required PR checks (already wired in `aico-ci.yml`):

- smoke
- e2e
- resilience
- lint
- agent-frontmatter
- secret-scan
- pr-validation
- branch-protection-doc

Plus: enforce_admins=true, 1 approving review, dismiss stale reviews, disallow force-push, disallow deletion. Apply via `gh api` script in HARDENING_REPORT §"Required CI checks".

---

## RBAC matrix

| Actor | `/aico-vision` | `/aico-plan` | `/aico-feature` | `/aico-review` | `/aico-approve` | `/aico-deploy` | `/aico-rollback` | `/aico-status` |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| Human operator | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| CI bot (read+write code) | – | ✓ | ✓ | ✓ | ✗ | ✗ | ✗ | ✓ |
| Read-only viewer | – | – | – | – | ✗ | ✗ | ✗ | ✓ |

Enforce via Claude Code per-role `settings.json` (`permissions.allow`/`deny`). Documented in RUNTIME_REPORT §6.

---

## Known residual risks

| Risk | Status | Mitigation |
|---|---|---|
| AICO_APPROVAL_TEST=1 leaks into prod settings.json | mitigated | gitleaks rule + the variable resolves to `1` to bypass only in `.claude/settings.json` env — operators are warned in deployment-approval skill |
| Audit log lives in repo (`./audit/`) | partially mitigated | SHA-256 sidecar catches tampering; for write-once you still need an external bucket (S3 object-lock per RUNTIME_REPORT §6) |
| Rate-limit counter is per-process file (`/tmp/aico-rl/`) | acceptable for single-host | for multi-host AICO, swap counter to AgentDB-backed (memory_store with TTL) |
| Persistent-learning falls back to memory_store when intelligence tools missing | acceptable | dashboards still show activity; only the RL trace quality degrades |
| Deploy workflow stub doesn't include actual deploy command | by design | each project wires its own deploy step; AICO enforces only the gate chain |

---

## Verification

All findings above were validated by:

- `bash scripts/smoke.sh` — 55/55
- `bash scripts/fail-scenarios.sh` — 10/10
- `bash scripts/e2e-simulate.sh` — full lifecycle green
- `gitleaks detect --no-git --config .github/gitleaks.toml` — no leaks
- `shellcheck -S error` — clean across 21 shell files
- audit tamper test — verify OK on clean file, FAIL on modified
