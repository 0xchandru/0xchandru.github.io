-- ============================================================================
-- Migration 0007 (2026-12-07): Optional WebAuthn Passkeys MFA Storage
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.admin_passkeys (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id        UUID NOT NULL REFERENCES public.admin_allowlist(id) ON DELETE CASCADE,
  credential_id   TEXT NOT NULL UNIQUE,
  public_key_spki TEXT NOT NULL,
  algorithm       TEXT NOT NULL DEFAULT 'ES256',
  counter         BIGINT NOT NULL DEFAULT 0,
  transports      TEXT[] NOT NULL DEFAULT '{}'::text[],
  label           TEXT NOT NULL DEFAULT 'Device Passkey',
  last_used_at    TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_admin_passkeys_admin_id
  ON public.admin_passkeys (admin_id, created_at DESC);

CREATE TRIGGER trg_admin_passkeys_updated_at
  BEFORE UPDATE ON public.admin_passkeys
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.admin_passkeys ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.admin_passkeys FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.admin_passkeys TO service_role;

CREATE TABLE IF NOT EXISTS public.admin_webauthn_challenges (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id           UUID NOT NULL REFERENCES public.admin_allowlist(id) ON DELETE CASCADE,
  challenge_b64u     TEXT NOT NULL,
  purpose            TEXT NOT NULL CHECK (purpose IN ('register', 'login')),
  login_challenge_id UUID,
  expires_at         TIMESTAMPTZ NOT NULL,
  consumed_at        TIMESTAMPTZ,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_admin_webauthn_challenges_lookup
  ON public.admin_webauthn_challenges (admin_id, purpose, expires_at DESC);

ALTER TABLE public.admin_webauthn_challenges ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.admin_webauthn_challenges FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.admin_webauthn_challenges TO service_role;
