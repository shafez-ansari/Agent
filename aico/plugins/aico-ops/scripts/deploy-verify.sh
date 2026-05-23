#!/usr/bin/env bash
# Post-deploy verification + automatic rollback trigger.
#
#   bash deploy-verify.sh <task-id> [--health-url <url>] [--retries 3] [--delay 5]
#
# Reads aico:deploy:plan:<task-id>.health_checks (list of {url|cmd, expect}) and
# runs each with retries. If any check fails after retries → writes
# aico:deploy:result:<task-id> = {"status":"failed", reason}, and triggers
# /aico-rollback by writing aico:deploy:rollback-needed:<task-id>.
#
# Idempotent: calling twice for the same task-id and same plan is safe.
set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=_mcp.sh
. "$HERE/_mcp.sh"
# shellcheck source=../../aico-executive/scripts/_log.sh
. "$HERE/../../aico-executive/scripts/_log.sh"
AICO_LOG_SOURCE="aico-deploy-verify"

task_id="${1:-}"; shift || true
[ -z "$task_id" ] && { echo "usage: deploy-verify.sh <task-id> [opts]" >&2; exit 2; }

retries=3; delay=5; health_url=""
while [ $# -gt 0 ]; do
  case "$1" in
    --health-url) health_url="$2"; shift 2 ;;
    --retries)    retries="$2"; shift 2 ;;
    --delay)      delay="$2"; shift 2 ;;
    *) shift ;;
  esac
done

plan="$(mem_retrieve aico:deploy:plan "$task_id" 2>/dev/null || echo null)"
if [ "$plan" = "null" ] || [ -z "$plan" ]; then
  log error "verify.no_plan" "task_id=$task_id"
  echo "no deploy plan for $task_id" >&2
  exit 1
fi

# Build the check list. Inline --health-url takes precedence; otherwise pull
# from the plan.health_checks array.
declare -a CHECKS
if [ -n "$health_url" ]; then
  CHECKS+=("url:$health_url")
else
  while IFS= read -r line; do CHECKS+=("$line"); done < <(
    printf '%s' "$plan" | jq -r '(.health_checks // []) | .[] | (if .url then "url:" + .url else "cmd:" + .cmd end)' 2>/dev/null
  )
fi

if [ "${#CHECKS[@]}" -eq 0 ]; then
  log warn "verify.no_checks" "task_id=$task_id (plan has no health_checks; using deploy result as truth)"
  echo "(no health checks defined; verification trusts deploy result)"
  exit 0
fi

run_check() {
  local spec="$1" kind val
  kind="${spec%%:*}"; val="${spec#*:}"
  case "$kind" in
    url) curl -fsS --max-time 10 "$val" >/dev/null 2>&1 ;;
    cmd) bash -c "$val" >/dev/null 2>&1 ;;
    *)   return 1 ;;
  esac
}

overall=0
for spec in "${CHECKS[@]}"; do
  attempt=0; ok=1
  while [ "$attempt" -lt "$retries" ]; do
    attempt=$((attempt + 1))
    if run_check "$spec"; then
      log info "verify.check.ok" "task_id=$task_id spec=$spec attempt=$attempt"
      ok=0
      break
    fi
    log warn "verify.check.fail" "task_id=$task_id spec=$spec attempt=$attempt"
    sleep "$delay"
  done
  if [ "$ok" -ne 0 ]; then
    log error "verify.check.exhausted" "task_id=$task_id spec=$spec retries=$retries"
    overall=1
  fi
done

if [ "$overall" -ne 0 ]; then
  mem_store aico:deploy "result:$task_id" \
    "$(printf '{"status":"failed","reason":"post-deploy health check failed","ts":"%s"}' "$(date -u +%Y-%m-%dT%H:%M:%SZ)")" \
    >/dev/null 2>&1 || true
  mem_store aico:deploy "rollback-needed:$task_id" \
    "$(printf '{"reason":"verify failed","ts":"%s"}' "$(date -u +%Y-%m-%dT%H:%M:%SZ)")" \
    >/dev/null 2>&1 || true
  log error "verify.failed" "task_id=$task_id — rollback flagged"
  echo "FAILED — run /aico-rollback $task_id" >&2
  exit 1
fi

mem_store aico:deploy "verify:$task_id" \
  "$(printf '{"status":"healthy","checks":%d,"ts":"%s"}' "${#CHECKS[@]}" "$(date -u +%Y-%m-%dT%H:%M:%SZ)")" \
  >/dev/null 2>&1 || true
log info "verify.passed" "task_id=$task_id checks=${#CHECKS[@]}"
echo "OK"
