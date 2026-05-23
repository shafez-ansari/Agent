---
description: Dispatch the CTO, Product, and Business agents in parallel for a given task-id. Produces aico:plan:<task-id>.
argument-hint: "<task-id> [--solo|--with-product|--with-business|--all]"
---

Read `$ARGUMENTS`. Expected: `<task-id> [flag]`.

Default behavior (no flag or `--all`): spawn **all three** agents in parallel via the `Agent` tool:

1. `Agent(subagent_type=product, prompt="Run product planning for task-id <id>. Read aico:ceo:* and produce aico:pm:*.")`
2. `Agent(subagent_type=business, prompt="Run business planning for task-id <id>. Read aico:ceo:* and produce aico:biz:*.")`
3. `Agent(subagent_type=cto, prompt="Run CTO planning for task-id <id>. Read aico:ceo:*, aico:pm:*, aico:biz:*. Consolidate to aico:plan:<id>. Do not dispatch delivery yet — return the ticket list for review.")`

After all three return, summarize the consolidated `aico:plan:<task-id>` to the user and tell them: "Plan ready. Run `/aico-feature <task-id>` to start delivery."

Flags:
- `--solo` → only spawn CTO (no PM, no business)
- `--with-product` → CTO + Product only
- `--with-business` → CTO + Business only

If `$ARGUMENTS` is empty or `<task-id>` doesn't resolve in `aico:ceo:goal:*`, tell the user to run `/aico-vision` first.
