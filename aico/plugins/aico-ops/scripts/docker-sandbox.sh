#!/usr/bin/env bash
# AICO Docker sandbox.
#
# Two modes:
#   exec <cmd>          — run <cmd> inside a throwaway container, print output
#   intercept --command <cmd>
#                       — PreToolUse hook entrypoint. Decides whether to allow,
#                         deny, or transparently wrap <cmd> via stdout JSON:
#                         { "decision": "allow" | "deny" | "modify",
#                           "modified_command"?: "...", "reason": "..." }
#
# Sandbox defaults (overridable by flags inside <cmd>):
#   --network none       (no internet)
#   --read-only          (root FS immutable)
#   --tmpfs /tmp         (writable scratch)
#   -v $PROJECT:/work:ro (project bind-mounted read-only)
#   --cpus 1 --memory 512m
#   --rm                 (no lingering containers)
#   timeout 60s          (host-side timeout)
#
# Per-command overrides (string prefixes that get parsed out before exec):
#   AICO:RW            → bind-mount project rw
#   AICO:NET           → enable network
#   AICO:TIMEOUT=<sec> → custom timeout
set -uo pipefail

MODE="${1:-}"; shift || true

PROJECT="${CLAUDE_PROJECT_DIR:-$PWD}"
IMAGE="${AICO_SANDBOX_IMAGE:-debian:stable-slim}"

is_dangerous() {
  # Patterns we never let through, sandbox or not
  case "$1" in
    *"rm -rf /"*|*":(){:|:&};:"*|*"mkfs"*|*"dd if=/dev/zero of=/dev/"*|*">/dev/sd"*)
      return 0 ;;
    *) return 1 ;;
  esac
}

needs_sandbox() {
  # Commands we want to wrap. Reads/lints/builds are fine direct;
  # network ops, package installs, and any rm/mv pattern get wrapped.
  case "$1" in
    *"curl "*|*"wget "*|*"npm install"*|*"npm i "*|*"pip install"*|*"apt "*|*"apt-get"*|*"rm "*|*"mv /"*|*"chmod -R"*)
      return 0 ;;
    *) return 1 ;;
  esac
}

run_in_sandbox() {
  local cmd="$1"
  local rw="ro" net="none" timeout="60"

  case "$cmd" in
    *"AICO:RW"*)     rw="rw";    cmd="${cmd//AICO:RW/}" ;;
  esac
  case "$cmd" in
    *"AICO:NET"*)    net="bridge"; cmd="${cmd//AICO:NET/}" ;;
  esac
  case "$cmd" in
    *"AICO:TIMEOUT="*)
      timeout="$(printf '%s' "$cmd" | sed -nE 's/.*AICO:TIMEOUT=([0-9]+).*/\1/p')"
      cmd="$(printf '%s' "$cmd" | sed -E 's/AICO:TIMEOUT=[0-9]+//')"
      ;;
  esac

  if ! command -v docker >/dev/null 2>&1; then
    printf 'AICO sandbox: docker not installed — refusing to execute risky command outside the sandbox.\n' >&2
    return 127
  fi

  timeout "${timeout}s" docker run --rm \
    --network "$net" --read-only --tmpfs /tmp --tmpfs /run \
    --cpus 1 --memory 512m \
    -v "$PROJECT:/work:${rw}" -w /work \
    "$IMAGE" sh -c "$cmd"
}

case "$MODE" in
  exec)
    cmd="$*"
    [ -z "$cmd" ] && { echo "usage: docker-sandbox.sh exec <cmd>" >&2; exit 2; }
    if is_dangerous "$cmd"; then
      printf 'AICO sandbox: refusing dangerous pattern.\n' >&2
      exit 3
    fi
    run_in_sandbox "$cmd"
    ;;

  intercept)
    # PreToolUse hook entrypoint. Output JSON on stdout.
    cmd=""
    while [ $# -gt 0 ]; do
      case "$1" in
        --command) cmd="$2"; shift 2 ;;
        *) shift ;;
      esac
    done

    if is_dangerous "$cmd"; then
      printf '{"decision":"deny","reason":"AICO refuses dangerous pattern: %s"}\n' "${cmd//\"/\\\"}"
      exit 0
    fi

    if needs_sandbox "$cmd"; then
      # Rewrite the Bash call into a sandboxed invocation. The model will
      # observe the modified command when it next runs.
      wrapped="bash \"\${CLAUDE_PLUGIN_ROOT}/scripts/docker-sandbox.sh\" exec '${cmd//\'/\'\\\'\'}'"
      printf '{"decision":"modify","modified_command":"%s","reason":"AICO wrapped a risky command in the sandbox"}\n' "${wrapped//\"/\\\"}"
      exit 0
    fi

    printf '{"decision":"allow"}\n'
    ;;

  *)
    cat >&2 <<EOF
docker-sandbox.sh — AICO sandbox

  exec <cmd>                    Run <cmd> in a throwaway container
  intercept --command <cmd>     PreToolUse JSON decision (allow/deny/modify)

Per-command flags (embed in <cmd>):
  AICO:RW                       bind-mount project rw (default ro)
  AICO:NET                      enable network (default none)
  AICO:TIMEOUT=<sec>            override timeout (default 60)
EOF
    exit 2
    ;;
esac
