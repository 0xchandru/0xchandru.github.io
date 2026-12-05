# Database, Supabase and SQL Management Specification

## 1. Database operating principles

- Supabase PostgreSQL is the system of record for CMS, contacts, asset metadata, admin session state, audit events and analytics aggregates.
- All schema changes are versioned SQL migrations under `supabase/migrations/`.
- The Supabase Dashboard is not the source of truth. A manual production edit must be captured immediately in a reviewed migration.
- Use UUID primary keys, UTC `timestamptz`, explicit constraints, foreign keys and indexes based on real query patterns.
- Add `created_at`, `updated_at` as appropriate; do not blindly add timestamps to immutable event tables.
- Use transactions/RPC functions for related writes and state transitions that must be atomic.
- Use generated Supabase TypeScript types after migrations; do not manually duplicate DB row types.
- Do not store binary files or secrets in Postgres.

## 2. Required Supabase folder tree

```text
supabase/
├── config.toml
├── migrations/
│   ├── 202612050001_core_extensions_and_helpers.sql
│   ├── 202612050002_profile_settings_and_social_links.sql
│   ├── 202612050003_projects_and_revisions.sql
│   ├── 202612050004_experience_certifications_and_education.sql
│   ├── 202612050005_media_assets_and_upload_intents.sql
│   ├── 202612050006_contacts_and_email_records.sql
│   ├── 202612050007_admin_identity_sessions_and_otp.sql
│   ├── 202612050008_webhooks_outbox_and_integrations.sql
│   ├── 202612050009_analytics_and_retention.sql
│   └── 202612050010_rls_grants_and_security.sql
├── seeds/
│   ├── 001_initial_site_settings.sql
│   ├── 002_default_social_provider_slots.sql
│   └── 003_verified_profile_content.sql
├── queries/
│   ├── public/
│   ├── admin/
│   ├── analytics/
│   └── maintenance/
├── functions/_shared/                   # Only justified Supabase Edge Functions
├── policies/                            # RLS policy rationale/checklists; source SQL remains migrations
├── tests/
│   ├── rls/
│   ├── migrations/
│   └── functions/
└── types/                               # Generated types; never hand-edit
```

The timestamp examples are an ordering pattern, not a request to rewrite applied migration history. For a new empty environment, the agent may use actual generated timestamps. Keep filenames unique and ordered.

## 3. Recommended data model

### Profile and settings

- `profile`: canonical name, handle, role, location, email, tagline, hero/about copy, optional image reference and update metadata. Seed only owner-provided facts.
- `education`: institution, degree, university, start/end years, CGPA, sort order and visibility. Initial B.Sc. record is verified in the source blueprint.
- `skill_groups` and `skills`: optional CMS-managed taxonomy if the owner wants skill editing. Start from supplied group/skill copy; do not add invented proficiency percentages.
- `site_settings`: typed/validated JSON or normalized settings for availability, resume, acknowledgements, announcements, SEO defaults, analytics consent and feature flags. Never place credentials here.
- `social_links`: provider key, label, URL, enabled, placement, sort order, icon identifier, timestamps. Seed known GitHub and TryHackMe URLs as enabled; create other supported provider slots disabled with empty URLs.

### Portfolio content

- `projects`: title, slug, subtitle, category, truthful project status (`completed`, `ongoing`, `lab`), editorial state (`draft`, `review`, `published`, `archived`), summary, case study Markdown, GitHub/live links, SEO fields, featured flag, sort order, version and timestamps.
- `project_technologies` or typed arrays for stack labels; choose one canonical representation and index/filter accordingly.
- `project_media`: join table linking a project to media assets with role, caption, alt text and sort order. Do not make a JSON array the only relationship model.
- `content_revisions`: immutable snapshots or structured revision records for preview/rollback, with actor, version and timestamp.
- `experiences`: starts empty unless verified employer/role/date facts exist; date ranges, description, location (optional), sort order, editorial state and visibility.
- `certifications`: provider, exact title, classification (`certification`, `course`, `learning_path`), issue date (nullable), credential URL/ID (nullable), media reference, sort order and editorial state. SOC Level 1 must be labelled as a TryHackMe learning path, not an accredited certification.

### Media and resume

- `media_assets`: bucket, object key, visibility, original filename, sanitized display filename, detected MIME, byte size, original size, checksum, dimensions, duration, poster asset, alt text, compression preset, upload status, uploader and timestamps.
- `media_upload_intents`: one-time upload intent, expected size/MIME/key, expiry, completion status and creator session. Do not accept a client-chosen object key.
- Resume is a media asset referenced by a validated site setting or dedicated `resume_versions` table with active version.

### Communications

- `contact_enquiries`: name, email, subject, company (optional), message, status, source page, referrer host, created/read/replied timestamps, notes and minimal abuse metadata.
- `email_accounts`: provider/account metadata only; no plaintext secrets.
- `email_threads` and `email_messages`: provider namespace (`resend` or `gmail`), provider message/thread ID, direction, sender/recipient metadata, subject, safe body representation, status, timestamps and related enquiry. Store only what the user needs; apply retention.
- `email_attachments`: provider ID/object key, filename, MIME, size, visibility and scan state. Private attachments must not live on the public media CDN.
- `webhook_events`: provider, provider event ID, event type, received/processed timestamps, status and failure summary; unique provider/event ID for idempotency.

