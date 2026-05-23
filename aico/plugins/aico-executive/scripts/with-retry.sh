#!/usr/bin/env bash
# Generic retry wrapper for any command. Exponential backoff with jitter.
# Distinguishes timeouts from real failures so we don't retry deterministic ones.
#
#   bash with-retry.sh [--max 5] [--base 2] [--timeout 30] -- <cmd> [args...]
#
# Exit codes:
#   0   command eventually succeeded
#   124 all retries timed out
#   N   last command's exit code (non-retryable failure)
set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=_log.sh
. "$HERE/_log.sh"
AICO_LOG_SOURCE="aico-retry"

MAX=5; BASE=2; TIMEOUT=30
while [ $# -gt 0 ]; do
  case "$1" in
    --max)     MAX="$2"; shift 2 ;;
    --base)    BASE="$2"; shift 2 ;;
    --timeout) TIMEOUT="$2"; shift 2 ;;
    --) shift; break ;;
    *) break ;;
  esac
done

[ $# -eq 0 ] && { echo "usage: with-retry.sh [opts] -- <cmd>" >&2; exit 2; }

attempt=0
while [ "$attempt" -lt "$MAX" ]; do
  attempt=$((attempt + 1))
  if timeout "$TIMEOUT" "$@"; then
    rc=0
  else
    rc=$?
  fi

  if [ "$rc" = 0 ]; then
    [ "$attempt" -gt 1 ] && log info "retry.succeeded" "attempt=$attempt cmd=$1"
    exit 0
  fi

  # Non-retryable: argument errors (2), permission (126), command not found (127)
  case "$rc" in
    2|126|127)
      log error "retry.nonretryable" "rc=$rc cmd=$1"
      exit "$rc"
      ;;
  esac

  if [ "$attempt" -ge "$MAX" ]; then
    log error "retry.exhausted" "attempts=$attempt rc=$rc cmd=$1"
    exit "$rc"
  fi

  # Exponential backoff with jitter (0-1s)
  sleep_for=$(( BASE ** attempt + RANDOM % 2 ))
  log warn "retry.retrying" "attempt=$attempt rc=$rc next_in=${sleep_for}s cmd=$1"
  sleep "$sleep_for"
done
