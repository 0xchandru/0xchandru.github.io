-- ============================================================================
-- Migration 0010: Row-Level Security, Role Grants, and Security Hardening
-- ============================================================================
-- IMPORTANT: Supabase secret keys (sb_secret_..., legacy service_role) bypass RLS.
-- Express API authorization (session cookie + OTP gate + single-admin allowlist)
-- is mandatory for every privileged operation. RLS provides defence-in-depth
-- against accidental access via anon/authenticated browser keys.

-- Ensure base Supabase roles exist when testing on standalone PostgreSQL
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    CREATE ROLE anon NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    CREATE ROLE authenticated NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    CREATE ROLE service_role NOLOGIN BYPASSRLS;
  END IF;
END
$$;

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT USAGE ON SCHEMA app_private TO service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;
GRANT ALL ON ALL FUNCTIONS IN SCHEMA public TO service_role;
GRANT ALL ON ALL TABLES IN SCHEMA app_private TO service_role;
GRANT ALL ON ALL FUNCTIONS IN SCHEMA app_private TO service_role;

-- Revoke all default table/function privileges from PUBLIC, anon, and authenticated first
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC, anon, authenticated;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM PUBLIC, anon, authenticated;
REVOKE ALL ON ALL TABLES IN SCHEMA app_private FROM PUBLIC, anon, authenticated;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA app_private FROM PUBLIC, anon, authenticated;

-- Grant narrow SELECT-only privileges strictly to intentionally public tables
GRANT SELECT ON TABLE
  public.profile,
  public.education,
  public.skill_groups,
  public.skills,
  public.site_settings,
  public.social_links,
  public.projects,
  public.project_slug_redirects,
  public.project_media,
  public.experiences,
  public.certifications,
  public.media_assets,
  public.resume_versions
TO anon, authenticated;

-- Enable RLS on EVERY table in public and app_private (default deny)
ALTER TABLE public.profile ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.education ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.skill_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.skills ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.site_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.social_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_slug_redirects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.content_revisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.experiences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.certifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.media_assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.media_upload_intents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_media ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.resume_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contact_enquiries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_threads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_attachments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_allowlist ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_login_challenges ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.webhook_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.outbox_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.integration_connections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.analytics_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.analytics_daily_rollups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rate_limit_buckets ENABLE ROW LEVEL SECURITY;
ALTER TABLE app_private.oauth_tokens ENABLE ROW LEVEL SECURITY;

-- Public read policies (SELECT only; zero public INSERT/UPDATE/DELETE policies)
CREATE POLICY "Public read primary profile"
  ON public.profile FOR SELECT
  TO anon, authenticated
  USING (is_primary = true);

CREATE POLICY "Public read published education"
  ON public.education FOR SELECT
  TO anon, authenticated
  USING (published = true);

CREATE POLICY "Public read published skill groups"
  ON public.skill_groups FOR SELECT
  TO anon, authenticated
  USING (published = true);

CREATE POLICY "Public read published skills"
  ON public.skills FOR SELECT
  TO anon, authenticated
  USING (published = true);

CREATE POLICY "Public read safe site settings"
  ON public.site_settings FOR SELECT
  TO anon, authenticated
  USING (key IN ('availability', 'resume', 'announcement', 'seo_defaults', 'analytics_config', 'email_ack'));

CREATE POLICY "Public read enabled social links"
  ON public.social_links FOR SELECT
  TO anon, authenticated
  USING (enabled = true AND length(trim(url)) > 0);

CREATE POLICY "Public read published projects"
  ON public.projects FOR SELECT
  TO anon, authenticated
  USING (editorial_state = 'published');

CREATE POLICY "Public read published project redirects"
  ON public.project_slug_redirects FOR SELECT
  TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.projects p
       WHERE p.id = project_id AND p.editorial_state = 'published'
    )
  );

CREATE POLICY "Public read published project media"
  ON public.project_media FOR SELECT
  TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.projects p
       WHERE p.id = project_id AND p.editorial_state = 'published'
    )
    AND EXISTS (
      SELECT 1 FROM public.media_assets m
       WHERE m.id = media_asset_id AND m.bucket_scope = 'public' AND m.status = 'ready'
    )
  );

CREATE POLICY "Public read published visible experiences"
  ON public.experiences FOR SELECT
  TO anon, authenticated
  USING (editorial_state = 'published' AND visible = true);

CREATE POLICY "Public read published visible certifications"
  ON public.certifications FOR SELECT
  TO anon, authenticated
  USING (editorial_state = 'published' AND visible = true);

CREATE POLICY "Public read ready public media assets"
  ON public.media_assets FOR SELECT
  TO anon, authenticated
  USING (bucket_scope = 'public' AND status = 'ready');

CREATE POLICY "Public read active resume version"
  ON public.resume_versions FOR SELECT
  TO anon, authenticated
  USING (is_active = true);
