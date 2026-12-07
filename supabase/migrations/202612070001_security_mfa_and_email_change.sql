-- ============================================================================
-- Migration 0006 (2026-12-07): Optional Authenticator TOTP & Email Change Support
-- ============================================================================

-- 1. Optional secondary Authenticator TOTP factor per allowlisted admin (encrypted AES-256-GCM)
CREATE TABLE IF NOT EXISTS public.admin_totp_factors (
  admin_id    UUID PRIMARY KEY REFERENCES public.admin_allowlist(id) ON DELETE CASCADE,
  secret_enc  TEXT NOT NULL,
  verified_at TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_admin_totp_factors_updated_at
  BEFORE UPDATE ON public.admin_totp_factors
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.admin_totp_factors ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.admin_totp_factors FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.admin_totp_factors TO service_role;

-- 2. Extend admin_login_challenges for verified email-change target & secondary OTP purposes
ALTER TABLE public.admin_login_challenges
  ADD COLUMN IF NOT EXISTS target_email TEXT;

ALTER TABLE public.admin_login_challenges
  DROP CONSTRAINT IF EXISTS admin_login_challenges_purpose_check;

ALTER TABLE public.admin_login_challenges
  ADD CONSTRAINT admin_login_challenges_purpose_check
  CHECK (purpose IN ('login', 'reauth', 'password_change', 'email_change', 'email_change_new', 'sensitive_action'));

-- Update challenge creation helper to support optional target_email
DROP FUNCTION IF EXISTS app_private.create_admin_otp_challenge(UUID, TEXT, TEXT, TIMESTAMPTZ, INTEGER, TEXT);
CREATE OR REPLACE FUNCTION app_private.create_admin_otp_challenge(
  p_admin_id UUID,
  p_purpose TEXT,
  p_otp_hmac TEXT,
  p_expires_at TIMESTAMPTZ,
  p_max_attempts INTEGER DEFAULT 5,
  p_request_id TEXT DEFAULT NULL,
  p_target_email TEXT DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_challenge_id UUID;
BEGIN
  UPDATE public.admin_login_challenges
     SET invalidated_at = now()
   WHERE admin_id = p_admin_id
     AND purpose = p_purpose
     AND consumed_at IS NULL
     AND invalidated_at IS NULL;

  INSERT INTO public.admin_login_challenges (
    admin_id, purpose, otp_hmac, expires_at, max_attempts, request_id, target_email
  )
  VALUES (
    p_admin_id, p_purpose, p_otp_hmac, p_expires_at, p_max_attempts, p_request_id, p_target_email
  )
  RETURNING id INTO v_challenge_id;

  RETURN v_challenge_id;
END;
$$;

REVOKE ALL ON FUNCTION app_private.create_admin_otp_challenge(UUID, TEXT, TEXT, TIMESTAMPTZ, INTEGER, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION app_private.create_admin_otp_challenge(UUID, TEXT, TEXT, TIMESTAMPTZ, INTEGER, TEXT, TEXT) TO service_role;
