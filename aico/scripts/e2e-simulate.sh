#!/usr/bin/env bash
# AICO end-to-end simulation. Drives the lifecycle by writing to AgentDB
# directly (via `mcp exec -t memory_store`) without spawning real subagents.
# Proves the gate wiring is sound: dashboard updates as gates flip, approval
# gate denies → approves → deploys, all without Claude Code.
#
# Requires: claude-flow CLI reachable on PATH (or npx).
#
# Usage:
#   bash scripts/e2e-simulate.sh                  # default scenario
#   bash scripts/e2e-simulate.sh --task-id <id>   # custom task-id
#   bash scripts/e2e-simulate.sh --cleanup        # delete the sim's memory records
set -uo pipefail

cd "$(dirname "$0")/.." || exit 1
. plugins/aico-executive/scripts/_mcp.sh

ulid() {
  # poor-man's monotonic ID — enough for simulation
  printf '01HSIM%011X' "$(date +%s)"
}

TASK_ID=""
ACTION="run"
while [ $# -gt 0 ]; do
  case "$1" in
    --task-id) TASK_ID="$2"; shift 2 ;;
    --cleanup) ACTION="cleanup"; shift ;;
    *) shift ;;
  esac
done
[ -z "$TASK_ID" ] && TASK_ID="$(ulid)"

step() { printf '\n──── %s ────\n' "$*"; }
note() { printf '  %s\n' "$*"; }

if [ "$ACTION" = "cleanup" ]; then
  step "Cleanup $TASK_ID"
  for ns in aico:ceo aico:cto aico:pm aico:biz aico:plan \
            aico:fe aico:be aico:ux aico:qa aico:sec \
            aico:devops aico:approval aico:deploy; do
    mcp_exec memory_delete "$(printf '{"namespace":"%s","key":"%s"}' "$ns" "$TASK_ID")" >/dev/null 2>&1 || true
  done
  note "deleted records for $TASK_ID"
  exit 0
fi

if ! command -v npx >/dev/null 2>&1; then
  echo "AICO sim: npx not found — install Node first" >&2
  exit 1
fi

step "1. CEO writes vision"
mem_store aico:ceo "goal:$TASK_ID" \
  "$(printf '{"task_id":"%s","title":"Sim feature","vision":"Demo end-to-end wiring","success_criteria":["dashboard reflects stage"],"horizon_days":1}' "$TASK_ID")" \
  >/dev/null || true
note "wrote aico:ceo:goal:$TASK_ID"

step "2. CTO architecture + plan"
mem_store aico:cto "arch:$TASK_ID" '{"components":["dashboard","memory"],"risks":[]}' >/dev/null || true
mem_store aico:plan "$TASK_ID" '{"tickets":[{"role":"frontend"},{"role":"backend"}]}' >/dev/null || true
note "wrote aico:cto:arch and aico:plan"

step "3. Delivery done"
mem_store aico:fe "done:$TASK_ID" '{"files_changed":3,"summary":"sim FE work"}' >/dev/null || true
mem_store aico:be "done:$TASK_ID" '{"files_changed":1,"summary":"sim BE work"}' >/dev/null || true
note "FE + BE marked done"

step "4. QA result = pass"
mem_store aico:qa "result:$TASK_ID" '{"result":"pass","passing":42,"failing":0}' >/dev/null || true
note "QA pass"

step "5. Security scan = clean"
mem_store aico:sec "scan:$TASK_ID" '{"verdict":"clean","findings":0}' >/dev/null || true
note "Security clean"

step "6. DevOps PR record"
mem_store aico:devops "pr:$TASK_ID" '{"url":"https://github.com/sim/repo/pull/1","number":"1","branch":"aico/'$TASK_ID'"}' >/dev/null || true
note "PR recorded"

step "7. Approval gate (BEFORE approval) — expect DENY"
deny_out="$(echo "{\"subagent_type\":\"deployment\",\"prompt\":\"deploy task-id $TASK_ID\"}" \
  | bash plugins/aico-ops/scripts/approval-gate.sh)"
note "gate said: $deny_out"
echo "$deny_out" | jq -e '.decision == "deny"' >/dev/null && note "✓ correctly denied" || { note "✗ should have denied"; exit 1; }

step "8. Human approves"
exp="$(date -u -d '+1 hour' +'%Y-%m-%dT%H:%M:%SZ' 2>/dev/null || date -u -v+1H +'%Y-%m-%dT%H:%M:%SZ')"
mem_store aico:approval "$TASK_ID" \
  "$(printf '{"task_id":"%s","target_env":"staging","approver":"sim@local","approved_at":"%s","expires_at":"%s","security_override":false,"ci_bypass":false}' \
    "$TASK_ID" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$exp")" \
  >/dev/null || true
mem_store aico:deploy:plan "$TASK_ID" '{"target_env":"staging","steps":["echo deploy"],"rollback":["echo rollback"]}' >/dev/null || true
note "approved + plan written"

step "9. Approval gate (AFTER approval) — expect ALLOW"
allow_out="$(echo "{\"subagent_type\":\"deployment\",\"prompt\":\"deploy task-id $TASK_ID\"}" \
  | bash plugins/aico-ops/scripts/approval-gate.sh)"
note "gate said: $allow_out"
echo "$allow_out" | jq -e '.decision == "allow"' >/dev/null && note "✓ correctly allowed" || { note "✗ should have allowed"; exit 1; }

step "10. Deploy result"
mem_store aico:deploy "result:$TASK_ID" '{"status":"success","duration_s":3,"health":"green"}' >/dev/null || true
note "deploy result recorded"

step "11. Dashboard"
bash plugins/aico-dashboard/scripts/render-dashboard.sh status --task-id "$TASK_ID"

echo
echo "Sim done. Cleanup with: bash scripts/e2e-simulate.sh --cleanup --task-id $TASK_ID"
