# V2 Decision Log and Corrections to the Original Blueprint

This file makes important changes explicit so the coding agent does not combine contradictory instructions.

| Topic | Final decision | Reason |
|---|---|---|
| App folder names | `apps/web`, `apps/api`, `apps/admin` | Latest explicit repository requirement |
| Public framework | Next.js App Router + TypeScript | SEO-friendly routes, server rendering and caching while retaining existing browser animation code |
| Admin framework | React + Vite + TypeScript | Independent private SPA; no need to force Next.js into the admin |
| API | Express 5 modular monolith | Sufficient architecture without unnecessary microservices |
| Runtime | Node.js 26 LTS where host supports it | LTS runtime checked on 2026-12-05 |
| Next.js version | Next.js 16.5.0 stable at preparation time | npm `latest` tag checked on 2026-12-05; re-check at implementation |
| Supabase key names | `sb_publishable_...` and `sb_secret_...` | Supabase documents early-2027 deprecation of `anon` and `service_role` keys |
| Supabase secret key | API/worker only | It bypasses RLS; never expose to the browser |
| RLS | Enabled on all exposed tables, default deny | Defence-in-depth; privileged API must still enforce access control |
| Login verification | Password then mandatory Resend email OTP | Every admin login must complete both steps before app session is issued |
| 2FA setting | Email OTP cannot be disabled; optional TOTP/passkey is separate | Resolves the conflict between “OTP every login” and “2FA off by default” |
| Admin identity | One allowlisted immutable auth UUID | Stronger than trusting a submitted email alone |
| Admin session | Opaque random API cookie; token hash persisted server-side | Revocable server-side session and no bearer token in browser storage |
| Availability | Default OFF; OFF renders no badge | Explicit user requirement; prevents “not seeking” wording |
| Contact acknowledgement | Default ON, configurable | Supplied runtime requirement |
| Projects | Seed as drafts pending owner review | Avoid falsely publishing uncertain project status/outcomes |
| Experience | Starts empty unless verified source records exist | No invented work history |
| Certificates | Seed four supplied records; SOC Level 1 classified as learning path | Accurate classification and no invented credential fields |
| Social links | GitHub/TryHackMe on with supplied URLs; other slots empty/off | No invented social URLs or phone number |
| Storage | Separate public and private R2 buckets | Public CDN must never expose private attachments/exports |
| Upload validation | Browser optimization plus API-side object and content validation | Compression does not establish content safety |
| Large files | Multipart/resumable R2 upload | Reliable transfer and retry for larger videos |
| Background work | Transactional outbox + worker process | Reliable retries without introducing a microservices/queue platform prematurely |
| Cache | Next cache/CDN; Redis only when justified | Avoid unnecessary infrastructure and cache consistency complexity |
| Email | Resend Portfolio Mail separate from Gmail API | Resend inbound/outbound functions are not Gmail parity |
| Gmail | Later optional phase, least OAuth scopes | Google scope verification/security assessment can delay release |
| SEO keywords | Do not depend on meta keywords | Google ignores the meta-keywords tag |
| Image alt | Descriptive for informative images; empty alt for decorative | Correct accessibility practice |
| Structured data | Add only applicable, factual schema | Schema does not guarantee search rich results or Knowledge Graph inclusion |
| `llms.txt` | Optional experimental text resource | No guaranteed indexing or AI ranking effect |
| Performance | Measure Core Web Vitals and actual visual parity | Avoid impossible promises such as absolute 50ms LCP or 100% uptime |
| Production status | No claim of readiness until gates and restore rehearsal pass | Blueprint is specification, not audited implementation |

## Migration note for existing SQL

`source-blueprints/08-DATABASE-AND-API-CONTRACT.sql` is retained unchanged as a historical contract. Do not run it blindly as the final schema. Reconcile it against `04-DATABASE-AND-SUPABASE.md`, author additive/versioned migrations and test in local/staging. Existing applied migrations must not be rewritten.
