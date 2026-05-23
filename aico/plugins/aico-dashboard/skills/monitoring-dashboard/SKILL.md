---
name: monitoring-dashboard
description: Use when you want a unified view of every active AICO task — which stage it's at, which gates have passed, what's blocking. Triggered by /aico-status and /aico-metrics. Read-only; never mutates AgentDB.
---

# AICO Monitoring Dashboard

The dashboard is a slash command, not a server. `/aico-status` queries AgentDB across all `aico:*` namespaces and prints a markdown table. `/aico-metrics` aggregates cost/token data from `ruflo-cost-tracker` if installed.

## What `/aico-status` shows

For each active task-id (any task with a `aico:ceo:goal:*` record):

| Column | Source |
|---|---|
| task-id (truncated) | `aico:ceo:goal:<id>` |
| title | `aico:ceo:goal:<id>.title` |
| stage | derived from highest gate that passed |
| last update | `updated_at` from latest write |
| gates row | nine ✓/·/✗ markers, one per stage |

The stages, left to right: **CEO · CTO · Plan · Build · QA · Sec · DevOps · Approval · Deploy**

## What `/aico-metrics` shows

If `ruflo-cost-tracker` is installed: tokens, USD, latency p50 grouped by agent/task/stage over a window (default 24h).

Otherwise: namespace activity counts as a fallback so you can at least see who's been writing.

## Refresh policy

Dashboard data is live every call — no caching. If a query is slow (>2s), narrow with `--task-id <id>`.

## When to use vs. raw memory queries

- **Use the dashboard** for at-a-glance state and demos
- **Use raw `memory_search` calls** when investigating a specific task's history — the dashboard collapses to status only

## Extending

To add a new gate column, edit `scripts/render-dashboard.sh` (the `render_status` function) — add a `g_<name>` lookup and append it to the row format. Keep the table no wider than 9 gate cells; beyond that, switch to per-task detailed view.
