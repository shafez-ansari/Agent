#!/usr/bin/env bash
# AICO dashboard renderer.
#   status [--task-id <id>]                            gate status table
#   metrics [--since 24h] [--by agent|task|stage]      cost/activity table
set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=_mcp.sh
. "$HERE/_mcp.sh"

MODE="${1:-status}"; shift || true

mark() {
  # mark <kind> <value> → ✓ / · / ✗ glyph
  case "$1" in
    pass)  [ -n "$2" ] && echo "✓" || echo "·" ;;
    qa)    case "$2" in pass) echo "✓";; fail) echo "✗";; *) echo "·";; esac ;;
    sec)   case "$2" in clean) echo "✓";; warn) echo "⚠";; block) echo "✗";; *) echo "·";; esac ;;
    dep)   case "$2" in success) echo "✓";; failed|rolled-back) echo "✗";; *) echo "·";; esac ;;
  esac
}

render_status() {
  task_filter=""
  while [ $# -gt 0 ]; do
    case "$1" in
      --task-id) task_filter="$2"; shift 2 ;;
      *) shift ;;
    esac
  done

  echo "# AICO Dashboard"
  echo
  echo "_$(date -u +%Y-%m-%dT%H:%M:%SZ)_"
  echo

  if ! command -v npx >/dev/null 2>&1; then
    echo "> claude-flow CLI not reachable — install \`@claude-flow/cli\` and re-run."
    return 0
  fi

  goals="$(mem_list aico:ceo "goal:" 2>/dev/null)"
  # If mem_list returned nothing, the empty wrapper, or no keys → empty state
  if [ -z "$goals" ] || [ "$goals" = "null" ] || \
     [ "$(printf '%s' "$goals" | jq -r '.keys // .entries // [] | length' 2>/dev/null)" = "0" ]; then
    echo "_No tasks yet. Run \`/aico-vision \"...\"\` to start._"
    return 0
  fi

  echo "| task-id | title | stage | gates (CEO·CTO·Plan·Build·QA·Sec·DevOps·Appr·Deploy) |"
  echo "|---|---|---|---|"

  # mem_list returns {keys:[...]} OR {entries:[{key,value}...]} depending on
  # backend version. Normalize to a key stream and fetch full value per task.
  keys="$(printf '%s' "$goals" | jq -r '(.keys // (.entries // [] | map(.key))) | .[]?' 2>/dev/null)"
  printf '%s\n' "$keys" | while read -r key; do
    [ -z "$key" ] && continue
    tid="${key#goal:}"
    [ -n "$task_filter" ] && [ "$tid" != "$task_filter" ] && continue

    goal_json="$(mem_retrieve aico:ceo "goal:$tid" 2>/dev/null || echo '{}')"
    title="$(printf '%s' "$goal_json" | jq -r '.title // "—"' 2>/dev/null | head -c 40)"

    g_ceo=$(  mark pass "$(mem_retrieve aico:ceo "goal:$tid")"          )
    g_cto=$(  mark pass "$(mem_retrieve aico:cto "arch:$tid")"          )
    g_plan=$( mark pass "$(mem_retrieve aico:plan "$tid")"              )
    g_build=$(mark pass "$(mem_retrieve aico:fe "done:$tid")"           )
    g_qa=$(   mark qa   "$(mem_retrieve aico:qa "result:$tid" | jq -r '.result // empty' 2>/dev/null)" )
    g_sec=$(  mark sec  "$(mem_retrieve aico:sec "scan:$tid" | jq -r '.verdict // empty' 2>/dev/null)" )
    g_pr=$(   mark pass "$(mem_retrieve aico:devops "pr:$tid")"         )
    g_appr=$( mark pass "$(mem_retrieve aico:approval "$tid")"          )
    g_dep=$(  mark dep  "$(mem_retrieve aico:deploy "result:$tid" | jq -r '.status // empty' 2>/dev/null)" )

    stage="vision"
    [ "$g_cto"   = "✓" ] && stage="plan"
    [ "$g_plan"  = "✓" ] && stage="build"
    [ "$g_qa"    = "✓" ] && stage="security"
    [ "$g_sec"   = "✓" ] && stage="devops"
    [ "$g_appr"  = "✓" ] && stage="deploy"
    [ "$g_dep"   = "✓" ] && stage="done"

    printf '| `%s` | %s | %s | %s %s %s %s %s %s %s %s %s |\n' \
      "${tid:0:8}" "$title" "$stage" \
      "$g_ceo" "$g_cto" "$g_plan" "$g_build" "$g_qa" "$g_sec" "$g_pr" "$g_appr" "$g_dep"
  done

  echo
  echo "Legend: ✓ done · pending ⚠ warn ✗ blocked"
}

render_metrics() {
  since="24h"; by="agent"
  while [ $# -gt 0 ]; do
    case "$1" in
      --since) since="$2"; shift 2 ;;
      --by)    by="$2";    shift 2 ;;
      *) shift ;;
    esac
  done

  echo "# AICO Metrics (last $since, by $by)"
  echo

  if ! command -v npx >/dev/null 2>&1; then
    echo "> claude-flow CLI not reachable."
    return 0
  fi

  if mcp_has cost_tracker_summary; then
    mcp_exec cost_tracker_summary \
      "$(printf '{"since":"%s","group_by":"%s","namespace_filter":"aico:*"}' "$since" "$by")" \
      | jq -r '.rows[]? | "| \(.group) | \(.tasks) | \(.tokens) | $\(.usd) | \(.latency_p50)ms |"' \
      2>/dev/null || echo "_cost_tracker returned no data_"
  else
    echo "_install \`ruflo-cost-tracker\` for full metrics; falling back to namespace activity counts:_"
    echo
    echo "| namespace | record count |"
    echo "|---|---|"
    for ns in aico:ceo aico:cto aico:pm aico:biz aico:plan aico:fe aico:be aico:ux aico:qa aico:sec aico:devops aico:deploy aico:approval aico:lesson; do
      cnt="$(mem_list "$ns" | jq -r '.entries | length // 0' 2>/dev/null || echo 0)"
      echo "| $ns | $cnt |"
    done
  fi
}

case "$MODE" in
  status|"") render_status "$@" ;;
  metrics)   render_metrics "$@" ;;
  *)         echo "usage: render-dashboard.sh [status|metrics] [opts]" >&2; exit 2 ;;
esac
