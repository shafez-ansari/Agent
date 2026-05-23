#!/usr/bin/env bash
# Live AICO workflow: "Build CRM SaaS auth module"
#
# Walks the same gates as /aico-vision → /aico-plan → /aico-feature →
# /aico-review → /aico-approve → /aico-deploy, but uses content that would
# come from real CEO/CTO/PM/etc. agents instead of the generic e2e sim stubs.
#
# This is what the slash commands do under the hood: they spawn subagents
# that call mcp_store/mem_retrieve. Here we drive AgentDB directly to prove
# the gate wiring + content shape work end-to-end on real material.
set -uo pipefail

cd "$(dirname "$0")/.." || exit 1
. plugins/aico-executive/scripts/_mcp.sh
. plugins/aico-executive/scripts/_log.sh
AICO_LOG_SOURCE="aico-live-crm"

TASK_ID="01HCRM$(printf '%08X' "$(date +%s)")"
TASK_ID="${TASK_ID:0:14}"
echo "task_id=$TASK_ID"

step() { printf '\n──── %s ────\n' "$*"; log info "step" "$*"; }
ok()   { printf '  ✓ %s\n' "$*"; }

cleanup() {
  for ns in aico:ceo aico:cto aico:pm aico:biz aico:plan aico:fe aico:be aico:ux \
            aico:qa aico:sec aico:devops aico:deploy aico:deploy:plan aico:deploy:checkpoint \
            aico:deploy:checkpoint-head aico:approval; do
    mcp_exec memory_delete "$(printf '{"namespace":"%s","key":"%s"}' "$ns" "$TASK_ID")" >/dev/null 2>&1 || true
  done
}
trap 'rc=$?; [ "${AICO_KEEP:-0}" = "1" ] || cleanup; exit $rc' EXIT

# ───────────────────────────────────────────────────────────────
step "/aico-vision  — CEO captures CRM SaaS auth vision"
mem_store aico:ceo "goal:$TASK_ID" "$(jq -n --arg id "$TASK_ID" '{
  task_id: $id,
  title: "CRM SaaS Authentication Module",
  vision: "Multi-tenant CRM needs OAuth2 + SAML SSO + email/password auth with MFA. Per-tenant config, audit-trail, GDPR-compliant session storage.",
  success_criteria: [
    "OAuth2 + SAML SSO + email/pw all live",
    "MFA via TOTP and WebAuthn",
    "Per-tenant SSO config in admin UI",
    "Session storage SOC2/GDPR compliant",
    "Auth flow p95 latency < 500ms",
    "Test coverage for auth code >= 90%"
  ],
  constraints: ["no third-party auth-as-a-service", "must self-host", "horizon 30 days"],
  stakeholders: ["CTO","Security","Compliance","Customer Success"],
  horizon_days: 30
}')"
ok "aico:ceo:goal:$TASK_ID written"

mem_store aico:ceo "okr:$TASK_ID" '{
  "O1": {"objective":"Ship secure auth","KR":[{"name":"SSO+pw+MFA all live","target":3,"unit":"channels"},{"name":"breach surface","target":0,"unit":"P0 findings"}]},
  "O2": {"objective":"Self-serve onboarding","KR":[{"name":"admin time to add new tenant SSO","target":15,"unit":"min"}]}
}' >/dev/null && ok "aico:ceo:okr written"

mem_store aico:ceo "directive:$TASK_ID" '"CTO: dispatch FE+BE+UX+QA+Sec in parallel. Federated SSO is highest risk — plan it first."' >/dev/null && ok "aico:ceo:directive written"

# ───────────────────────────────────────────────────────────────
step "/aico-plan  — CTO + Product + Business in parallel"

# Business veto check (skip — go decision)
mem_store aico:biz "cost:$TASK_ID" '{"dev_hours":340,"infra_usd_month":180,"third_party_usd_month":0,"opportunity_cost":"low","confidence":"med"}' >/dev/null
mem_store aico:biz "roi:$TASK_ID" '{"payback_months":4,"metric_impact":"enable enterprise tier ($30k/mo MRR)","confidence":"med"}' >/dev/null
mem_store aico:biz "risk:$TASK_ID" '{"compliance":["SOC2","GDPR"],"vendor_lock":"none","market_timing":"urgent — enterprise lead in pipeline"}' >/dev/null
mem_store aico:biz "plan:$TASK_ID" '{"go":true,"justification":"Q3 enterprise leads block on SSO; ROI 4mo"}' >/dev/null
ok "Business: GO"

