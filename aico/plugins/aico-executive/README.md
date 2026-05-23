# aico-executive

The executive layer: **CEO, CTO, Product Manager, Business** agents + the autonomous router + the persistent-learning hook.

## Install

```
/plugin install ruflo-core@ruflo
/plugin install ruflo-agentdb@ruflo
/plugin install aico-executive@aico
```

## Agents

| Agent | Owns | Reads |
|---|---|---|
| `ceo`      | `aico:ceo:*` (goal, OKR, directive) | human input |
| `cto`      | `aico:cto:*`, `aico:plan:*` | `aico:ceo:*`, `aico:pm:*`, `aico:biz:*` |
| `product`  | `aico:pm:*` (spec, acceptance, plan) | `aico:ceo:*` |
| `business` | `aico:biz:*` (cost, ROI, risk, plan) | `aico:ceo:*`, `aico:pm:*` |

## Commands

| Command | Purpose |
|---|---|
| `/aico-vision <text>` | CEO captures vision, generates task-id |
| `/aico-plan <task-id> [--solo\|--with-product\|--with-business\|--all]` | Dispatch CTO/Product/Business |
| `/aico-approve <task-id> [--ttl 1h] [--target-env staging\|prod] [--override-security] [--ci-bypass]` | Human approval gate |
| `/aico-route <text>` | Dry-run the autonomous router |

## Hooks

- **UserPromptSubmit** → `scripts/aico-router.sh` suggests the right slash command for free-text intent
- **SessionStart** → pre-loads top-k lessons from `aico:lesson:*`
- **Stop / SubagentStop** → `scripts/persistent-learning.sh` distills the session into a lesson

## Skills

- `executive-routing` — routing matrix the model uses when the keyword router has low confidence
- `approval-workflow` — runtime contract of the deployment approval gate
- `persistent-learning` — lesson schema and consolidation rules
