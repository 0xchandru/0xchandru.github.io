# Environment variable guide

Copy only the relevant template to each app's local untracked environment file. Populate real secrets directly in the platform secret manager for staging/production.

## Supabase key migration note

Use the current key model: `sb_publishable_...` for low-privilege client/app identity and `sb_secret_...` only in trusted server components. Supabase documentation says legacy `anon` and `service_role` keys are scheduled for deprecation in early 2027. Do not start a new implementation on legacy key names. A secret key bypasses RLS and must never reach the browser.

The `SUPABASE_PUBLISHABLE_KEY` in the API is used only where the server must contact Supabase Auth for password verification. The `SUPABASE_SECRET_KEY` is used only by privileged API repository operations. The browser Admin and public Web do not need either key because they call the API. Supabase documents the new key model and early-2027 deprecation timeline; verify the current dashboard key names before provisioning production.

Generate secrets with a cryptographically secure generator. Do not reuse the same key for session HMAC, OTP HMAC and OAuth token encryption. Store key version metadata if you implement rotation.
