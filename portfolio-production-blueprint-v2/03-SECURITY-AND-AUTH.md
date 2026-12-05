# Security and Authentication Specification

This is the most sensitive part of the system. Treat it as an application security design, not merely a login screen. Use OWASP ASVS 5.0 Level 2 as a verification baseline for the admin/API security controls; this is a target checklist, not a certification claim.

## 1. Security goals and trust boundaries

- Exactly one active Super Admin: Chandraprakash C.
- Public signup is disabled. The admin account is provisioned out-of-band by a controlled setup script or Supabase invitation process.
- Every new admin login requires password verification **and** a fresh email OTP sent to the verified admin address.
- Email OTP is mandatory and cannot be disabled in the admin UI.
- Optional stronger factors such as authenticator-app TOTP or passkeys may be added as a separate feature. Do not label mandatory email OTP as an OFF-by-default toggle.
- No admin, database, storage, email or OAuth secret is ever sent to the browser.
- The API is the sole privileged boundary. A front-end route guard is not authorization.

## 2. Authentication design

### Required login flow

1. Admin SPA posts credentials to `POST /v1/auth/login` over HTTPS with credentials included.
2. API applies login rate limits and verifies that the account maps to the configured single-admin allowlist. Avoid account-enumeration responses.
3. API verifies the password against the configured identity provider (Supabase Auth). Keep identity-provider tokens server-side; never return them to Vite/browser storage.
4. Successful password verification creates a short-lived **pending login challenge**, not an authenticated application session. The API must never return Supabase access/refresh tokens to the browser. Use a server-scoped Supabase Auth client; discard/revoke any provider session created by the password check or keep it server-side only under a documented, tested lifecycle. Do not leave a parallel browser-usable Supabase session. Configure the per-request auth client not to persist sessions or auto-refresh; retain provider tokens only in transient server memory and revoke the provider session where supported after validating the user ID.
5. API creates a cryptographically random one-time code, stores only a keyed hash/HMAC of the code, sends the code with Resend, and returns an opaque pending-challenge state.
6. Admin submits the code to `POST /v1/auth/verify-otp`.
7. API checks challenge ownership, purpose, expiry, attempt count, resend history, single-use state and constant-time hash comparison.
8. On successful verification, API consumes the challenge atomically and creates a new application session with a fresh random opaque token. Store only a keyed hash of the session token.
9. API issues a host-only cookie for `api.chandraprakash.me`: `__Host-portfolio_session` with `Secure; HttpOnly; SameSite=Lax; Path=/` and no `Domain` attribute. Do not set a broad `.chandraprakash.me` cookie unless a documented requirement makes it unavoidable.
10. Every admin API request validates the session, expiry, revocation, admin allowlist and required recent-authentication state.

**Important implementation constraint:** Supabase's built-in email OTP is a primary sign-in method, not an email-based second factor in its MFA assurance model. Do not incorrectly claim that a normal Supabase email OTP automatically establishes AAL2. The application-level password-then-email-code gate above must be enforced by the API before it creates its own authenticated session. The API must never accept a password-only Supabase session as sufficient admin authorisation.

### OTP controls

Suggested initial policy; make values server-controlled and documented:

- 8-digit numeric code generated with a cryptographically secure RNG.
- Expiry: 5 minutes.
- Maximum failed attempts per challenge: 5.
- Resend cooldown: 30–60 seconds.
- Resend budget: 3 per 15 minutes, then a longer cooldown.
- Challenge may be consumed once only.
- New challenge invalidates older outstanding challenges for the same purpose.
- Store `HMAC(server_pepper, challenge_id || code)` or an equivalently secure keyed hash; never store plaintext OTP.
- Use constant-time comparison.
- Never log OTP, password, refresh token, complete email body or session token.
- Verify email is already verified at the identity provider; do not let a user change the target email during login.
- Use generic public error messages and detailed redacted internal reason codes.
- Use distributed rate limiting or atomic database counters. Never rely solely on an in-memory counter in a multi-instance deployment.

### Session policy

- Generate at least 256 bits of cryptographically random session material.
- Persist only a hash of the opaque token, never the raw cookie value.
- Store admin user ID, created/last-seen time, idle expiry, absolute expiry, revoked time, a safe user-agent summary and minimized IP metadata (prefer a keyed hash over raw IP).
- Suggested initial idle timeout: 30 minutes; absolute lifetime: 12 hours. Tune only after a documented risk/usability review.
- Rotate session token after login, reauthentication and privilege-sensitive events.
- Implement revoke-one, revoke-other-sessions and revoke-all.
- Never expose a full session token to the session management UI.
- Clear cookies on logout and revoke the server-side session.
- Do not rely on IP binding as a primary session control; mobile networks and VPNs change IPs.

### Password and sensitive setting changes

- Change password requires current-password reauthentication and a fresh OTP/recent authentication.
- Changing the admin email requires fresh authentication, verification of the new email, and a notification to the old email.
- Revoke other sessions after password/email changes; retain or revoke the current session according to a clearly documented policy.
- High-risk actions (delete media, change email, rotate integration, export data, revoke all sessions) require a fresh-auth window, confirmation and audit entry.

