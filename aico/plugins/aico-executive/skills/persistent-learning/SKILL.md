---
name: persistent-learning
description: Use when an AICO agent (CEO, CTO, Product, Business, Frontend, Backend, UIUX, QA, Security, DevOps, Deployment) has completed a task and you want to capture a transferable lesson into aico:lesson:* so future sessions benefit. Triggers automatically on Stop/SubagentStop via the executive hooks but can also be invoked manually with a task-id.
---

# Persistent Learning

AICO's long-term memory is `aico:lesson:*`. Lessons are short, distilled, and addressable by vector similarity so future SessionStart can pre-load relevant ones.

## When to write a lesson

A lesson is worth saving when **any** of the following are true:

- A decision (architecture, library, deployment choice) was made with reasoning the next session would benefit from
- A bug or surprise was hit and resolved — record the symptom and the fix
- A QA failure pattern showed up (e.g. flaky test, race condition)
- A Security finding came from an unexpected vector
- A user explicitly said "remember that"

Do **not** write a lesson for:
- Code patterns already obvious from the codebase
- Trivial fix recipes (commit message is enough)
- Status updates ("task X done") — that's `aico:<role>:done:*`

## Structure

```json
{
  "lesson_id": "<ulid>",
  "agent": "frontend|backend|...",
  "task_id": "<task-id>",
  "scope": "architecture|bug|qa|security|process",
  "claim": "one-sentence transferable claim",
  "why": "the reasoning or incident behind it",
  "how_to_apply": "trigger condition for future agents",
  "related_lessons": ["lesson_id", "..."]
}
```

## How to invoke

Manually:
```
mcp__claude-flow__memory_store \
  namespace="aico:lesson" \
  key="<agent>:<task-id>:<sha>" \
  value=<JSON above> \
  embed=true
```

Automatically: the executive hook calls `${CLAUDE_PLUGIN_ROOT}/scripts/persistent-learning.sh consolidate` on every `Stop` / `SubagentStop` event. If `ruflo-intelligence` is installed it uses the 4-step distillation (RETRIEVE → JUDGE → DISTILL → CONSOLIDATE); otherwise a minimal session-pointer is stored.

## SessionStart preload

On every new session, the executive SessionStart hook pulls top-3 lessons (recency-ordered fallback, vector-similarity when `ruflo-rag-memory` is installed) and prints them to stderr so the Claude Code UI shows them as context hints.
