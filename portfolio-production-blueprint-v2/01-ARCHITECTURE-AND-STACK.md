# Architecture and Technology Stack — Production Decision Record

**Decision date:** 2026-12-05. Re-check official release pages at implementation time; patch releases and security advisories can change at any time.

## 1. Final architecture

Use a **TypeScript monorepo with three independently deployable applications**, shared contracts and one Supabase PostgreSQL project per environment.

| Component | Choice | Responsibility |
|---|---|---|
| Monorepo | pnpm workspaces + Turborepo | Dependency isolation, shared packages, task graph and caching |
| Public website | Next.js App Router + TypeScript | SEO-capable public portfolio, project pages, static/dynamic composition |
| Web visual layer | Existing HTML/CSS/JS + existing Three.js/GSAP/other libraries | Faithful migration, not redesign |
| API | Node.js 26 LTS + Express 5 + TypeScript | Auth gate, content API, R2 signing, Resend/Gmail integrations, analytics and webhooks |
| Admin | React + Vite + TypeScript | Private operations console |
| Admin routing | React Router | SPA routes and guarded layouts |
| Admin data | TanStack Query | Server-state caching, invalidation and retries |
| Admin forms | React Hook Form + Zod | Typed accessible forms and validation |
| Admin tables | TanStack Table | Sorting, filtering, pagination and row selection |
| Admin styling/UI | Tailwind CSS stable + semantic CSS variables + accessible Radix/shadcn-style primitives | Fast consistent admin-only UI; public legacy CSS is not rewritten |
| Admin drag/drop | dnd-kit (or a maintained accessible equivalent) | Reorder social links/content with keyboard alternatives |
| Admin charts/icons | Recharts + Lucide (or lightweight equivalent) | Admin visualisation only; avoid adding these to the public bundle |
| Shared contracts | TypeScript + Zod | Request/response types, enums, schemas and URL/date helpers |
| Database | Supabase PostgreSQL | CMS, contacts, sessions, audit, analytics and integration metadata |
| Identity | Supabase Auth as credential/identity provider + API-issued application session | Password verification and identity; application access only after email OTP gate |
| Email | Resend | OTP delivery, contact notifications, acknowledgements and inbound portfolio mail |
| Gmail | Gmail API + OAuth 2.0 (optional later integration) | Existing Gmail mailbox, separately authorised |
| Storage | Cloudflare R2 | Public portfolio assets and private admin-only objects |
| Caching | Next.js cache tags + CDN; Redis only when justified | Public cache/revalidation and optional distributed controls |
| Background work | Outbox table + worker process in `apps/api` | Reliable email, webhook processing, retries and cleanup |
| Hosting | Vercel (web/admin); persistent Node host for API/worker | Independent deploys and suitable long-running worker support |
| CI/CD | GitHub Actions | Quality gates, checks, preview and release automation |

### Version policy

- At the date checked, npm lists Next.js **16.5.0** as the stable `latest` tag; do not use `canary`, `preview`, `beta` or RC in production.
- Node.js **26 is listed as LTS**. Use the latest security patch of Node 26 LTS if the selected host and dependency ecosystem support it; otherwise use the latest supported LTS release available on that host.
- Use Express 5 stable, the React version supported by the selected Next.js release, stable Vite, stable TypeScript, stable pnpm and stable Turborepo.
- Use exact package-manager lockfile resolution. Do not pin old versions just because they appear in a source document. Renovate/Dependabot should propose updates; CI validates them before merge.
- Avoid Canary or experimental framework features for core rendering, authentication, uploads and database writes.

Official release evidence is listed in `references/OFFICIAL-REFERENCES.md`.

## 2. Why not change the stack again?

The proposed stack is appropriate for this scope. Replacing Express with NestJS, splitting the API into microservices, or using a separate database would add complexity without a demonstrated need. A well-structured modular monolith is easier to build, secure, deploy and debug for a single-owner portfolio.

