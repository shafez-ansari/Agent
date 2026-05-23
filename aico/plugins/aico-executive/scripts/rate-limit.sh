#!/usr/bin/env bash
# AICO rate-limit hook. PreToolUse companion that throttles agent activity.
#
# Counter file format (one per agent per minute bucket):
#   /tmp/aico-rl/<agent>-<minute_epoch>   contents: <call count>
#
# Default limits (override via env):
#   AICO_RL_DEPLOY_PER_MIN=3      Deployment agent: 3 Bash calls / min
#   AICO_RL_DEFAULT_PER_MIN=60    all other subagents: 60 calls / min
#
# Output: JSON decision on stdout.
#   {"decision":"allow"}            under limit
#   {"decision":"deny","reason":"AICO rate-limit: <agent> exceeded N/min"}
#
# Reads payload JSON from stdin.
set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=_log.sh
. "$HERE/_log.sh"
AICO_LOG_SOURCE="aico-rate-limit"

DEP_LIMIT="${AICO_RL_DEPLOY_PER_MIN:-3}"
DEF_LIMIT="${AICO_RL_DEFAULT_PER_MIN:-60}"

payload="$(cat 2>/dev/null || echo '{}')"
subagent="$(printf '%s' "$payload" | jq -r '.subagent_type // "root"' 2>/dev/null || echo root)"

case "$subagent" in
  deployment) limit="$DEP_LIMIT" ;;
  *)          limit="$DEF_LIMIT" ;;
esac

bucket_dir="/tmp/aico-rl"
mkdir -p "$bucket_dir" 2>/dev/null || true
minute="$(($(date +%s) / 60))"
counter="$bucket_dir/${subagent}-${minute}"

# Atomic increment (flock guarantees one writer at a time per counter).
# Use command substitution (single $) — arithmetic eval $((...)) was a bug.
count=$({ flock -x 200; current=$(cat "$counter" 2>/dev/null || echo 0); next=$((current + 1)); echo "$next" | tee "$counter"; } 200>"$counter.lock")

# Best-effort cleanup of buckets > 5min old (cheap; happens on every call)
find "$bucket_dir" -maxdepth 1 -type f -mmin +5 -delete 2>/dev/null || true

if [ "$count" -gt "$limit" ]; then
  log warn "rate.exceeded" "agent=$subagent count=$count limit=$limit"
  printf '{"decision":"deny","reason":"AICO rate-limit: %s exceeded %d/min (count=%d)"}\n' \
    "$subagent" "$limit" "$count"
  exit 0
fi

log debug "rate.allow" "agent=$subagent count=$count limit=$limit"
echo '{"decision":"allow"}'
