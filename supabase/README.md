# Supabase Database Directory (`0xchandru` Portfolio)

Authoritative database schema, policies, seeds, reviewed operational queries, tests, and generated TypeScript types live here.

- `migrations/`: Ordered versioned SQL migrations (authored in Phase 2).
- `seeds/`: Repeatable, idempotent seed scripts (do not overwrite owner edits).
- `queries/`: Reviewed operational SQL for `public/`, `admin/`, `analytics/`, and `maintenance/`.
- `functions/_shared/`: Reserved strictly for justified Supabase Edge Functions.
- `policies/`: Policy rationale and access matrices (executable policies remain in `migrations/`).
- `tests/`: Automated `migrations/`, `rls/`, and `functions/` verification suites.
- `types/`: Generated Supabase TypeScript types (never hand-edited).
