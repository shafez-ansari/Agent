# aico-delivery

The delivery layer: **Frontend, Backend, UI/UX, QA** agents. Spawned by the CTO via `agent_spawn` (under a `swarm_init` topology) or the native Agent tool, driven by `/aico-feature`.

## Install

```
/plugin install ruflo-swarm@ruflo
/plugin install aico-delivery@aico
# recommended:
/plugin install ruflo-browser@ruflo ruflo-testgen@ruflo ruflo-rag-memory@ruflo
```

## Agents

| Agent | Owns | Reads | Composes |
|---|---|---|---|
| `frontend` | `aico:fe:*` | `aico:plan`, `aico:ux:*`, `aico:pm:acceptance`, `aico:be:contract` | — |
| `backend`  | `aico:be:*` | `aico:plan`, `aico:pm:acceptance`, `aico:fe:request:*:be` | — |
| `uiux`     | `aico:ux:*` | `aico:pm:spec`, `aico:plan`, `aico:fe:done` | `ruflo-browser` for visual QA |
| `qa`       | `aico:qa:*` (incl. **the gate** `aico:qa:result`) | all delivery namespaces | `ruflo-testgen` for coverage gaps |

## Commands

| Command | Pipeline |
|---|---|
| `/aico-feature <task-id> [--skip-ux] [--skip-qa]` | Design → Build (FE+BE parallel) → QA |
| `/aico-review <task-id>` | Security → DevOps (in `aico-ops` plugin) |

## Skills

- `feature-pipeline` — three-step pipeline, parallelism rules, single-step recovery
- `qa-gates` — what "pass" means, fail ownership table, flake handling
