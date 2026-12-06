# Analytics Page — Complete Architecture, Components, OAuth Proxy & Reference Blueprint

> Self-contained, production-ready specification for building a **9-tab Google Analytics 4 (GA4) + Realtime Analytics Dashboard** inside any React/Vite or Next.js Admin Portal backed by an authenticated serverless proxy (e.g., Supabase Edge Function or Node API) with encrypted server-side OAuth 2.0 tokens, custom zero-dependency SVG charts, interactive world map, SWR caching, and CSV export.

---

## 1. End-to-End System Architecture

```text
[Public Website (Next.js / React)]
  AnalyticsTracker.tsx + lib/analytics.ts (gtag.js, deduplicated SPA page_view + custom trackEvent)
          │
          ▼  (telemetry sent to Google Analytics 4 Property)
[GA4 Data API v1beta (:batchRunReports) + Realtime API (:runRealtimeReport)]
          ▲
          │  (Server-side OAuth 2.0 Bearer Token; auto-refreshed 120s before expiry)
[Backend / Edge Proxy: /functions/v1/ga4-analytics (or /api/admin/ga4)]
  ├── index.ts  (Router, Admin JWT verify, OAuth start/callback/disconnect, CORS, 10m/30s cache + in-flight dedupe)
  ├── crypto.ts (AES-GCM 256-bit token encryption + HMAC-SHA256 OAuth state signing)
  └── ga4.ts    (Timezone date presets, dimension andGroup filters, batched reports + realtime parser)
          │
          ▼  (Encrypted refresh_token + cached access_token stored server-side only)
[PostgreSQL Table: public.ga4_oauth_connections] (RLS enabled, all anon/authenticated privileges revoked)
          ▲
          │  (Authenticated Admin JWT + API key via ga4Edge client with automatic session refresh retry)
[Admin Portal Analytics Module]
  ├── AnalyticsPage.tsx     (9 tabs, SWR memory + localStorage cache, range & dimension filters, CSV export, OAuth UI)
  ├── AnalyticsCharts.tsx   (TrendLineChart, DonutChartCard, HorizontalBarList, RealtimeMinuteChart)
  ├── WorldVisitorMap.tsx   (Lazy-loaded equirectangular SVG map with scaled interactive markers)
  └── AnalyticsSkeleton.tsx (Exact layout-matched loading placeholder)
```

---

## 2. Database Schema (`ga4_oauth_connections` Migration)

Encrypt OAuth refresh/access tokens on the server and block all direct browser/client table access:

```sql
CREATE TABLE IF NOT EXISTS public.ga4_oauth_connections (
  id                      TEXT PRIMARY KEY DEFAULT 'default',
  property_id             TEXT NOT NULL,
  refresh_token_enc       TEXT NOT NULL,
  access_token_enc        TEXT NOT NULL DEFAULT '',
  access_token_expires_at TIMESTAMPTZ,
  scope                   TEXT NOT NULL DEFAULT 'https://www.googleapis.com/auth/analytics.readonly',
  connected_by            UUID NULL,
  connected_by_email      TEXT NOT NULL DEFAULT '',
  created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.ga4_oauth_connections ENABLE ROW LEVEL SECURITY;

-- Zero client exposure: only backend service_role reads/writes tokens
REVOKE ALL ON public.ga4_oauth_connections FROM PUBLIC, anon, authenticated;
```

---

## 3. Public Website Tracking Layer (`web`)

### `lib/analytics.ts`
- Read Measurement ID from env (`NEXT_PUBLIC_GA4_MEASUREMENT_ID`).
- Initialize `window.dataLayer` and `window.gtag` safely before script load.
- Deduplicate consecutive identical `page_view` dispatches using a `lastTrackedUrl` guard (`if (lastTrackedUrl === url) return`).
- Provide helpers:
  - `trackPageView(url: string)` -> `window.gtag?.('event', 'page_view', { page_path: url, page_location: window.location.href, page_title: document.title, send_to: GA4_ID })`
  - `trackEvent(eventName: string, params?: Record<string, unknown>)` -> tracks custom interactions (e.g., `project_open`, `resume_download`, `contact_submit`, `outbound_click`).

