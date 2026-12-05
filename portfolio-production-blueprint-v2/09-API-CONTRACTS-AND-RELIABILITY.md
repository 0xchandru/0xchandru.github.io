# API Contracts, Background Work and Reliability

## 1. API standards

- Prefix all application APIs with `/v1`.
- Publish OpenAPI documentation generated from the same Zod schemas/contracts used for runtime validation.
- Use a consistent success envelope and a consistent RFC 9457-style error format (or documented equivalent), including `requestId` and a stable application error code.
- Validate request path, query, body and any accepted headers.
- Validate/sanitize response DTOs; never serialize database rows blindly.
- Use cursor pagination for lists; stable sort key plus ID tie-breaker.
- Use ISO 8601 UTC timestamps in API responses.
- Use idempotency keys for retryable public submissions and sensitive create operations.
- Use ETags/`If-Match` or explicit `version` for optimistic concurrency on editable CMS content.
- Add request IDs/correlation IDs and propagate them across worker jobs and external calls.
- Never return internal stack traces, provider credentials, SQL or PII-heavy debug data.

## 2. Modules and route groups

Suggested API groups:

- `GET /v1/public/profile`
- `GET /v1/public/projects`
- `GET /v1/public/projects/:slug`
- `GET /v1/public/experience`
- `GET /v1/public/certifications`
- `GET /v1/public/site-settings`
- `POST /v1/public/contact`
- `POST /v1/public/analytics/events`
- `POST /v1/auth/login`
- `POST /v1/auth/verify-otp`
- `POST /v1/auth/resend-otp`
- `POST /v1/auth/logout`
- `GET /v1/auth/session`
- `POST /v1/auth/reauthenticate`
- `/v1/admin/*` for protected CMS, media, contacts, settings, analytics and security operations
- `POST /v1/webhooks/resend`
- `POST /v1/webhooks/gmail` only if Gmail push architecture is enabled
- health endpoints that expose status only, never credentials or internals

Do not expose an admin endpoint until it has API-side session validation, allowlist checks, validation, audit and a test proving anonymous denial.

## 3. Express application structure

Use the request lifecycle:

`route → authentication/CSRF/rate-limit middleware → Zod validation → controller → service/use case → repository/provider adapter → DTO response`

- Controllers contain HTTP translation only.
- Services contain business rules and transactions.
- Repositories encapsulate Supabase/Postgres access.
- Provider adapters wrap Resend, R2, Google, Turnstile and observability.
- Central error middleware maps known domain/provider errors to safe public errors.
- Avoid circular imports and a single giant router/controller.
- Use Pino JSON logging with redaction for credentials, cookies, OTPs, tokens, email bodies and private file paths.

## 4. Middleware order and hardening

- Trusted proxy configuration (only if behind a known proxy).
- Request ID and structured logging.
- Helmet/security headers and CSP decisions.
- Strict CORS allowlist.
- Body parsers with per-route size limits; raw body preserved on signed webhook paths.
- Authentication/session, CSRF and route-specific rate limits.
- Request validation.
- Routes.
- Not-found handler.
- Central error handler.

Do not put JSON parsing before a webhook verifier if it destroys the exact raw payload needed for signature verification.

## 5. Outbox and worker architecture

Use a transactional outbox for side effects that must not be lost:

1. Business transaction inserts/updates the primary row and inserts an `outbox_events` row in the same DB transaction.
2. Worker claims available events atomically (e.g. `FOR UPDATE SKIP LOCKED`) and marks them leased/processing.
3. Worker invokes provider using an idempotency key or provider event dedupe where supported.
4. Worker marks success or schedules retry with exponential backoff and jitter.
5. Permanent failures move to dead-letter/failed state for manual review.
6. Admin exposes a redacted failed-job/retry view.

Run `apps/api` as two commands from the same package: HTTP server and worker. Do not depend on a serverless request staying alive after response. Use a Postgres-backed job strategy first; add Redis/queue infrastructure only if volume or scheduling needs justify it.

Jobs include:

- Resend email sends and notifications;
- webhook event processing;
- public cache revalidation after publish;
- analytics daily rollups;
- abandoned upload/multipart cleanup;
- expired OTP/session cleanup;
- orphan object reconciliation;
- Gmail sync/watch renewal only when connector is enabled.

Every job has bounded retries, timeout, observability, dead-letter handling and idempotency.

## 6. Webhooks

- Verify cryptographic provider signatures against raw request bytes.
- Reject stale timestamps/replays when supported by the provider scheme.
- Persist unique provider event IDs before side effects.
- Return quickly after durable insertion; process asynchronously.
- Handle duplicate, delayed and out-of-order webhooks.
- Store minimal payload fields required for debugging; redact credentials and message bodies.
- Never trust webhook payloads as direct proof that a payment/operation happened; verify against provider API when the consequence is sensitive.

## 7. Contact form reliability

- Use Zod validation, field length limits and plain-text handling.
- Honeypot and server-verified Turnstile for abuse control.
- Rate limit by an appropriately minimized IP signal and idempotency key.
- Save enquiry first; create notification/acknowledgement outbox events in the same transaction.
- Send acknowledgement only after a valid submission, and do not treat email delivery failure as submission failure.
- Never reflect unescaped HTML from submitted messages into Admin or email templates.

## 8. Publishing pipeline

- Draft update does not change public output.
- Preview uses a signed, short-lived preview token and noindex/private caching.
- Publish transaction validates content and writes state/revision/outbox event.
- Worker calls a protected Next.js revalidation endpoint with timestamped HMAC signature and replay protection; reject stale timestamps and duplicate event IDs.
- Revalidate only relevant tags/paths.
- Track states: saved, publish requested, revalidation pending, live confirmed/failed.
- Provide retry and last-known-good snapshot fallback.
- Do not show “Live” until the revalidation action has been acknowledged; where end-to-end confirmation cannot be guaranteed, label as “Publish requested” or “Revalidation completed” accurately.

## 9. Caching and failure policy

- Cache only published public data.
- Use stable cache tags and sensible stale-while-revalidate behaviour.
- Do not cache admin/private responses in a shared CDN.
- Do not cache `/auth`, `/admin`, contacts, inbox, private media, OTP or session endpoints.
- Set explicit `Cache-Control: no-store` for sensitive API responses.
- On public API timeouts, fall back to the last-known-good public snapshot; record the error internally.
- On admin/API outage, fail closed and show a useful status; never use stale credentials/session state to grant access.
