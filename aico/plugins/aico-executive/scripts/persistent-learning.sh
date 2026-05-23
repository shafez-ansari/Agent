#!/usr/bin/env bash
# Persistent learning hook impl.
#
# preload      SessionStart: surface top-k recent aico:lesson:* entries on stderr
#              so the assistant can pull them into context.
#
# consolidate  Stop/SubagentStop: capture the just-finished session as a
#              learning record. Three storage modes (preference order):
#                1. hooks_intelligence trajectory  (full RL trace, when the
#                   trajectory tools are reachable)
#                2. hooks_intelligence_pattern-store  (single distilled record)
#                3. memory_store fallback           (raw session pointer)
set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=_mcp.sh
. "$HERE/_mcp.sh"
# shellcheck source=_log.sh
. "$HERE/_log.sh"
AICO_LOG_SOURCE="aico-learning"

ACTION="${1:-}"; shift || true

case "$ACTION" in
  preload)
    if ! command -v npx >/dev/null 2>&1; then exit 0; fi
    mem_list "aico:lesson" >&2 2>/dev/null || true
    log info "preload.done" "namespace=aico:lesson"
    ;;

  consolidate)
    if ! command -v npx >/dev/null 2>&1; then exit 0; fi
    payload="${1:-}"
    sid="$(printf '%s' "$payload" | jq -r '.sid // .session_id // empty' 2>/dev/null || true)"
    agent="$(printf '%s' "$payload" | jq -r '.agent // "unknown"' 2>/dev/null || echo unknown)"
    [ -z "$sid" ] && exit 0

    # Mode 1: single-call pattern-store (preferred from script context — each
    # `mcp exec` spawns a fresh CLI process, so multi-call trajectory state
    # cannot persist across invocations from a script. Trajectories work from
    # a long-running `mcp start` daemon; pattern-store works from either.)
    if mcp_has hooks_intelligence_pattern-store; then
      mcp_exec hooks_intelligence_pattern-store \
        "$(printf '{"pattern":"AICO consolidate session=%s agent=%s ts=%s"}' \
          "$sid" "$agent" "$(date -u +%Y-%m-%dT%H:%M:%SZ)")" \
        >/dev/null 2>&1 || true
      log info "consolidate.pattern" "agent=$agent sid=$sid"
      exit 0
    fi

    # Mode 2: trajectory (only when AICO_MCP_DAEMON=1, i.e. mcp start running).
    # This branch is left in place for the future when AICO runs against a
    # persistent MCP server — for example, inside Claude Code where the MCP
    # server stays alive for the session.
    if [ "${AICO_MCP_DAEMON:-0}" = "1" ] \
       && mcp_has hooks_intelligence_trajectory-start \
       && mcp_has hooks_intelligence_trajectory-step  \
       && mcp_has hooks_intelligence_trajectory-end; then
      start_resp="$(mcp_exec hooks_intelligence_trajectory-start \
        "$(printf '{"task":"aico-session-%s-%s"}' "$agent" "$sid")")"
      traj_id="$(printf '%s' "$start_resp" | jq -r '.trajectoryId // empty' 2>/dev/null)"
      if [ -n "$traj_id" ]; then
        mcp_exec hooks_intelligence_trajectory-step \
          "$(printf '{"trajectoryId":"%s","action":"consolidate"}' "$traj_id")" \
          >/dev/null 2>&1 || true
        mcp_exec hooks_intelligence_trajectory-end \
          "$(printf '{"trajectoryId":"%s","outcome":"success"}' "$traj_id")" \
          >/dev/null 2>&1 || true
        log info "consolidate.trajectory" "agent=$agent sid=$sid traj_id=$traj_id"
        exit 0
      fi
    fi

    # Mode 3: raw pointer fallback
    mem_store "aico:lesson" "$agent:$sid" \
      "$(printf '{"agent":"%s","session":"%s","distilled":false}' "$agent" "$sid")" \
      >/dev/null 2>&1 || true
    log info "consolidate.fallback" "agent=$agent sid=$sid"
    ;;
esac
exit 0
