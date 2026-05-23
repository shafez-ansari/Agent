#!/usr/bin/env bash
# AICO autonomous router. Classifies a free-text prompt into one of the
# AICO slash commands and prints a single-line hint:
#   AICO suggests: /aico-<command> [args]   (confidence: 0.8)
#
# This is a *suggestion*, not a forced action — Claude Code shows it to the
# model and the user; the model decides whether to follow.
#
# Classification is keyword-based for portability. A future version can call
# the `hooks_intelligence_route` MCP tool from ruflo-intelligence when the
# MCP server is reachable from the hook context.
set -uo pipefail

MODE="${1:-classify}"; shift || true

prompt=""
while [ $# -gt 0 ]; do
  case "$1" in
    --prompt) prompt="$2"; shift 2 ;;
    *) shift ;;
  esac
done

[ -z "$prompt" ] && exit 0

# Normalize for matching
p="$(printf '%s' "$prompt" | tr '[:upper:]' '[:lower:]')"

suggest=""
conf="0.6"

case "$p" in
  *"deploy"*|*"ship to prod"*|*"release to"*|*"push to staging"*)
    suggest="/aico-deploy <task-id>"; conf="0.9" ;;
  *"rollback"*|*"revert deploy"*|*"undo deploy"*)
    suggest="/aico-rollback <task-id>"; conf="0.9" ;;
  *"approve"*|*"sign off"*|*"green light"*)
    suggest="/aico-approve <task-id>"; conf="0.85" ;;
  *"open pr"*|*"create pr"*|*"raise pr"*|*"pull request"*|*"code review"*|*"security review"*)
    suggest="/aico-review <task-id>"; conf="0.8" ;;
  *"build "*|*"implement "*|*"add feature"*|*"new feature"*|*"build the"*|*"work on"*)
    suggest="/aico-feature <task-id>"; conf="0.75" ;;
  *"plan"*|*"roadmap"*|*"break down"*|*"design the"*)
    suggest="/aico-plan <task-id>"; conf="0.75" ;;
  *"vision"*|*"we should"*|*"i want to build"*|*"goal:"*|*"objective:"*|*"north star"*)
    suggest="/aico-vision"; conf="0.85" ;;
  *"status"*|*"how's"*|*"how is "*|*"where are we"*|*"dashboard"*|*"progress"*)
    suggest="/aico-status"; conf="0.8" ;;
  *"cost"*|*"spend"*|*"tokens"*|*"how much "*)
    suggest="/aico-metrics"; conf="0.8" ;;
  *"sandbox"*|*"docker run"*|*"safely run"*)
    suggest="/aico-sandbox <command>"; conf="0.7" ;;
esac

if [ -n "$suggest" ] && [ "$MODE" = "classify" ]; then
  printf '[AICO] suggests: %s (confidence: %s)\n' "$suggest" "$conf"
fi
exit 0
