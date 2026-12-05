# 07 — World-Class SEO, GEO (Generative Engine Optimization) & AEO Blueprint

> **Goal:** Make Search Engines (Google, Bing) AND AI Answer Engines (Google AI Overviews, ChatGPT Search, Perplexity, Claude) resolve every query for **`Chandraprakash C`**, **`0xchandru`**, **`chandraprakash`**, **`chandrapraksh`**, **`chandru`**, and Tamil **`சந்திரபிரகாஷ்`** authoritatively to `https://chandraprakash.me` — while keeping the visible website UI **100% English**.

---

## 1. Strict On-Page Technical SEO Guardrails (Zero Search Console Errors)

| Signal | Hard Rule | Applied Example for `/` |
| :--- | :--- | :--- |
| **`<title>` Length** | **Strictly `< 70` characters** (sweet spot `50–65`) + unique per route | `Chandraprakash C (0xchandru) — Full-Stack Developer` (`50 chars`) |
| **`<meta name="description">`** | **Strictly `25–160` characters** (sweet spot `125–155`), compelling & factual | `Full-Stack Developer building scalable web apps with React, Next.js, TypeScript, Node.js, FastAPI, PostgreSQL & Redis. Portfolio of Chandraprakash C (0xchandru).` (`160 chars` — keep `<= 158` in code!) |
| **Canonical & Hreflang** | Self-referencing canonical (`https://chandraprakash.me/...`), `<html lang="en">` | `https://chandraprakash.me/` |
| **Image `alt` Rule** | **ZERO empty `alt=""` on `<img>` elements.** Every rendered `<img>` MUST carry concise descriptive `alt` text (hide duplicate decorative mirrors cleanly via wrapper CSS or `<picture>`, never `alt=""`!). | `alt="SecOps Console full-stack alert triage dashboard UI screenshot"` |
| **Heading Hierarchy** | Exactly one `<h1>` per page; sequential `h1 -> h2 -> h3` | `h1`: `Chandraprakash C` / Role |
| **Automatic Title/Desc Clamping** | Helper `buildPageMetadata()` enforces `< 70` chars title & `25–160` chars description even on dynamic `/projects/[slug]` routes! | Zero Search Console / Bing Webmaster length errors ever |

---

## 2. Alias Keyword & Multilingual Entity Strategy (Invisible UI Impact, Maximum Discovery)

Since the visible UI is strictly **English**, place search variations cleanly inside metadata & structured entity maps:
1. **`Person` JSON-LD `alternateName` array (most powerful AI signal):**
   ```json
   "name": "Chandraprakash C",
   "alternateName": [
     "0xchandru",
     "Chandraprakash",
     "Chandrapraksh",
     "Chandru",
     "சந்திரபிரகாஷ்",
     "சந்திரபிரகாஷ் C"
   ]
   ```
   This explicitly tells Google's Knowledge Graph & LLMs that `0xchandru`, `Chandru`, typo `Chandrapraksh`, and Tamil `சந்திரபிரகாஷ்` all refer to the **same canonical Person entity**: **Chandraprakash C** (`https://chandraprakash.me`).
2. **`<meta name="keywords">` cleanly included:**
   `Chandraprakash C, 0xchandru, chandraprakash, chandrapraksh, chandru, சந்திரபிரகாஷ், Full-Stack Developer, React Developer, Next.js Developer, Node.js Developer, Python FastAPI Developer, Tamil Nadu Software Developer, Dindigul Developer, SecOps Console, ThreatLens`
3. **`sameAs` Identity Verification Graph:**
   Link every authoritative external profile in `Person.sameAs` (`https://github.com/0xchandru`, `https://tryhackme.com/p/0xchandru`, plus LinkedIn once connected in Admin) — and conversely put `https://chandraprakash.me` on your GitHub profile README, GitHub bio, and TryHackMe bio so bidirectional entity confirmation locks in!
4. **Structured `ProfilePage` + `WebSite` + `SoftwareSourceCode` Schema:**
   - Root `/` uses `ProfilePage` (`mainEntity: { '@id': 'https://chandraprakash.me/#person' }`) + `WebSite` + `FAQPage` (answering canonical questions like `"Who is Chandraprakash C (0xchandru)?"`, `"What technologies does Chandraprakash C work with?"`, `"What projects has 0xchandru built?"`).
   - Each project `/projects/[slug]` emits `SoftwareSourceCode` (`name`, `codeRepository`, `programmingLanguage`, `runtimePlatform`, `author: { '@id': '.../#person' }`, `description`) + `BreadcrumbList`.

---

## 3. GEO / AEO (`llms.txt` & `llms-full.txt` + Speakable Facts)

Ready-to-deploy templates are included in [`starters/llms.txt`](./starters/llms.txt) and [`starters/llms-full.txt`](./starters/llms-full.txt):
- Serve `/llms.txt` and `/llms-full.txt` from `apps/portfolio-web/public/` with `Content-Type: text/plain; charset=utf-8` + `<link rel="alternate" type="text/plain" href="https://chandraprakash.me/llms.txt" />` in `<head>` + `Link: </llms.txt>; rel="alternate"; type="text/plain"` HTTP response header.
- Explicitly position `Chandraprakash C (0xchandru)` first and foremost as a **Full-Stack Developer**, presenting Blue Team / SIEM familiarity strictly as security-conscious engineering context, with zero fabricated claims.
- Include clear `[data-aeo-summary="true"]` paragraphs on `/` + `SpeakableSpecification` in `WebPage` JSON-LD so Answer Engines extract exact factual definitions verbatim.

---

## 4. Crawling, Indexing & Sitemaps

- **`sitemap.xml`:** Dynamically merges static routes (`/`, `/projects`) with all published `/projects/[slug]` rows from `portfolio-api` cleanly (`changeFrequency`, `priority: 1.0` for `/`, `0.85` for `/projects/[slug]`, safe fallback to default seeded slugs if API times out).
- **`robots.txt`:** Explicitly allows `/`, `/projects/`, `/llms.txt`, `/llms-full.txt`; blocks `/api/` and private routes; points cleanly to `https://chandraprakash.me/sitemap.xml`.
- **IndexNow Endpoint (`/<indexnow-key>.txt` + API helper):** Trigger instant Bing/Yandex IndexNow ping from `portfolio-admin` whenever you publish or update a project case study!
- **Dynamic OpenGraph Image (`/opengraph-image.tsx` + `/projects/[slug]/opengraph-image.tsx`):** Auto-render crisp dark-mode editorial OG social cards (`1200x630`) showing `Chandraprakash C · 0xchandru · Full-Stack Developer` and project tech badges when shared on LinkedIn, X, WhatsApp, or Discord!