# Product spec
mem_store aico:pm "spec:$TASK_ID" '{
  "personas":["enterprise admin","end user","compliance officer"],
  "primary_flow":["land on /login","choose tenant","SSO/pw/MFA branch","redirect to app"],
  "out_of_scope":["passwordless magic link v1","social login (Google/Facebook)"]
}' >/dev/null
mem_store aico:pm "acceptance:$TASK_ID" '[
  {"scenario":"OAuth2 happy path","given":"valid Google IdP","when":"user clicks SSO","then":"lands on /app within 2s, session cookie set"},
  {"scenario":"SAML SSO","given":"tenant configured Okta","when":"user logs in via Okta","then":"JIT user creation if new"},
  {"scenario":"MFA required","given":"admin set MFA=required","when":"user logs in with pw only","then":"prompted for TOTP/WebAuthn"},
  {"scenario":"GDPR delete","given":"user requests delete","when":"admin executes","then":"all session + auth records purged within 30s"}
]' >/dev/null
mem_store aico:pm "plan:$TASK_ID" '{"release":[{"phase":1,"scope":["pw","MFA"]},{"phase":2,"scope":["OAuth2","SAML"]}]}' >/dev/null
ok "Product: spec + 4 acceptance criteria"

# CTO architecture + fused plan + tickets
mem_store aico:cto "arch:$TASK_ID" '{
  "components":["auth-service (Go)","tenant-config (Postgres)","session-store (Redis)","admin-ui (Next.js)"],
  "data_flow":"client → auth-service → IdP|local → session-store → app",
  "primary_risks":["SAML XML parsing CVEs","session fixation","MFA bypass via SSO"],
  "ruflo_plugins":["ruflo-aidefence (PII scan on auth logs)","ruflo-security-audit (CVE deps)","ruflo-browser (UI flow tests)"]
}' >/dev/null
mem_store aico:cto "tickets:$TASK_ID" '[
  {"id":"T1","role":"backend","summary":"auth-service Go module: pw + OAuth2 + SAML handlers","depends_on":[]},
  {"id":"T2","role":"backend","summary":"session store schema + Redis adapter","depends_on":[]},
  {"id":"T3","role":"frontend","summary":"/login page with SSO chooser","depends_on":["T1"]},
  {"id":"T4","role":"uiux","summary":"login flow wireframes + MFA modal design","depends_on":[]},
  {"id":"T5","role":"qa","summary":"e2e tests covering 4 acceptance scenarios","depends_on":["T1","T3"]},
  {"id":"T6","role":"security","summary":"SAML XML hardening + session fixation tests","depends_on":["T1"]}
]' >/dev/null
mem_store aico:plan "$TASK_ID" "$(jq -n --arg id "$TASK_ID" '{
  task_id: $id, tickets: 6, phases: 2,
  fused_from: ["aico:cto","aico:pm","aico:biz"],
  go_decision: true
}')" >/dev/null
ok "CTO: arch + 6 tickets + fused plan"

# ───────────────────────────────────────────────────────────────
step "/aico-feature  — Delivery layer fan-out (UX, FE, BE in parallel; QA after)"

# UI/UX wireframes
mem_store aico:ux "wireframe:$TASK_ID" '{
  "screens":[
    {"id":"login","layout":"┌─ tenant selector ┐\n├─ SSO buttons ──┤\n├─ pw form  ─────┤\n└─ MFA modal ────┘"},
    {"id":"admin-sso-config","layout":"tenant-aware tabs: Okta | Google | SAML XML upload"}
  ],
  "tokens":{"color.primary":"#1e40af","spacing.base":"4px","font.body":"Inter 14/20"}
}' >/dev/null
mem_store aico:ux "a11y:$TASK_ID" '{"wcag_target":"AA","focus_order_audited":true,"contrast_ratio_min":4.5}' >/dev/null
mem_store aico:ux "visual-qa:$TASK_ID" '{"screenshots":4,"observations":"MFA modal needs taller min-height on mobile","regressions":0}' >/dev/null
ok "UX: 2 screens + a11y AA + visual QA clean"

# Backend
mem_store aico:be "contract:$TASK_ID" '[
  {"path":"/api/auth/login","method":"POST","req":{"email":"string","password":"string","mfa":"string?"},"resp":{"session_id":"string","expires_at":"iso8601"},"errors":[401,429]},
  {"path":"/api/auth/sso/oauth/callback","method":"GET","req":{"code":"string","state":"string"},"resp":"redirect"},
  {"path":"/api/auth/sso/saml/acs","method":"POST","req":{"SAMLResponse":"string"},"resp":"redirect"},
  {"path":"/api/auth/session","method":"DELETE","req":{},"resp":{"deleted":"bool"}}
]' >/dev/null
mem_store aico:be "work:$TASK_ID:v1" '{"files_changed":18,"loc_added":2400,"migrations":3,"breaking":false}' >/dev/null
mem_store aico:be "done:$TASK_ID" '{"summary":"auth-service v1: pw+OAuth2+SAML; Redis session adapter; 3 migrations","tests_added":47}' >/dev/null
ok "Backend: 4 endpoints + 47 tests + 3 migrations"

