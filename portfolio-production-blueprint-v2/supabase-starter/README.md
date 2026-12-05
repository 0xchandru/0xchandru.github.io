# Supabase workspace starter

Copy this scaffold into the repository root as `supabase/` or merge its structure with an existing Supabase setup.

## Required commands to document in root package scripts

- `supabase start`
- `supabase status`
- `supabase migration new <name>`
- `supabase db reset` (local only)
- `supabase db lint`
- `supabase test db`
- `supabase db push` (explicit environment confirmation required)
- `supabase gen types typescript --local`

Before configuring production, create separate dev/staging/production Supabase projects and link each with explicit environment selection. Never run local reset against production.

## Migration contents

Follow `../04-DATABASE-AND-SUPABASE.md` from the parent blueprint folder when this scaffold remains inside the blueprint. In the actual repository, follow the copied `docs/architecture` database design. The authoritative schema and policy definitions live in ordered migrations. `policies/` is supporting rationale and verification, not a second source of executable policy definitions. Generated type files must not be hand-edited.

Do not add real Supabase URL or keys to this folder. Use `env-examples/api.env.example` as a variable-name reference only.
