# Security & Secret Management Policy

1. Never commit `.env` or populated credentials to Git.
2. Browser-exposed prefixes (`NEXT_PUBLIC_`, `VITE_`) may contain public URLs/keys only—never `SUPABASE_SECRET_KEY`, `R2_SECRET_ACCESS_KEY`, `RESEND_API_KEY`, `APP_SESSION_HMAC_KEY`, `OTP_HMAC_KEY`, or `OAUTH_TOKEN_ENCRYPTION_KEY`.
3. `pnpm secret-scan` runs in CI and locally to catch common secret patterns and accidental secret placement in browser code.
