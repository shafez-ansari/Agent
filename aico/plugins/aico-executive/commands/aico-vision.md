---
description: Capture a human vision and dispatch it to the CEO agent. Generates a task-id and seeds aico:ceo:goal.
argument-hint: "<free-text vision describing the desired outcome>"
---

Invoke the **ceo** subagent with this vision:

```
$ARGUMENTS
```

The CEO will:
1. Generate a task-id (ULID)
2. Persist `aico:ceo:goal:<task-id>`, `aico:ceo:okr:<task-id>`, `aico:ceo:directive:<task-id>`
3. Return the task-id so you can run `/aico-plan <task-id>` next

If `$ARGUMENTS` is empty, ask the user for the vision before spawning the agent.
