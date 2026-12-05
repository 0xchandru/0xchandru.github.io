# Architecture Overview

See `portfolio-production-blueprint-v2/01-ARCHITECTURE-AND-STACK.md` and `docs/decisions/ADR-0001-monorepo-architecture.md` for full system boundaries:

- `apps/web` (`https://chandraprakash.me`): Public Next.js App Router portfolio preserving the legacy visual design.
- `apps/api` (`https://api.chandraprakash.me`): Express 5 modular monolith + worker process; sole privileged boundary for Supabase secret key, R2, Resend, Turnstile, and optional Gmail OAuth.
- `apps/admin` (`https://admin.chandraprakash.me`): Private React + Vite SPA calling `apps/api` with `credentials: 'include'`.
- `packages/shared`: Browser-safe Zod contracts, canonical identity constants, and helpers.
- `supabase/`: Authoritative PostgreSQL schema migrations, seeds, RLS policy matrices, and tests.