### `components/AnalyticsTracker.tsx`
- Load `https://www.googletagmanager.com/gtag/js?id=${GA4_ID}` with `strategy="afterInteractive"`.
- Configure gtag with `send_page_view: false` (prevents double initial hit) and `anonymize_ip: true`.
- Listen to router `pathname` + `searchParams` changes cleanly to call `trackPageView(fullPath)`.
- Keep scroll/hash restoration intact on `popstate` (Back/Forward browser navigation must not reset scroll position blindly).

---

## 4. Secure Server / Edge Proxy Architecture

### Required Secrets (Backend / Edge Environment)
- `GOOGLE_CLIENT_ID` (Google Cloud OAuth 2.0 Web Application Client ID)
- `GOOGLE_CLIENT_SECRET` (Google Cloud OAuth 2.0 Client Secret)
- `GA4_PROPERTY_ID` (Numeric Property ID only, `5–16` digits; strip any `properties/` prefix)
- `GA4_TOKEN_ENCRYPTION_KEY` (Master secret for Web Crypto `SHA-256` -> `AES-GCM` & `HMAC-SHA256` key derivation)
- `ADMIN_SITE_URL` + strict `ALLOWED_ADMIN_ORIGINS` Set for CORS + safe post-OAuth redirects

### Proxy Routes
1. **`GET /callback` (Public browser redirect from Google):**
   - Verifies `HMAC-SHA256` signed `state` payload (`uid`, `email`, `returnOrigin`, `nonce`, `exp` <= 10 min) and checks `returnOrigin` against `ALLOWED_ADMIN_ORIGINS`.
   - Verifies referenced admin account is still active and holds `admin` or `super_admin` role.
   - Exchanges authorization `code` with `https://oauth2.googleapis.com/token` using `authorization_code` grant.
   - Encrypts `refresh_token` and `access_token` (`iv_base64url.cipher_base64url` via 12-byte random IV `AES-GCM`), upserts `ga4_oauth_connections`, clears `reportCache`, redirects to `${returnOrigin}/analytics?ga4_connected=1` (or `?ga4_error=...`).
2. **`GET /status` (Admin JWT required):**
   - Reports readiness flags (`secretsReady`, `migrationRequired`, `hasClientId`, `hasClientSecret`, `hasPropertyId`, `connected`, `connectedByEmail`, `connectedAt`, `redirectUri`, `measurementId`, `timezone`) without leaking any secrets.
3. **`POST /oauth/start` (Admin / Super Admin JWT required):**
   - Generates HMAC-signed `stateToken` and returns Google OAuth URL with `scope=https://www.googleapis.com/auth/analytics.readonly`, `access_type=offline`, and `prompt=consent select_account`.
4. **`POST /disconnect` (Admin / Super Admin JWT required):**
   - Decrypts stored refresh token, calls `https://oauth2.googleapis.com/revoke?token=...` (best effort), deletes DB row, and clears server `reportCache`.
5. **`GET /reports` (Admin JWT required):**
   - Validates query parameters (`preset`, `startDate`, `endDate`, `compare`, `country`, `device`, `source`, `landingPage`, `refresh`).
   - Checks in-memory `reportCache` (`TTL: 600_000ms` / 10 min) unless `refresh=true`.
   - Deduplicates concurrent requests using `inFlightRequests.get(cacheKey)` so multiple clicks or tabs only trigger one GA4 batch sequence.
   - Calls `getValidGoogleAccessToken()`: decrypts cached `access_token` if `expires_at - 120s > now`, otherwise silently exchanges encrypted `refresh_token`, rotates & re-encrypts tokens (`invalid_grant` clears row and returns `401 GA4_REAUTH_REQUIRED`).
6. **`GET /realtime` (Admin JWT required):**
   - Same deduplicated cache pipeline with `TTL: 30_000ms` (30s) querying GA4 `:runRealtimeReport`.

