---
description: Manually trigger the autonomous router on a piece of free-text. Useful for debugging the UserPromptSubmit classifier.
argument-hint: "<free-text intent>"
---

Run `${CLAUDE_PLUGIN_ROOT}/scripts/aico-router.sh classify "$ARGUMENTS"` and show the suggested AICO command + the confidence score. Do not actually invoke the command — this is a dry-run probe of the router.
