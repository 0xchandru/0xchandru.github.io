# 0xchandru Portfolio — Production Blueprint V2

**Purpose:** a detailed, production-minded implementation specification for migrating the existing traditional HTML/CSS/JavaScript portfolio into a three-app TypeScript monorepo while preserving its existing public UI and behaviour.

This is a blueprint and implementation starter, **not a finished or audited production application**. A coding agent must inspect the real legacy source, implement the applications, configure real provider accounts, run the migrations and tests, and pass the release gates before deployment.

## Start here

1. Keep the original portfolio project open at its current repository root.
2. Extract `portfolio-production-blueprint-v2/` into that root. Do not move the legacy website into this folder.
3. Read `00-START-HERE.md`.
4. Copy `prompts/START-IMPLEMENTATION-PROMPT.md` into Antigravity.
5. Add `AGENTS.md` to the actual repository root (or merge its rules into an existing agent instruction file).
6. Require the agent to complete Phase 0 audit and visual baseline before destructive edits.

## Final repository destinations

```text
/apps/web       Next.js public portfolio
/apps/api       Express API + worker
/apps/admin     React/Vite admin SPA
/packages/shared
/packages/config
/supabase       migrations, seeds, queries, functions, policies, tests, types
/docs           architecture, runbooks, API contracts, decisions
```

The three apps must be created directly under the actual repository root, not under this blueprint folder.

## What's included

- An implementation prompt and architecture decision record.
- Detailed web, API, admin, database, security, media, email, SEO, deployment, observability and operations specifications.
- A phased migration roadmap and testable acceptance criteria.
- Environment-variable templates with placeholders only.
- A Supabase workspace scaffold and migration plan.
- Unmodified copies of all supplied profile, design, architecture, SQL, deployment and AI-discovery reference files.

## Important boundaries

- The legacy website's actual HTML, CSS, JS, images, models, fonts, videos and configuration were not part of the uploaded reference bundle. They must be inspected in the existing project workspace.
- Never promise pixel-perfect parity until screenshot and interaction comparisons pass.
- Do not invent experience, project status, awards, metrics, dates, client work or social URLs.
- Do not put Supabase secret keys, R2 keys, Resend keys, Google refresh tokens, OTP secrets or encryption keys in browser bundles or Git.
- A single-admin portfolio does not need microservices. Start with a modular monolith and a separate worker process in the same API package.
- Gmail integration is a separately gated phase. Resend is not a Gmail replacement.

## Document map

| File | Purpose |
|---|---|
| `00-START-HERE.md` | How to use this package |
| `01-ARCHITECTURE-AND-STACK.md` | Final stack and technology boundaries |
| `02-REPOSITORY-STRUCTURE.md` | Required monorepo layout |
| `03-SECURITY-AND-AUTH.md` | Single super-admin, OTP, sessions and threat controls |
| `04-DATABASE-AND-SUPABASE.md` | Data model, migrations, RLS and SQL organisation |
| `05-MEDIA-PIPELINE-AND-R2.md` | Compression, upload, verification and storage lifecycle |
| `06-ADMIN-PORTAL-SPEC.md` | Admin information architecture and behaviours |
| `07-EMAIL-AND-GMAIL-INTEGRATIONS.md` | Resend and optional Gmail architecture |
| `08-WEB-EXPERIENCE-SEO-A11Y-PERFORMANCE.md` | Exact UI migration, SEO, accessibility and performance |
| `09-API-CONTRACTS-AND-RELIABILITY.md` | API standards, jobs, webhooks and publishing |
| `10-DEPLOYMENT-OBSERVABILITY-AND-RECOVERY.md` | Environments, hosting, CI/CD, monitoring and backups |
| `11-IMPLEMENTATION-ROADMAP.md` | Phased work and exit gates |
| `12-ACCEPTANCE-AND-RELEASE-CHECKLIST.md` | Definition of done |
| `13-OPERATIONS-RUNBOOK.md` | Maintenance and incident procedures |
| `14-THREAT-MODEL.md` | Threats and mitigations |
| `AGENTS.md` | Persistent coding-agent guardrails |
| `prompts/START-IMPLEMENTATION-PROMPT.md` | Copy-ready task prompt |
| `env-examples/` | Safe variable templates |
| `supabase-starter/` | Supabase folder scaffold and migration order |
| `source-blueprints/` | Original user-supplied references |
| `references/` | Current official technical references checked on 2026-12-05 |

## Production readiness statement

The V2 package is designed to guide a production-quality build. It does **not** mean the resulting code is production-ready automatically. Production readiness is earned only after implementation, provider configuration, security review, restore rehearsal, monitoring setup and all release gates have passed.
