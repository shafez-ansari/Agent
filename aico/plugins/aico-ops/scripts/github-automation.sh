#!/usr/bin/env bash
# AICO GitHub automation. Thin wrapper around `gh` with AICO conventions:
#   - branches named aico/<task-id>
#   - PR title from aico:cto:tickets:<task-id>
#   - PR body assembled from all aico:*:done + aico:sec:scan + Jujutsu risk
#   - never force-pushes, never merges (merge is a deploy step)
#
# Subcommands:
#   open-pr <task-id>          create/update PR
#   ci-status <task-id>        bounded watch (15min cap)
#   risk <task-id>             Jujutsu risk score (if ruflo-jujutsu installed)
#   release <task-id> <tag>    cut a gh release (post-deploy)
set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=_mcp.sh
. "$HERE/_mcp.sh"

ACTION="${1:-}"; shift || true

require_gh() {
  command -v gh >/dev/null 2>&1 || { echo "AICO: gh CLI not installed — install gh and try again" >&2; exit 127; }
}

case "$ACTION" in
  open-pr)
    require_gh
    task_id="${1:-}"; [ -z "$task_id" ] && { echo "usage: open-pr <task-id>" >&2; exit 2; }

    branch="aico/$task_id"
    if [ "$(git symbolic-ref --short HEAD 2>/dev/null)" != "$branch" ]; then
      git checkout -b "$branch" 2>/dev/null || git checkout "$branch"
    fi

    if ! git diff --quiet || ! git diff --cached --quiet; then
      git add -A
      git commit -m "aico($task_id): delivery work" || true
    fi

    git push -u origin "$branch" 2>&1 | tail -5

    title_json="$(mem_retrieve aico:cto:tickets "$task_id" 2>/dev/null || echo '{}')"
    title="$(printf '%s' "$title_json" | jq -r '.[0].summary // empty' 2>/dev/null)"
    [ -z "$title" ] && title="AICO task $task_id"

    body_file="$(mktemp)"
    {
      echo "## AICO task $task_id"
      echo
      echo "### QA"
      mem_retrieve aico:qa result:$task_id | jq -r '.' 2>/dev/null || echo "_no QA record_"
      echo
      echo "### Security"
      mem_retrieve aico:sec scan:$task_id | jq -r '.' 2>/dev/null || echo "_no security scan_"
      echo
      echo "### Delivery summaries"
      for role in fe be ux; do
        echo "**$role**"
        mem_retrieve "aico:$role" "done:$task_id" | jq -r '.' 2>/dev/null || echo "_n/a_"
        echo
      done
      echo "### Risk score"
      mem_retrieve aico:devops "risk:$task_id" | jq -r '.score // "n/a"' 2>/dev/null || echo "n/a"
    } > "$body_file"

    pr_url="$(gh pr create --title "$title" --body-file "$body_file" --base main --head "$branch" 2>/dev/null \
              || gh pr view --json url -q .url 2>/dev/null)"
    pr_number="$(gh pr view --json number -q .number 2>/dev/null || echo "")"
    rm -f "$body_file"

    mem_store aico:devops "pr:$task_id" \
      "$(printf '{"url":"%s","number":"%s","branch":"%s"}' "$pr_url" "$pr_number" "$branch")" \
      >/dev/null 2>&1 || true
    echo "$pr_url"
    ;;

  ci-status)
    require_gh
    task_id="${1:-}"
    pr_number="$(mem_retrieve aico:devops "pr:$task_id" | jq -r '.number // empty' 2>/dev/null)"
    [ -z "$pr_number" ] && { echo "no PR for $task_id" >&2; exit 1; }

    timeout 900 gh pr checks "$pr_number" --watch || true
    status="$(gh pr checks "$pr_number" --json bucket -q '.[0].bucket // "unknown"' 2>/dev/null || echo unknown)"
    mem_store aico:devops "ci:$task_id" "$(printf '{"status":"%s"}' "$status")" >/dev/null 2>&1 || true
    echo "$status"
    ;;

  risk)
    task_id="${1:-}"
    if mcp_has jujutsu_risk_score; then
      score="$(mcp_exec jujutsu_risk_score '{"base":"main"}' | jq -r '.score // empty' 2>/dev/null)"
      mem_store aico:devops "risk:$task_id" "$(printf '{"score":"%s"}' "${score:-unknown}")" >/dev/null 2>&1 || true
      echo "${score:-unknown}"
    else
      echo "ruflo-jujutsu not installed — skipping risk score"
    fi
    ;;

  release)
    require_gh
    task_id="${1:-}"; tag="${2:-}"
    [ -z "$tag" ] && { echo "usage: release <task-id> <tag>" >&2; exit 2; }
    notes="$(mem_retrieve aico:deploy "result:$task_id" | jq -r '.' 2>/dev/null || echo "AICO $task_id")"
    gh release create "$tag" --title "AICO $task_id" --notes "$notes" || true
    ;;

  *)
    cat >&2 <<EOF
github-automation.sh — AICO
  open-pr <task-id>           create/update PR for the task
  ci-status <task-id>         bounded watch of PR checks (15min cap)
  risk <task-id>              Jujutsu risk score (if ruflo-jujutsu installed)
  release <task-id> <tag>     cut a gh release after deploy
EOF
    exit 2
    ;;
esac
