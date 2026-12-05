# ADR-0002: API Persistence and Identity Verification Boundary

- **Status:** Accepted
- **Date:** 2026-12-05

## Context

`04-DATABASE-AND-SUPABASE.md` requires keeping `app_private` (containing encrypted OAuth tokens and atomic `SECURITY DEFINER` RPCs for OTP consumption, outbox claiming, rate limiting, and atomic publishing) out of the exposed Supabase Data API (PostgREST). Meanwhile, `03-SECURITY-AND-AUTH.md` requires verifying admin passwords via Supabase Auth without issuing browser-usable Supabase sessions or trusting password-only JWTs.

## Decision

1. **`SupabaseIdentityProvider` (`apps/api/src/integrations/identityProvider.ts`):** Uses `@supabase/supabase-js` with `SUPABASE_PUBLISHABLE_KEY` and `{ persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }` strictly server-side to verify password + email confirmation, immediately discarding the transient provider session.
2. **`PostgresStore` (`apps/api/src/repositories/postgresStore.ts`):** Connects from `apps/api` to PostgreSQL via `DATABASE_URL` (`pg.Pool`) using parameterized queries and `app_private` RPCs, keeping `app_private` unexposed on PostgREST while supporting identical local PostgreSQL and Supabase PostgreSQL testing.

## Consequences

- Security and integration tests run directly against real PostgreSQL migrations, constraints, triggers, and `app_private` RPCs.
- API authorization (opaque session cookie, OTP gate, single-admin allowlist, CSRF/Origin checks) remains the mandatory control boundary.
