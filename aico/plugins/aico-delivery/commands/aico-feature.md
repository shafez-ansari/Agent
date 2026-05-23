---
description: Run the delivery pipeline for a task-id. Spawns Frontend + Backend + UIUX in parallel, then QA, with the right gate ordering.
argument-hint: "<task-id> [--skip-ux] [--skip-qa]"
---

Parse `<task-id>` from `$ARGUMENTS`. Read `aico:plan:<task-id>` — if missing, tell user to run `/aico-plan` first.

Pipeline (each step waits on its predecessor, but agents within a step run in parallel):

**Step 1 — Design**
- spawn `uiux` for `<task-id>` (unless `--skip-ux`)

**Step 2 — Build (parallel)**
- spawn `frontend` for `<task-id>` (reads aico:ux:wireframe + aico:pm:acceptance)
- spawn `backend` for `<task-id>` (reads aico:plan + aico:pm:acceptance + aico:fe:request once it exists — poll briefly)

**Step 3 — QA**
- spawn `qa` for `<task-id>` (reads all delivery namespaces, produces `aico:qa:result`)
- if `--skip-qa`, skip but warn loudly

After QA returns, summarize the result to the user. If `aico:qa:result == "pass"`, suggest running `/aico-review <task-id>`. If `fail`, list the bug records and the responsible agents.

Use the `Agent` tool for each spawn — send parallel calls in a single message inside each step.
