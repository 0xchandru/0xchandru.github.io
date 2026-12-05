# Migration plan

The coding agent must author the real migration SQL after reviewing `source-blueprints/08-DATABASE-AND-API-CONTRACT.sql` and the final data model in `04-DATABASE-AND-SUPABASE.md`.

Required ordered groups:

1. extensions/schemas/helpers;
2. profile/education/skills/settings/social;
3. projects/revisions/media joins;
4. experience/certificates;
5. media assets/upload intents/resume versions;
6. contacts/email threads/messages/attachments;
7. admin allowlist/login challenges/sessions/audit;
8. webhooks/outbox/integration metadata;
9. analytics/rollups/retention;
10. grants/RLS and final verification tests.

Do not apply this document as SQL. It is an implementation plan. Do not modify a migration after it has been applied to any shared environment; add a new migration instead.
