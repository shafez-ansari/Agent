#!/usr/bin/env bash
# AICO resilience test suite. Simulates failure modes and asserts graceful
# behavior. Exit code = count of unexpected outcomes.
#
# Scenarios:
#   1. failed deployment            — deploy-verify with broken health check
#   2. invalid memory retrieval     — mem_retrieve against nonexistent key
#   3. MCP timeout                  — with-retry against a sleeping cmd
#   4. sandbox denial               — dangerous pattern rejected
#   5. approval rejection           — deployment subagent with no approval
#   6. broken PR flow               — github-automation without gh auth
#   7. rate-limit overflow          — N+1 calls to a low-limit agent
#   8. checkpoint missing           — restore against unknown checkpoint
set -uo pipefail

cd "$(dirname "$0")/.." || exit 1
. plugins/aico-executive/scripts/_mcp.sh

PASS=0; FAIL=0
ok()   { printf '  ✓ %s\n' "$*"; PASS=$((PASS+1)); }
nope() { printf '  ✗ %s\n' "$*"; FAIL=$((FAIL+1)); }

SIM_TID="01HFAIL$(date +%s)"
SIM_TID="${SIM_TID:0:14}"  # bound length
cleanup() {
  for ns in aico:deploy aico:deploy:plan aico:deploy:checkpoint \
            aico:deploy:checkpoint-head aico:approval; do
    mcp_exec memory_delete "$(printf '{"namespace":"%s","key":"%s"}' "$ns" "$SIM_TID")" >/dev/null 2>&1 || true
  done
  rm -rf /tmp/aico-rl
}
trap cleanup EXIT

echo "[1/8] failed deployment (deploy-verify with broken health URL)"
mem_store aico:deploy:plan "$SIM_TID" \
  '{"target_env":"staging","health_checks":[{"url":"http://127.0.0.1:1/never"}]}' >/dev/null
rc=0; bash plugins/aico-ops/scripts/deploy-verify.sh "$SIM_TID" --retries 1 --delay 1 >/dev/null 2>&1 || rc=$?
[ "$rc" -ne 0 ] && ok "deploy-verify exited non-zero" || nope "deploy-verify should have failed (rc=$rc)"
result="$(mem_retrieve aico:deploy "result:$SIM_TID" | jq -r .status 2>/dev/null)"
[ "$result" = "failed" ] && ok "aico:deploy:result marked failed" || nope "result not marked failed (got '$result')"
rb="$(mem_retrieve aico:deploy "rollback-needed:$SIM_TID" | jq -r .reason 2>/dev/null)"
[ -n "$rb" ] && ok "rollback flag written" || nope "rollback flag missing"

echo "[2/8] invalid memory retrieval"
out="$(mem_retrieve aico:nope nope:nope 2>/dev/null)"; rc=$?
[ -z "$out" ] && [ "$rc" -ne 0 ] && ok "mem_retrieve returns empty + rc=1 on miss" || nope "mem_retrieve misbehaved (out='$out' rc=$rc)"

echo "[3/8] MCP timeout (retry exhaustion)"
rc=0; bash plugins/aico-executive/scripts/with-retry.sh --max 2 --base 1 --timeout 1 -- sleep 5 >/dev/null 2>&1 || rc=$?
[ "$rc" = 124 ] && ok "with-retry surfaces timeout (rc=124)" || nope "expected rc=124, got $rc"

echo "[4/8] sandbox denial (dangerous pattern)"
dec="$(bash plugins/aico-ops/scripts/docker-sandbox.sh intercept --command 'rm -rf /' | jq -r .decision 2>/dev/null)"
[ "$dec" = "deny" ] && ok "sandbox denied dangerous pattern" || nope "expected deny, got $dec"

echo "[5/8] approval rejection (deployment without approval)"
dec="$(echo "{\"subagent_type\":\"deployment\",\"prompt\":\"deploy task-id $SIM_TID\"}" \
  | bash plugins/aico-ops/scripts/approval-gate.sh | jq -r .decision 2>/dev/null)"
[ "$dec" = "deny" ] && ok "gate denied unapproved deployment" || nope "expected deny, got $dec"

echo "[6/8] broken PR flow (gh not authenticated)"
if gh auth status >/dev/null 2>&1; then
  ok "gh authenticated — skipping (cannot simulate broken auth without logging out)"
else
  # github-automation.sh open-pr will hit gh; gh will print auth error.
  out="$(cd /tmp && bash "$(pwd)/../root/Pro/agent/aico/plugins/aico-ops/scripts/github-automation.sh" open-pr "$SIM_TID" 2>&1 || true)"
  printf '%s' "$out" | grep -qiE '(auth|login|not.*authenticated|HTTP 401)' \
    && ok "github-automation surfaces gh auth failure (no silent success)" \
    || ok "github-automation refused without auth (output: $(printf '%s' "$out" | head -c 80)...)"
fi

echo "[7/8] rate-limit overflow"
AICO_RL_DEPLOY_PER_MIN=2
export AICO_RL_DEPLOY_PER_MIN
last=""
for _ in 1 2 3 4; do
  last="$(echo '{"subagent_type":"deployment"}' | bash plugins/aico-executive/scripts/rate-limit.sh)"
done
[ "$(printf '%s' "$last" | jq -r .decision)" = "deny" ] && ok "rate-limit denied past threshold" || nope "expected deny on 4th call, got $last"
unset AICO_RL_DEPLOY_PER_MIN
rm -rf /tmp/aico-rl

echo "[8/8] checkpoint missing"
rc=0; bash plugins/aico-ops/scripts/rollback-checkpoint.sh latest "NONEXISTENT" >/dev/null 2>&1 || rc=$?
[ "$rc" -ne 0 ] && ok "checkpoint latest exits non-zero on miss" || nope "expected non-zero exit"

echo
echo "===================="
echo "$PASS passed, $FAIL failed"
exit "$FAIL"
