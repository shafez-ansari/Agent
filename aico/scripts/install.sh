#!/usr/bin/env bash
# AICO install bootstrap. Idempotent and dry-runnable.
#
# Usage:
#   bash scripts/install.sh             # prompt before each system change
#   bash scripts/install.sh --check     # validate env, change nothing
#   bash scripts/install.sh --yes       # non-interactive: run all installs
#
# Steps:
#   1. Validate runtime (node, npm, docker, git, jq)
#   2. Install gh CLI if missing  (apt | brew | manual)
#   3. Pin @claude-flow/cli locally  (`npm exec --` honors AICO_CLAUDE_FLOW_VERSION)
#   4. chmod +x every plugins/*/scripts/*.sh
#   5. Print the `claude mcp add` command for the user to run
#   6. Print the `/plugin install` commands for AICO + Ruflo deps
set -uo pipefail

MODE="prompt"
case "${1:-}" in
  --check) MODE="check" ;;
  --yes)   MODE="yes" ;;
  "")      MODE="prompt" ;;
  *)       echo "usage: install.sh [--check|--yes]" >&2; exit 2 ;;
esac

OK=0; WARN=0; FAIL=0
say()  { printf '  %s\n' "$*"; }
ok()   { say "✓ $*"; OK=$((OK+1)); }
warn() { say "⚠ $*"; WARN=$((WARN+1)); }
fail() { say "✗ $*"; FAIL=$((FAIL+1)); }

confirm() {
  [ "$MODE" = "yes" ]   && return 0
  [ "$MODE" = "check" ] && return 1
  read -r -p "  Run: $1 ? [y/N] " yn
  [ "$yn" = "y" ] || [ "$yn" = "Y" ]
}

# ---- step 1: runtime ----
echo "[1/6] Runtime validation"
for bin in node npm git jq docker; do
  v=$(command -v "$bin" 2>/dev/null) && ok "$bin → $v" || fail "$bin missing"
done
if command -v docker >/dev/null 2>&1; then
  docker info >/dev/null 2>&1 && ok "docker daemon up" || warn "docker daemon not running (sandbox will fail until started)"
fi

# ---- step 2: gh CLI ----
echo
echo "[2/6] gh CLI"
if command -v gh >/dev/null 2>&1; then
  ok "gh → $(gh --version | head -1)"
else
  warn "gh CLI missing — DevOps agent needs it for PR automation"
  if [ "$MODE" != "check" ]; then
    if command -v apt-get >/dev/null 2>&1; then
      confirm "sudo apt-get install -y gh" && sudo apt-get install -y gh
    elif command -v brew >/dev/null 2>&1; then
      confirm "brew install gh" && brew install gh
    else
      say "  Install manually: https://cli.github.com/manual/installation"
    fi
  fi
fi

# ---- step 3: claude-flow CLI ----
echo
echo "[3/6] claude-flow CLI"
PIN="${AICO_CLAUDE_FLOW_VERSION:-3.7.0-alpha.79}"
if command -v ruflo >/dev/null 2>&1; then
  ok "ruflo → $(ruflo --version 2>&1 | head -1)"
else
  warn "ruflo not on PATH — scripts will fall back to npx (slower per call)"
  if [ "$MODE" != "check" ]; then
    confirm "npm install -g @claude-flow/cli@$PIN" \
      && npm install -g "@claude-flow/cli@$PIN"
  fi
fi

# ---- step 4: chmod ----
echo
echo "[4/6] Script permissions"
chmod +x plugins/*/scripts/*.sh 2>/dev/null && ok "chmod +x plugins/*/scripts/*.sh" || warn "chmod failed"

# ---- step 5: claude mcp add ----
echo
echo "[5/6] Claude Code MCP wiring"
cat <<EOF
  Run this in your Claude Code session (or shell with claude CLI present):

      claude mcp add ruflo -- npx @claude-flow/cli@$PIN mcp start

  Verify:
      claude mcp list
EOF

# ---- step 6: /plugin install ----
echo
echo "[6/6] Plugin marketplace install"
cat <<EOF
  In Claude Code:

      /plugin marketplace add ruvnet/ruflo
      /plugin marketplace add <your-fork-or-local-path>/aico

      # Required Ruflo deps:
      /plugin install ruflo-core@ruflo
      /plugin install ruflo-swarm@ruflo
      /plugin install ruflo-agentdb@ruflo
      /plugin install ruflo-rag-memory@ruflo

      # Recommended Ruflo deps:
      /plugin install ruflo-aidefence@ruflo ruflo-browser@ruflo ruflo-testgen@ruflo
      /plugin install ruflo-jujutsu@ruflo ruflo-security-audit@ruflo
      /plugin install ruflo-intelligence@ruflo ruflo-autopilot@ruflo ruflo-cost-tracker@ruflo

      # AICO plugins:
      /plugin install aico-executive@aico aico-delivery@aico aico-ops@aico aico-dashboard@aico
EOF

echo
echo "Summary: $OK ok · $WARN warn · $FAIL fail"
[ "$FAIL" -gt 0 ] && exit 1 || exit 0
