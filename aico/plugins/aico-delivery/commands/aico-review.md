---
description: Run Security review on a task-id's changeset, then DevOps PR creation. Stops before deployment.
argument-hint: "<task-id>"
---

Parse `<task-id>`. Verify `aico:qa:result:<task-id> == "pass"` — if not, refuse and tell user to fix QA first.

**Step 1**: spawn `security` for `<task-id>`. Wait for `aico:sec:scan:<task-id>`. If `"block"`, stop and report — user must fix or use `/aico-approve --override-security`.

**Step 2**: spawn `devops` for `<task-id>`. It will create branch, commits, PR, and watch CI. Wait for `aico:devops:pr:<task-id>` and `aico:devops:ci:<task-id>`.

Summarize: PR URL, security verdict, CI result, ready-for-approval status. Tell user: "Run `/aico-approve <task-id>` if you're ready to ship."
