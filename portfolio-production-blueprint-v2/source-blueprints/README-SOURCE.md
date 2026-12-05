# Supabase Database Management (`0xchandru` Portfolio)

## Directory Layout

```text
supabase/
├── config.toml                                         # Supabase CLI project configuration
├── migrations/
│   ├── 20260101000001_extensions_and_media.sql         # pgcrypto, set_updated_at(), media_assets
│   ├── 20260101000002_projects_experience_certificates.sql  # projects, experiences, certificates + triggers
│   ├── 20260101000003_communications_and_settings.sql  # contact_enquiries, admin_emails, site_settings
│   └── 20260101000004_analytics_audit_and_rls.sql      # analytics_events, admin_audit_logs, RLS policies
├── seeds/
│   └── 001_site_settings.sql                           # Default runtime settings (job badge OFF, socials, ack)
├── policies/
│   └── audit_rls.sql                                   # Quick RLS verification query for SQL Editor
└── functions/                                          # Reserved for optional Edge Functions
```

## Applying Migrations via Supabase CLI

```bash
# 1. Link to your remote Supabase project
npx supabase link --project-ref <your-project-ref>

# 2. Push all ordered migrations
npx supabase db push

# 3. Apply default site_settings seed (if needed on remote)
# Run supabase/seeds/001_site_settings.sql in the Supabase Dashboard SQL Editor
```

## Applying Manually via Supabase Dashboard SQL Editor

Run the files in order:
1. `supabase/migrations/20260101000001_extensions_and_media.sql`
2. `supabase/migrations/20260101000002_projects_experience_certificates.sql`
3. `supabase/migrations/20260101000003_communications_and_settings.sql`
4. `supabase/migrations/20260101000004_analytics_audit_and_rls.sql`
5. `supabase/seeds/001_site_settings.sql`
6. *(Optional)* `supabase/policies/audit_rls.sql` to verify RLS is enabled on all 9 tables.

> Note: `projects`, `experiences`, and `certificates` start empty by design and are managed from `apps/portfolio-admin`.
