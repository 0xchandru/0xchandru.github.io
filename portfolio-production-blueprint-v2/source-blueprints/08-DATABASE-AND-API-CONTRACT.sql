-- ============================================================================
-- 08 — Supabase PostgreSQL Schema & Row-Level Security + API Contract
-- Target Project: 0xchandru Portfolio Platform (portfolio-api & portfolio-admin)
-- Safe, idempotent migration script for PostgreSQL / Supabase
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ----------------------------------------------------------------------------
-- 1. MEDIA ASSETS (Cloudflare R2 Object Catalog)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.media_assets (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  object_key        TEXT NOT NULL UNIQUE,
  public_url        TEXT NOT NULL,
  file_name         TEXT NOT NULL,
  mime_type         TEXT NOT NULL,
  kind              TEXT NOT NULL CHECK (kind IN ('image', 'video', 'pdf', 'other')),
  size_bytes        BIGINT NOT NULL CHECK (size_bytes >= 0),
  original_bytes    BIGINT,
  width             INTEGER,
  height            INTEGER,
  duration_seconds  NUMERIC(8, 2),
  poster_url        TEXT,
  alt_text          TEXT NOT NULL DEFAULT '',
  preset_used       TEXT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_media_assets_kind_created
  ON public.media_assets (kind, created_at DESC);

-- ----------------------------------------------------------------------------
-- 2. PROJECTS & CASE STUDIES (Dynamic Core + Static Fallback Sync)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.projects (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug              TEXT NOT NULL UNIQUE,
  title             TEXT NOT NULL,
  subtitle          TEXT NOT NULL DEFAULT '',
  category          TEXT NOT NULL, -- e.g. 'Full-Stack Web Application', 'Backend & API', 'Infrastructure Lab'
  status            TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('completed', 'ongoing', 'lab')),
  summary           TEXT NOT NULL, -- Concise 120-160 char pitch used in cards & SEO meta description
  case_study_md     TEXT NOT NULL DEFAULT '', -- Full Markdown architectural writeup
  highlights        JSONB NOT NULL DEFAULT '[]'::jsonb, -- Array of bullet highlights
  tech_stack        TEXT[] NOT NULL DEFAULT '{}', -- e.g. {'React.js','Node.js','PostgreSQL','Redis'}
  integrations      TEXT[] NOT NULL DEFAULT '{}', -- External APIs / services integrated
  github_url        TEXT,
  live_url          TEXT,
  cover_image_url   TEXT,
  cover_image_alt   TEXT NOT NULL DEFAULT '',
  demo_video_url    TEXT,
  gallery_urls      JSONB NOT NULL DEFAULT '[]'::jsonb, -- [{ url, alt, caption }]
  featured          BOOLEAN NOT NULL DEFAULT false,
  published         BOOLEAN NOT NULL DEFAULT true,
  sort_order        INTEGER NOT NULL DEFAULT 0,
  seo_title         TEXT,
  seo_description   TEXT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_projects_published_sort
  ON public.projects (published, featured DESC, sort_order ASC, created_at DESC);

-- ----------------------------------------------------------------------------
-- 3. CONTACT ENQUIRIES (Public Form -> Admin Inbox -> Resend Reply)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.contact_enquiries (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name              TEXT NOT NULL,
  email             TEXT NOT NULL,
  subject           TEXT NOT NULL DEFAULT 'Portfolio Enquiry',
  company           TEXT,
  message           TEXT NOT NULL,
  status            TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'read', 'replied', 'archived')),
  source_page       TEXT NOT NULL DEFAULT '/',
  referrer          TEXT,
  ip_hash           TEXT, -- Salted one-way hash for rate-limit / abuse inspection (never raw PII tracking)
  admin_notes       TEXT NOT NULL DEFAULT '',
  replied_at        TIMESTAMPTZ,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_contact_enquiries_status_created
  ON public.contact_enquiries (status, created_at DESC);

