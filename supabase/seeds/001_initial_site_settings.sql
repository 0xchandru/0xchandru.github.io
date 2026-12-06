-- ============================================================================
-- Seed 001: Initial Site Settings & Integration Status Placeholders
-- ============================================================================
-- Idempotent: ON CONFLICT DO NOTHING ensures owner edits are never overwritten.

INSERT INTO public.site_settings (key, value_json)
VALUES
  ('availability', '{"enabled": false, "label": "Open to Full-Stack Opportunities"}'::jsonb),
  ('email_ack', '{"enabled": true}'::jsonb),
  ('announcement', '{"enabled": false, "text": "", "href": ""}'::jsonb),
  ('resume', '{"activeVersionId": null, "updatedLabel": null}'::jsonb),
  ('seo_defaults', '{"siteUrl": "https://chandraprakash.me", "titleSuffix": "Chandraprakash C (0xchandru)"}'::jsonb),
  ('analytics_config', '{"enabled": true, "respectDnt": true}'::jsonb),
  ('runtime_controls', '{"resendInboundEnabled": false, "gmailIntegrationEnabled": false, "crossSiteCookieMode": false, "inlineOutboxPoller": false}'::jsonb)
ON CONFLICT (key) DO NOTHING;

INSERT INTO public.integration_connections (provider, status, metadata_json)
VALUES
  ('supabase', 'disabled', '{}'::jsonb),
  ('r2', 'disabled', '{}'::jsonb),
  ('resend', 'disabled', '{}'::jsonb),
  ('gmail', 'disabled', '{"optionalPhase": true}'::jsonb),
  ('turnstile', 'disabled', '{}'::jsonb)
ON CONFLICT (provider) DO NOTHING;
