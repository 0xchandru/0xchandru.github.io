# 05 — Admin Portal Specification (`apps/portfolio-admin`)

> **Design Goal:** An English-only, dual-theme (Light & Dark matching Meta/ChatGPT/Claude enterprise precision) operations console at `admin.chandraprakash.me`. Clean collapsible sidebar rail, top utility bar with `Ctrl+K` quick jump, instant **Publish / Revalidate Live Web** button, and native **PWA Install** triggers in both the topbar and left rail.

---

## 1. Layout Shell & Theme Architecture

- **Persistent Sidebar Rail (Desktop collapsible / Mobile drawer):**
  - Brand Header (`0xchandru Admin`)
  - **Workspace:** `Overview`, `Analytics`
  - **Portfolio CMS:** `Projects & Case Studies`, `Media Library (R2)`, `Resume & Links`, `Site Status & Availability`
  - **Communications:** `Contact Enquiries`, `Email Inbox (Resend)`
  - **System:** `Security & Sessions`
  - Bottom Card: Signed-in admin profile (`Chandraprakash C`) + **Install Web App (PWA)** button.
- **Sticky Top Utility Bar:**
  - Page breadcrumb + title
  - **`Quick jump... Ctrl+K`** command palette
  - **Direct `Sync Live Web` pill button** (calls `POST /api/admin/revalidate` -> triggers Next.js on-demand ISR rebuild on `portfolio-web` so changes appear on `chandraprakash.me` within `< 1s`!)
  - **Crisp Theme Switcher (`Light` / `Dark` / `System`)** synced via `localStorage` (`0xchandru-admin-theme`) with zero flicker
  - **Topbar `Install App` PWA Button:** MUST share the global captured `beforeinstallprompt` event cleanly with the sidebar rail button so clicking `Install App` in the topbar **triggers the native Chromium install prompt directly** (only showing friendly fallback instructions on iOS Safari or browsers without `beforeinstallprompt`!)

---

## 2. Admin Modules (Upgraded Feature Parity + Portfolio Enhancements)

### Module 1: Overview Dashboard (`OverviewPage`)
- Live summary KPIs (Published Projects, Featured Count, Unread Enquiries, 7d Portfolio Views, Resume Downloads, R2 Storage Used).
- Quick action tiles (`+ New Project`, `Upload Media`, `Check Enquiries`, `View Live Site`).
- Recent recruiter enquiries & latest project click metrics.

### Module 2: Projects & Case Studies CMS (`ProjectsManagerPage`)
- **CRUD & Reordering:** Create, edit, publish/draft, toggle `featured` on `/`, drag-and-drop `sort_order`.
- **Honest Status Controls:** Dropdown (`Completed` | `Active Development` | `Infrastructure Lab`) + Category (`Full-Stack Web App`, `Backend / API`, `Data & Aggregation`, `Infrastructure Lab`).
- **Media Picker Integration:** Select compressed `.webp` cover image, multi-image gallery screenshots, and optional compressed demo `.mp4`/`.webm` video straight from the R2 Media Library modal (never raw unoptimized URLs!).
- **Split Markdown Case Study Editor:** Side-by-side live Markdown preview (`Problem`, `Architecture`, `API & Data Flow`, `Security Considerations`) with auto-slug generation, live character counter for SEO title (`<70` chars) & summary (`25–160` chars), GitHub URL, Live Demo URL, and Tech Stack chips (`React.js`, `Node.js`, `FastAPI`, `PostgreSQL`, `Redis`, etc.).
- **Safe Create/Update Payloads:** Strict client sanitization (`undefined`/empty checks, safe ID resolution — never read `item.id` without null-checking API response `{ project: ... }`).

### Module 3: R2 Media Library & Browser Compressor (`MediaLibraryPage` + `MediaPickerModal`)
- Full detail spec in [`06-MEDIA-COMPRESSION-AND-R2.md`](./06-MEDIA-COMPRESSION-AND-R2.md):
  - **Auto-Resize + Compress Before Upload:** Configurable target presets (`Project Cover 1280px WebP`, `Thumbnail 640px WebP`, `Hero/Banner 1600px WebP`, `Square Avatar 512px WebP`, `Custom max-width + quality`). Shows original vs resized dimensions & KB savings percentage live before upload!
  - **Browser Video Compression + Poster Frame Generation:** Client-side video transcoding/scaling (e.g. `<= 1080p` / `720p` MP4/WebM) with visible progress bar + automatic thumbnail capture.
  - **PDF Resume Upload:** Direct PDF upload slot cleanly tagged `resume-pdf` (zero compression loss, immutable or versioned filename).
  - **Mandatory Download Loader Feedback:** Every asset download button tracks `downloadingId` state and **instantly renders a crisp inline spinner + disabled state** (`Downloading...`) while streaming the blob, preventing accidental repeated clicks!
  - **Zero Undefined Crash Guards:** Safely validate array shapes and object keys (`asset?.id` / optional chaining) on upload/delete/pick responses.

### Module 4: Contact Enquiries & Resend Email Inbox (`EnquiriesPage` + `EmailInboxPage`)
- View recruiter/client enquiries submitted on `#contact` (`New`, `Replied`, `Archived`, `Spam`), filterable & searchable.
- One-click **"Reply via Resend"** pre-filled composer with customizable templates (e.g., `"Interview Availability"`, `"Project Discussion"`, `"Freelance Consultation"`).
- Dedicated **Email Inbox (Resend)**: Webhook receiver for inbound replies to custom domain/reply address (`chandraprakash@chandraprakash.me`), threaded view, sent logs, attachments support via R2.

### Module 5: Portfolio Analytics (`AnalyticsPage`)
- **Privacy-First Internal Telemetry (Zero invasive fingerprinting):**
  - 7d / 30d / 90d page view charts (Recharts or crisp lightweight SVG charts adapting dynamically to Dark/Light theme tokens).
  - Top Referrers (`github.com`, `google.com`, `linkedin.com`, `bing.com`, `direct`).
  - **Project Engagement Leaderboard:** Most clicked project cards, Case Study drawer opens vs `/projects/[slug]` deep reads, GitHub link click-through rate, Resume PDF downloads.
  - Geographic country/region breakdown & Desktop vs Mobile share.

### Module 6: Site Controls & Availability (`SettingsPage`)
- **Only genuinely dynamic settings (no bloated hero/copy CMS overriding static speed):**
  - `availability_badge`: Toggle `Open to Opportunities` / `Building / Selective` / `Hidden` + custom short label (`"Open to Full-Stack Roles"`).
  - `resume_pdf_url`: Linked to uploaded R2 Resume asset.
  - `announcement_strip` (optional subtle top notice if needed, disabled by default for minimal look).
  - `social_links`: GitHub, TryHackMe, LinkedIn, Email (`https://chandraprakash.me` quick links).

### Module 7: Security & Devices (`SecurityPage`)
- Displays active & recent admin login sessions (timestamp, IP, browser/OS derived safely, current session indicator) + one-click **"Sign Out All Other Sessions"** + rate-limit event log (reinforcing Chandraprakash's security-conscious engineering standards!).
