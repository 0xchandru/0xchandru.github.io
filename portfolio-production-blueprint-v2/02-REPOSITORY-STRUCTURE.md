# Required Monorepo Structure

Create these directories at the current repository root. Preserve the original website during Phase 0 and move/archive legacy code only after visual parity is accepted.

```text
.
├── apps/
│   ├── web/                              # Next.js public portfolio
│   │   ├── public/
│   │   │   ├── images/
│   │   │   ├── models/
│   │   │   ├── textures/
│   │   │   ├── fonts/                    # only if not using next/font local files
│   │   │   ├── llms.txt
│   │   │   └── llms-full.txt
│   │   └── src/
│   │       ├── app/                      # route segments, layouts, metadata, handlers
│   │       ├── components/
│   │       │   ├── legacy/               # faithful migrated visual components
│   │       │   ├── motion/               # GSAP/scroll wrappers
│   │       │   └── shared/
│   │       ├── features/                 # projects, contact, public profile
│   │       ├── lib/                      # server data clients, SEO, cache tags
│   │       └── styles/                   # original CSS, tokens, component styles
│   ├── api/                              # Express modular monolith + worker
│   │   └── src/
│   │       ├── server.ts
│   │       ├── worker.ts
│   │       ├── app.ts
│   │       ├── config/
│   │       ├── middleware/
│   │       ├── modules/
│   │       │   ├── auth/
│   │       │   ├── profile/
│   │       │   ├── projects/
│   │       │   ├── experience/
│   │       │   ├── certificates/
│   │       │   ├── social-links/
│   │       │   ├── settings/
│   │       │   ├── media/
│   │       │   ├── contacts/
│   │       │   ├── email-resend/
│   │       │   ├── email-gmail/          # feature-flagged until OAuth approved
│   │       │   ├── analytics/
│   │       │   ├── webhooks/
│   │       │   ├── publishing/
│   │       │   └── system/
│   │       ├── integrations/             # Supabase, R2, Resend, Google, Turnstile
│   │       ├── jobs/                     # outbox worker, retention, cleanup, retries
│   │       ├── observability/             # logging, metrics, tracing, redaction
│   │       └── tests/
│   └── admin/                            # React + Vite SPA
│       └── src/
│           ├── app/                      # router, providers, protected layouts
│           ├── components/               # design system and shared controls
│           ├── features/
│           │   ├── auth/
│           │   ├── dashboard/
│           │   ├── analytics/
│           │   ├── projects/
│           │   ├── experience/
│           │   ├── certificates/
│           │   ├── profile/
│           │   ├── social-links/
│           │   ├── site-controls/
│           │   ├── resume/
│           │   ├── media-library/
│           │   ├── contacts/
│           │   ├── resend-inbox/
│           │   ├── gmail/               # feature-flagged optional connector
│           │   ├── security/
│           │   ├── activity/
│           │   ├── integrations/
│           │   └── settings/
│           ├── lib/                      # API client, query keys, formatters
│           ├── hooks/
│           └── styles/
├── packages/
│   ├── shared/
│   │   └── src/{contracts,schemas,types,constants,utils}/
│   └── config/                           # shared eslint/tsconfig/prettier configs
├── supabase/
│   ├── config.toml
│   ├── migrations/
│   ├── seeds/
│   ├── queries/{public,admin,analytics,maintenance}/
│   ├── functions/_shared/
│   ├── policies/                         # policy rationale and review material
│   ├── tests/{rls,migrations,functions}/
│   └── types/
├── docs/
│   ├── architecture/
│   ├── api/
│   ├── security/
│   ├── runbooks/
│   └── decisions/                         # ADRs
├── scripts/
├── legacy/                               # optional archive after parity sign-off
├── portfolio-production-blueprint-v2/   # reference docs only; never app source
├── .github/workflows/
├── package.json
├── pnpm-workspace.yaml
├── pnpm-lock.yaml
├── turbo.json
├── tsconfig.base.json
├── .env.example
├── .gitignore
├── AGENTS.md
└── README.md
```

## Root scripts

Provide consistent scripts such as:

- `pnpm dev` — starts web, API and admin.
- `pnpm dev:web`, `pnpm dev:api`, `pnpm dev:admin` — starts one app.
- `pnpm build`, `pnpm typecheck`, `pnpm lint`, `pnpm test` — workspace-wide checks.
- `pnpm test:e2e` — Playwright suite.
- `pnpm db:start`, `pnpm db:reset`, `pnpm db:types`, `pnpm db:push` — Supabase CLI wrappers.
- `pnpm check` — frozen install consistency, formatting, lint, typecheck, unit/integration tests and build.

Do not add a script that silently modifies production. `db:push` must require explicit target selection and a production confirmation step.

## Dependency boundaries

- App-specific dependencies stay inside that app's `package.json`.
- Shared packages may not import from apps.
- `packages/shared` must be browser-safe; server-only secrets and provider SDKs stay in `apps/api`.
- Prevent circular workspace dependencies.
- Use explicit `server-only` boundaries for secret-bearing Next.js code.
