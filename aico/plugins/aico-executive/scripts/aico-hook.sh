#!/usr/bin/env bash
# AICO hook dispatcher. Mirrors the Ruflo shim pattern:
#   - prefer a locally-installed `aico` CLI if present
#   - fall back to a portable bash impl bundled here
#   - always exit 0 so a broken hook never blocks the user
set -uo pipefail

SUBCMD="${1:-}"; shift || true

# 1) Locally-installed CLI takes precedence (future: an `aico` npm package)
if command -v aico >/dev/null 2>&1; then
  aico hooks "$SUBCMD" "$@" || true
  exit 0
fi

# 2) Bundled impl
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

case "$SUBCMD" in
  route)
    # Classify free-text prompt → suggest a slash command. Output goes to stderr
    # so it appears as a hint in the Claude Code UI without polluting tool I/O.
    bash "$HERE/aico-router.sh" classify "$@" >&2 || true
    ;;
  session-start)
    bash "$HERE/memory-init.sh" >&2 || true
    bash "$HERE/persistent-learning.sh" preload "$@" >&2 || true
    ;;
  consolidate-lesson|consolidate-lesson-subagent)
    bash "$HERE/persistent-learning.sh" consolidate "$@" >&2 || true
    ;;
  *)
    : # unknown subcommand — silently no-op
    ;;
esac
exit 0
