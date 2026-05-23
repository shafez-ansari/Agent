---
name: qa-gates
description: Use when the QA agent is producing aico:qa:result — explains what "pass" means (zero failing tests, all acceptance criteria satisfied, coverage non-negative) and what blocks downstream agents from advancing.
---

# QA Gates

`aico:qa:result:<task-id>` is the **single source of truth** for "is this shippable". Three downstream agents block on it:

| Agent | Behavior when `aico:qa:result != pass` |
|---|---|
| Security | Refuses to start. Pings QA. |
| DevOps   | Refuses to open PR. |
| Deployment | Indirectly blocked: no PR exists, so `aico:devops:pr` is missing, so no approval is possible. |

## "Pass" definition

All of:
1. **Zero failing tests** in the project's test suite (npm test, pytest, etc. — QA detects from project root)
2. **All acceptance criteria satisfied** — checked one-by-one against `aico:pm:acceptance` Gherkin scenarios
3. **Coverage delta ≥ 0** vs main branch (skipped if no baseline)
4. **No P0 visual regressions** if UI changes exist (UX agent's visual-qa must be clean)

Anything else is `fail`.

## "Fail" → who owns each bug

Every failing acceptance criterion gets a `aico:qa:bug:<task-id>:<n>` record with an `owner` field. Owners are one of:

- `frontend` — UI bug, wrong component, missing state
- `backend` — API contract mismatch, wrong status code, missing endpoint
- `uiux` — wireframe ambiguity, missing design token, a11y miss
- `infrastructure` — flaky tests, CI runner issue

The CTO sees these on `/aico-status` and routes follow-up work.

## Coverage gap reporting

If `ruflo-testgen` is installed, QA calls `testgen_coverage_gaps` and writes the gap list to `aico:qa:coverage`. The gap list is **informational** — it does not block pass unless coverage delta < 0.

## Flake handling

A test that fails once but passes on retry within the run is **not** a fail — it's recorded in `aico:qa:run.flakes` with the retry count. If a single test flakes 3× in a row, it's marked failing (real flakes are themselves bugs).

## Why QA is the gate (not a vote)

Security/DevOps/Deployment all read one record. They never re-derive pass/fail from raw logs. This means QA's verdict is heavy — but it also means a clean QA pass is genuinely trustworthy by everyone else. Keep the bar there.
