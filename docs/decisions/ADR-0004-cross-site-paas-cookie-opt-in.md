# ADR-0004: Explicit Opt-In for Cross-Site PaaS Cookies During Domain Staging

## Context

`03-SECURITY-AND-AUTH.md` specifies `__Host-portfolio_session` with `SameSite=Lax` assuming the Admin SPA (`https://admin.chandraprakash.me`) and API (`https://api.chandraprakash.me`) share the same registrable domain (`chandraprakash.me`). During initial staging/deployment on Render Free (`*.onrender.com`) before a custom `api.chandraprakash.me` CNAME is attached, the Admin UI and API sit on distinct registrable domains, causing browsers to send `Sec-Fetch-Site: cross-site` and suppress `SameSite=Lax` cookies on credentialed API requests.

## Alternatives Considered

1. Require `api.chandraprakash.me` CNAME before any API login test can run on Render.
2. Always set `SameSite=None` unconditionally in production.
3. Keep `SameSite=Lax` and `sec-fetch-site !== cross-site` as the strict default, while adding an explicit `CORS_CROSS_SITE_COOKIE=true` opt-in that sets `SameSite=None; Secure; HttpOnly; Path=/` and retains strict exact `Origin` allowlisting plus session-bound `X-CSRF-Token` validation.

## Decision

Adopt Option 3 (`CORS_CROSS_SITE_COOKIE` defaulting to `'false'`). Even when `'true'`, `__Host-` prefix, `HttpOnly`, `Secure`, exact `CORS_ALLOWED_ORIGINS` verification, and constant-time `X-CSRF-Token` checks remain mandatory on every state-changing route.

## Consequences

- Zero change to security posture when custom domain `api.chandraprakash.me` is active (`CORS_CROSS_SITE_COOKIE=false`).
- Allows immediate testing on temporary `.onrender.com` URLs without exposing CSRF or wildcard origins.
