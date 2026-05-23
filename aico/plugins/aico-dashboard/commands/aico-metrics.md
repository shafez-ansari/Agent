---
description: Aggregate cost, token, and routing telemetry across AICO agents. Reads from ruflo-cost-tracker if installed.
argument-hint: "[--since 24h] [--by agent|task|stage]"
---

Call `${CLAUDE_PLUGIN_ROOT}/scripts/render-dashboard.sh metrics $ARGUMENTS`. The script:

1. Queries `mcp__claude-flow__cost_tracker_*` if `ruflo-cost-tracker` is installed (the registry from `ruflo-core` exposes this); falls back to `memory_search aico:*` time-bucketed counts
2. Aggregates by the `--by` dimension (default: `agent`)
3. Renders a markdown table: `agent | tasks | tokens | cost USD | avg latency`

Default window is 24h; pass `--since 7d` etc. for wider ranges.