-- ----------------------------------------------------------------------------
-- 4. ADMIN EMAILS (Outbound Resend Replies & Inbound Webhook Threads)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.admin_emails (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  direction         TEXT NOT NULL CHECK (direction IN ('inbound', 'outbound')),
  provider_id       TEXT,
  from_email        TEXT NOT NULL,
  to_email          TEXT NOT NULL,
  subject           TEXT NOT NULL,
  body_text         TEXT NOT NULL DEFAULT '',
  body_html         TEXT NOT NULL DEFAULT '',
  enquiry_id        UUID REFERENCES public.contact_enquiries(id) ON DELETE SET NULL,
  status            TEXT NOT NULL DEFAULT 'delivered',
  is_read           BOOLEAN NOT NULL DEFAULT false,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_admin_emails_created
  ON public.admin_emails (created_at DESC);

-- ----------------------------------------------------------------------------
-- 5. LIGHTWEIGHT RUNTIME SITE SETTINGS (Strictly Dynamic Controls Only)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.site_settings (
  key               TEXT PRIMARY KEY,
  value_json        JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Seed sensible defaults for dynamic runtime settings
INSERT INTO public.site_settings (key, value_json)
VALUES
  ('availability', '{"enabled": true, "label": "Open to Full-Stack Roles", "tone": "emerald"}'::jsonb),
  ('resume', '{"url": "", "updatedLabel": "2026"}'::jsonb),
  ('social_links', '[{"name":"GitHub","url":"https://github.com/0xchandru","enabled":true},{"name":"TryHackMe","url":"https://tryhackme.com/p/0xchandru","enabled":true}]'::jsonb)
ON CONFLICT (key) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 6. PRIVACY-SAFE PORTFOLIO ANALYTICS
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.analytics_events (
  id                BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  event_type        TEXT NOT NULL CHECK (event_type IN ('page_view', 'project_open', 'github_click', 'live_click', 'resume_download', 'contact_submit')),
  path              TEXT NOT NULL,
  project_slug      TEXT,
  referrer_host     TEXT,
  device_type       TEXT CHECK (device_type IN ('desktop', 'mobile', 'tablet', 'other')),
  country_code      TEXT,
  theme_mode        TEXT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_analytics_events_created_type
  ON public.analytics_events (created_at DESC, event_type);

-- ----------------------------------------------------------------------------
-- 7. ADMIN SECURITY SESSIONS & AUDIT LOG
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.admin_audit_logs (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_email       TEXT NOT NULL,
  action            TEXT NOT NULL, -- 'login', 'project_update', 'media_upload', 'email_reply', 'revalidate'
  ip_address        TEXT,
  user_agent        TEXT,
  metadata          JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- 8. ROW-LEVEL SECURITY (Service Role API Writes Only)
-- ----------------------------------------------------------------------------
ALTER TABLE public.media_assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contact_enquiries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_emails ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.site_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.analytics_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_audit_logs ENABLE ROW LEVEL SECURITY;

-- Public read-only access allowed strictly for published projects & public settings if queried directly;
-- All writes & private inbox/analytics reads run exclusively via backend service role in portfolio-api.
CREATE POLICY "Public read published projects" ON public.projects
  FOR SELECT USING (published = true);

CREATE POLICY "Public read site settings" ON public.site_settings
  FOR SELECT USING (true);

-- ----------------------------------------------------------------------------
-- 9. SEED VERIFIED FEATURED PROJECTS
-- ----------------------------------------------------------------------------
INSERT INTO public.projects
  (slug, title, subtitle, category, status, summary, highlights, tech_stack, integrations, github_url, featured, published, sort_order)
VALUES
  (
    'secops-console',
    'SecOps Console',
    'Security Operations & Alert Triage Web Application',
    'Full-Stack Web Application',
    'completed',
    'Centralized web-based security operations dashboard for alert triage, indicator enrichment, and automated investigation workflows.',
    '["Centralized security alert triage queue and investigation workflow visibility","Indicator of Compromise (IOC) lookup and automated threat enrichment","Node.js REST API backed by PostgreSQL persistence and Redis caching","Integration with external security intelligence services"]'::jsonb,
    ARRAY['React.js', 'Node.js', 'PostgreSQL', 'Redis'],
    ARRAY['External Threat Intelligence APIs'],
    'https://github.com/0xchandru/secops',
    true,
    true,
    1
  ),
  (
    'threatlens',
    'ThreatLens',
    'Multi-Source Threat Intelligence Aggregation Platform',
    'Full-Stack Aggregation Platform',
    'completed',
    'Full-stack intelligence aggregation platform enriching IPs, domains, and file hashes in parallel via Python asyncio and FastAPI.',
    '["Concurrent multi-source API lookups executed via Python asyncio and FastAPI","Weighted composite threat scoring across IP addresses, domains, and file hashes","Interactive React + Vite interface displaying centralized enrichment results","SQLite and PostgreSQL persistence for historical indicator lookups"]'::jsonb,
    ARRAY['Python', 'FastAPI', 'React.js', 'Vite', 'PostgreSQL', 'SQLite'],
    ARRAY['VirusTotal', 'AbuseIPDB', 'AlienVault OTX', 'URLhaus', 'GreyNoise'],
    'https://github.com/0xchandru/threatlens',
    true,
    true,
    2
  ),
  (
    'soc-home-lab',
    'SOC Home Lab',
    'Multi-VM Security Monitoring & Telemetry Pipeline Lab',
    'Infrastructure & Telemetry Lab',
    'lab',
    'Practical multi-VM Ubuntu and Windows telemetry lab integrating Splunk Enterprise, Sysmon, Zeek, and Velociraptor.',
    '["Centralized log ingestion into Splunk Enterprise via Universal Forwarder","Windows endpoint event telemetry via Sysmon and Velociraptor live response","Network protocol and traffic metadata analysis via Zeek sensors","Cross-VM investigation workflows across Ubuntu Server and Windows hosts"]'::jsonb,
    ARRAY['Splunk', 'Ubuntu Server', 'Windows', 'Sysmon', 'Zeek', 'Velociraptor'],
    ARRAY['Splunk Universal Forwarder'],
    'https://github.com/0xchandru/SOC-Home-Lab',
    true,
    true,
    3
  )
ON CONFLICT (slug) DO NOTHING;

-- ============================================================================
-- API ENDPOINT CONTRACT REFERENCE (apps/portfolio-api)
-- ============================================================================
-- Public Routes (Cached & Rate-Limited):
--   GET  /api/health                      -> { status: 'ok', uptime }
--   GET  /api/public/bootstrap            -> { settings, featuredProjectsCount }
--   GET  /api/public/projects             -> { items: ProjectItem[] } (Cache-Control + LRU/Redis)
--   GET  /api/public/projects/:slug       -> { project: ProjectItem }
--   POST /api/public/contact              -> Zod-validated enquiry -> Supabase + Resend alert
--   POST /api/public/analytics            -> Privacy-safe beacon ingestion
--
-- Authenticated Admin Routes (Supabase JWT + ADMIN_EMAIL Allowlist Middleware):
--   GET    /api/admin/overview            -> Aggregated dashboard counts & recent items
--   GET    /api/admin/projects            -> All projects (published + drafts)
--   POST   /api/admin/projects            -> Create project (returns { project })
--   PATCH  /api/admin/projects/:id        -> Update project / toggle featured/published
--   PATCH  /api/admin/projects/reorder    -> Bulk update sort_order
--   DELETE /api/admin/projects/:id        -> Delete project
--   GET    /api/admin/media               -> List R2 media assets
--   POST   /api/admin/media/presign       -> Issue R2 presigned PUT URL (MIME & size checked)
--   POST   /api/admin/media               -> Save asset metadata (returns { asset })
--   DELETE /api/admin/media/:id           -> Delete R2 object + metadata row
--   GET    /api/admin/enquiries           -> Paginated contact enquiries
--   PATCH  /api/admin/enquiries/:id       -> Update status / notes
--   POST   /api/admin/enquiries/:id/reply -> Send reply via Resend & store in admin_emails
--   GET    /api/admin/emails              -> Inbox/sent email threads
--   POST   /api/admin/emails/send         -> Compose standalone email via Resend
--   GET    /api/admin/analytics           -> Views, top referrers, project CTR, resume downloads
--   PATCH  /api/admin/settings            -> Update dynamic runtime settings (availability/resume/socials)
--   GET    /api/admin/security/logs       -> Audit/session logs
--   POST   /api/admin/revalidate          -> Calls portfolio-web /api/revalidate + IndexNow ping
--
-- Webhook Route:
--   POST /api/webhooks/resend             -> Svix-verified inbound email / delivery status update