### GA4 Query Batching & Quota Protection (`ga4.ts`)
- **Timezone & Date Resolution:** Resolve presets (`today`, `yesterday`, `7d`, `28d`, `30d`, `90d`, `custom`) using `Intl.DateTimeFormat('en-CA', { timeZone })`. Compute equal-length previous period (`prevStartDate`..`prevEndDate`) for delta comparison. Validate `custom` ranges (`YYYY-MM-DD`, `start <= end`, max `366` days).
- **Combined Dimension Filters:** Combine active `country`, `deviceCategory`, `sessionSource`, and `landingPagePlusQueryString` exact filters into GA4 `andGroup`.
- **Sequential Batches (`batchRunReports` max 5 reports/batch to avoid GA4 concurrent token exhaustion):**
  - **Batch 1 (5 reports):** Overview totals (10 metrics), `newVsReturning`, daily `date` trend, `country + countryId + city`, `language`.
  - **Batch 2 (5 reports):** `sessionDefaultChannelGroup + sessionSource + sessionMedium + sessionCampaignName`, `pagePath + pageTitle`, `landingPagePlusQueryString`, `eventName`, combined `deviceCategory + operatingSystem + browser`.
  - **Batch 3 (1 report):** `screenResolution`.
  - **Automatic `429 RESOURCE_EXHAUSTED` Retry:** Wait `1200ms` and retry once before returning structured `GA4_QUOTA_EXCEEDED` error.
- **Realtime (4 parallel/paired calls to `:runRealtimeReport`):**
  - `minutesAgo` (0..29 filled cleanly), `country + city`, `unifiedScreenName + deviceCategory`, `eventName`.
- **Strict Virtual Date Range Matching:** When `compare=true`, strictly match `date_range_0` vs `date_range_1` (`extractRangeRow`) rather than falling back blindly to `rows[0]` so an empty "Today" current range never shows yesterday's numbers!

---

## 5. TypeScript Data Contracts (Admin UI & API Response)

