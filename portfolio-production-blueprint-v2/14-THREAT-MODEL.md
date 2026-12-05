# Lightweight Threat Model — Portfolio and Admin Platform

Use this as a living threat model. Reassess when adding integrations, changing identity/session design, introducing public uploads or expanding admin capabilities.

## Assets

- Admin account credentials and OTP delivery channel.
- Application session cookies and session database records.
- Supabase secret key (`sb_secret_...`, legacy service-role equivalent) and database contents.
- R2 access keys, public media and private attachments.
- Resend API/webhook secrets and message content.
- Google OAuth client secret and Gmail refresh token/data (if enabled).
- Public portfolio content, resume and profile identity.
- Contact enquiries and visitor analytics.
- CI/CD tokens, deployment secrets and GitHub repository.

## Trust boundaries

1. Public browser → public Next.js site/API endpoints.
2. Admin browser → admin SPA → API session endpoints.
3. API → Supabase/PostgreSQL.
4. API → R2.
5. API/worker → Resend and Gmail/Google.
6. Provider webhook → public API endpoint.
7. GitHub Actions → deployment providers.

## Main threats and mitigations

| Threat | Impact | Required mitigations |
|---|---|---|
| Password compromise | Admin account takeover | Email OTP on every login, rate limits, strong password, alerts, optional TOTP/passkeys, session revocation |
| OTP brute force/replay | Login bypass | Short expiry, keyed hash, max attempts, atomic consume, resend limits, one-time challenges |
| Session theft | Admin/API compromise | HttpOnly Secure host-only cookie, TLS, rotation, CSRF/Origin checks, session revoke, XSS prevention |
| CSRF from malicious site | Unauthorised state changes | SameSite cookie, exact Origin check, CSRF token, no state-changing GET |
| XSS in case-study Markdown/email | Session actions/data theft | Sanitized Markdown/HTML, CSP, output encoding, no raw HTML by default, remote content restrictions |
| Supabase secret-key leakage | Full database compromise | API-only secret manager, no browser env, scanning, least privileges, rotation, RLS awareness |
| Malicious upload/MIME spoof | Stored XSS, malware, storage abuse | Allowlist, signature detection, quotas, private/public bucket isolation, no unsafe SVG/HTML, server verification |
| Presigned URL leakage | Object upload/read within signed scope | Narrow method/object, short TTL, signed Content-Type, no URL logs, intent verification |
| Public/private asset mix-up | Confidential attachment exposure | Separate buckets/credentials, private signed download, DB visibility, reference tests |
| Webhook spoof/replay | Fake email/event processing | Raw-body signature verification, timestamp checks, dedupe, idempotent workers |
| SSRF via user-controlled URLs | Internal service access | No arbitrary server-side URL fetch; strict hostname/IP validation if ever required |
| Spam/contact abuse | Inbox flooding/cost | Turnstile, rate limit, honeypot, length limits, idempotency, spam status |
| Gmail token theft | Mailbox exposure | OAuth least scopes, encryption at rest, secret manager, disconnect/revoke, no client token exposure |
| CI secret compromise | Full deployment takeover | Protected branches, short-lived OIDC where supported, least-scope tokens, secret scan, environment approval |
| Migration/data loss | Broken portfolio/data corruption | Staging restore, backups, additive migration, expand/contract, rollback/forward repair plan |
| Analytics overcollection | Privacy harm | No fingerprinting/raw IP, minimization, retention, consent/opt-out, privacy policy |

## Security tests that must exist

- Password success does not grant a session until email OTP is verified.
- OTP cannot be replayed, used after expiry or brute-forced beyond attempts.
- A revoked session is denied on the next request.
- An invalid Origin/CSRF token is denied for mutations.
- Public requests cannot access admin records or draft content.
- A forged Resend webhook is rejected; a duplicate signed event is processed once.
- Expired/wrong-scope presigned URLs fail; upload intent cannot be used for a different object.
- SVG/HTML/script payloads are rejected or safely sanitized.
- Private R2 objects cannot be fetched through the public media domain.
- Gmail tokens do not appear in browser storage, logs, database plaintext or error traces.
- Outbox retries cannot create duplicate messages or publish events.

## Risk acceptance

High or critical findings block production. Medium findings require a documented decision, owner and remediation target. Do not mark the system “secure” solely because it uses HTTPS, Supabase, RLS or email OTP.
