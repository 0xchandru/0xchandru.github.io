# Implementation Roadmap and Exit Gates

Do the work sequentially. Each phase produces code, tests, documentation and a clear exit decision. Do not start the next phase merely because a page looks finished.

## Phase 0 — Legacy audit and preservation

- Confirm current repository root, Git status, branch and uncommitted changes.
- Inventory the complete old website source and all assets/dependencies.
- Run the original site locally and record exact startup commands.
- Capture original screenshots at desktop/tablet/mobile and interaction states.
- Map every section, animation, scene, interaction, route, asset and breakpoint.
- Record licensing/source of third-party models/fonts/assets where known.
- Identify broken links and pre-existing bugs separately; do not silently fix them during a visual migration.
- Create a safe branch/backup. Do not move/delete original source.

**Exit gate:** baseline website still runs, inventory and migration map are reviewed, screenshots are reproducible.

## Phase 1 — Monorepo and tooling

- Create root workspace with pnpm/Turborepo.
- Create `apps/web`, `apps/api`, `apps/admin`, `packages/shared`, `packages/config`, `supabase` and `docs`.
- Add strict TypeScript configs, lint, formatting, test runner, Playwright and CI skeleton.
- Add `.env.example` and secret scanning.
- Keep legacy website runnable.

**Exit gate:** clean install, dev commands, typecheck, lint and placeholder builds pass.

## Phase 2 — Supabase foundation

- Convert source SQL into reviewed ordered migrations; do not copy the old SQL blindly.
- Implement schemas, tables, constraints, indexes, triggers, seeds and RLS.
- Add generated TypeScript types and database tests.
- Provision a single admin allowlist entry out of band; public signup remains disabled.
- Validate availability OFF and acknowledgement ON defaults.

**Exit gate:** fresh local reset builds database; RLS allow/deny tests pass; seed is repeatable.

## Phase 3 — API, session auth and reliability

- Implement Express app structure, config validation, OpenAPI, logging, errors, health, CORS, CSRF and rate limits.
- Implement password + email OTP gate, challenge persistence, session cookie and revocation.
- Implement allowlist enforcement, audit logging and sensitive-action reauthentication.
- Implement repositories/services and versioned public/admin contracts.
- Implement transactional outbox and worker skeleton.

**Exit gate:** anonymous, wrong-admin, password-only, invalid/expired/reused OTP and revoked-session tests all deny access. Successful admin flow works end-to-end.

## Phase 4 — Public web visual migration

- Migrate section-by-section, preserving CSS, classes, data attributes, scenes and motion.
- Create client-only animation/WebGL boundaries and cleanup logic.
- Match all baseline screenshots and interaction states.
- Add accessible reduced-motion mode and keyboard semantics without removing the standard design.

**Exit gate:** visual regression accepted at every baseline viewport and required state; no hydration/console/resource leak issues.

## Phase 5 — Admin foundation and CMS

- Implement admin shell, router, themes, query client, forms, command palette and error states.
- Build projects, experience, certifications, education/profile, skills, social links, availability, resume and publish preview.
- Connect every action to protected API contracts and real database.
- Implement revision history and optimistic concurrency.

**Exit gate:** all CMS CRUD, draft/publish, ordering, preview, audit and public render flows pass.

## Phase 6 — R2 media pipeline

- Implement upload intents, short-lived presigned uploads, server-side HEAD verification, metadata persistence, public/private separation and media picker.
- Add image optimization, video compression/multipart and PDF handling as specified.
- Add safe replace/trash, reference checks, quota and cleanup jobs.

**Exit gate:** tests cover malformed uploads, MIME spoof, oversized file, expired presign, interrupted multipart, checksum mismatch, media reference protection and private asset access.

## Phase 7 — Contact and Resend communications

- Implement public contact form, persistence, Turnstile/rate-limits and outbox emails.
- Implement Resend sending and raw-body signature-verified inbound webhook.
- Build enquiries and Portfolio Mail modules.

**Exit gate:** contact record survives email outage; duplicate/replayed webhooks do not duplicate messages; reply and attachment access work.

## Phase 8 — Analytics and system operations

- Add privacy-limited events, aggregates, dashboard and operational health.
- Implement activity/audit views, session management, backup/export status, integration health and notifications.
- Add retention/cleanup and reconciliation jobs.

**Exit gate:** metrics reflect real events, privacy choices work, admin actions have audit evidence.

## Phase 9 — Gmail integration (optional)

- First document requested features and exact Gmail scopes.
- Create Google Cloud project/OAuth consent, complete verification/security requirements if applicable.
- Implement encrypted token storage, connection/disconnect, message/thread sync, attachments, send/modify actions actually covered by scopes, Pub/Sub push and reconciliation.

**Exit gate:** no feature appears enabled unless OAuth is fully configured; token revocation and data deletion are tested.

## Phase 10 — Production launch

- Deploy staging and validate DNS, TLS, cache, headers, CORS, email and R2.
- Run E2E, visual, security and performance tests.
- Rehearse backup/restore and recovery procedures.
- Apply production migrations through approved release procedure.
- Deploy API/worker, web and admin; run smoke checks and observe.

**Exit gate:** `12-ACCEPTANCE-AND-RELEASE-CHECKLIST.md` is completed; unresolved critical/high issues block launch.

## Working discipline for the coding agent

- At each phase, state files changed, commands run, test results, known failures, security implications and next gate.
- Do not fabricate passing results. If the environment lacks a secret/provider, mark the integration as unverified and provide exact setup steps.
- Do not produce mock-only pages as completed functionality.
- Do not change the architecture without recording an ADR explaining the problem, options, decision and trade-offs.