## 3. Single Super Admin provisioning

- Store the canonical Supabase Auth user UUID and verified email in a server-controlled allowlist table/configuration.
- Use the immutable user UUID as the main identity check; email is an additional verified attribute, not the sole trust anchor.
- Enforce a database uniqueness rule allowing only one active super-admin identity.
- Public sign-up must be disabled in Supabase Auth settings.
- Do not provide an Admin UI to invite or create another administrator.
- Provide a documented offline recovery process (securely held recovery codes or provider-console recovery). Do not build a public bypass endpoint.
- If the configured admin UUID/email is missing or mismatched, fail closed and show a safe setup error.

## 4. CSRF, CORS and browser security

Because the admin and API are different subdomains but same-site under HTTPS:

- Admin fetch uses `credentials: 'include'`.
- API sends `Access-Control-Allow-Origin` for the exact admin origin, never `*`, and `Access-Control-Allow-Credentials: true`.
- API validates `Origin` and, where available, Fetch Metadata headers for every state-changing browser request.
- Provide a CSRF bootstrap endpoint that returns a session-bound CSRF token to the authenticated Admin SPA; store it in memory and send it in a custom header for mutations. Bind it to the session and rotate it with session rotation. Validate Origin/Fetch Metadata independently; do not treat CORS as CSRF protection.
- Use `SameSite=Lax`, `Secure`, `HttpOnly`, host-only API cookie and strict cookie path.
- Do not accept state-changing GET requests.
- Do not trust a client-supplied `X-Forwarded-For`; configure trusted proxy hops explicitly.
- Add Helmet and a restrictive Content Security Policy. Maintain an explicit allowlist for required CDN, R2, analytics, fonts and OAuth origins. Avoid `unsafe-eval`; if legacy code requires it, document why and reduce scope.
- Set HSTS only when HTTPS is correctly configured for all relevant subdomains; test includeSubDomains before enabling it.
- Disable Express `x-powered-by`; return generic errors with request IDs.

## 5. API protections

- HTTPS/TLS everywhere.
- Request schema validation on params, query, body and response boundaries.
- Strict body-size limits; separate limits for JSON, uploads and webhooks.
- Rate limits by route and identity: login, OTP verify/resend, contact, analytics ingest, R2 presign, Gmail OAuth callbacks and webhook endpoints.
- Bot protection (e.g., Cloudflare Turnstile) for public contact form and suspicious login attempts; always verify Turnstile server-side.
- SQL must be parameterized or use safe Supabase query builders/RPCs.
- Block SSRF: do not fetch arbitrary URL values from project/social/contact records. If remote URL preview is ever needed, implement DNS/IP allowlisting and redirect controls.
- Validate external URLs with protocol/host restrictions; reject `javascript:`, `data:` and unexpected schemes.
- Sanitize Markdown/HTML rendered from admin content. Prefer a restricted Markdown renderer; disallow raw HTML unless sanitized with a strict allowlist.
- Validate uploaded file signatures, not just filename and browser MIME.
- Avoid leaking stack traces, SQL errors, provider response secrets or environment values.
- Keep dependencies patched and run dependency, secret and static-analysis scans in CI.

## 6. Supabase and RLS boundaries

- Enable RLS on every exposed table.
- Default-deny policies. Anonymous access is only for explicitly public content if direct public reads are intentionally enabled.
- No anon/authenticated browser writes to CMS, media, contacts, audit, session, OTP, integration or analytics tables.
- Keep the current Supabase `sb_secret_...` key only in the API secret manager. The `sb_publishable_...` key may be used by the server for low-privilege Auth/password verification; it is not a secret, but it is unnecessary in browser code because the apps call the API.
- **Supabase secret keys bypass RLS.** When the API uses one, API authentication, allowlist checks, query scoping, validation and audit logging are the real admin authorisation controls. RLS remains defence-in-depth against accidental exposure through lower-privilege clients; it does not constrain a secret-key request. New builds must use `sb_secret_...`, not legacy `service_role` keys.
- Do not expose private schema or secrets through the Supabase Data API.
- Do not place secrets in `site_settings` or ordinary application tables.

## 7. Audit and security event model

Append-only audit events for:

- login started/succeeded/failed, OTP sent/failed/verified, logout and session revocation;
- password/email changes;
- project create/update/publish/unpublish/delete and sort changes;
- social/availability/resume/site settings changes;
- media upload/replace/delete and access-policy changes;
- contact reply/archive/spam action;
- Gmail connect/disconnect and scopes granted;
- integration secret rotation, backup/export and data deletion.

Audit records include actor ID, action, target type/ID, result, timestamp, request/correlation ID and redacted structured metadata. Do not store secrets, OTP, access tokens, message bodies or unnecessary personal data in the audit log. Restrict update/delete privileges; provide an append-only application interface and retention policy.

## 8. Security verification

Use OWASP ASVS 5.0 Level 2 as a target checklist. Include authentication, session, access control, input validation, file upload, cryptography, API, logging and configuration requirements. Run automated tests plus an independent manual review before production. Never claim an audit or certification that has not occurred.

Official technical references are in `references/OFFICIAL-REFERENCES.md`.
