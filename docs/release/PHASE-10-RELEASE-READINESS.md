# Phase 10 Release Readiness & Verification Report

**Decision Status:** `NO-GO (STAGING VERIFIED — OWNER CUTOVER ACTIONS OPEN)`  
**Commit Baseline:** Phase 0–9 implemented & verified; live staging active on Vercel + Render + Supabase (`ap-northeast-1`).

> Per `AGENTS.md` Rule 19 and `portfolio-production-blueprint-v2/12-ACCEPTANCE-AND-RELEASE-CHECKLIST.md`, full production `GO` requires closing all open credential-rotation and custom-DNS blockers below.

---

## 1. Automated Verification Evidence

- **Monorepo CI Gate (`pnpm check`):** Formatter, ESLint across 5 workspace packages, TypeScript typecheck across all packages/apps, Vitest suites (`@portfolio/shared`, `@portfolio/web`, `@portfolio/admin`, `@portfolio/api`), Next.js/Vite/tsc builds, and secret scan (`0 findings`).
- **Database & RLS (`pnpm db:verify`):** Fresh PostgreSQL build from ordered versioned migrations (`supabase/migrations/`), repeatable idempotent seeds, schema/constraint checks, and RLS allow/deny tests.
- **Logical Backup & Restore Rehearsal (`pnpm db:rehearse-restore`):** Dumped a clean seeded + transactional source DB via `pg_dump --no-owner --no-privileges`, restored into a clean target DB, verified identical row counts, verified zero tables with `rowsecurity = false` across `public` and `app_private`, and verified `app_private.claim_outbox_events` post-restore.
- **Live Staging Smoke Probe (`pnpm smoke:prod`):**
  - **DNS Passing:** `chandraprakash.me`, `admin.chandraprakash.me`, `zeroxchandru-github-io.onrender.com`
  - **DNS Pending:** `api.chandraprakash.me` (`NXDOMAIN`), `media.chandraprakash.me` (`NXDOMAIN`)
  - **API Live Checks Passing:** `GET /` (`200`), `GET /v1/ready` (`database: "ok"`, `identity: "configured"`, `resend: "configured"`, `turnstile: "configured"`), security headers (`nosniff`, no `x-powered-by`), `GET /v1/public/projects` (zero draft leaks), `GET /v1/admin/overview` anonymous denial (`401`, `Cache-Control: no-store`), CORS preflight for `https://admin.chandraprakash.me`, `POST /v1/webhooks/resend` unsigned rejection (`403`).
  - **Web & Admin Live Checks Passing:** `GET /`, `/robots.txt`, `/sitemap.xml`, `/llms.txt`, `/BingSiteAuth.xml`, `/privacy`, `/accessibility`, and `admin.chandraprakash.me/` (`200`, zero leaked secret tokens).
- **Live Playwright E2E Suite (`PLAYWRIGHT_RUN_LIVE=1 PLAYWRIGHT_BASE_URL=https://chandraprakash.me pnpm test:e2e`):** `7 passed (51.6s)` — zero console/page errors, WebGL starfield canvas & preloader verified, zero horizontal overflow across `1440x900`, `1024x768`, `768x1024`, `390x844`, and `360x800`, and `HTTP 200` on `/robots.txt`, `/sitemap.xml`, `/llms.txt`, `/privacy`, `/accessibility`. (Running against isolated local `127.0.0.1:3000` with `apps/web/.env.local` present failed `1/7` console-error check solely due to `localhost:4000` API telemetry refusal when API was offline and Cloudflare Turnstile `400` on unallowlisted `127.0.0.1`.)

---

## 2. Open Blockers Required for Final `GO`

1. **Rotate Credentials Exposed During Setup:**
   - Rotate Supabase Secret Key (`sb_secret_...`) and Supabase Postgres password.
   - Rotate Resend API key (upgrading to Full Access if reading inbound email bodies/attachments).
   - Rotate Cloudflare R2 Secret Access Key and Turnstile Secret Key.
   - Rotate Google OAuth Client Secret (`GOCSPX-...`).
   - Rotate `REVALIDATE_HMAC_SECRET`, `APP_SESSION_HMAC_KEY`, `OTP_HMAC_KEY`, and `OAUTH_TOKEN_ENCRYPTION_KEY` in Render & Vercel.
2. **Custom Domain DNS & Cookie Tightening:**
   - Attach `api.chandraprakash.me` CNAME to Render (or Oracle VPS reverse proxy), update `NEXT_PUBLIC_API_BASE_URL` / `API_BASE_URL` / `VITE_API_BASE_URL` / `GOOGLE_REDIRECT_URI` to `https://api.chandraprakash.me`, and switch `CORS_CROSS_SITE_COOKIE=false` back to strict `SameSite=Lax`.
   - Attach `media.chandraprakash.me` (once `chandraprakash.me` DNS zone is active on Cloudflare) or set `R2_PUBLIC_BASE_URL` / `VITE_MEDIA_BASE_URL` to the `portfolio-public` `r2.dev` Public Development URL.
3. **Resend & Gmail Production Env Completion:**
   - Set `RESEND_WEBHOOK_SECRET` in Render from **Resend → Webhooks**, and set `RESEND_INBOUND_ENABLED=true` once `mail.chandraprakash.me` webhook delivery is tested.
   - Set `GMAIL_INTEGRATION_ENABLED=true`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`, and `OAUTH_TOKEN_ENCRYPTION_KEY` in Render if keeping optional Gmail enabled.
4. **Live Smoke Test Sign-Off After Env Updates:**
   - Re-run `pnpm smoke:prod -- --api=https://api.chandraprakash.me --strict` (20/20 pass).
   - Perform live Admin login (password + Resend Email OTP), create/publish a test announcement or project update, verify Next.js ISR revalidation, submit a live Turnstile contact enquiry, and verify R2 public image upload + resume PDF activation.
