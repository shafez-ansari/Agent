---
name: executive-routing
description: Use this when a human's free-text message arrives at AICO and you need to decide which agent or slash command should handle it. The UserPromptSubmit hook runs this automatically, but you can also reason about routing manually using the rules below.
---

# Executive Routing

AICO uses a two-stage router:

**Stage 1 — keyword classifier** (runs in the `UserPromptSubmit` hook): cheap, deterministic, suggests a single slash command. See `scripts/aico-router.sh`.

**Stage 2 — model judgment** (runs in the assistant): when the classifier returns no suggestion OR confidence < 0.7, the model uses the routing matrix below to decide.

## Routing matrix

| Intent signal | Route to | Why |
|---|---|---|
| New idea, "we should", "I want to build", "the goal is" | `/aico-vision` | CEO captures and seeds the goal namespace |
| Existing `<task-id>` mentioned + verb like "plan", "design", "break down" | `/aico-plan <task-id>` | CTO/PM/Business fan-out |
| "build", "implement", "code up" + task-id | `/aico-feature <task-id>` | Delivery layer |
| "review", "open PR", "security check" + task-id | `/aico-review <task-id>` | Security + DevOps |
| "ship", "deploy", "release" + task-id | `/aico-deploy <task-id>` (after `/aico-approve`) | Deployment with gate |
| "approve", "sign off" + task-id | `/aico-approve <task-id>` | Human-in-loop gate |
| "rollback", "undo deploy" + task-id | `/aico-rollback <task-id>` | Rollback path |
| "status", "where are we", "progress" | `/aico-status [<task-id>]` | Dashboard |
| "cost", "tokens", "spend" | `/aico-metrics` | Cost dashboard |
| Risky one-off shell command | `/aico-sandbox <cmd>` | Docker sandbox |

## When to bypass routing

Two cases:

1. **Human directly typed a slash command** — never override. Run it.
2. **Continuation of an in-flight task** — if the previous turn was inside an agent and the user is replying to that agent's question, stay in the agent context, don't re-route.

## Surfacing the suggestion

The hook writes `[AICO] suggests: /aico-... (confidence: 0.85)` to stderr. The assistant should read that line and either:
- Run the suggested command if the user's intent matches and the user did not type a different slash command
- Acknowledge the suggestion and ask the user once if confidence < 0.7

Never silently override a user's explicit instruction.
