---
name: approval-workflow
description: Use when a deployment is being prepared and human approval is required before the Deployment agent can execute Bash commands in production. Explains the contract between /aico-approve, the aico:approval namespace, and the PreToolUse gate in aico-ops.
---

# Approval Workflow

AICO's production deploy gate is a **two-record handshake**:

| Record | Written by | Read by |
|---|---|---|
| `aico:devops:pr:<task-id>` | DevOps agent | `/aico-approve` (to show user what they're approving) |
| `aico:sec:scan:<task-id>` | Security agent | `/aico-approve` |
| `aico:approval:<task-id>` | Human via `/aico-approve` | `approval-gate.sh` PreToolUse hook |

## The contract

The `aico:approval:<task-id>` record looks like:

```json
{
  "task_id": "01HF...",
  "target_env": "prod",
  "approver": "user@example.com",
  "approved_at": "2026-05-23T15:00:00Z",
  "expires_at": "2026-05-23T16:00:00Z",
  "security_override": false,
  "ci_bypass": false
}
```

The `approval-gate.sh` script reads this on every Bash call from the Deployment subagent and returns `{"decision":"allow"}` only if:

1. The record exists
2. `expires_at` is in the future
3. The `target_env` matches the deploy plan in `aico:deploy:plan:<task-id>`
4. No `aico:sec:incident:<task-id>` with `severity:critical` exists (hard block regardless of override)

Otherwise: `{"decision":"deny", "reason":"..."}` and the Bash call never runs.

## Override flags

- `--override-security` lets the approval succeed when `aico:sec:scan == "block"`. Records `security_override: true` in the approval — DevOps PR body surfaces this prominently.
- `--ci-bypass` lets the approval succeed when CI is failing or timed out. Same surfacing.

Both flags are audit-trailed: the `aico:approval:*` record is immutable (append-only), and the dashboard highlights any approval with either flag set.

## TTL

Default TTL is 1h. After expiry, deploy is re-blocked — even mid-flight. If the deploy is already running and the TTL expires, the next Bash call is blocked; the agent should write a partial-success record and wait for re-approval.

## Why this design

- The hook is the gate, not the agent prompt — the agent cannot rationalize its way past it
- The approval is a memory record, not a flag in a config file — the audit trail is queryable
- TTL prevents stale approvals from being reused later for unrelated deploys
