---
name: docker-sandbox
description: Use when an AICO delivery or ops agent needs to run a risky shell command (network installs, deletes, package management, anything touching shared infrastructure). The PreToolUse hook auto-wraps these, but this skill documents the contract and the per-command escape hatches.
---

# Docker Sandbox

AICO's Bash gate has two layers:

1. **Hard-deny patterns** (always blocked, even in the sandbox): `rm -rf /`, fork bombs, `mkfs`, `dd if=/dev/zero of=/dev/...`, `>/dev/sd*`
2. **Auto-wrap patterns** (transparently sandboxed): `curl`, `wget`, `npm install`, `pip install`, `apt`, `apt-get`, `rm `, `mv /`, `chmod -R`

Everything else passes through directly.

## What the sandbox provides

- Throwaway container (`docker run --rm`)
- Read-only root filesystem with `/tmp` and `/run` tmpfs scratch
- Project directory bind-mounted at `/work` (default: read-only)
- Network disabled (default)
- 1 CPU, 512MB RAM
- 60s host-side timeout

## Per-command escape hatches

Embed these tokens anywhere in the command — they're parsed out before exec:

| Token | Effect |
|---|---|
| `AICO:RW` | bind-mount project read-write |
| `AICO:NET` | enable network (`--network bridge`) |
| `AICO:TIMEOUT=120` | extend timeout (seconds) |

Example: `AICO:NET npm install some-pkg` runs `npm install` with network access in the sandbox, project still read-only.

## When to use `/aico-sandbox` directly

For ad-hoc one-offs where you want sandbox semantics without going through a delivery agent. The slash command takes a raw command and returns its output.

## When the sandbox is NOT a substitute for review

- **Production deploys**: gated separately by the approval workflow, not the sandbox
- **Code that calls external APIs with secrets**: the sandbox has no envvars passed through; if the command needs a secret, the sandbox is the wrong tool — use a proper secret-injection mechanism in DevOps
- **Long-running services**: 60s timeout kills them; use the agent's normal Bash for those

## Why we don't sandbox everything

Reads (cat/grep/find), builds (npm run build), tests (npm test) need full FS access and can take minutes — wrapping them is expensive and noisy. The matcher list is intentionally narrow to commands with real blast radius.
