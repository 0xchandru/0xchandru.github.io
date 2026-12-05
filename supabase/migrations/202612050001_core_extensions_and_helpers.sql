-- ============================================================================
-- Migration 0001: Core Extensions, Private Schema, and Trigger Helpers
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Dedicated schema for internal security helpers, RPCs, and encrypted tokens.
-- Never expose app_private via Supabase Data API.
CREATE SCHEMA IF NOT EXISTS app_private;

REVOKE ALL ON SCHEMA app_private FROM PUBLIC;

-- Generic updated_at trigger function (pinned search_path for safety)
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- Append-only guard for immutable tables (audit logs, content revisions)
CREATE OR REPLACE FUNCTION public.prevent_immutable_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION 'Table %.% is append-only; % is not permitted', TG_TABLE_SCHEMA, TG_TABLE_NAME, TG_OP
    USING ERRCODE = '42501';
END;
$$;