```ts
export type AnalyticsTab =
  | 'overview'
  | 'realtime'
  | 'audience'
  | 'traffic'
  | 'pages'
  | 'devices'
  | 'engagement'
  | 'conversions'
  | 'geography';

export type DatePreset = 'today' | 'yesterday' | '7d' | '28d' | '30d' | '90d' | 'custom';

export interface MetricSummary {
  value: number;
  prev: number | null;
  delta: number | null; // Percentage change; null when comparison disabled
}

export interface ConfigStatusPayload {
  configured: false;
  reauthRequired?: boolean;
  message?: string;
  configStatus: {
    configured: boolean;
    oauthMode?: boolean;
    secretsReady?: boolean;
    migrationRequired?: boolean;
    hasClientId?: boolean;
    hasClientSecret?: boolean;
    hasPropertyId: boolean;
    connected?: boolean;
    redirectUri?: string;
    measurementId: string;
    timezone: string;
  };
}

export interface CoreReportPayload {
  configured: true;
  measurementId: string;
  timezone: string;
  lastUpdatedAt: string;
  range: {
    preset: DatePreset;
    startDate: string;
    endDate: string;
    prevStartDate: string | null;
    prevEndDate: string | null;
    compare: boolean;
  };
  overview: {
    totalUsers: MetricSummary;
    activeUsers: MetricSummary;
    newUsers: MetricSummary;
    returningUsers: MetricSummary;
    sessions: MetricSummary;
    pageViews: MetricSummary;
    viewsPerSession: MetricSummary;
    avgEngagementSeconds: MetricSummary;
    engagementRate: MetricSummary;
    bounceRate: MetricSummary;
    eventCount: MetricSummary;
    conversions: MetricSummary;
  };
  trends: Array<{
    date: string;
    prevDate: string | null;
    activeUsers: number;
    newUsers: number;
    sessions: number;
    pageViews: number;
    engagementSeconds: number;
    engagementRate: number;
    bounceRate: number;
    eventCount: number;
    conversions: number;
    prevActiveUsers: number | null;
    prevSessions: number | null;
    prevPageViews: number | null;
    prevConversions: number | null;
  }>;
  audience: {
    newUsers: number;
    returningUsers: number;
    languages: Array<{ language: string; activeUsers: number; totalUsers: number; sessions: number }>;
  };
  traffic: {
    channels: Array<{ channel: string; sessions: number; activeUsers: number; conversions: number }>;
    sources: Array<{
      channel: string;
      source: string;
      medium: string;
      campaign: string;
      sessions: number;
      activeUsers: number;
      newUsers: number;
      engagementRate: number;
      bounceRate: number;
      conversions: number;
    }>;
  };
  pages: {
    topPages: Array<{
      path: string;
      title: string;
      views: number;
      uniqueVisitors: number;
      avgEngagementSeconds: number;
      engagementRate: number;
      bounceRate: number;
    }>;
    landingPages: Array<{
      landingPage: string;
      sessions: number;
      activeUsers: number;
      engagementRate: number;
      bounceRate: number;
      conversions: number;
    }>;
  };
  devices: {
    categories: Array<{
      device: string;
      activeUsers: number;
      sessions: number;
      pageViews: number;
      engagementRate: number;
      bounceRate: number;
      conversions: number;
    }>;
    operatingSystems: Array<{ os: string; activeUsers: number; sessions: number }>;
    browsers: Array<{ browser: string; activeUsers: number; sessions: number }>;
    screenResolutions: Array<{ resolution: string; activeUsers: number; sessions: number }>;
  };
  engagement: {
    events: Array<{ eventName: string; eventCount: number; users: number; conversions: number }>;
  };
  conversions: {
    totalConversions: number;
    keyEvents: Array<{ eventName: string; eventCount: number; users: number; conversions: number }>;
  };
  geography: {
    countries: Array<{
      country: string;
      countryCode: string;
      activeUsers: number;
      totalUsers: number;
      sessions: number;
      engagementRate: number;
    }>;
    cities: Array<{
      city: string;
      country: string;
      countryCode: string;
      activeUsers: number;
      totalUsers: number;
      sessions: number;
      engagementRate: number;
    }>;
  };
  filterOptions: {
    countries: string[];
    devices: string[];
    sources: string[];
    landingPages: string[];
  };
}

export interface RealtimePayload {
  configured: boolean;
  lastUpdatedAt?: string;
  summary?: {
    activeUsersLast30Min: number;
    pageViewsLast30Min: number;
    eventsLast30Min: number;
    conversionsLast30Min: number;
  };
  perMinute?: Array<{ minutesAgo: number; activeUsers: number; pageViews: number; eventCount: number }>;
  locations?: Array<{ country: string; city: string; activeUsers: number }>;
  activePages?: Array<{ page: string; activeUsers: number; pageViews: number }>;
  devices?: Array<{ device: string; activeUsers: number }>;
  events?: Array<{ eventName: string; eventCount: number }>;
}
```

---

## 6. Visualization Components (`AnalyticsCharts.tsx` & `WorldVisitorMap.tsx`)

All charts are **pure React + SVG/Tailwind** (zero Chart.js/Recharts/Mapbox bloat, tiny bundle, dark/light theme friendly):

1. **`TrendLineChart`:**
   - Responsive SVG (`viewBox="0 0 720 230"`), horizontal dashed Y-axis ticks (`1.2k` compact formatting), X-axis auto-stepped date labels (`<= 6` ticks).
   - **Area Fill + Line Overlay:** Primary solid `2.5px` path with `<linearGradient>` area opacity + optional dashed `1.75px` comparison baseline.
   - **Single-Day Auto-Switch (`points.length === 1`):** Automatically renders side-by-side rounded bar comparison (`Current` vs `Previous`) for `Today` / `Yesterday` views!
   - **Dots & Crosshair:** Dots visible when `<= 14` points; invisible full-height `<rect>` hit slices per day triggering vertical guide line + smart floating tooltip card (automatically flips right-aligned when `x > 62%` so it never overflows!).

2. **`DonutChartCard`:**
   - Pure SVG rotated circle (`-rotate-90`, `r=56`, `strokeDasharray` + `strokeDashoffset` cumulative arcs) supporting up to 7 palette slices.
   - Hovering either a ring slice OR legend row expands slice stroke (`18 -> 21`), highlights legend row, and swaps the center ring readout from `Total` to `Share % + Label`.

