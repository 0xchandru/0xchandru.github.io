# Official Technical References

**Checked:** 2026-12-05. These are implementation references, not a substitute for checking current provider requirements before launch. Release pages, security policies, API limits and billing plans can change.

## Runtime and frameworks

- Next.js npm release channel: https://www.npmjs.com/package/next — npm listed `16.5.0` on the `latest` tag when checked. Do not use canary/preview.
- Node.js release schedule: https://nodejs.org/en/about/previous-releases — Node.js 26 was listed as LTS when checked. Use an Active/Maintenance LTS supported by the host.
- Express production security: https://expressjs.com/en/advanced/best-practice-security/
- Vercel monorepos: https://vercel.com/docs/monorepos
- Turborepo docs: https://turborepo.com/docs
- pnpm workspaces: https://pnpm.io/workspaces

## Supabase

- API keys: https://supabase.com/docs/guides/getting-started/api-keys
- Migration to publishable/secret keys: https://supabase.com/docs/guides/getting-started/migrating-to-new-api-keys
- Auth server-side/SSR: https://supabase.com/docs/guides/auth/server-side
- Next.js SSR client: https://supabase.com/docs/guides/auth/server-side/creating-a-client?framework=nextjs&queryGroups=framework&router=app
- MFA: https://supabase.com/docs/guides/auth/auth-mfa
- TOTP MFA: https://supabase.com/docs/guides/auth/auth-mfa/totp

**Important key change:** Supabase documentation states that legacy `anon` and `service_role` keys are being deprecated in early 2027. New builds should use `sb_publishable_...` and `sb_secret_...` keys. Supabase secret keys bypass RLS and are backend-only. See the API keys and migration pages above.

**Important MFA distinction:** Supabase's MFA assurance model documents authenticator-app TOTP and phone factors. Email OTP is a primary sign-in method (AAL1), not automatically a second factor (AAL2). The blueprint therefore requires the API to gate its own application session until the separate Resend email challenge succeeds.

## Cloudflare R2

- Browser CORS: https://developers.cloudflare.com/r2/buckets/cors/
- Presigned URLs: https://developers.cloudflare.com/r2/api/s3/presigned-urls/
- Upload objects and multipart: https://developers.cloudflare.com/r2/objects/upload-objects/

**Important R2 rules:** presigned URLs are bearer credentials; custom domains are not the S3 endpoint used by presigned URLs; multipart upload is the appropriate resumable approach for large files.

## Resend

- Inbound email: https://resend.com/features/inbound
- Webhooks: https://resend.com/features/webhooks
- Webhook management/signature verification notes: https://resend.com/changelog/managing-webhooks-via-api

Verify signatures against the raw request body and deduplicate provider events.

## Gmail / Google OAuth

- Gmail push notifications: https://developers.google.com/workspace/gmail/api/guides/push
- Gmail API scopes: https://developers.google.com/workspace/gmail/api/auth/scopes
- OAuth authorisation troubleshooting/verification: https://developers.google.com/workspace/gmail/api/troubleshoot-authentication-authorization

Gmail `readonly`, `modify`, `compose` and `mail.google.com` scopes include restricted scopes; `gmail.send` is sensitive. Confirm the exact scopes and verification/security assessment requirements before enabling Gmail.

## SEO and accessibility

- Google supported meta tags (meta-keywords is ignored): https://developers.google.com/search/docs/crawling-indexing/special-tags
- Google ProfilePage structured data: https://developers.google.com/search/docs/appearance/structured-data/profile-page
- Google sitemap guidelines: https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap
- OWASP ASVS 5.0: https://asvs.owasp.org/
- OWASP Authentication Cheat Sheet: https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html

## Implementation rules derived from these references

1. Check the latest stable runtime/framework and security advisories at implementation time; pin with the lockfile.
2. Use new Supabase publishable/secret API key names, not deprecated legacy keys, for a new build.
3. Do not claim Supabase email OTP is AAL2 MFA.
4. Keep public and private R2 buckets separate and presigned URLs short-lived.
5. Verify Resend webhooks from raw bytes and process idempotently.
6. Request least Gmail scopes and treat Google verification as a possible release dependency.
7. Do not rely on meta keywords or claim structured data guarantees a rich result.
8. Use the ASVS 5.0 checklist as a review baseline, not as a certification statement.
