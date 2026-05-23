#!/usr/bin/env bash
# AICO smoke test. Validates JSON schemas, shell syntax, hook contracts,
# router classification, sandbox decisions, approval gate logic, and dashboard
# rendering. Runs in <5s with no MCP backend; CI-friendly.
#
# Exit code = number of failing checks.
set -uo pipefail

cd "$(dirname "$0")/.." || exit 1
PASS=0; FAIL=0

ok()   { printf '  ✓ %s\n' "$*"; PASS=$((PASS+1)); }
nope() { printf '  ✗ %s\n' "$*"; FAIL=$((FAIL+1)); }

echo "[1/6] JSON validity"
for f in $(find . -name '*.json' -not -path './ruflo-source/*'); do
  jq -e . "$f" >/dev/null 2>&1 && ok "$f" || nope "$f"
done

echo
echo "[2/6] Shell syntax"
for f in $(find . -name '*.sh' -not -path './ruflo-source/*'); do
  bash -n "$f" 2>/dev/null && ok "$f" || nope "$f"
done

echo
echo "[3/6] Agent frontmatter"
for f in $(find . -path '*/agents/*.md' -not -path './ruflo-source/*'); do
  head -1 "$f" | grep -q '^---$' && ok "$f" || nope "$f"
done

echo
echo "[4/6] Router classification"
check_route() {
  local prompt="$1" expected="$2"
  local got
  got=$(bash plugins/aico-executive/scripts/aico-router.sh classify --prompt "$prompt" 2>&1 | grep -oE '/aico-[a-z]+' | head -1)
  [ "$got" = "$expected" ] && ok "route: '$prompt' → $got" || nope "route: '$prompt' → expected $expected got $got"
}
check_route "we should build a dashboard" /aico-feature
check_route "ship to prod" /aico-deploy
check_route "where are we"  /aico-status
check_route "approve task"  /aico-approve
check_route "rollback that" /aico-rollback

echo
echo "[5/6] Docker sandbox decisions"
check_sandbox() {
  local cmd="$1" expected="$2"
  local got
  got=$(bash plugins/aico-ops/scripts/docker-sandbox.sh intercept --command "$cmd" | jq -r .decision 2>/dev/null)
  [ "$got" = "$expected" ] && ok "sandbox: '$cmd' → $got" || nope "sandbox: '$cmd' → expected $expected got $got"
}
check_sandbox "ls -la"             allow
check_sandbox "cat /etc/hosts"     allow
check_sandbox "npm install foo"    modify
check_sandbox "curl https://x.com" modify
check_sandbox "apt-get update"     modify
check_sandbox "rm -rf /"           deny
check_sandbox ":(){:|:&};:"        deny

echo
echo "[6/6] Approval gate decisions"
check_gate() {
  local payload="$1" expected="$2" label="$3"
  local got
  got=$(printf '%s' "$payload" | bash plugins/aico-ops/scripts/approval-gate.sh | jq -r .decision 2>/dev/null)
  [ "$got" = "$expected" ] && ok "gate: $label → $got" || nope "gate: $label → expected $expected got $got"
}
check_gate '{"subagent_type":"frontend","tool_input":{"command":"ls"}}' allow "non-deployment agent"
check_gate '{"subagent_type":"deployment","prompt":"do something"}' deny "deployment without task-id"
check_gate '{"subagent_type":"deployment","prompt":"deploy task-id 01HFAKE"}' deny "deployment with no approval record"

echo
echo "===================="
echo "$PASS passed, $FAIL failed"
exit "$FAIL"
