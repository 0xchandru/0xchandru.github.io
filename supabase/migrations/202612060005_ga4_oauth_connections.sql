-- ============================================================================
-- Migration 0005 (2026-12-06): Encrypted GA4 OAuth Connections
-- ============================================================================
-- Stores server-side encrypted Google Analytics 4 OAuth tokens with RLS enabled
-- and zero anon/authenticated/public table privileges.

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

REVOKE ALL ON TABLE public.ga4_oauth_connections FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.ga4_oauth_connections TO service_role;
