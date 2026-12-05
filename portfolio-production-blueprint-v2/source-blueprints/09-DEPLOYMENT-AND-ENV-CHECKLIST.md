# 09 — Deployment, DNS & Environment Checklist

---

## 1. Domain & DNS Topology (Cloudflare DNS)

| Record | Target App | Hosting |
| :--- | :--- | :--- |
| `chandraprakash.me` / `www.chandraprakash.me` | `apps/portfolio-web` (Next.js) | Vercel (Edge + ISR) |
| `admin.chandraprakash.me` | `apps/portfolio-admin` (React + Vite SPA) | Vercel / Cloudflare Pages |
| `api.chandraprakash.me` | `apps/portfolio-api` (Node.js + Express) | Render / Railway / Fly.io |
| `media.chandraprakash.me` | Cloudflare R2 Public Custom Domain | Cloudflare R2 (`immutable` CDN cache) |

---

## 2. Environment Variables Matrix

### `apps/portfolio-web/.env.local` (Vercel)
- `NEXT_PUBLIC_SITE_URL=https://chandraprakash.me`
- `NEXT_PUBLIC_API_URL=https://api.chandraprakash.me`
- `REVALIDATE_SECRET=<shared-hmac-secret>` (matches API for instant Admin -> Web publish)
- `NEXT_PUBLIC_GA_MEASUREMENT_ID=<optional>`
- `NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION=<search-console-token>`
- `NEXT_PUBLIC_BING_VERIFICATION=<bing-webmaster-token>`
- `INDEXNOW_KEY=<hex-key>`

### `apps/portfolio-api/.env` (API Server)
- `PORT=4000`
- `NODE_ENV=production`
- `PUBLIC_SITE_URL=https://chandraprakash.me`
- `ADMIN_SITE_URL=https://admin.chandraprakash.me`
- `CORS_ORIGINS=https://chandraprakash.me,https://www.chandraprakash.me,https://admin.chandraprakash.me`
- `SUPABASE_URL=https://<project>.supabase.co`
- `SUPABASE_SERVICE_ROLE_KEY=<secret>`
- `SUPABASE_ANON_KEY=<anon>`
- `ADMIN_EMAILS=chandraprakash.codes@gmail.com`
- `R2_ACCOUNT_ID=<cloudflare-account-id>`
- `R2_ACCESS_KEY_ID=<r2-key>`
- `R2_SECRET_ACCESS_KEY=<r2-secret>`
- `R2_BUCKET_NAME=chandru-portfolio-media`
- `R2_PUBLIC_URL=https://media.chandraprakash.me`
- `RESEND_API_KEY=<resend-key>`
- `RESEND_FROM_EMAIL=Chandraprakash C <noreply@chandraprakash.me>`
- `RESEND_WEBHOOK_SECRET=<svix-secret>`
- `REVALIDATE_ENDPOINT=https://chandraprakash.me/api/revalidate`
- `REVALIDATE_SECRET=<shared-hmac-secret>`
- `REDIS_URL=<optional-upstash-or-redis-url>` (clean graceful fallback to in-memory LRU if omitted!)
- `TURNSTILE_SECRET_KEY=<optional-cloudflare-turnstile>`

### `apps/portfolio-admin/.env.local` (Vercel)
- `VITE_API_URL=https://api.chandraprakash.me`
- `VITE_PUBLIC_SITE_URL=https://chandraprakash.me`
- `VITE_SUPABASE_URL=https://<project>.supabase.co`
- `VITE_SUPABASE_ANON_KEY=<anon>`

---

## 3. Pre-Launch Verification Gates (Must All Pass Before Going Live)

1. **Workspace Typecheck & Build:** `npm run typecheck && npm run build` passes with zero errors.
2. **Dark & Light Mode QA:** Zero white flash on reload in Dark Mode; WCAG AA contrast verified across buttons, code tabs, charts, and inputs on both Web and Admin.
3. **Resilience / Cold-API Test:** Temporarily stop `portfolio-api` and visit `/` + `/projects/secops-console` — confirm Hero, Skills, Education, and Fallback Projects still load in `< 100ms` with zero error crashes!
4. **Media Pipeline Test:** Upload a `2400px` PNG screenshot via Admin -> confirm auto-resize + WebP compression triggers -> confirm preview shows savings -> click Download -> confirm instant visible spinner prevents duplicate clicks.
5. **SEO / Bing / Google Checks:**
   - Every `<title>` `< 70` chars.
   - Every `<meta name="description">` `25–160` chars.
   - Zero `<img alt="">` elements in DOM.
   - Verify `/llms.txt`, `/llms-full.txt`, `/sitemap.xml`, `/robots.txt`, and Rich Results JSON-LD validator (`Person`, `ProfilePage`, `SoftwareSourceCode`).
   - Verify Google Search Console & Bing Webmaster Tools property verification and initial IndexNow ping.
