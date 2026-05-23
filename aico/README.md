# AICO — AI Software Company on Ruflo

AICO is a Claude Code plugin marketplace that turns Ruflo's 30+ primitive plugins into an **enterprise agent hierarchy**:

```
HUMAN
  └─ CEO ────────┐
       ├─ CTO    │   (executive layer)
       ├─ Product│
       └─ Business
            │
   ┌────────┴────────┬────────┬───────┐
   │                 │        │       │
   Frontend  Backend UI/UX  QA       (delivery layer)
            │
   ┌────────┴────────┬──────────┐
   Security    DevOps    Deployment   (ops layer, gated)
```

## Install (alongside Ruflo)

```
/plugin marketplace add ruvnet/ruflo
/plugin marketplace add <your-org>/aico         # or local path

/plugin install ruflo-core@ruflo
/plugin install ruflo-swarm@ruflo
/plugin install ruflo-agentdb@ruflo
/plugin install ruflo-rag-memory@ruflo
# optional but recommended:
/plugin install ruflo-aidefence@ruflo ruflo-browser@ruflo ruflo-testgen@ruflo ruflo-jujutsu@ruflo

/plugin install aico-executive@aico
/plugin install aico-delivery@aico
/plugin install aico-ops@aico
/plugin install aico-dashboard@aico
```

## Architecture in one paragraph

AICO **does not fork or rewrite Ruflo**. It is a separate marketplace whose plugins each declare Ruflo plugins as `requires`. All agent-to-agent state goes through the `memory_*` and `agentdb_*` MCP tools that `ruflo-core` already exposes. CEO/CTO/etc. are nothing more than Claude Code subagent `.md` files with structured frontmatter and behavior prompts that call those tools. Cross-agent orchestration uses `agent_spawn` (optionally preceded by `swarm_init` for shared topology). Cross-installation comms use `ruflo-federation`. Approval gates use Claude Code hooks. Docker sandboxing intercepts dangerous Bash via a `PreToolUse` hook. The dashboard is a slash command that reads the memory namespaces.

See:
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — full module diagram and tool routing
- [docs/memory-namespaces.md](docs/memory-namespaces.md) — namespace contract per agent
- [docs/ROADMAP.md](docs/ROADMAP.md) — phase-by-phase delivery plan

## Quickstart

```
/aico-vision "We need an admin dashboard for Dentalkart inventory"
# → CEO drafts goals, persists to aico:ceo, routes to /aico-plan

/aico-plan
# → CTO + Product + Business read aico:ceo, produce roadmap, persist to aico:plan,
#   call agent_spawn (per ticket) to fan out to delivery agents

/aico-feature "Inventory low-stock alerts widget"
# → Frontend + Backend + UIUX + QA work concurrently in their namespaces

/aico-deploy
# → Deployment agent's Bash is intercepted by approval hook:
#   blocks until /aico-approve <task-id> writes approval to aico:approval

/aico-status
# → dashboard view: who's working on what, in which namespace, with what cost
```

## What is reused vs. built

| Reused (from Ruflo, untouched) | Built (here) |
|---|---|
| `claude-flow` MCP server (300+ tools) | 11 enterprise agent `.md` definitions |
| `ruflo-swarm` orchestration             | Slash commands: `/aico-vision`, `/aico-plan`, `/aico-feature`, `/aico-deploy`, etc. |
| `ruflo-agentdb` memory + namespaces     | UserPromptSubmit autonomous router |
| `ruflo-rag-memory` vector search        | PreToolUse approval gate on Deploy |
| `ruflo-federation` cross-node comms     | PreToolUse Docker sandbox interceptor |
| `ruflo-aidefence` PII/prompt-injection  | GitHub automation skill (PR open/merge/release) |
| `ruflo-browser` Playwright              | Monitoring dashboard slash command |
| `ruflo-testgen` coverage                | Persistent learning skill (lessons → AgentDB) |
| `ruflo-intelligence` learning pipeline  | Cross-agent namespace conventions |
| Claude Code hooks + plugin runtime      | Per-layer `hooks.json` for routing, sandboxing, approval |

Compatibility: Ruflo updates with `git pull` inside `ruflo-source/`. No AICO file lives inside that tree.