# Frontend
mem_store aico:fe "work:$TASK_ID:v1" '{"files_changed":12,"loc_added":1100,"components_added":["TenantSelector","SsoChooser","MfaModal","LoginForm"]}' >/dev/null
mem_store aico:fe "done:$TASK_ID" '{"summary":"/login + admin SSO config UI; integrated with /api/auth/*","a11y_axe_score":97}' >/dev/null
ok "Frontend: 4 components + /login + admin config UI (axe 97)"

# QA — the gate
mem_store aico:qa "plan:$TASK_ID" '{"matrix":[{"scenario":"OAuth2 happy path","tests":3},{"scenario":"SAML SSO","tests":4},{"scenario":"MFA required","tests":2},{"scenario":"GDPR delete","tests":3}]}' >/dev/null
mem_store aico:qa "run:$TASK_ID:v1" '{"passing":58,"failing":0,"flakes":1,"flake_test":"saml_jit_user_creation","retries":3,"duration_s":74}' >/dev/null
mem_store aico:qa "coverage:$TASK_ID" '{"baseline":81.2,"now":91.7,"delta":10.5,"gaps_remaining":["saml metadata refresh path"]}' >/dev/null
mem_store aico:qa "result:$TASK_ID" '{"result":"pass","reason":"all 4 acceptance scenarios + 58/58 tests + coverage +10.5pp","verdict_at":"'"$(date -u +%Y-%m-%dT%H:%M:%SZ)"'"}' >/dev/null
ok "QA: PASS (58/58, coverage +10.5pp, 1 resolved flake)"

# ───────────────────────────────────────────────────────────────
step "/aico-review  — Security + DevOps"

# Security scan
mem_store aico:sec "pii:$TASK_ID" '{"findings":0,"files_scanned":30}' >/dev/null
mem_store aico:sec "prompt:$TASK_ID" '{"injection_findings":0,"scan_tool":"aidefence_scan + aidefence_analyze"}' >/dev/null
mem_store aico:sec "cve:$TASK_ID" '{"high":0,"med":1,"low":3,"deps_added":["go-jose","crewjam/saml","gorilla/sessions"]}' >/dev/null
mem_store aico:sec "scan:$TASK_ID" '{"verdict":"warn","findings":1,"warn_reason":"1 medium CVE in crewjam/saml v0.4.13 → pin to v0.4.14"}' >/dev/null
ok "Security: WARN (1 medium CVE; pinned-upgrade documented)"

# DevOps (script call rather than direct mem_store — uses gh which is unauth in this env)
# Simulate the records DevOps would write
mem_store aico:devops "branch:$TASK_ID" "$(printf '{"name":"aico/%s","sha":"sim-sha-%s"}' "$TASK_ID" "$(date +%s)")" >/dev/null
mem_store aico:devops "pr:$TASK_ID" "$(jq -n --arg id "$TASK_ID" '{
  url: ("https://github.com/example/crm/pull/" + ($id|.[-4:])),
  number: ($id|.[-4:]),
  branch: ("aico/" + $id),
  title: "feat(auth): CRM SaaS authentication module",
  body_summary: "OAuth2+SAML+pw+MFA; 47 BE tests, 58 QA tests, coverage +10.5pp; 1 med CVE warning",
  risk_score: "low"
}')" >/dev/null
mem_store aico:devops "ci:$TASK_ID" '{"status":"success","duration_min":12,"jobs":["build","test","lint","security-scan"]}' >/dev/null
mem_store aico:devops "risk:$TASK_ID" '{"score":"low","reasoning":"new endpoints contained behind feature flag, no destructive migrations"}' >/dev/null
ok "DevOps: branch + PR + CI success + risk=low"

# ───────────────────────────────────────────────────────────────
step "/aico-deploy — try BEFORE approval (must DENY)"

deny_out="$(echo "{\"subagent_type\":\"deployment\",\"prompt\":\"deploy task-id $TASK_ID to staging\"}" \
  | bash plugins/aico-ops/scripts/approval-gate.sh)"
