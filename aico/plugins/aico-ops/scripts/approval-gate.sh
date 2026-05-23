#!/usr/bin/env bash
# PreToolUse approval gate for the Deployment agent.
#
# Reads the hook payload from stdin (JSON), decides:
#   - subagent != "deployment"         → allow
#   - subagent == "deployment" but:
#       no task-id in agent prompt     → deny
#       aico:sec:incident=critical     → deny (hard block)
#       no aico:approval               → deny
#       approval expired               → deny
#       env mismatch with deploy plan  → deny
#   - otherwise                        → allow
#
# Output to stdout: {"decision":"allow"|"deny", "reason":"..."}
# Fails closed on any internal error.
set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=_mcp.sh
. "$HERE/_mcp.sh"

payload="$(cat)"
subagent="$(printf '%s' "$payload" | jq -r '.subagent_type // empty' 2>/dev/null || echo "")"

if [ "$subagent" != "deployment" ]; then
  echo '{"decision":"allow"}'
  exit 0
fi

prompt="$(printf '%s' "$payload" | jq -r '.prompt // .agent_prompt // empty' 2>/dev/null || echo "")"
task_id="$(printf '%s' "$prompt" | grep -oE 'task-id [A-Z0-9]+' | head -1 | awk '{print $2}')"

if [ -z "$task_id" ]; then
  echo '{"decision":"deny","reason":"AICO approval-gate: cannot determine task-id from deployment agent prompt"}'
  exit 0
fi

# Hard block: critical security incident
incident_severity="$(mem_retrieve aico:sec "incident:$task_id" | jq -r '.severity // empty' 2>/dev/null || echo "")"
if [ "$incident_severity" = "critical" ]; then
  echo "{\"decision\":\"deny\",\"reason\":\"AICO approval-gate: critical security incident on $task_id — blocked unconditionally\"}"
  exit 0
fi

# Look up approval
approval_json="$(mem_retrieve aico:approval "$task_id")"
if [ -z "$approval_json" ] || [ "$approval_json" = "null" ]; then
  echo "{\"decision\":\"deny\",\"reason\":\"AICO approval-gate: no approval for $task_id — run /aico-approve first\"}"
  exit 0
fi

expires="$(printf '%s' "$approval_json" | jq -r '.expires_at // empty' 2>/dev/null)"
target_env="$(printf '%s' "$approval_json" | jq -r '.target_env // empty' 2>/dev/null)"

if [ -z "$expires" ] || [ -z "$target_env" ]; then
  echo "{\"decision\":\"deny\",\"reason\":\"AICO approval-gate: malformed or missing approval record for $task_id — run /aico-approve\"}"
  exit 0
fi

now_epoch="$(date -u +%s)"
exp_epoch="$(date -u -d "$expires" +%s 2>/dev/null || echo 0)"
if [ "$exp_epoch" -le "$now_epoch" ]; then
  echo "{\"decision\":\"deny\",\"reason\":\"AICO approval-gate: approval for $task_id expired at $expires\"}"
  exit 0
fi

# Env must match plan
plan_env="$(mem_retrieve aico:deploy:plan "$task_id" | jq -r '.target_env // empty' 2>/dev/null || echo "")"
if [ -n "$plan_env" ] && [ "$plan_env" != "$target_env" ]; then
  echo "{\"decision\":\"deny\",\"reason\":\"AICO approval-gate: approved env=$target_env but plan env=$plan_env\"}"
  exit 0
fi

echo '{"decision":"allow","reason":"AICO approval-gate: approval valid"}'
