# aico-ops

The ops layer: **Security, DevOps, Deployment** agents + the Docker sandbox hook + the deployment approval gate.

## Install

```
/plugin install aico-executive@aico   # required (approval command lives there)
/plugin install aico-ops@aico
# recommended:
/plugin install ruflo-aidefence@ruflo ruflo-security-audit@ruflo ruflo-jujutsu@ruflo
```

## Agents

| Agent | Owns | Gates |
|---|---|---|
| `security`   | `aico:sec:*` | writes `aico:sec:scan` — DevOps blocks on `"block"` |
| `devops`     | `aico:devops:*` | requires `aico:qa:result=pass` and `aico:sec:scan in {clean,warn}` |
| `deployment` | `aico:deploy:*` | every Bash call gated by `approval-gate.sh` PreToolUse hook |

## Commands

| Command | Purpose |
|---|---|
| `/aico-deploy <task-id>`   | Spawn deployment agent (Bash hook enforces approval) |
| `/aico-rollback <task-id>` | Run rollback plan from `aico:deploy:plan` |
| `/aico-sandbox <cmd>`      | Ad-hoc shell command in the Docker sandbox |

## Hooks

- **PreToolUse Bash (any subagent)** → `scripts/docker-sandbox.sh intercept` — allow / deny / modify
- **PreToolUse Bash (deployment subagent only)** → `scripts/approval-gate.sh` — fail-closed approval check
- **PostToolUse Bash (deployment subagent)** → append to `aico:deploy:log`

## Skills

- `docker-sandbox` — hard-deny list, auto-wrap list, per-command escape hatches (`AICO:RW`, `AICO:NET`, `AICO:TIMEOUT=<sec>`)
- `github-automation` — branch naming, PR body assembly, bounded CI watch, no-merge policy
- `deployment-approval` — runtime decision tree of the approval gate