3. **`HorizontalBarList`:**
   - Proportional animated progress bars (`width: Math.max(2, (val / maxVal) * 100)%`), optional `subLabel`, formatted `rightLabel`, and optional `onSelect(label)` callback so top bars act as instant filters (e.g., clicking a Country or Traffic Source filters the entire dashboard!).

4. **`RealtimeMinuteChart`:**
   - 30-column flex bar histogram (`30m ago` -> `15m ago` -> `Now`) where empty minutes render crisp minimal baseline (`4%` height) and active minutes scale cleanly (`8%..100%`) with bottom hover readout (`active • views • events`).

5. **`WorldVisitorMap` (Lazy-loaded via `React.lazy` + `<Suspense>`):**
   - Equirectangular projection (`x = ((lng + 180) / 360) * 1000`, `y = ((90 - lat) / 180) * 480`) onto clean SVG continental landmass polygons (`CONTINENT_PATHS`).
   - Lookup table (`COUNTRY_COORDS`) mapping ISO codes (`IN`, `US`, `GB`, `SG`, `AE`, etc.) & country names to coordinates.
   - Scales visitor radius (`5 + (activeUsers / maxCountryUsers) * 14`) with soft halo ring, emerald hover highlight, bottom hover detail bar (`users (% share) • sessions`), and click-to-filter (`onSelectCountry`).

6. **`AnalyticsSkeleton`:**
   - Layout-matched shimmer blocks for filter strip, horizontal tab rail, 12 KPI cards grid, trend canvas, and 2-column bottom cards.

---

## 7. Admin Page State, Resiliency & Tab Structure (`AnalyticsPage.tsx`)

### Client Reliability Patterns
- **JWT Auto-Refresh Client (`ga4Edge.ts`):** Checks `expires_at - 60s`; if Edge returns `401` (for session expiry, NOT `GA4_NOT_CONNECTED`/`GA4_REAUTH_REQUIRED`), refreshes session token and retries once before dispatching global session-expired event.
- **Two-Layer SWR Cache:**
  - In-memory `Map` + `localStorage` (`<app>_ga4_swr_v1:${query}&_day=${todayYmd}`, `300_000ms` / 5 min TTL).
  - Returns cached `28d` report immediately on initial mount (`loading = false`) with zero skeleton flash; if `preset === 'today'`, displays cached data and silently triggers `loadReports(true, true)` background revalidation.
- **Race-Condition Prevention:** `AbortController` cancels prior in-flight requests on rapid tab/filter switches + monotonic `reportSeqRef` counter ignores stale resolutions.
- **Range-Switch Guard:** Shows skeleton (`loadingRange = true`) when changing presets/filters while keeping toolbar active so stale range metrics are never misread.
- **Single-Day Defense (`sanitizeSingleDayReport`):** Double-checks single-day payloads (`startDate === endDate`) and zeroes overview KPIs if both trend and breakdown arrays have zero activity.
- **Page Visibility-Aware Realtime Polling:** `setInterval(..., 60_000)` only fires when `document.visibilityState === 'visible'` and catches up immediately on tab focus if `>= 60s` elapsed. Preserve router `window.history.state` when stripping `?ga4_connected=1` query params (`window.history.replaceState(window.history.state, '', '/analytics')`).

### Top Toolbar Controls
- **Presets:** `Today`, `Yesterday`, `7D`, `28D`, `30D`, `90D`, `Custom` (start/end inputs + Apply button).
- **Actions:** `Compare prev` toggle, collapsible `Filters` drawer (`Country`, `Device`, `Source`, `Landing Page` + `Clear Filters` + badge count), context-aware `CSV` Export button, `Refresh` (forces cache bypass), `Disconnect OAuth` button (admin/super_admin only).
- **Timestamp Metadata Bar:** Resolved date range (`start – end`), active timezone, comparison range (`vs ...`), and `Last updated` formatted timestamp.