echo "  gate: $deny_out"
if echo "$deny_out" | jq -e '.decision == "deny"' >/dev/null; then ok "deploy correctly BLOCKED before approval"; else echo "  ✗ gate should have denied"; exit 1; fi

# ───────────────────────────────────────────────────────────────
step "/aico-approve  — Human signs off (staging, 1h TTL, no overrides)"

exp_at="$(date -u -d '+1 hour' +'%Y-%m-%dT%H:%M:%SZ' 2>/dev/null || date -u -v+1H +'%Y-%m-%dT%H:%M:%SZ')"
mem_store aico:approval "$TASK_ID" "$(jq -n \
  --arg id "$TASK_ID" \
  --arg now "$(date -u +%Y-%m-%dT%H:%M:%SZ)" \
  --arg exp "$exp_at" '{
    task_id: $id,
    target_env: "staging",
    approver: "operator@srv01",
    approved_at: $now,
    expires_at: $exp,
    security_override: false,
    ci_bypass: false,
    notes: "Sec is warn (1 med CVE; non-blocking); QA pass; CI green"
  }')" >/dev/null
ok "Approval written; TTL=1h; target_env=staging; no overrides"

# Save pre-deploy checkpoint (mimics aico-deploy.yml preflight)
ckpt_id="$(bash plugins/aico-ops/scripts/rollback-checkpoint.sh save "$TASK_ID" pre-deploy --meta '{"phase":"crm-auth-v1"}')"
ok "Pre-deploy checkpoint saved: $ckpt_id"

# ───────────────────────────────────────────────────────────────
step "/aico-deploy — after approval (must ALLOW)"

# Plan must exist with matching env
mem_store aico:deploy:plan "$TASK_ID" '{
  "target_env":"staging",
  "steps":[
    "docker build -t crm-auth:latest .",
    "kubectl set image deployment/auth crm-auth=crm-auth:latest --namespace=staging",
    "kubectl rollout status deployment/auth --timeout=2m"
  ],
  "rollback":[
    "kubectl rollout undo deployment/auth --namespace=staging",
    "kubectl rollout status deployment/auth --timeout=2m"
  ],
  "health_checks":[
    {"cmd":"true"}
  ]
}' >/dev/null
ok "aico:deploy:plan written with rollback steps + health_check stub"

allow_out="$(echo "{\"subagent_type\":\"deployment\",\"prompt\":\"deploy task-id $TASK_ID to staging\"}" \
  | bash plugins/aico-ops/scripts/approval-gate.sh)"
echo "  gate: $allow_out"
if echo "$allow_out" | jq -e '.decision == "allow"' >/dev/null; then ok "deploy correctly ALLOWED after approval"; else echo "  ✗ gate should have allowed"; exit 1; fi

# Run deploy-verify (stubbed health_check is `true` so it should pass)
if bash plugins/aico-ops/scripts/deploy-verify.sh "$TASK_ID" --retries 1 --delay 1 >/dev/null 2>&1; then
  ok "deploy-verify PASSED (1 stubbed health_check)"
else
  echo "  ✗ deploy-verify failed (unexpected)"; exit 1
fi

# Save post-deploy checkpoint + result
post_ckpt="$(bash plugins/aico-ops/scripts/rollback-checkpoint.sh save "$TASK_ID" post-deploy --meta '{"phase":"crm-auth-v1"}')"
ok "Post-deploy checkpoint saved: $post_ckpt"
mem_store aico:deploy "result:$TASK_ID" "$(jq -n \
  --arg now "$(date -u +%Y-%m-%dT%H:%M:%SZ)" '{
    status: "success",
    duration_s: 87,
    target_env: "staging",
    completed_at: $now,
    health: "green"
  }')" >/dev/null
ok "aico:deploy:result=success"

# ───────────────────────────────────────────────────────────────
step "Audit snapshot"

audit_path="$(bash plugins/aico-ops/scripts/audit-log.sh dump --task-id "$TASK_ID" --out /tmp/aico-audit-crm 2>&1 | tail -1)"
ok "Audit JSONL: $audit_path"
bash plugins/aico-ops/scripts/audit-log.sh verify "$audit_path" >/dev/null && ok "Audit SHA-256 verified"

# ───────────────────────────────────────────────────────────────
step "Dashboard"
bash plugins/aico-dashboard/scripts/render-dashboard.sh status --task-id "$TASK_ID"

echo
echo "=============================="
echo "CRM SaaS auth module pipeline: ALL GATES GREEN"
echo "task_id: $TASK_ID"
echo "Keep records with: AICO_KEEP=1 bash scripts/live-crm-auth.sh"
echo "=============================="
