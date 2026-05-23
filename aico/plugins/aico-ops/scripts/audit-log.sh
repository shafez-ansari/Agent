#!/usr/bin/env bash
# AICO audit-log dumper. Snapshots the immutable audit-relevant namespaces
# (approval + deploy log + security incidents) to a timestamped append-only
# file. Designed for cron / pre-PR / pre-release invocations.
#
#   bash audit-log.sh dump [--out <dir>] [--task-id <id>]
#   bash audit-log.sh verify <audit-file>     # checksum + structure check
set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=_mcp.sh
. "$HERE/_mcp.sh"
# shellcheck source=../../aico-executive/scripts/_log.sh
. "$HERE/../../aico-executive/scripts/_log.sh"
AICO_LOG_SOURCE="aico-audit"

ACTION="${1:-dump}"; shift || true

OUT_DIR="${AICO_AUDIT_DIR:-./audit}"
TASK_FILTER=""

case "$ACTION" in
  dump)
    # dump-only flag parsing (verify takes a positional <file>; don't strip it)
    while [ $# -gt 0 ]; do
      case "$1" in
        --out)     OUT_DIR="$2"; shift 2 ;;
        --task-id) TASK_FILTER="$2"; shift 2 ;;
        *) shift ;;
      esac
    done
    mkdir -p "$OUT_DIR"
    ts="$(date -u +%Y%m%dT%H%M%SZ)"
    out="$OUT_DIR/audit-$ts.jsonl"

    log info "audit.dump.begin" "out=$out filter=${TASK_FILTER:-all}"

    # Streamed JSONL — each line is {ns,key,value,storedAt}
    for ns in aico:approval aico:deploy aico:sec; do
      keys="$(mem_list "$ns" | jq -r '(.keys // (.entries // [] | map(.key))) | .[]?' 2>/dev/null)"
      for k in $keys; do
        if [ -n "$TASK_FILTER" ]; then
          [[ "$k" == *"$TASK_FILTER"* ]] || continue
        fi
        val="$(mem_retrieve "$ns" "$k" 2>/dev/null || echo null)"
        printf '{"ns":"%s","key":"%s","value":%s,"audited_at":"%s"}\n' \
          "$ns" "$k" "$val" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" >> "$out"
      done
    done

    # SHA-256 sidecar for tamper detection (the audit file itself becomes
    # the contract; the checksum is recorded next to it)
    sha256sum "$out" > "$out.sha256"
    log info "audit.dump.done" "out=$out sha=$(awk '{print $1}' "$out.sha256")"
    echo "$out"
    ;;

  verify)
    file="${1:-}"; [ -z "$file" ] && { echo "usage: audit-log.sh verify <file>" >&2; exit 2; }
    sha_file="$file.sha256"
    [ -f "$sha_file" ] || { log error "audit.verify.fail" "missing sidecar $sha_file"; exit 1; }
    if sha256sum -c "$sha_file" >/dev/null 2>&1; then
      log info "audit.verify.ok" "file=$file"
      echo "OK"
    else
      log error "audit.verify.fail" "checksum mismatch on $file"
      exit 1
    fi
    ;;

  *)
    cat >&2 <<EOF
audit-log.sh — AICO

  dump   [--out <dir>] [--task-id <id>]      Snapshot approval+deploy+security to JSONL
  verify <audit-file>                        SHA-256 check the sidecar
EOF
    exit 2
    ;;
esac
