---
description: Run an arbitrary command inside the AICO Docker sandbox. Useful for ad-hoc risky operations outside the normal pipeline.
argument-hint: "<shell command>"
---

Pass `$ARGUMENTS` to `${CLAUDE_PLUGIN_ROOT}/scripts/docker-sandbox.sh exec` and show the captured stdout/stderr/exit-code. The sandbox runs with:
- a throwaway container (`--rm`)
- network disabled by default (`--network none` — pass `--with-net` in `$ARGUMENTS` to allow)
- bind-mount of the project root at `/work` read-only by default (`--rw` to allow writes)
- no host envvars passed through
- 60s timeout

Refuse if `$ARGUMENTS` is empty.
