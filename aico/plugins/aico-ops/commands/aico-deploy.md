---
description: Run the Deployment agent for a task-id. Every Bash call is gated by the approval hook — missing/expired approval = blocked.
argument-hint: "<task-id>"
---

Parse `<task-id>`. Pre-check (informational only — the hook is the real gate):
- `aico:approval:<task-id>` must exist with unexpired TTL
- `aico:devops:pr:<task-id>` must exist

If pre-check fails, tell the user what to run (`/aico-approve` or `/aico-review`) and stop without spawning the agent.

Spawn the `deployment` subagent with the task-id. The PreToolUse hook in `aico-ops/hooks/hooks.json` (matcher: `^Bash$` when subagent is `deployment`) calls `${CLAUDE_PLUGIN_ROOT}/scripts/approval-gate.sh` — if approval is missing/expired/wrong-env, the hook returns `{"decision":"deny", "reason":"..."}` and the deploy stops.

After the deployment agent returns, read `aico:deploy:result:<task-id>` and summarize.
