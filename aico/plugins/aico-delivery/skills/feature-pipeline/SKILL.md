---
name: feature-pipeline
description: Use when running /aico-feature for a task-id — explains the three-step delivery pipeline (Design → Build → QA), parallelism rules, and how to recover from a failed step without re-running the whole pipeline.
---

# Feature Pipeline

`/aico-feature <task-id>` runs three sequential steps, with parallelism inside each.

## Step 1 — Design (UI/UX agent alone)

Reads `aico:pm:spec` + `aico:plan`. Writes `aico:ux:wireframe`, `aico:ux:tokens`, `aico:ux:a11y`. Skip with `--skip-ux` only for backend-only tasks.

## Step 2 — Build (Frontend + Backend in parallel)

Both spawned in a single `Agent` call message so they run concurrently.

- Frontend may need a backend endpoint that doesn't exist yet — it writes `aico:fe:request:<task-id>:be` and polls. The Backend agent reads that namespace as part of its normal input.
- Backend writes contracts to `aico:be:contract` **before** marking done. Frontend reads contracts, never source code.
- Both write `aico:<role>:done:<task-id>` when complete.

## Step 3 — QA

Spawned only after both Step 2 agents return. Writes `aico:qa:result` — the verdict downstream agents trust.

## Re-running a single step

If QA fails:
1. Read `aico:qa:bug:<task-id>:*` to see which agent owns each bug
2. Spawn only the responsible agents with a focused prompt referencing the bug records
3. Re-spawn QA — it will re-run the matrix and write a new `aico:qa:result:<task-id>:v<n>`

Never re-run from Step 1 unless the design is the blocker.

## Cost discipline

Each Step 2 agent runs once per task by default. If the user invokes `/aico-feature` again with the same task-id, the agents must check `aico:<role>:done:<task-id>` first — if it exists and the inputs haven't changed (hash of `aico:plan`), they should no-op and report "already done".