Do not add Kafka, Kubernetes, service mesh, Elasticsearch, a second SQL database or multiple cache layers. Revisit only when measured requirements justify them.

## 3. App boundaries

### `apps/web`

- Public pages only.
- Next.js App Router, Server Components by default.
- Client components only for animation, WebGL, interaction, browser APIs and client form state.
- Reads published content from the versioned API.
- No Supabase service-role or provider credentials.
- No admin login/session code.

### `apps/api`

- The only trusted integration boundary for privileged data and secrets.
- Express 5 modular monolith, versioned `/v1` API.
- Controllers are thin; validation, use-cases/services and repositories are separate.
- Owns auth challenge/session lifecycle, admin authorization, R2 signing and verification, Resend/Gmail server integration, analytics ingestion, webhook handling and publishing.
- Runs as an API process and a separate worker command from the same codebase.

### `apps/admin`

- Private React/Vite SPA, independent deploy.
- Calls the API using `fetch(..., { credentials: 'include' })`.
- No database service role, R2 access keys, Resend API key or Google refresh token in Vite variables.
- A hidden menu item or client-side route guard is not authorization. API authorization is mandatory.

### `packages/shared`

- Runtime-safe types, Zod schemas, status enums, API contracts and pure helpers.
- No secrets, server-only imports, provider SDKs or browser-only packages.
- Avoid sharing UI components across public site and admin where it risks changing the legacy public design.

## 4. Data strategy: static-first, dynamic where editing matters

Static/bootstrap content should render immediately and should not wait for the API:

- canonical identity, tagline, hero copy, about copy, core skill taxonomy and education facts;
- public visual layout and animation configuration;
- a validated last-known-good public content snapshot for projects/experience/certifications when available.

Admin-managed data:

- projects and case studies;
- experience (starts empty unless verified records exist);
- certifications/learning paths (seed only supplied, verified entries);
- resume asset;
- social links;
- job-seeking/open-to-opportunities badge;
- approved profile/skills/settings fields if owner elects to make them editable;
- announcements and SEO metadata.

Use Next.js server-side fetching and cache tags/ISR. API failure must degrade to a last-known-good snapshot, not an empty or broken page. Never cache unpublished drafts in public cache paths.

## 5. Domain topology

| Hostname | Purpose |
|---|---|
| `https://chandraprakash.me` | Canonical public portfolio |
| `https://www.chandraprakash.me` | 301 redirect to canonical apex |
| `https://admin.chandraprakash.me` | Admin SPA |
| `https://api.chandraprakash.me` | API and webhooks |
| `https://media.chandraprakash.me` | Public R2 media only; never private documents |

Use the host's current DNS instructions. Do not guess A/CNAME targets. Keep DNS proxying and TLS settings compatible with the chosen hosting provider. Enforce a single canonical web origin.

## 6. Core architecture rules

- Do not make the web app query Supabase directly. Public web reads go through public API contracts; API chooses a public read-only query path.
- Use a privileged server client only inside the API, after authenticating the application session and checking the single-admin allowlist.
- RLS remains enabled. Explain that the Supabase secret key (legacy service-role equivalent) bypasses RLS; do not claim RLS protects requests made with that key.
- Do not put provider tokens or secrets in `site_settings` JSON.
- Keep all API routes under `/v1`; document them with OpenAPI generated from schemas.
- Use cursor pagination for growing lists and stable sort keys.
- Use optimistic concurrency/version columns for admin editing to prevent accidental overwrites.
- All important side effects (email, publish, cleanup) must be retryable and idempotent.
- Start without Redis unless deployment scale or shared rate-limiting requires it. Never rely on process-local memory for production throttling across multiple instances.

## 7. Non-goals for first release

- Multi-tenant CMS or multi-admin RBAC.
- Microservices.
- Full Gmail clone before core portfolio is stable.
- Public user accounts.
- Unverified social publishing automation.
- Artificial visitor counts, fake analytics or fabricated reviews.
