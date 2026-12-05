# Blueprint V2 Changelog

## V2 — 2026-12-05

- Retained the original three-app monorepo direction and clarified exact root paths.
- Kept Next.js for public web, React/Vite for admin and Express 5 for API; removed unnecessary pressure to change frameworks.
- Updated runtime guidance to Node.js 26 LTS and Next.js 16.5.0 stable as checked on preparation date, with an implementation-time recheck rule.
- Added Supabase current `sb_publishable_` / `sb_secret_` key migration guidance; legacy `anon` / `service_role` names are scheduled for early-2027 deprecation.
- Clarified that Supabase email OTP is not automatically an MFA AAL2 factor; API must gate application sessions after password verification and Resend OTP.
- Added API-issued opaque sessions, CSRF/Origin controls, single-admin UUID allowlist, rate limits, atomic OTP and audit requirements.
- Added separate public/private R2 buckets, upload intents, server-side file verification, multipart/resumable uploads and private attachment handling.
- Added outbox/worker reliability, idempotent webhooks, operational health, backup/restore and release practices.
- Expanded admin modules, Gmail OAuth restrictions, SEO corrections, accessibility and visual regression gates.
- Preserved the user's original supplied reference files unchanged under `source-blueprints/`.
