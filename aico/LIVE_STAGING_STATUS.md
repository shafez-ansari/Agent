# LIVE Staging Status

**Snapshot**: 2026-05-23 ~10:23 UTC
**Host**: srv01 (192.168.251.122)
**Operator**: scmdk@dentalkart.com

---

## Container

```
NAMES          IMAGE                       STATUS                  PORTS
aico-staging   aico-demo:0.2.0-jwt-fixed   Up 2 minutes (healthy)  0.0.0.0:7001->3000/tcp
```

- **Image**: `aico-demo:0.2.0-jwt-fixed` (also tagged `aico-demo:0.2.0-jwt-1b93494`)
- **Image digest**: `sha256:145395a1c106e39f9d3aa1214f26a8e884c461f032f7eb9e539e0080f51dcb42`
- **Health policy**: HEALTHCHECK directive runs `wget -qO- http://127.0.0.1:3000/health` every 10s; container marked `healthy` after 3 successes
- **Restart**: `unless-stopped`
- **Labels**: `aico.task_id=01HJWT6A117C6C`, `aico.image=aico-demo:0.2.0-jwt-fixed`

## Endpoints (live, queryable now)

```
http://127.0.0.1:7001/health          → 200  service health
http://127.0.0.1:7001/auth/login      → 200  POST {username, password}
http://127.0.0.1:7001/auth/refresh    → 200  POST {refresh}
http://127.0.0.1:7001/auth/logout     → 200  POST  (Bearer required)
http://127.0.0.1:7001/me              → 200  GET   (Bearer required)
http://127.0.0.1:7001/users           → 200  GET   (Bearer + user:read)
http://127.0.0.1:7001/admin/audit     → 200  GET   (Bearer + admin:read)
```

## Demo credentials

| User | Password | Roles |
|---|---|---|
| `alice` | `alice-pw` | `admin` |
| `bob`   | `bob-pw`   | `member` |
| `carol` | `carol-pw` | `viewer` |

## Quick smoke commands

```
curl -fsS http://127.0.0.1:7001/health | jq

# login + capture access token
ACCESS=$(curl -fsS -H 'content-type: application/json' \
  -d '{"username":"alice","password":"alice-pw"}' \
  http://127.0.0.1:7001/auth/login | jq -r .access)

# use it
curl -fsS -H "authorization: Bearer $ACCESS" http://127.0.0.1:7001/me | jq

# RBAC enforcement (bob → 403 on admin route)
BOB=$(curl -fsS -H 'content-type: application/json' \
  -d '{"username":"bob","password":"bob-pw"}' \
  http://127.0.0.1:7001/auth/login | jq -r .access)
curl -i -H "authorization: Bearer $BOB" http://127.0.0.1:7001/admin/audit
```

## Resource footprint

- Image size: ~200 MB on disk, ~49 MB compressed
- Container memory: not limited (set `--memory 256m` for prod)
- CPU: idle <1%
- Disk: AgentDB grows ~30 KB per AICO task (memory-bound)

## Operator controls

```
# Re-deploy the same image
docker restart aico-staging

# Roll back to baseline
docker rm -f aico-staging
docker run -d --name aico-staging -p 7001:3000 --restart unless-stopped \
  aico-demo:0.1.0-baseline

# Roll forward again
docker rm -f aico-staging
docker run -d --name aico-staging -p 7001:3000 --restart unless-stopped \
  aico-demo:0.2.0-jwt-fixed

# Tear down completely
docker rm -f aico-staging
docker rmi aico-demo:0.2.0-jwt-fixed aico-demo:0.1.0-baseline
```

## State left in AgentDB after this run

```
aico:ceo:goal:01HJWT6A117C6C
aico:cto:arch:01HJWT6A117C6C
aico:pm:acceptance:01HJWT6A117C6C
aico:biz:plan:01HJWT6A117C6C
aico:plan:01HJWT6A117C6C
aico:fe:done:01HJWT6A117C6C
aico:be:done:01HJWT6A117C6C
aico:qa:result:01HJWT6A117C6C        result=pass, passing=18, failing=0
aico:sec:scan:01HJWT6A117C6C         verdict=warn, high=2, crit=0
aico:devops:branch:01HJWT6A117C6C    aico/01HJWT6A117C6C @ 1b93494
aico:devops:pr:01HJWT6A117C6C        commits=6, pr_url=pending gh auth
aico:devops:ci:01HJWT6A117C6C        status=success, detail=local npm test 18/0
aico:approval:01HJWT6A117C6C         target_env=staging, TTL=1h (may have expired)
aico:deploy:plan:01HJWT6A117C6C      with 3 health_checks + 2-step rollback
aico:deploy:result:01HJWT6A117C6C    status=success
aico:deploy:rollback:01HJWT6A117C6C  rolled to baseline, then back to JWT
aico:deploy:checkpoint:01HJWT6A117C6C:1   ckpt-001 pre-deploy
aico:deploy:checkpoint:01HJWT6A117C6C:2   ckpt-002 post-deploy
aico:deploy:verify:01HJWT6A117C6C    healthy, 3 checks
```

Query with: `bash plugins/aico-dashboard/scripts/render-dashboard.sh status --task-id 01HJWT6A117C6C`

To drain: each `mem_retrieve` namespace + `memory_delete` per key.
