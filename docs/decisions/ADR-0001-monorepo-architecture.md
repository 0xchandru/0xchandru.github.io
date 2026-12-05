# ADR-0001: Three-App pnpm + Turborepo Monorepo with Modular Monolith API

- **Status:** Accepted
- **Date:** 2026-12-05

## Context

The `0xchandru` portfolio platform requires a faithful Next.js migration of the existing public portfolio (`chandraprakash.me`), a private single-owner operations console (`admin.chandraprakash.me`), and a privileged backend boundary (`api.chandraprakash.me`) owning authentication, OTP verification, Cloudflare R2 presigning, Resend email/webhooks, analytics, and background jobs.

## Decision

1. Use a **pnpm workspace + Turborepo** monorepo at the repository root:
   - `apps/web`: Next.js App Router + TypeScript (public portfolio).
   - `apps/api`: Node.js LTS + Express 5 + TypeScript modular monolith + outbox worker process.
   - `apps/admin`: React + Vite + TypeScript + Tailwind CSS private admin SPA.
   - `packages/shared`: Browser-safe Zod schemas, canonical constants, and TypeScript types.
   - `packages/config`: Shared ESLint, TypeScript, and formatting configs.
   - `supabase/`: Versioned database migrations, seeds, RLS tests, and generated types.
2. Keep the legacy HTML/CSS/JS site runnable at the repository root during Phases 1–4 until visual parity is accepted.

## Alternatives Considered

- **Microservices / separate repos:** Rejected as unnecessary operational overhead for a single-owner platform.
- **Direct browser-to-Supabase CMS access:** Rejected because mandatory email OTP gating, allowlist authorization, secret-key isolation, and R2/Resend integration belong in `apps/api`.

## Consequences

- Clean build and dependency boundaries (`packages/shared` remains strictly browser-safe).
- Independent deployment targets for `web`, `admin`, and `api`/worker.
- Shared Zod contracts guarantee client/API schema alignment.
