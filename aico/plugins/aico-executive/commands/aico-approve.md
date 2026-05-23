---
description: Human approval gate. Writes aico:approval:<task-id> so the Deployment agent's PreToolUse hook lets Bash through.
argument-hint: "<task-id> [--ttl 1h] [--target-env prod|staging] [--override-security] [--ci-bypass]"
---

Parse `$ARGUMENTS` into `task_id`, `ttl` (default `1h`), `target_env` (default `staging`), `override_security` (default false), `ci_bypass` (default false).

Before approving:
1. Read `aico:devops:pr:<task-id>` and `aico:devops:ci:<task-id>` — show them to the user
2. Read `aico:sec:scan:<task-id>` — show it
3. Read `aico:qa:result:<task-id>` — show it
4. Ask the user once via `AskUserQuestion`: "Approve deployment of `<task-id>` to `<target_env>` for `<ttl>`?" with options `Yes / Cancel`
5. If `aico:sec:scan == "block"` and `--override-security` is not set, refuse and tell the user to fix or re-invoke with the flag
6. If `aico:devops:ci != "success"` and `--ci-bypass` is not set, refuse similarly

On approve, call `mcp__claude-flow__memory_store`:
```
namespace: "aico:approval"
key: "<task-id>"
value: {
  "task_id": "<task-id>",
  "target_env": "<env>",
  "approver": "<user-email-from-env>",
  "approved_at": "<iso8601>",
  "expires_at": "<iso8601 + ttl>",
  "security_override": <bool>,
  "ci_bypass": <bool>
}
ttl_seconds: <parsed ttl>
```

Then tell the user: "Approved. Deployment agent may now proceed. Run `/aico-deploy <task-id>`."
