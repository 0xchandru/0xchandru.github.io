# Copy-ready Antigravity Implementation Prompt

You are working in the **existing portfolio repository root**. The repository already contains my traditional HTML, CSS, JavaScript and associated website assets. I have added `portfolio-production-blueprint-v2/` as the complete implementation specification.

## First: read and understand

Read every document in `portfolio-production-blueprint-v2/` in this order:

1. `00-START-HERE.md`
2. `01-ARCHITECTURE-AND-STACK.md`
3. `02-REPOSITORY-STRUCTURE.md`
4. `03-SECURITY-AND-AUTH.md`
5. `04-DATABASE-AND-SUPABASE.md`
6. `05-MEDIA-PIPELINE-AND-R2.md`
7. `06-ADMIN-PORTAL-SPEC.md`
8. `07-EMAIL-AND-GMAIL-INTEGRATIONS.md`
9. `08-WEB-EXPERIENCE-SEO-A11Y-PERFORMANCE.md`
10. `09-API-CONTRACTS-AND-RELIABILITY.md`
11. `10-DEPLOYMENT-OBSERVABILITY-AND-RECOVERY.md`
12. `11-IMPLEMENTATION-ROADMAP.md`
13. `12-ACCEPTANCE-AND-RELEASE-CHECKLIST.md`
14. `13-OPERATIONS-RUNBOOK.md`
15. `14-THREAT-MODEL.md`

Also inspect every file under `portfolio-production-blueprint-v2/source-blueprints/`. Those are my supplied reference documents. The V2 blueprint resolves conflicts and corrects outdated/technically inaccurate requirements.

## Absolute priority: preserve the existing portfolio exactly

My current traditional HTML/CSS/JS website is the only design source of truth for the public site. I want the same website recreated in Next.js—not a new design, not a template, not an approximation.

Before creating or modifying applications:

- inspect all original HTML, CSS, JS, fonts, images, SVGs, videos, models, textures, shaders and dependencies;
- run the original site locally;
- document every visible section, route, animation, interaction, responsive breakpoint and asset;
- capture original screenshots at the same desktop/tablet/mobile viewports and interaction states that will be used for comparison;
- make a safe Git branch/backup and verify the original still runs;
- create a file-by-file migration map.

Preserve typography, colours, spacing, dimensions, gradients, shadows, borders, image crop, copy, DOM hooks, class names, animations, 3D scenes, scroll behaviour, interactions and mobile layouts. Reuse original CSS and JS whenever practical. Use React/Next.js lifecycle management and browser-only boundaries to make the existing behaviours work safely. Do not replace Three.js, GSAP, ScrollTrigger, Lenis or any existing stack without demonstrating necessity and visual equivalence.

**Do not delete, overwrite or move the original website source during the audit or initial migration.**

## Required monorepo

Create these directly at the current project root—not inside the blueprint folder:

- `apps/web` — Next.js App Router + TypeScript public website.
- `apps/api` — Node.js LTS + Express 5 + TypeScript modular monolith, with an API process and worker process.
- `apps/admin` — React + Vite + TypeScript private admin SPA.
- `packages/shared` — browser-safe TypeScript/Zod contracts, types and helpers.
- `packages/config` — shared lint/TypeScript/format configuration.
- `supabase/` — versioned migrations, seeds, queries, functions, policies, tests and generated types.
- `docs/` — architecture, API, security, decisions and runbooks.

Use pnpm workspaces + Turborepo. Use the current stable versions at implementation time, not canary/preview. Do not add microservices or unnecessary infrastructure.

## Canonical identity and public content

Use these verified facts, and no invented facts:

- Name: Chandraprakash C
- Handle: `0xchandru`
- Primary role: Full-Stack Developer
- Secondary positioning: Cybersecurity / Blue Team fundamentals as a security-conscious engineering advantage, not the primary job title.
- Location: Tamil Nadu, India
- Email: `chandraprakash.codes@gmail.com`
- Website: `https://chandraprakash.me`
- Admin: `https://admin.chandraprakash.me`
- API: `https://api.chandraprakash.me`
- Public media: `https://media.chandraprakash.me`
- Resend sender: `Chandraprakash C <noreply@chandraprakash.me>` after domain verification.
- GitHub: `https://github.com/0xchandru`
- GitHub repository: `https://github.com/0xchandru/0xchandru.github.io`
- TryHackMe: `https://tryhackme.com/p/0xchandru`
- Tagline: `Building scalable and user-focused web applications.`
- Alternative tagline: `Turning ideas into reliable digital experiences.`
- Education: B.Sc. Computer Science, G.T.N. Arts College, Dindigul, Madurai Kamaraj University, 2023–2026, CGPA 8.01.
- Verified project reference records: SecOps Console, ThreatLens and SOC Home Lab as described in `source-blueprints/01-PERSONAL-PROFILE-AND-COPY.md` and `llms-full.txt`.
- Verified learning/certification records: Google Cybersecurity Professional Certificate, IBM Cybersecurity Analyst Professional Certificate, IBM Cybersecurity Fundamentals and TryHackMe SOC Level 1 Learning Path. Keep TryHackMe SOC Level 1 classified as a learning path.

