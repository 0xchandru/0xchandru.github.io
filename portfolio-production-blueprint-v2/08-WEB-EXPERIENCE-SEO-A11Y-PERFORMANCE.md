# Public Web Experience, Exact Migration, SEO, Accessibility and Performance

## 1. Visual source-of-truth rule

The existing traditional HTML/CSS/JavaScript website is the public site's design specification. This is a migration, not a redesign. The agent must inspect source files and live behaviour before creating React components.

### Mandatory audit inventory

Record:

- HTML entry points and all sections/routes.
- CSS files, CSS variables, fonts, breakpoints, pseudo-elements, stacking contexts and layout constraints.
- JavaScript entry points, global functions, selectors, event handlers, state transitions and animation orchestration.
- Three.js/WebGL scenes, geometries, materials, textures, shaders, cameras, renderers, controls and asset paths.
- GSAP timelines, ScrollTrigger registrations, smooth scrolling, custom cursors, transitions and observers.
- Images, video, SVG, 3D models, audio (if present), icons and licensed asset sources.
- Desktop, tablet and mobile differences.
- Interactive states such as navigation open/closed, hover, loading, scroll positions, modals, form validation and theme modes.

Create a baseline report with file paths and a migration mapping from each legacy section/script to the proposed Next.js component/module.

## 2. Migration approach

- Keep the legacy project runnable and create a Git branch/backup before changes.
- Reuse the original CSS and JS where practical; do not blindly translate every style into Tailwind.
- Preserve class names and data attributes referenced by legacy code.
- Use Next.js App Router and Server Components by default.
- Put DOM, WebGL, GSAP and browser-only dependencies behind client component boundaries. Use dynamic import with SSR disabled only for components that genuinely require browser APIs.
- Preserve the original component hierarchy/DOM when this is important to CSS selectors and animation logic.
- Use `useLayoutEffect` only where layout measurement before paint is required; otherwise use `useEffect`.
- Use `gsap.context()`/scoped selectors and revert/kill timelines, ScrollTriggers, observers, listeners, RAFs and WebGL resources during cleanup.
- React Strict Mode can expose duplicate initialization. Test in development and production; do not solve duplicate effects by disabling Strict Mode without proof.
- Prevent duplicate Three.js renderers/canvases on navigation, route remount or hot reload. Dispose geometries, materials, textures and renderer resources.
- Maintain animation order/timing/easing. Do not replace real 3D with a flat image or an arbitrary R3F rewrite.
- Keep animation design intact while respecting `prefers-reduced-motion`; provide a considered reduced-motion mode instead of simply making content invisible.
- Load heavy 3D assets when needed and provide a graceful fallback for unsupported devices, without changing the default experience on supported devices.
- Preserve image crop, typography, line height, letter spacing, section spacing, gradients, shadows, borders, blur, responsive layout and sticky behaviour.

## 3. Visual regression acceptance

Capture original and migrated builds at the same viewport, device pixel ratio, font readiness, scroll location and animation frame/state. Suggested baseline viewports:

- Desktop: 1440 × 900.
- Laptop/tablet: 1024 × 768.
- Mobile: 390 × 844 and a second narrower viewport based on the original site's actual breakpoints.

Also compare every relevant breakpoint and state discovered in Phase 0. Use Playwright screenshots, pixel-diff overlays and manual review. Mask only genuinely nondeterministic regions (e.g. a changing timestamp), not layout differences. Wait for fonts, assets and animations to reach deterministic states. Record differences and fix them before adding CMS changes.

Visual parity exit gate:

- All original sections and visible elements are accounted for.
- No missing/cropped/duplicated content.
- No material spacing, type, colour, image or layout drift.
- Original animation behaviour, interaction states and responsive transitions work.
- No hydration warnings, console errors, duplicate listeners, duplicate canvases or memory leaks.

Pixel-perfect cannot be asserted from one screenshot; the test suite must compare multiple breakpoints and interactive states.

## 4. Route architecture

Required:

- `/` — flagship single-page portfolio.
- `/projects` — optional full archive if project count warrants it.
- `/projects/[slug]` — shareable SEO-friendly case studies.
- `/privacy` — accurate privacy policy.
- `/accessibility` — accessibility statement/contact path where appropriate.
- `not-found` and error boundaries.

Do not introduce routes that the original design does not need merely to make the app appear larger. Keep the landing-page experience intact.

## 5. Dynamic CMS and resilience

