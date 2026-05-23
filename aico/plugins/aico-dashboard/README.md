# aico-dashboard

Read-only monitoring slash commands. No agents, no hooks — just queries against AgentDB.

## Install

```
/plugin install ruflo-core@ruflo
/plugin install aico-dashboard@aico
# optional, gives /aico-metrics real cost data:
/plugin install ruflo-cost-tracker@ruflo
```

## Commands

| Command | Output |
|---|---|
| `/aico-status [<task-id>]` | Markdown table: every active task, current stage, 9-gate status row |
| `/aico-metrics [--since 24h] [--by agent\|task\|stage]` | Cost/token/latency aggregate; falls back to namespace activity counts |

## Skills

- `monitoring-dashboard` — what each column means, how to extend, when to use vs. raw `memory_search`

## Why no agents

A dashboard is a query, not a decision-maker. Putting agent reasoning behind it would burn tokens for every status check. The slash command is deterministic, fast, and read-only — safe to leave open in another terminal.