Visible public/admin UI is English-only. Do not invent social profile URLs, work experience, issue dates, credential IDs, impact statistics, testimonials or completed project claims. Experience starts empty unless verified source evidence exists. Sample project records start as drafts for owner review.

## Availability behaviour

`availability.enabled` defaults to `false`. If ON, show the configured `Open to Full-Stack Opportunities` label. If OFF, render no availability indicator whatsoever. Never show “not seeking”, “unavailable” or any negative alternative. The switch changes DB state and revalidates public cache.

## Required security behaviour

- Exactly one active Super Admin; provision out of band; public signup disabled.
- Every login requires password plus email OTP delivered to the verified admin email. Email OTP is mandatory and must not be disabled by a settings toggle.
- Do not grant an application session until OTP succeeds. Password-only identity-provider sessions must not access admin APIs.
- Use a secure API-issued opaque HttpOnly/Secure/SameSite host-only session cookie, server-side session hash, expiry, rotation, revoke controls and CSRF/Origin validation.
- OTP challenge storage uses keyed hashes, short expiry, attempt caps, resend cooldown, one-time atomic consumption and redacted logs.
- Password changes require current password and fresh OTP/re-authentication.
- Optional authenticator-app/passkey MFA is separate and may be added after the mandatory email OTP flow.
- API is the only privileged DB/storage integration boundary. Never expose service-role/R2/Resend/Google secrets to the browser.
- Enable RLS and test deny-by-default. Explicitly account for the fact service-role credentials bypass RLS; API-side authorization is mandatory.
- Use Helmet/security headers, strict CORS, CSRF, request validation, distributed rate limits, Turnstile for abuse-prone public endpoints, structured redacted logging and append-only audit events.

## Required platform integrations

- Supabase PostgreSQL/Auth for database and identity/password verification.
- Resend for OTP, contact acknowledgement, owner notifications, replies and configured inbound portfolio email.
- Cloudflare R2 with separate public and private storage, browser-side optimization, short-lived presigned object-scoped uploads, server-side file/object verification, resumable multipart uploads for large media, and safe deletion/reference checks.
- Gmail API is a separate optional integration with Google OAuth, encrypted refresh tokens, least-scope grants, and required Google verification/security review if applicable. Do not merge it with Resend or present it as working until connected.
- Add an outbox/worker so contact persistence, email, webhook processing and publishing/revalidation are retryable and idempotent.

## Admin modules

Implement real functional modules described in `06-ADMIN-PORTAL-SPEC.md`: dashboard, analytics, projects/case studies, experience, certificates/learning paths, profile/education/skills, social links, availability/site controls, resume, Media Library, contact enquiries, Resend inbox, optional Gmail, sessions/security, audit/activity, integrations/system health, exports/backups and settings.

Social provider slots: GitHub, LinkedIn, Instagram, WhatsApp, Telegram, X, YouTube, Discord and TryHackMe. GitHub and TryHackMe use supplied values; all others are disabled and blank until I add verified URLs. Support on/off and drag ordering with keyboard alternatives.

The admin must be professional, accessible, responsive and support light/dark/system theme. Every control must perform a real API action and provide loading/error/empty/success states. Do not ship placeholder functionality as complete.

## Database and Supabase

Use `04-DATABASE-AND-SUPABASE.md` as the data model. Create ordered migrations based on the supplied SQL, but do not blindly copy the old schema. Add tables for projects/revisions, experience, certificates, social links, media/upload intents, resume versions, contacts, email provider messages/threads/attachments, admin allowlist, OTP challenges, sessions, audit, webhook idempotency, outbox, integrations and privacy-limited analytics. Add constraints, indexes, timestamps, RLS and automated tests.

Use `supabase/` for the full database lifecycle. Keep migrations authoritative; queries are reviewed operational SQL; Edge Functions are used only when justified; types are generated.

## Exact delivery expectations

1. First complete Phase 0 and present the legacy inventory, migration map, screenshots, existing dependency list and safety checkpoint.
2. Implement the monorepo foundation and Supabase migrations.
3. Implement API security/auth and core contracts.
4. Recreate the legacy web UI in Next.js and pass visual comparisons before major CMS polish.
5. Build connected admin CMS and media pipeline.
6. Add Resend/contact/analytics and operational modules.
7. Implement Gmail only as a later optional phase.
8. Deploy staging, run security/performance/visual/restore checks, then production.

At each phase report files changed, exact commands/tests run, pass/fail output, visual comparison status, unresolved blockers and security implications. Never claim a provider integration works without credentials and a successful live test. Never claim production readiness until `12-ACCEPTANCE-AND-RELEASE-CHECKLIST.md` passes and a backup restore has been rehearsed.

**Start now with Phase 0 only. Do not generate the applications or modify the legacy source before completing the audit and preserving the baseline.**
