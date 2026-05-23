---
description: Render the AICO dashboard — active task-ids, agent activity per namespace, gate status. Read-only.
argument-hint: "[<task-id>]"
---

Call `${CLAUDE_PLUGIN_ROOT}/scripts/render-dashboard.sh`. If `$ARGUMENTS` is non-empty, pass it as `--task-id <id>` to narrow to one task.

The script queries `memory_search` across `aico:*` namespaces and prints a markdown table:

```
| task-id | stage       | owner    | status   | last update |
|---------|-------------|----------|----------|-------------|
| 01HF... | qa          | qa       | running  | 2m ago      |
| 01HG... | deploy      | deploy   | blocked  | 5m ago      |
```

Followed by gate summary for the focused task (CEO → CTO → plan → build → QA → Security → DevOps → Approval → Deploy) with ✓/✗/… per stage.
