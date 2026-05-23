#!/usr/bin/env bash
# Memory namespace initializer. SessionStart calls this; effectively a no-op
# because AgentDB namespaces are implicit at first `memory_store`. We keep
# the file so the hook contract is stable and so we can register documentation
# stub entries when the CLI is reachable.
set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=_mcp.sh
. "$HERE/_mcp.sh"

# Optional: drop a documentation breadcrumb in each namespace so /aico-status
# can enumerate them even before any agent has run. This is idempotent —
# memory_store overwrites the same key cheaply.
NAMESPACES=(
  "aico:ceo" "aico:cto" "aico:pm" "aico:biz" "aico:plan"
  "aico:fe" "aico:be" "aico:ux" "aico:qa"
  "aico:sec" "aico:devops" "aico:deploy" "aico:approval"
  "aico:lesson"
)

if command -v npx >/dev/null 2>&1; then
  for ns in "${NAMESPACES[@]}"; do
    mem_store "$ns" "_doc" '"AICO reserved namespace"' >/dev/null 2>&1 || true
  done
fi
exit 0