- Hero name/handle/tagline/about/skills/education can render from typed static profile data first to avoid API latency and preserve the original first render.
- Projects, case studies, experience, certificates, socials, resume and availability can be dynamically loaded from the public API.
- Public API returns only published records and safe public fields.
- Use versioned cache tags and revalidation. Publishing should invalidate affected tags through a signed server-to-server request.
- Keep a last-known-good validated snapshot (generated/updated through a controlled workflow) for public content. If API is unavailable, use the snapshot without an alarming error banner.
- If a snapshot is stale, prefer a clear operational log/metric over a public error if the public content remains safe and valid.
- Never serve draft content from cache, static params, fallback snapshots or search metadata.
- Do not promise a fixed sub-second publish time. Display actual publishing/revalidation status and handle failures/retries.

## 6. Job-seeking availability

- Database and static default: OFF.
- When enabled, display the configured label (default `Open to Full-Stack Opportunities`).
- When disabled, omit the entire badge/pill. Never display “Not seeking”, “Unavailable”, “Closed” or a negative alternative.
- The public first render must use the known default/fallback to avoid layout shift; the admin toggle triggers API update and revalidation.

## 7. SEO and discovery

### Required

- Unique page title and useful meta description per indexable route.
- Canonical URL per route on `https://chandraprakash.me`.
- Open Graph and social sharing metadata with real image assets and alt text.
- `sitemap.xml` containing only canonical, indexable, published public routes.
- `robots.txt` allows public pages and blocks `/admin` paths if they ever share the domain; the separate admin host should use `noindex` and authentication.
- Redirect `www` to the canonical apex host.
- Correct HTTP status codes, stable slugs, redirect records on slug change and no duplicate canonical variants.
- Server-rendered meaningful text; do not rely only on client-side metadata injection.
- JSON-LD only for facts visible and accurate on the page.
- Verify Search Console and Bing Webmaster Tools after domain launch; use IndexNow only if applicable and correctly configured.

### Structured data

Use `Person` with accurate `name`, `alternateName`, `url`, `sameAs`, `image` only when a real profile image exists, and factual description. Use `ProfilePage` only on a route whose primary focus is the individual profile and follows Google's guidelines. Use `SoftwareSourceCode` for actual project case-study routes only when properties are supported by the project record. Add `BreadcrumbList` where breadcrumb UI exists.

Google does not guarantee rich-result display from structured data. Never write copy claiming structured data guarantees Knowledge Graph inclusion or AI-engine ranking.

### Correct the older SEO instructions

- Do not use `<meta name="keywords">` as a Google ranking tactic; Google says it ignores the meta-keywords tag.
- Use descriptive `alt` text for informative images. Decorative images should use `alt=""`; do not force meaningless alt text onto decoration.
- Do not add `FAQPage` JSON-LD unless real FAQ content is visible and the markup is eligible under current guidelines. FAQ rich result visibility is restricted; do not add it merely to chase search features.
- `llms.txt` / `llms-full.txt` may be maintained as experimental machine-readable context. Do not claim they guarantee indexing, AI answer citations or ranking.
- Alias variants may be used as `alternateName` when they genuinely identify the owner; do not keyword-stuff visible copy or metadata.
- Titles/descriptions should be compelling and accurate. Character lengths are editorial guidelines, not ranking guarantees.

## 8. Accessibility

Target WCAG 2.2 AA for public site and admin:

- keyboard-operable navigation, menus, dialogs and forms;
- visible focus indicators and logical focus order;
- semantic HTML and heading hierarchy;
- meaningful form labels and accessible validation summaries;
- sufficient contrast and non-colour-only status indicators;
- reduced-motion support;
- accessible captions/transcripts where media requires them;
- screen-reader announcements for form result/loading states;
- no keyboard traps, except properly managed modal focus.

Automate with axe-core and manually test keyboard and screen-reader-critical flows.

## 9. Performance and Core Web Vitals

Use Core Web Vitals field targets as the user-experience objective at the 75th percentile: LCP ≤ 2.5 s, INP ≤ 200 ms and CLS ≤ 0.1. These are targets to measure, not guarantees.

- Keep hero/profile content server-rendered or statically available.
- Avoid shipping the whole animation stack in the initial JS bundle if a scene can be lazy-loaded without changing the initial design.
- Preload only critical fonts/assets; avoid over-preloading every 3D resource.
- Set explicit image/video dimensions or aspect ratio to prevent layout shifts.
- Use modern image formats only after quality/cross-browser verification.
- Use `next/image` only where it preserves the existing crop and loading behaviour; direct static assets are acceptable when legacy behaviour requires them.
- Avoid expensive render loops when a scene is hidden or off-screen; pause/resume carefully.
- Measure actual desktop/mobile performance with Lighthouse and field data after launch.
- Do not sacrifice visual fidelity to hit an arbitrary bundle-size number; optimize the loading strategy and profile the real bottleneck.
