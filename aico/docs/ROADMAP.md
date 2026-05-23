# AICO Implementation Roadmap

## Phase 1 — Scaffold (done at v0.1.0)

- [x] `aico/` marketplace skeleton
- [x] `marketplace.json` declares 4 plugins + Ruflo `requires`
- [x] Per-plugin `plugin.json` with dependency wiring
- [x] `ARCHITECTURE.md`, `memory-namespaces.md`, `README.md`

## Phase 2 — Agent hierarchy (v0.2.0)

- [x] 11 agent `.md` files with YAML frontmatter
- [x] Each agent prompt encodes: namespace ownership, allowed MCP tools, escalation rules
- [x] CEO/CTO/PM/Business in `aico-executive`
- [x] FE/BE/UIUX/QA in `aico-delivery`
- [x] Security/DevOps/Deployment in `aico-ops`

## Phase 3 — Orchestration + autonomous routing (v0.3.0)

- [x] `/aico-vision`, `/aico-plan`, `/aico-feature`, `/aico-deploy`, `/aico-approve`, `/aico-rollback`, `/aico-status`, `/aico-metrics`, `/aico-sandbox`, `/aico-review` slash commands
- [x] `UserPromptSubmit` hook (`aico-router.sh`) classifies free-text intent → suggests slash command
- [x] CTO `swarm_init` + `agent_spawn` fan-out pattern documented in `feature-pipeline` skill

## Phase 4 — Shared memory + persistent learning (v0.4.0)

- [x] `memory-init.sh` creates all `aico:*` namespaces idempotently
- [x] `persistent-learning` skill — Stop hook distills work into `aico:lesson:*`
- [x] SessionStart hook pre-loads top-k lessons by vector similarity

## Phase 5 — GitHub + Docker sandbox (v0.5.0)

- [x] `github-automation.sh` — PR open / review-request / merge / release tag
- [x] `docker-sandbox.sh` — interprets Bash → spins ephemeral container with bind-mount + no network by default
- [x] `aico-ops/hooks/hooks.json` wires PreToolUse Bash matcher

## Phase 6 — Monitoring + approval workflow (v0.6.0)

- [x] `approval-gate.sh` — PreToolUse on Deployment agent's Bash
- [x] `/aico-approve <task-id> [--ttl 1h]` writes approval to `aico:approval:*`
- [x] `/aico-status` renders markdown dashboard from all `aico:*` namespaces
- [x] `/aico-metrics` summarizes cost, tokens, agent activity from `ruflo-cost-tracker` if installed

## Phase 7 — Hardening (v0.7.0, future)

- [ ] `tests/smoke.sh` per plugin (mirrors Ruflo plugin convention)
- [ ] AIDefence wired as middleware on every executive-layer write
- [ ] Federation `aico-exec` channel auto-init on multi-node detection
- [ ] Cost circuit breaker per agent (caps tokens/USD per task-id)
- [ ] Optional HTTP dashboard (`aico-dashboard/scripts/serve.mjs`)

## Phase 8 — Adoption (v1.0.0, future)

- [ ] End-to-end demo: vision → deployed PR on a real public repo
- [ ] User docs: how to add a 12th agent (e.g. "Data Scientist")
- [ ] Tutorial: replace the default routing classifier with a custom one
- [ ] Telemetry opt-in to feed `ruflo-intelligence` global patterns
