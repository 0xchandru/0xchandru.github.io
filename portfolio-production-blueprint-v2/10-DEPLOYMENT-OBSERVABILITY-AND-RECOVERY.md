# Deployment, CI/CD, Observability, Backups and Recovery

## 1. Environments

Maintain separate Development, Staging and Production environments.

| Resource | Development | Staging | Production |
|---|---|---|---|
| Supabase | Local Supabase or dedicated dev project | Dedicated staging project | Production project |
| R2 | Dev bucket/credentials | Staging bucket | Separate production public/private buckets |
| Resend | Test mode/test sender | Verified staging sender or controlled recipient allowlist | Verified production domain |
| API | Local | Staging host | Production host |
| Admin/Web | Local | Preview/staging domains | Production domains |
| OAuth | Separate test credentials | Test consent config | Production OAuth app only after review |

Never point preview deployments at production Supabase/R2/Resend by default. Production data access must be intentional and documented.

## 2. Domain topology

- `chandraprakash.me` → Next.js web app.
- `www.chandraprakash.me` → permanent redirect to apex canonical host.
- `admin.chandraprakash.me` → React/Vite admin app.
- `api.chandraprakash.me` → persistent Node API.
- `media.chandraprakash.me` → public R2 bucket custom domain only.

Use current Vercel/provider-generated DNS records; do not copy old IP/CNAME examples from an outdated deployment. Verify DNS, TLS, redirects, cache and proxy compatibility before changing production.

## 3. Hosting plan

- Web: Vercel project root `apps/web`.
- Admin: Vercel project root `apps/admin`.
- API: a Node host supporting a persistent Express process, worker process, webhooks, environment secrets and health checks (e.g. Railway/Render/Fly or a suitable equivalent selected after cost/region review).
- Worker: separate process/deployment from `apps/api` using the same code and environment, with one active worker or safe concurrency coordination.
- Supabase: hosted PostgreSQL/Auth.
- R2: Cloudflare object storage.

Do not assume a serverless function host is suitable for a persistent worker or long-running sync. If the API is deployed serverless, deploy the worker separately and redesign timeouts/retries accordingly.

## 4. Environment variable principles

- Every app validates required environment values at startup/build as appropriate.
- `.env.example` contains variable names and placeholder descriptions only.
- Actual secrets are stored in the relevant host's secret manager.
- Browser-exposed variables are explicitly prefixed (`NEXT_PUBLIC_`, `VITE_`) and must contain no secret material.
- Rotate any credential that was accidentally committed or exposed; deleting a file from the latest commit is not enough if it remains in Git history.
- Use different API keys for dev/staging/prod and least-privilege R2 tokens.
- Never share one secret across unrelated services when separate keys are available.

See `env-examples/`.

## 5. CI quality gates

On every pull request:

1. Frozen pnpm install (`--frozen-lockfile`).
2. Formatting check.
3. ESLint.
4. TypeScript typecheck for all apps/packages.
5. Unit tests.
6. API integration tests.
7. Supabase migration test on a clean local database.
8. RLS allow/deny tests.
9. Playwright critical-path E2E.
10. Visual regression comparison for public web.
11. Production build for all deployable apps.
12. Dependency vulnerability and secret scan.
13. Static analysis (CodeQL or equivalent).

Protect the default branch with required checks and reviewed dependency updates. Do not auto-deploy failed commits.

## 6. Release and migration sequence

Use expand → migrate/backfill → deploy compatible code → verify → contract later.

- Review migration SQL before production.
- Take/verify a backup before risky data changes.
- Apply backward-compatible DB migrations before code that requires the new schema.
- Deploy API and worker changes with compatibility to both old/new schema during rollout.
- Deploy web/admin.
- Run smoke checks and compare public screenshots.
- Only remove legacy columns/endpoints in a later release after usage/dependency confirmation.
- Do not auto-rollback database migrations. Prefer forward-fix; use point-in-time restore only with a documented data-loss assessment.

## 7. Observability

- Structured Pino JSON logs with redaction and correlation IDs.
- Error tracking for web/admin/API (e.g. Sentry or an equivalent). Configure PII scrubbing and sampling before enabling production events.
- Health endpoints: liveness and readiness. Do not reveal provider keys, DB URLs or detailed infrastructure errors publicly.
- Monitor API 5xx/latency, contact submission failures, OTP delivery/verification failures, Resend webhook failures, R2 upload failures, outbox age/backlog, worker crashes, database availability, web build/deploy status and cache revalidation errors.
- Configure alerts with actionable thresholds and a recovery runbook. Avoid alerting on harmless expected events.
- Keep logs and analytics separate: logs are operational diagnostic records; analytics are privacy-limited product events.
- Retain logs only as long as useful/necessary and never log secrets or complete email bodies.

## 8. Backups and disaster recovery

### Database

- Confirm the Supabase plan's backup/PITR capability and retention. Do not assume a particular plan includes a desired recovery window.
- Maintain scheduled exports appropriate to the plan and data criticality.
- Store backups encrypted in a separate private location/account where practical.
- Define recovery point objective (RPO) and recovery time objective (RTO) appropriate to the portfolio; write the chosen numbers down rather than inventing a guarantee.
- Rehearse restore into a staging project at least periodically and before major releases.
- A backup is not verified until a restore has succeeded.

### R2

- Use immutable keys/versioned asset replacement; soft-delete with a recovery window.
- Back up critical originals and private attachments according to their retention/importance.
- Reconcile DB metadata against objects and maintain an orphan report.
- Keep private and public assets separated.

### Recovery documentation

Document recovery for: lost admin device, lost admin email, compromised password, leaked R2 token, leaked Resend key, database corruption, accidental media deletion, failed migration, failed deploy, Gmail OAuth revocation and unavailable API host.

## 9. Production SLOs and performance

Set initial internal targets after measuring real usage. Suggested operational targets:

- 99.5% monthly API availability objective at the start, reviewed with hosting limits/costs.
- Public site Core Web Vitals target: LCP ≤ 2.5s, INP ≤ 200ms, CLS ≤ 0.1 at the 75th percentile.
- Contact submission persistence success and email delivery are tracked separately.
- Admin login/OTP availability is monitored, but any fallback must fail closed.

These are objectives, not warranties. Report real measured data only.
