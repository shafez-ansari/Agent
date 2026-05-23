#!/usr/bin/env bash
# AICO rollback checkpoint helper. Writes a versioned checkpoint before every
# deploy phase so /aico-rollback has a known-good state to revert to.
#
#   bash rollback-checkpoint.sh save    <task-id> <phase> [--meta '{"...":"..."}']
#   bash rollback-checkpoint.sh latest  <task-id>
#   bash rollback-checkpoint.sh restore <task-id> <checkpoint-id>
#
# Checkpoints are stored at aico:deploy:checkpoint:<task-id>:<seq> and the
# pointer at aico:deploy:checkpoint-head:<task-id>.
set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=_mcp.sh
. "$HERE/_mcp.sh"
# shellcheck source=../../aico-executive/scripts/_log.sh
. "$HERE/../../aico-executive/scripts/_log.sh"
AICO_LOG_SOURCE="aico-checkpoint"

ACTION="${1:-}"; shift || true

case "$ACTION" in
  save)
    task_id="${1:-}"; phase="${2:-pre}"; shift 2 || true
    [ -z "$task_id" ] && { echo "usage: save <task-id> <phase>" >&2; exit 2; }
    meta='{}'
    while [ $# -gt 0 ]; do case "$1" in --meta) meta="$2"; shift 2 ;; *) shift ;; esac; done

    head_json="$(mem_retrieve "aico:deploy:checkpoint-head" "$task_id" 2>/dev/null || echo null)"
    seq="$(printf '%s' "$head_json" | jq -r '.seq // 0' 2>/dev/null)"
    seq=$((seq + 1))
    cid="$(printf 'ckpt-%03d' "$seq")"

    git_sha="$(git rev-parse HEAD 2>/dev/null || echo unknown)"
    git_dirty="$(git status --porcelain 2>/dev/null | wc -l)"

    body="$(printf '{"checkpoint":"%s","seq":%d,"task_id":"%s","phase":"%s","git_sha":"%s","dirty_files":%d,"meta":%s,"ts":"%s"}' \
      "$cid" "$seq" "$task_id" "$phase" "$git_sha" "$git_dirty" "$meta" "$(date -u +%Y-%m-%dT%H:%M:%SZ)")"

    mem_store "aico:deploy:checkpoint" "$task_id:$seq" "$body" >/dev/null 2>&1 || true
    mem_store "aico:deploy:checkpoint-head" "$task_id" "$(printf '{"seq":%d,"checkpoint":"%s"}' "$seq" "$cid")" >/dev/null 2>&1 || true

    log info "checkpoint.saved" "task_id=$task_id phase=$phase cid=$cid git=$git_sha dirty=$git_dirty"
    echo "$cid"
    ;;

  latest)
    task_id="${1:-}"; [ -z "$task_id" ] && { echo "usage: latest <task-id>" >&2; exit 2; }
    head_json="$(mem_retrieve "aico:deploy:checkpoint-head" "$task_id" 2>/dev/null || echo null)"
    [ "$head_json" = "null" ] && { echo "no checkpoints for $task_id" >&2; exit 1; }
    seq="$(printf '%s' "$head_json" | jq -r '.seq // 0')"
    mem_retrieve "aico:deploy:checkpoint" "$task_id:$seq"
    ;;

  restore)
    task_id="${1:-}"; cid="${2:-}"
    [ -z "$task_id" ] || [ -z "$cid" ] && { echo "usage: restore <task-id> <ckpt-NNN>" >&2; exit 2; }
    # restore is metadata-only: AICO records intent + git sha. Actual git
    # restoration is the human's call (we never auto-checkout to keep
    # destructive-state policy intact).
    log info "checkpoint.restore.intent" "task_id=$task_id cid=$cid"
    mem_store "aico:deploy:checkpoint-restore" "$task_id:$cid" \
      "$(printf '{"intent_at":"%s","cid":"%s"}' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$cid")" \
      >/dev/null 2>&1 || true
    echo "restore intent recorded; run: git checkout <git_sha from the checkpoint> manually"
    ;;

  *)
    cat >&2 <<EOF
rollback-checkpoint.sh — AICO
  save    <task-id> <phase> [--meta JSON]
  latest  <task-id>
  restore <task-id> <ckpt-NNN>
EOF
    exit 2
    ;;
esac
