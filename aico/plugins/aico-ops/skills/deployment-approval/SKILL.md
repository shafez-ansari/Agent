---
name: deployment-approval
description: Use when a deployment is about to run and you need to verify the approval gate state. Explains the runtime contract enforced by approval-gate.sh PreToolUse hook on the Deployment agent's Bash calls.
---

# Deployment Approval (runtime contract)

The Deployment agent's Bash tool is the only thing gated by `approval-gate.sh`. The gate decides per-call by reading three memory records:

1. `aico:approval:<task-id>` — written by `/aico-approve`
2. `aico:deploy:plan:<task-id>` — written by the Deployment agent itself before the first Bash call
3. `aico:sec:incident:<task-id>` (optional) — written by the Security agent for emergencies

## Decision tree

```
subagent_type != "deployment"      → ALLOW (gate doesn't apply)
no task-id in agent prompt          → DENY (cannot identify what's being deployed)
aico:sec:incident severity=critical → DENY (hard block)
no aico:approval                    → DENY ("run /aico-approve first")
expires_at < now                    → DENY ("approval expired at ...")
approval.target_env != plan.target_env → DENY (env mismatch)
otherwise                           → ALLOW
```

## Why fail-closed

If anything goes wrong reading the approval record (memory backend unreachable, parse error), the gate denies. We never want a malfunctioning gate to be the reason a prod deploy happens unsupervised.

## What the agent can do when denied

- Read `aico:approval:<task-id>` itself (memory tools are not gated, only Bash is) to understand why
- Surface the reason to the human and stop
- Never retry in a loop hoping the gate flips — TTL expirations don't fix themselves

## Test mode

For local development without real deploys, set `AICO_APPROVAL_TEST=1` in `.claude/settings.json` env. The gate will log decisions to stderr but always allow. Document this loudly in `aico:devops:pr` body if used.
