# 03 — World-Class Design System, Dark/Light Themes & Full-Stack Visuals

> **Design North Star:** Think **Anthropic (Claude)** warmth + **OpenAI (ChatGPT)** clarity + **Linear / Vercel** engineering precision.
> **Anti-Pattern Guardrail:** Zero cheesy green Matrix falling text, zero dark-purple cyberpunk glow clichés, zero fake `95% React` skill bars. Let clean typography, layered neutral depth, razor-sharp hairlines, and tactile engineering components flex your craft.

---

## 1. Dual Theme Color Tokens (Web & Admin Parity)

Both `apps/portfolio-web` and `apps/portfolio-admin` implement full **Light Mode**, **Dark Mode**, and **System Sync**, persisted cleanly in `localStorage` (`0xchandru-theme`) with an **inline pre-hydration `<script>`** in `<head>` so switching or reloading **never flickers**.

> Exact copy-ready CSS tokens live in [`starters/theme-tokens.css`](./starters/theme-tokens.css).

### Dark Mode Palette (Default or Toggleable — Enterprise Obsidian Charcoal)
- **Canvas Background (`--bg-canvas`):** `#0B0C0F` (deep neutral obsidian — inspired by ChatGPT/Linear/Vercel; never pure `#000000` harshness)
- **Elevated Surface / Card (`--bg-surface`):** `#121419` (clean contrast above `#0B0C0F`)
- **Subtle / Code Surface (`--bg-muted`):** `#191C23`
- **Overlay / Popover / Command Palette (`--bg-overlay`):** `#1E222B`
- **Hairline Border (`--border-subtle`):** `rgba(255, 255, 255, 0.08)` | Strong hover border: `rgba(255, 255, 255, 0.16)`
- **Primary Ink (`--text-primary`):** `#F4F4F6`
- **Secondary Ink (`--text-secondary`):** `#A1A7B3`
- **Muted Label / Meta (`--text-muted`):** `#6F7685`
- **Primary Accent (`--accent`):** `#38BDF8` (crisp Sky/Cyan engineering accent) OR subtle Emerald online status `#10B981` + Amber status `#F59E0B` for subtle highlights (restrained — max 5% of viewport!)

### Light Mode Palette (Crisp Editorial Daylight)
- **Canvas Background (`--bg-canvas`):** `#FAFAF9` (warm Anthropic-inspired crisp alabaster paper)
- **Elevated Surface / Card (`--bg-surface`):** `#FFFFFF`
- **Subtle / Code Surface (`--bg-muted`):** `#F3F4F6`
- **Hairline Border (`--border-subtle`):** `#E4E4E7` | Strong hover border: `#D4D4D8`
- **Primary Ink (`--text-primary`):** `#09090B`
- **Secondary Ink (`--text-secondary`):** `#52525B`
- **Muted Label / Meta (`--text-muted`):** `#71717A`
- **Primary Accent (`--accent`):** `#0284C7` (high-contrast Sky-600 — WCAG AA compliant against white)

### Smooth Theme Transition UX
- Crisp animated Sun/Moon/Monitor pill or segmented toggle in header navbar (Web) & top bar (Admin).
- Also synced into the `Ctrl+K` Command Palette (`Toggle Light / Dark Mode`).
- Add brief smooth transition *only* on toggle click (remove globally during idle/scroll so performance stays at 60/120fps).

---

## 2. Typography Scale

| Role | Font Family | Characteristics |
| :--- | :--- | :--- |
| **Display & Headings** | `Geist` or `Plus Jakarta Sans` (`next/font`) | Tight negative tracking (`-0.025em`), bold architectural clarity |
| **Body UI & Copy** | `Inter` (`next/font`) | High x-height readability across dense technical copy |
| **Code, API Paths, Terminal, Badges, Handles** | `JetBrains Mono` (`next/font`) | Crisp ligatures for `0xchandru`, `/api/v1/enrich`, `PostgreSQL`, `8.01 CGPA` |

---

## 3. High-Impact "Flex I Am a Full-Stack Developer" Hero & Visuals

