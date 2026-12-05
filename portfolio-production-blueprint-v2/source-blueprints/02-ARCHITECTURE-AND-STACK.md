# 02 — System Architecture, Hybrid Data Strategy & Monorepo Blueprint

---

## 1. Monorepo Directory Structure

Replicate clean package isolation with strict shared contracts:

```text
portfolio/
├── package.json                 # npm workspaces: packages/*, apps/*
├── tsconfig.base.json
├── turbo.json / root scripts    # dev, typecheck, build across all workspaces
├── packages/
│   └── shared/                  # Types, Zod schemas, tag constants, URL/date helpers, fallback snapshots
│       ├── src/
│       │   ├── types.ts         # ProjectItem, MediaAsset, ContactEnquiry, EmailMessage, SiteSettings
│       │   ├── schemas.ts       # Zod validators shared cleanly between Web, API, and Admin
│       │   ├── constants.ts     # PROFILE_DATA (100% static canonical identity), DEFAULT_PROJECTS_FALLBACK
│       │   └── index.ts
├── apps/
│   ├── portfolio-web/           # Next.js 15 App Router (Vercel) — Public Portfolio
│   ├── portfolio-api/           # Node.js + Express + TypeScript (Render/Railway/Fly) — Dynamic API
│   └── portfolio-admin/         # React + Vite + TypeScript (Vercel) — CMS & Media Operations Console
```

---

## 2. Hybrid Static-First + Dynamic Data Boundary (Speed & Reliability Architecture)

To guarantee **instant loading (`< 50ms` LCP)** and **100% uptime resilience** even during backend cold starts or maintenance:

| Surface / Section | Source of Truth | Why | Rendering Strategy |
| :--- | :--- | :--- | :--- |
| **Hero, Name, Handle (`0xchandru`), Tagline** | Static TS (`packages/shared`) | Core identity rarely changes; must paint in frame 1 with zero API wait | Build-time SSR / Static HTML |
| **About, Engineering Philosophy, Career Goals** | Static TS (`packages/shared`) | Zero latency, zero hydration shift | Static HTML |
| **Technical Skills Matrix** | Static TS (`packages/shared`) | Crisp grouped grid rendered immediately | Static HTML |
| **Education & Certifications** | Static TS (`packages/shared`) | Verified factual record (`B.Sc. CS`, CGPA `8.01`) | Static HTML |
| **Projects & Deep-Dive Case Studies** | **Dynamic (`portfolio-api` + Supabase + R2)** + **Static Fallback Snapshot** | Add/edit/reorder projects, upload optimized screenshots/videos without redeploy | Next.js ISR (`revalidate = 60`) + on-demand `/api/revalidate` webhook from Admin + Fallback snapshot in `shared` if API is unreachable |
| **Project Detail Pages (`/projects/[slug]`)** | **Dynamic (`portfolio-api`)** + Fallback | Instant deep links with per-project OpenGraph cards | Server Component with ISR + graceful static fallback |
| **Availability Status Pill & Resume PDF URL** | **Dynamic (`site_settings` table)** + Static Default | Toggle `"Open to Roles"` or swap Resume PDF cleanly in Admin | Embedded cleanly in bootstrap payload with client SWR sync |
| **Contact Form -> Inbox -> Resend Emails** | **Dynamic (`portfolio-api` + Supabase + Resend)** | Real contact submission, email alerts, and replies from Admin | Authenticated / Rate-limited POST |
| **Visitor & Project-Click Analytics** | **Dynamic (`portfolio-api` + Supabase)** | Privacy-first page views, referrer & case-study click tracking | Non-blocking `navigator.sendBeacon` |
| **Media Library (Images, Videos, PDFs)** | **Cloudflare R2 + Supabase metadata** | Browser-side resize/compress + CDN immutable delivery | Presigned PUT upload directly to R2 |

### Zero-Failure Project Loading Pipeline
1. `portfolio-api` serves `GET /api/public/projects` backed by PostgreSQL + **in-memory / Redis cache** (`Cache-Control: public, s-maxage=60, stale-while-revalidate=300`).
2. `portfolio-web` fetches during SSR/ISR with a **strict `2500ms` timeout**:
   - If the API succeeds -> renders live database projects (revalidated cleanly every 60s OR **instantly** when you hit **"Publish / Sync Live Site"** in Admin via signed `POST /api/revalidate`).
   - If the API times out or is sleeping -> seamlessly serves `DEFAULT_PROJECTS_FALLBACK` from `@portfolio/shared` so visitors **NEVER** see an error banner or empty Projects section!
3. Clicking a project opens an instant client **Case Study Quick Drawer** (zero route delay) with a `"Open Full Case Study ->"` link to `/projects/[slug]` for full-screen architecture reading and sharing.

---

## 3. Navigation & Smooth Scrolling Architecture

Avoid App Router history desync traps on single-page + multi-route sites:
- **Never pass `null` to `window.history.replaceState(...)`:** Always preserve `window.history.state` (`window.history.replaceState(window.history.state, '', targetUrl)`) so Next.js Back/Forward transitions always swap routes cleanly.
- **Clean Section Anchors on `/`:** Smooth scroll section buttons (`#projects`, `#skills`, `#about`, `#contact`) call `element.scrollIntoView({ behavior: 'smooth', block: 'start' })` + `replaceState(window.history.state, ...)` instead of pushing broken naked hash entries when navigating back from `/projects/[slug]`.
- **Popstate Route-Sync Guard & Scroll Restoration:**
  - Keep browser native scroll restoration on `popstate` (Back/Forward from `/projects/[slug]` returns smoothly to `#projects` instead of jumping blindly to `scrollY = 0`).
  - Include pointer/touch predictive `router.prefetch('/projects/...')` on project card hover.
  - Account for sticky header offset using `scroll-mt-24` CSS classes on every `<section id="...">`.

---

## 4. Security Architecture (Leveraging Blue-Team Engineering Discipline)

Showcasing security-aware engineering directly in how the portfolio itself operates:
- **Admin Authentication:** Supabase Auth (`email + password`) + server-verified JWT middleware + allowlist `ADMIN_EMAIL` check + security session/device tracking table (`last_login_ip`, `user_agent`, session revoke).
- **HTTP Hardening (`portfolio-api`):** `helmet()`, strict `CORS` origin allowlist (`https://chandraprakash.me`, `https://admin.chandraprakash.me`), JSON body limit (`1mb`), per-route `express-rate-limit` (stricter limit on `POST /api/public/contact`, `POST /api/admin/login`, presign endpoints).
- **Web Security Headers (`next.config.ts`):** `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, strict Content Security Policy (allowing only self, R2 CDN domain, Supabase, Vercel Analytics/GA4).
- **Input & Upload Validation:** Shared Zod schemas on every request; server-side MIME & file extension allowlists before issuing R2 presigned URLs (`webp`, `avif`, `png`, `jpg`, `mp4`, `webm`, `pdf` — reject HTML/SVG script vectors unless sanitized or disallowed for user uploads).
- **Bot Protection on Contact Form:** Cloudflare Turnstile (optional/toggleable) + hidden honeypot field + timing check + rate limiting.
- **Database Safety:** Supabase Row Level Security (`RLS`) enabled on every table; public anon keys never write to admin tables or read private enquiries/emails — all sensitive mutations flow strictly through `portfolio-api` using service role credentials stored exclusively in server `.env`.
