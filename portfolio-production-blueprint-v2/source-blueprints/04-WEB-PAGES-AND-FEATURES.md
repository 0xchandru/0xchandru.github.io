# 04 — Public Web Routes, One-Page IA & User Experience (`apps/portfolio-web`)

---

## 1. Page Architecture Summary

1. **`/` (Flagship Single-Page Portfolio — 95% of User Journey):**
   Every essential section sits cleanly on `/` in logical recruiter-friendly order.
2. **`/projects/[slug]` (Project Deep-Dive Case Study):**
   Dedicated SEO-friendly, shareable page for each featured or archived project (`secops-console`, `threatlens`, `soc-home-lab`, plus any dynamic projects created in Admin).
3. **`/projects` (Optional Full Archive Grid):**
   Links cleanly if total published projects grow past 6, providing category filtering (`All`, `Full-Stack`, `Backend / API`, `Infrastructure Lab`) and stack search.

---

## 2. Section-by-Section Flow on `/`

### Top Sticky Glass Header
- Left: Crisp SVG monogram + wordmark (`0xchandru` / `Chandraprakash C`) — adaptive across Light & Dark mode.
- Center: Clean single-line links (`Projects`, `Skills`, `About`, `Contact`).
- Right:
  - `⌘K` Command Palette trigger button (desktop)
  - Light / Dark Mode toggle pill (always 1-click accessible)
  - Subtle **Resume** / **Get in Touch** pill CTA
  - **Mobile UX:** Compact top bar + responsive slide-out menu OR bottom quick bar, ensuring touch targets `>= 44x44px`.

### Section 1: Hero (`#top`, Static — 0ms Render)
- Left column:
  - Availability pill (live green dot if `open_to_work` is enabled, defaults statically cleanly so zero layout shift).
  - Name & Handle lockup (`Chandraprakash C` · `@0xchandru`).
  - Role & Headline: `Full-Stack Developer building scalable, reliable digital experiences.`
  - Crisp 2-line positioning paragraph (`React, Next.js, TypeScript, Node.js, Python/FastAPI, PostgreSQL & Redis`).
  - Action row: `View Projects` button, `Contact Me` button, `Download Resume` button (pulls latest dynamic PDF link from R2 if set, graceful hide/fallback otherwise), plus icon links to GitHub & TryHackMe.
- Right column:
  - **Interactive Full-Stack Stack Inspector** (`01 UI` / `02 API` / `03 DB` / `04 Edge`) as specified in `03-DESIGN-SYSTEM-DARK-LIGHT.md`.

### Section 2: Featured Projects (`#projects`, Dynamic with Static-First Fallback)
- Header bar: `"Selected Engineering Work"` + category filter pills (`All`, `Full-Stack Apps`, `Infrastructure Lab`) + link to `/projects` if > 4 projects exist.
- Uniform Bento / Editorial Cards grid (`1 col` mobile, `2 cols` tablet/desktop, featured spotlight for #1 or balanced 3-card row on desktop):
  - Clean `16:10` `.webp` screenshot or subtle interactive demo video preview (lazy-loaded with fade-in & fallback placeholder).
  - Top row: Status pill (`Full-Stack App` / `Active Development` / `Telemetry Lab`) — clear honesty per profile instruction #9!
  - Title (`SecOps Console`, `ThreatLens`, `SOC Home Lab`) + 2-line architectural summary.
  - Tech stack pills (`React.js`, `Node.js`, `PostgreSQL`, `Redis` — max 5 shown cleanly, `+N` tooltip).
  - Bottom action bar:
    - `Architecture & Case Study` -> opens fast **Slide-Over Case Study Drawer** right on `/` (zero navigation interruption!) OR links to `/projects/[slug]`.
    - `GitHub Source` external icon link -> opens repo directly.
    - `Live Demo` button (shown automatically only when `live_url` is set in Admin).

### Section 3: Technical Stack & Engineering Capabilities (`#skills`, Static — 0ms)
- Structured 6-group clean grid (`Frontend`, `Backend & APIs`, `Databases & Cache`, `Cloud & DevOps`, `Scripting`, and subtle separated callout card for `Security-Conscious Edge` listing SIEM/Blue Team fundamentals cleanly as an engineering multiplier).
- Hovering a technology highlights its related project(s) subtly (e.g., hovering `FastAPI` highlights `ThreatLens` chip!).

### Section 4: About, Engineering Approach, Education & Certifications (`#about`, Static — 0ms)
- **Editorial Bento Split:**
  - Personal engineering introduction & problem-solving mindset (full lifecycle from idea -> API/DB architecture -> responsive UI -> DNS/Vercel/Cloud deployment).
  - **Education Card:** `B.Sc. Computer Science`, `G.T.N. Arts College, Dindigul`, `Madurai Kamaraj University`, `2023 – 2026`, `CGPA 8.01`.
  - **Certifications List:** Clean verified cards for `Google Cybersecurity Professional Certificate`, `IBM Cybersecurity Analyst Professional Certificate`, `IBM Cybersecurity Fundamentals`, `TryHackMe SOC Level 1` (with outbound profile link).

### Section 5: Direct Contact & Enquiry (`#contact`, Dynamic Submission + Static Direct Links)
- Two-column clean split:
  - Left: Direct contact cards with one-click copy (`chandraprakash.codes@gmail.com`), `GitHub (@0xchandru)`, `TryHackMe (@0xchandru)`, `Tamil Nadu, India`.
  - Right: Fast, accessible contact form (`Name`, `Email`, `Company / Subject`, `Message`) validated client-side & server-side (Zod), submitted to `POST /api/public/contact`:
    - Sends instant confirmation + owner notification email via Resend.
    - Stores message inside `contact_enquiries` in Supabase so you can inspect & reply directly from `portfolio-admin`!
    - Clear inline loading spinner, success banner, and friendly validation errors.

### Footer
- Clean single-row / compact editorial footer: `© 2026 Chandraprakash C (0xchandru)`, quick anchor links, RSS/`llms.txt` subtle link, Light/Dark toggle reminder, and Back-to-Top button.

---

## 3. `/projects/[slug]` Deep-Dive Page Spec

Each project page dynamically renders clean engineering documentation authored in Markdown in Admin (`case_study_md`):
- Breadcrumb (`Home / Projects / ThreatLens`)
- Hero header: Title, Category, Status badge (`Completed` / `Ongoing` / `Lab`), Stack badges, GitHub CTA, Live Demo CTA (if present)
- Rich R2 Media Gallery (compressed `.webp` screenshots with Lightbox full-screen zoom + optional compressed `.mp4`/`.webm` walkthrough player)
- Structured Case Study Sections:
  1. Problem & Goal
  2. System Architecture & Data Flow
  3. Technical Decisions & Trade-offs (e.g., why `asyncio` concurrent enrichment or Redis caching)
  4. Security & Reliability Considerations
- Next / Previous Project navigation links (`prefetch` enabled).
- Full `SoftwareSourceCode` + `BreadcrumbList` JSON-LD for Google & AI discovery.

---

## 4. Web PWA & Reliability Specs

- Clean `/manifest.webmanifest` + `/sw.js` with `Network-First` navigation strategy (never serve stale broken HTML), offline fallback screen, and **no forced app install nag banner** on the public portfolio (keep public browsing frictionless; reserve prominent PWA install tools for `portfolio-admin`).