Instead of a static plain bio card, structure the Hero right column (desktop) / interactive widget as a **Live Full-Stack Stack Inspector** that proves your end-to-end depth at a glance:

### Interactive Full-Stack Architecture Card (Hero Right Pane)
Users/recruiters can click 4 crisp tabs directly inside a sleek macOS/Linear-style code-and-architecture surface:
1. **`01 · UI Layer (React / Next.js)`**: Shows clean interactive mini-preview of a stateful triage/status component (`0xchandru/ui`, live filter pill click!)
2. **`02 · API Route (Node / FastAPI)`**: Displays syntax-highlighted async handler (`POST /api/v1/indicators/enrich`, `Promise.all` / `asyncio.gather` pattern)
3. **`03 · Data & Cache (PostgreSQL + Redis)`**: Clean visual schema snippet (`projects`, `events`, cache TTL flow diagram)
4. **`04 · Security & Edge (R2 + Auth)`**: Compact defense-in-depth checklist badge (`Zod + Rate Limit + JWT + RLS + Signed R2 URLs`)

Why this works brilliantly:
- A non-technical recruiter sees a polished, interactive, modern engineering showcase.
- A Lead Engineer / CTO immediately clicks a tab and recognizes real full-stack literacy (`asyncio`, `PostgreSQL`, `Redis`, `RLS`, `Zod`).
- Zero heavy 3D WebGL libraries needed — loads instantly in `<10KB` JS and runs at smooth 120fps!

### Bento Grid Capabilities & Architecture Visuals
- Clean asymmetric **Bento Grid** for the About & Engineering Approach section:
  - **Tile A (Engineering Narrative & Tagline):** Editorial bio + education pill (`B.Sc. CS · MKU · CGPA 8.01 · 2026`).
  - **Tile B (End-to-End Flow Mini-Diagram):** Crisp SVG pipeline `Client UI -> API Gateway -> Validation/Auth -> Postgres/Redis -> R2 CDN`.
  - **Tile C (Verified Certifications):** Crisp minimal badges for Google, IBM, TryHackMe (`0xchandru`).
  - **Tile D (Security-Conscious Edge):** Compact note explaining how Blue Team / SIEM / Burp knowledge informs safer production code — without overriding your primary Full-Stack identity!

---

## 4. Command Palette (`Ctrl+K` / `Cmd+K`) — Developer Delight

Accessible from a clean pill hint in the navbar (`Search / Jump ⌘K`) on **both** `portfolio-web` and `portfolio-admin`:
- **On Web:**
  - Jump instantly to `#projects`, `#skills`, `#about`, `#contact`
  - Open any project case study (`SecOps Console`, `ThreatLens`, `SOC Home Lab`)
  - Copy email (`chandraprakash.codes@gmail.com`) with toast confirmation
  - Open `GitHub (0xchandru)` / `TryHackMe` / `Download Resume PDF`
  - Toggle `Dark / Light / System` theme instantly
- **On Admin:**
  - Jump to Overview, Projects CMS, Media Library, Enquiries, Email Inbox, Analytics, Settings, Security
  - Trigger `"New Project"`, `"Upload Media"`, or `"Publish / Sync Live Site"`

---

## 5. Smooth Scrolling & Scroll Choreography

- **Scroll Engine:** Use native smooth scroll (`html { scroll-behavior: smooth; }`) or lightweight **Lenis** on desktop (optional — test zero interference with sticky headers and mobile touch momentum) paired with clean `IntersectionObserver` **staggered reveal animations** (`transform: translateY(14px)` -> `0`, `opacity: 0` -> `1`, GPU-only composited!).
- **Strict Viewport Rule:**
  - Never trigger count-ups or reveals when `1px` peeks off-screen (`threshold: 0.25–0.45` with negative bottom margin so content animates visibly in the center of the viewport).
  - Respect `@media (prefers-reduced-motion: reduce)` everywhere: instantly render final positions/values with zero motion.
  - Use `tabular-nums` on any numeric badge, GPA (`8.01`), or analytics counter so widths never jitter.
