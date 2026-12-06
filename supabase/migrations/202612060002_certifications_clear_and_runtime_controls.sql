-- ============================================================================
-- Migration 0002 (2026-12-06): Clear Seeded Certifications & Move Runtime Flags to Admin Site Settings
-- ============================================================================

-- Remove sample/seeded certifications so owner adds all credentials manually with images in Admin.
DELETE FROM public.certifications
 WHERE title IN (
   'Google Cybersecurity Professional Certificate',
   'IBM Cybersecurity Analyst Professional Certificate',
   'IBM Cybersecurity Fundamentals',
   'SOC Level 1 Learning Path'
 );

-- Ensure certification media_asset_id column exists (idempotent safety).
ALTER TABLE public.certifications
  ADD COLUMN IF NOT EXISTS media_asset_id UUID REFERENCES public.media_assets(id) ON DELETE RESTRICT;

-- Persist boolean runtime feature controls in public.site_settings instead of environment variables.
INSERT INTO public.site_settings (key, value_json)
VALUES (
  'runtime_controls',
  '{"resendInboundEnabled": false, "gmailIntegrationEnabled": false, "crossSiteCookieMode": false, "inlineOutboxPoller": false}'::jsonb
)
ON CONFLICT (key) DO NOTHING;
