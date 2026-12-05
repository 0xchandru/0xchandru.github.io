-- ============================================================================
-- Migration 0011: OAuth PKCE Pending States for Optional Gmail Connector
-- ============================================================================

CREATE TABLE IF NOT EXISTS app_private.oauth_pending_states (
  state_hmac       TEXT PRIMARY KEY,
  provider         TEXT NOT NULL CHECK (provider IN ('gmail')),
  admin_id         UUID NOT NULL REFERENCES public.admin_allowlist(id) ON DELETE CASCADE,
  code_verifier    TEXT NOT NULL,
  requested_scopes TEXT[] NOT NULL DEFAULT '{}',
  expires_at       TIMESTAMPTZ NOT NULL,
  consumed_at      TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE app_private.oauth_pending_states ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE app_private.oauth_pending_states FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE app_private.oauth_pending_states TO service_role;