### Complete 9-Tab Layout
1. **`Overview`:**
   - **12 KPI Grid** (`Total Users`, `Active Users`, `New Users`, `Returning Users`, `Total Sessions`, `Page Views`, `Views / Session`, `Avg Engagement`, `Engagement Rate`, `Bounce Rate` *(inverted delta colors)*, `Event Count`, `Key Events`).
   - **Traffic Trend Card:** `TrendLineChart` with metric switcher pills (`Users`, `Sessions`, `Views`, `Key Events`).
   - **3-Card Row:** `Traffic Channels` (`DonutChartCard`), `Top Pages` (`HorizontalBarList`), `Top Countries` (`HorizontalBarList` click-to-filter).
2. **`Realtime`:**
   - Pulsing green live dot + `Auto` polling toggle + `Refresh Live` button.
   - 4 Summary KPIs (`Active Users (30m)`, `Views (30m)`, `Events (30m)`, `Key Events (30m)`).
   - `Users Per Minute` (`RealtimeMinuteChart`) + `Active Users by Device` (`DonutChartCard`).
   - 3 Live Lists (`Currently Viewed Pages`, `Visitors by Country & City`, `Realtime Event Activity`).
3. **`Audience`:**
   - `New vs Returning Visitors` (`DonutChartCard`) + `Audience Languages` (`HorizontalBarList`).
   - Side-by-side responsive tables: `Country-wise Visitors` & `City-wise Visitors`.
4. **`Traffic Sources`:**
   - `Channel Distribution` (`DonutChartCard`) + `Top Sources` (`HorizontalBarList` click-to-filter).
   - Detailed table: `Channel`, `Source / Medium`, `Campaign`, `Sessions`, `Users`, `Eng %`, `Key Events`.
5. **`Pages`:**
   - `Most Visited Pages` (`HorizontalBarList`, top 10 with avg duration).
   - `Page Views, Unique Visitors & Engagement` table (`path`, `title`, `views`, `unique`, `avg time`, `eng %`, `bounce %`).
   - `Landing Pages` table (`landing URL`, `sessions`, `users`, `eng %`, `bounce %`, `key events`).
6. **`Devices`:**
   - `Device Categories` (`DonutChartCard`), `Operating Systems` (`HorizontalBarList`), `Browsers` (`HorizontalBarList`), `Screen Resolutions` table.
7. **`Engagement`:**
   - 4 Highlighted GA4 Enhanced Measurement cards (`scroll`, `click`, `file_download`, `form_submit`).
   - `Daily Event Count Trend` (`TrendLineChart`).
   - `Events by Event Name` table (`Event Name`, `Count`, `Total Users`, `Key Events`).
8. **`Conversions`:**
   - Total Key Events summary card + delta badge, `Conversion Trends` (`TrendLineChart`), and `Event-wise Conversion Performance` table (with empty-state explanation referencing GA4 Key Events setup).
9. **`Geography`:**
   - Lazy-loaded interactive `WorldVisitorMap` card (shows active country filter pill when filtered).
   - `Top Countries` (clickable filter `HorizontalBarList`) & `Top Cities` (`HorizontalBarList`).

---

## 8. Checklist When Implementing in Another Website
1. **Replace Environment Specifics:** Swap `GA4_MEASUREMENT_ID`, `GA4_PROPERTY_ID`, timezone (`Asia/Kolkata` or target zone), `OWNER_EMAIL` / role allowlist, `ALLOWED_ADMIN_ORIGINS`, and `localStorage` SWR key prefix.
2. **Dark/Light Theme Tokens:** Style chart backgrounds, SVG grid lines (`currentColor`), tooltips, and table text using CSS custom properties (`--bg-surface`, `--text-primary`, `--border-subtle`) or explicit `dark:` classes across every card and table cell.
3. **Preserve Router State:** Use `window.history.replaceState(window.history.state, '', ...)` when clearing OAuth callback params.
4. **Optional First-Party Hybrid Mode:** If you also track custom internal actions in your own Postgres `analytics_events` table (e.g., `resume_download`, `project_open`), expose an API route returning the same `CoreReportPayload` contract or render an extra compact First-Party tab cleanly alongside GA4.
