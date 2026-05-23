---
name: github-automation
description: Use when the DevOps agent needs to open a PR, watch CI, attach a risk score, or cut a release. Documents the AICO conventions for branch names, PR bodies, and audit-trail wiring.
---

# GitHub Automation

DevOps agent's interface to git/GitHub. All commands go through `scripts/github-automation.sh`, which:

- Names branches `aico/<task-id>` (one per task, persistent across re-runs)
- Builds PR titles from `aico:cto:tickets:<task-id>`
- Assembles PR bodies from all `aico:*:done`, `aico:sec:scan`, optional Jujutsu risk score
- Persists PR url/number to `aico:devops:pr:<task-id>` for downstream agents to read
- Never force-pushes, never merges (merge is a deploy step covered by the approval gate)

## Subcommands

```
github-automation.sh open-pr <task-id>      # create/update PR
github-automation.sh ci-status <task-id>    # bounded watch (15min cap)
github-automation.sh risk <task-id>         # Jujutsu risk score if available
github-automation.sh release <task-id> <tag>  # post-deploy release tag
```

## Bounded CI watch

`ci-status` uses `gh pr checks --watch` wrapped in `timeout 900`. After 15min the watch returns; the agent writes `aico:devops:ci: timeout` and stops — does not auto-retry, does not auto-fix.

## Risk score

Optional, requires `ruflo-jujutsu` installed. When available, calls `jujutsu_risk_score --base main` and persists to `aico:devops:risk:<task-id>`. Risk score appears in the PR body next to the security verdict.

## Why not let agents call `gh` directly

Three reasons:

1. **Convention enforcement** — every PR has the same body layout; downstream tooling can parse it
2. **Audit trail** — every PR action writes to `aico:devops:*` so `/aico-status` can show the lifecycle
3. **Safety** — the script refuses force-push and merge; agents that call `gh` directly can do either

If an agent finds itself needing a `gh` action this script doesn't cover, extend the script — don't bypass it.
