# shellcheck shell=bash
# Structured-log helper. Sourced by other scripts. Emits JSON lines to stderr
# when AICO_TELEMETRY_JSON=1, otherwise emits human-readable lines.
#
# Usage:
#   . "$HERE/_log.sh"
#   log info "router.classify" "intent=$intent confidence=$conf"
#   log warn "approval.deny"   "task_id=$tid reason=$reason"
#   log error "deploy.failed"  "task_id=$tid exit=$rc"

AICO_LOG_SOURCE="${AICO_LOG_SOURCE:-aico}"

log() {
  local level="$1"; shift
  local event="$1"; shift
  local msg="${*:-}"
  local ts; ts="$(date -u +%Y-%m-%dT%H:%M:%S.%3NZ 2>/dev/null || date -u +%Y-%m-%dT%H:%M:%SZ)"
  if [ "${AICO_TELEMETRY_JSON:-0}" = "1" ]; then
    # Escape backslashes and double-quotes for JSON
    local emsg; emsg="$(printf '%s' "$msg" | sed 's/\\/\\\\/g; s/"/\\"/g')"
    printf '{"ts":"%s","level":"%s","source":"%s","event":"%s","msg":"%s"}\n' \
      "$ts" "$level" "$AICO_LOG_SOURCE" "$event" "$emsg" >&2
  else
    printf '[%s] %-5s %s %s\n' "$ts" "$level" "$event" "$msg" >&2
  fi
}
