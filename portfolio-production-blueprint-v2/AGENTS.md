# Repository-wide Coding Agent Instructions

## Project identity

This repository is the `0xchandru` personal portfolio platform. Follow `portfolio-production-blueprint-v2/` as the current implementation specification and `source-blueprints/` as source context.

## Non-negotiable rules

1. The existing HTML/CSS/JavaScript portfolio is the public visual and behaviour source of truth. Do not redesign it.
2. Before code changes, audit source, Git status, dependencies, assets, animation behaviours and screenshot baselines.
3. Do not delete/overwrite legacy source until Next.js visual and functional parity is accepted.
4. The applications belong at repository-root `apps/web`, `apps/api`, `apps/admin`; shared package at `packages/shared`; database at root `supabase/`.
5. Keep public web, admin, API and worker boundaries clear.
6. Do not put secrets or Supabase secret keys in browser bundles, source files, docs or logs.
7. Only one active Super Admin. Public signup is disabled.
8. Every admin login must pass password verification and email OTP before the API creates an app session. Never accept password-only access.
9. Email OTP is always ON. Optional authenticator/passkey MFA is a separate setting.
10. Job-seeking availability defaults OFF. OFF means the badge does not render.
11. Resend Portfolio Mail and Gmail are separate integrations. Do not pretend one is the other.
12. Do not invent personal history, employment, projects, outcomes, certificate IDs, dates, testimonials, social URLs or analytics.
13. Experience starts empty unless verified data is present.
14. Supabase schema/policy changes must be versioned migrations. Do not make hidden Dashboard-only schema changes.
15. RLS must be enabled and tested. Explain service-role bypass and enforce authorization in the API.
16. Public and private R2 objects must be separated. Presigned URLs are bearer credentials; keep them narrow and short-lived.
17. Validate uploads on the server; client compression is not a security check.
18. Every important async side effect must be idempotent, retryable, observable and auditable.
19. Do not ship mock-only screens, fake metrics or decorative buttons as completed features.
20. Do not claim production readiness until the complete release checklist and restore rehearsal pass.

## Execution protocol

- Work phase-by-phase in `11-IMPLEMENTATION-ROADMAP.md`.
- At the end of each phase, report files changed, commands run, test results, visual comparison results, failures, unresolved risks and exit-gate status.
- If a required credential/provider is not configured, build the secure integration boundary and mark it disabled/unverified; do not fake successful connectivity.
- When changing architecture or deviating from this blueprint, create an Architecture Decision Record under `docs/decisions/` with context, alternatives, decision and consequences.
- Keep code typed, accessible, tested and documented. Use small modules, not giant files.
