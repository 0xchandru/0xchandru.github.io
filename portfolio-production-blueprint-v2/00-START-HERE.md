# Start Here — Read Before Running the Coding Agent

## One-sentence objective

Convert the **existing** portfolio into a secure, maintainable, three-application monorepo while preserving the public website's existing appearance, content hierarchy, 3D scenes, animation timing, interactions and responsive behaviour as closely as verified screenshot and functional tests allow.

## Repository rule

Open the project that already contains the legacy website. The final application directories must be created at that repository root:

- `apps/web`
- `apps/api`
- `apps/admin`
- `packages/shared`
- `packages/config`
- `supabase/`
- `docs/`

The blueprint folder is documentation only. Do not create a second nested repository under it.

## Read order

1. `01-ARCHITECTURE-AND-STACK.md`
2. `02-REPOSITORY-STRUCTURE.md`
3. `03-SECURITY-AND-AUTH.md`
4. `04-DATABASE-AND-SUPABASE.md`
5. `05-MEDIA-PIPELINE-AND-R2.md`
6. `06-ADMIN-PORTAL-SPEC.md`
7. `07-EMAIL-AND-GMAIL-INTEGRATIONS.md`
8. `08-WEB-EXPERIENCE-SEO-A11Y-PERFORMANCE.md`
9. `09-API-CONTRACTS-AND-RELIABILITY.md`
10. `10-DEPLOYMENT-OBSERVABILITY-AND-RECOVERY.md`
11. `11-IMPLEMENTATION-ROADMAP.md`
12. `12-ACCEPTANCE-AND-RELEASE-CHECKLIST.md`
13. `13-OPERATIONS-RUNBOOK.md` and `14-THREAT-MODEL.md`

Then read every file under `source-blueprints/` and use it as historical/source context. V2 decisions supersede conflicting or technically incorrect older details.

## Copy-ready prompt

Use `prompts/START-IMPLEMENTATION-PROMPT.md`. Do not ask the agent to code every app in one pass. The prompt requires a Phase 0 audit and then staged delivery.

## Critical requirements

1. **Public visual fidelity is release-blocking.** The existing legacy website, not a new design prompt, is the visual source of truth.
2. Keep legacy source intact until Next.js passes comparison gates.
3. Only verified personal information may be published.
4. Availability/job-seeking defaults to OFF. OFF means the badge is omitted, not replaced with a negative status.
5. Email OTP is mandatory on every admin login. It is not a user-toggleable security setting. Optional authenticator/passkey MFA can be added separately.
6. There is exactly one active Super Admin. Public registration is disabled.
7. Resend transactional/inbound email and the user's Gmail mailbox are separate providers.
8. No service-role, R2, Resend, Google OAuth, OTP or encryption secret may reach the browser.
9. Every schema change is a versioned Supabase migration. Do not make undocumented Dashboard-only schema edits.
10. A successful build is not sufficient. Tests, security, backup restore and runtime checks must pass.

## What is not supplied

The actual legacy website source code was not uploaded with these blueprint documents. It must be present in the open repository. If it is missing, stop at Phase 0 and report the exact missing source files rather than inventing a new design.

## Scope control

The core production release is the public site, admin CMS, API, mandatory login OTP, media library, contact handling, Resend and analytics. Gmail is a later optional integration requiring Google OAuth configuration and any applicable Google verification. Do not delay the core portfolio release to build a Gmail clone.