### Admin and security

- `admin_allowlist`: immutable auth user UUID, verified email, active flag and provisioned timestamp. Enforce one active super-admin.
- `admin_login_challenges`: admin ID, purpose, keyed OTP hash, expiry, attempts, resend counters, consumed timestamp and request reference.
- `admin_sessions`: hash of opaque session token, admin ID, created/last-seen/idle-expiry/absolute-expiry/revoked timestamps, user-agent summary and minimized IP fingerprint.
- `admin_audit_logs`: append-only actor/action/target/result/request ID/safe metadata.
- `integration_connections`: provider, status, account email, granted scopes, last sync and non-secret metadata.
- Encrypted OAuth refresh tokens, if Gmail is implemented, must use an application encryption key managed in a secret manager/KMS. Store ciphertext and key version only; never store plaintext tokens in generic settings JSON.

### Reliability and analytics

- `outbox_events`: event type, aggregate ID, payload with no secrets, status, available time, attempt count, last error and processed time. Insert in the same transaction as the state change that requires a side effect.
- `analytics_events`: event type, path, project ID/slug, referrer host, device category, consent/opt-out state, timestamp and minimal metadata. No fingerprinting and no raw IP.
- `analytics_daily_rollups`: aggregate counts used by dashboard charts; calculate using scheduled worker tasks.
- `rate_limit_events` only if a durable database-backed limiter is used; otherwise use an external shared store.

## 4. Initial values and data integrity

- `availability.enabled = false` by default. When OFF, do not render any public negative status.
- `email_ack.enabled = true` by default, but the feature must be controlled by a validated setting.
- GitHub and TryHackMe links use the supplied URLs. LinkedIn, Instagram, WhatsApp, Telegram, X, YouTube and Discord slots start disabled with no invented URL.
- Experience begins empty unless the real repository/source material verifies employment or internship records.
- Seed the four supplied certificates/learning records. Do not invent credential numbers, issue dates or verification URLs.
- Create project drafts for SecOps Console, ThreatLens and SOC Home Lab only after checking supplied descriptions; publish only after owner review. SOC Home Lab is an infrastructure lab, not a commercial product.
- Never seed fake dashboard traffic, fake enquiries, fake sessions or fake activity.

## 5. RLS, grants and service-role truth

- Enable RLS on every table in an exposed schema.
- Default to deny. Anonymous reads, if any, must be limited to intentionally public fields/records and `published` content.
- No anonymous writes. No browser-side direct writes.
- Private/session/OTP/audit/integration/contact tables have no `anon` or ordinary `authenticated` access.
- Supabase secret-key access (the successor to legacy service-role access) bypasses RLS. The Express API must enforce the super-admin session, allowlist, input schema, data ownership and audit trail before using its server-only service-role client.
- Where practical, public read paths may use an anon key with restrictive RLS so database-level publish filtering is enforced too.
- Do not expose `app_private` or secret-bearing schemas through the Data API.
- Test both allowed and denied cases. A policy that passes only a successful admin test is not sufficient.

## 6. Migration order and safety

1. Extensions, schemas, reusable functions and timestamp helpers.
2. Profile, education, skill taxonomy, site settings and social links.
3. Projects, media relations and content revisions.
4. Experience and certifications.
5. Media assets and upload intents.
6. Contacts, email threads/messages and attachments metadata.
7. Admin allowlist, OTP challenges, sessions and audit logs.
8. Webhook event ledger, outbox and integration metadata.
9. Analytics events/rollups, indexes and retention.
10. RLS policies, grants and verification tests (or place grants alongside each table if that is the repository standard; keep one clear source of truth).

For populated databases use expand → backfill → validate → contract. Never edit an applied migration. Do not run destructive reset commands against production. Do not drop a table/column until dependencies and recovery are reviewed.

## 7. Purpose of SQL folders

- `migrations/`: authoritative schema and policy changes.
- `seeds/`: repeatable non-secret initial data. Seeds must not overwrite owner edits.
- `queries/`: reviewed reporting/maintenance SQL, not a second copy of application query logic.
- `functions/`: only justified Supabase Edge Functions. Main API, auth gate, R2 signing and Resend logic remain in `apps/api`.
- `policies/`: policy matrix, rationale and review notes; executable policy definitions remain in migrations.
- `tests/`: automated migration, constraints and RLS allow/deny cases.
- `types/`: generated Supabase type output; regenerate after migration changes.

## 8. Required database tests

- Fresh local database builds from zero.
- Seed is repeatable and does not reset admin-edited values.
- Unique project slug and social sort invariants work.
- Published/public visibility is enforced.
- Draft, archived and private data cannot be read anonymously.
- Contact, session, OTP, audit, webhook and integration records cannot be read/write by public roles.
- OTP is single-use and attempt limits are atomic.
- Session revoke takes effect immediately.
- Content revision and publish event are committed atomically.
- Outbox retries do not duplicate external side effects.
- Foreign key constraints prevent deleting media still referenced by live content.
- Migration path is tested against a production-like copy before rollout.
