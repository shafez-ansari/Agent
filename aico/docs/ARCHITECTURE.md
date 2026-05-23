# AICO Architecture

## Layering

```
                            HUMAN
                              │
                              ▼
                  ┌───────────────────────┐
                  │   /aico-vision        │  → CEO agent
                  └───────────┬───────────┘
                              │ persists goals to aico:ceo
                              ▼
                  ┌───────────────────────┐
                  │   /aico-plan          │  → CTO + Product + Business
                  └───────────┬───────────┘
                              │ writes roadmap to aico:plan
                              │ calls swarm_init + agent_spawn ↓
              ┌───────────────┼────────────────┐
              ▼               ▼                ▼
   ┌──────────────┐ ┌──────────────┐  ┌──────────────┐
   │  Frontend    │ │   Backend    │  │   UI/UX      │ ── ruflo-browser
   │  (aico:fe)   │ │  (aico:be)   │  │  (aico:ux)   │
   └──────┬───────┘ └──────┬───────┘  └──────┬───────┘
          └────────────────┼─────────────────┘
                           ▼
                  ┌───────────────────────┐
                  │      QA               │  ── ruflo-testgen + ruflo-browser
                  │   (aico:qa)           │
                  └───────────┬───────────┘
                              ▼
                  ┌───────────────────────┐
                  │    Security           │  ── ruflo-aidefence + ruflo-security-audit
                  │   (aico:sec)          │
                  └───────────┬───────────┘
                              ▼
                  ┌───────────────────────┐
                  │    DevOps             │  ── ruflo-jujutsu (PR risk) + gh CLI
                  │   (aico:devops)       │
                  └───────────┬───────────┘
                              ▼
                  ┌───────────────────────┐
                  │    Deployment         │  ⛔ PreToolUse hook: requires aico:approval
                  │   (aico:deploy)       │      → /aico-approve <task-id>
                  └───────────────────────┘
```

## Module map

| AICO concern | Ruflo module that does the work | AICO contribution |
|---|---|---|
| Spawning subagents | `mcp__claude-flow__agent_spawn` (+ optional `swarm_init` topology) | Wraps with role + namespace from agent frontmatter |
| Persistent state per agent | `memory_store` / `memory_search` (namespaced) | `aico:<role>` namespace convention |
| Long-term lessons | `agentdb_pattern_*`, `ruvector_embeddings_*` | Hooked via `persistent-learning` skill on Stop |
| Cross-agent broadcast | `federation_send` + `aico-exec` channel | `aico-executive/scripts/broadcast.sh` |
| Routing user intent | `UserPromptSubmit` hook | `aico-router.sh` classifies → suggests slash command |
| Deployment safety | `PreToolUse` hook on Deploy agent's Bash | `approval-gate.sh` reads `aico:approval` |
| Dangerous Bash containment | `PreToolUse` matcher Bash inside delivery/ops | `docker-sandbox.sh` |
| GitHub PR / release | `gh` CLI inside DevOps agent | `github-automation.sh` |
| Monitoring | `memory_search` across all `aico:*` namespaces | `/aico-status` slash command |
| Code review risk score | `ruflo-jujutsu` diff scoring | DevOps reads it before `gh pr merge` |
| QA test gen | `ruflo-testgen` coverage tools | QA invokes from agent prompt |
| UI test in browser | `ruflo-browser` Playwright session | UI/UX + QA invoke from agent prompts |
| PII / prompt-injection gate | `ruflo-aidefence` 3-gate | Security agent + approval workflow |
| Vector retrieval of past lessons | `ruflo-rag-memory` / `embeddings_*` | All agents pre-load via SessionStart |

## Lifecycle of a feature request

1. Human types `/aico-vision "<idea>"` → CEO agent activated, writes goal JSON to `aico:ceo:goal:<id>`
2. CEO emits `/aico-plan <id>` → CTO + Product + Business spawned in parallel via `agent_spawn` (under a `swarm_init` hierarchical topology), each reads `aico:ceo:goal:<id>`, writes their slice to `aico:cto:plan:<id>`, `aico:pm:plan:<id>`, `aico:biz:plan:<id>`
3. Convergence: CTO consolidates into `aico:plan:<id>`
4. CTO emits `/aico-feature <id>` per ticket → Frontend/Backend/UIUX/QA spawned, work in their namespaces, persist deliverables to `aico:<role>:work:<task-id>`
5. QA writes pass/fail to `aico:qa:result:<task-id>` — must be `pass` to advance
6. Security runs AIDefence on the changeset, writes `aico:sec:scan:<task-id>` — must be `clean`
7. DevOps opens PR via `gh pr create`, attaches Jujutsu risk score, writes `aico:devops:pr:<task-id>`
8. Human runs `/aico-approve <task-id>` → writes `aico:approval:<task-id>` with TTL
9. `/aico-deploy <task-id>` → Deployment agent's `Bash` is intercepted by approval hook; deploys only if approval entry exists and TTL valid

## Hook surface

| Hook event | Owner plugin | What it does |
|---|---|---|
| `UserPromptSubmit` | aico-executive | Classifies user intent → suggests AICO command |
| `PreToolUse` (Bash, in delivery/ops agents) | aico-ops | Wraps risky commands in Docker sandbox |
| `PreToolUse` (Bash, in deployment agent) | aico-ops | Blocks unless `aico:approval:<task-id>` valid |
| `PostToolUse` (Edit/Write in delivery agents) | aico-delivery | Triggers QA test re-run + persists changed-file list |
| `Stop` / `SubagentStop` | aico-executive | Consolidates lessons via persistent-learning skill |
| `SessionStart` | aico-executive | Loads vector memory of relevant past lessons |

## Why a separate marketplace

- **Ruflo updates with `git pull`** — never a merge conflict, because no AICO file lives in `ruflo-source/`
- **Plugins are install-time composable** — a user who only wants the CEO/CTO loop can install just `aico-executive` + `ruflo-core` + `ruflo-agentdb`
- **Layer separation matches blast radius** — executive layer changes are cheap, ops-layer changes touch deployment and need review
