---
description: Execute the rollback plan from a previous deploy. Covered by the original approval (no fresh approval needed).
argument-hint: "<task-id>"
---

Parse `<task-id>`. Read `aico:deploy:plan:<task-id>` — extract the `rollback` section. If missing, refuse — no deploy without a rollback plan should have been allowed in the first place; treat as data corruption.

Spawn the `deployment` subagent with prompt: "Execute rollback for task-id `<task-id>` using the rollback steps in `aico:deploy:plan`. Append all log entries to `aico:deploy:log:<task-id>` with `phase: rollback`. Write `aico:deploy:result:<task-id>` = `rolled-back`."

The approval-gate hook recognizes rollback intent by reading the agent's prompt; the original `aico:approval:<task-id>` covers it.
