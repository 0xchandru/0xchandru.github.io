-- ============================================================================
-- Migration 0007: Admin Allowlist, OTP Challenges, Sessions, and Audit Logs
-- ============================================================================

-- Single active Super Admin allowlist anchored to immutable auth user UUID.
CREATE TABLE IF NOT EXISTS public.admin_allowlist (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_user_id   UUID NOT NULL UNIQUE,
  verified_email TEXT NOT NULL,
  display_name   TEXT NOT NULL,
  is_active      BOOLEAN NOT NULL DEFAULT true,
  provisioned_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_admin_allowlist_single_active
  ON public.admin_allowlist (is_active)
  WHERE is_active = true;

CREATE TRIGGER trg_admin_allowlist_updated_at
  BEFORE UPDATE ON public.admin_allowlist
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.admin_login_challenges (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id       UUID NOT NULL REFERENCES public.admin_allowlist(id) ON DELETE CASCADE,
  purpose        TEXT NOT NULL CHECK (purpose IN ('login', 'reauth', 'password_change', 'email_change', 'sensitive_action')),
  otp_hmac       TEXT NOT NULL,
  expires_at     TIMESTAMPTZ NOT NULL,
  attempt_count  INTEGER NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
  max_attempts   INTEGER NOT NULL DEFAULT 5 CHECK (max_attempts >= 1),
  resend_count   INTEGER NOT NULL DEFAULT 0 CHECK (resend_count >= 0),
  last_sent_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  consumed_at    TIMESTAMPTZ,
  invalidated_at TIMESTAMPTZ,
  request_id     TEXT,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_admin_login_challenges_admin_purpose
  ON public.admin_login_challenges (admin_id, purpose, created_at DESC);

CREATE TABLE IF NOT EXISTS public.admin_sessions (
  id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  token_hmac              TEXT NOT NULL UNIQUE,
  csrf_hmac               TEXT NOT NULL,
  admin_id                UUID NOT NULL REFERENCES public.admin_allowlist(id) ON DELETE CASCADE,
  user_agent_summary      TEXT NOT NULL DEFAULT '',
  ip_hmac                 TEXT,
  last_reauthenticated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  idle_expires_at         TIMESTAMPTZ NOT NULL,
  absolute_expires_at     TIMESTAMPTZ NOT NULL,
  revoked_at              TIMESTAMPTZ,
  revoke_reason           TEXT,
  created_at              TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_admin_sessions_admin_active
  ON public.admin_sessions (admin_id, revoked_at, absolute_expires_at DESC);

-- Append-only security & CMS audit ledger
CREATE TABLE IF NOT EXISTS public.admin_audit_logs (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_admin_id UUID,
  session_id     UUID,
  action         TEXT NOT NULL,
  target_type    TEXT NOT NULL,
  target_id      TEXT,
  result         TEXT NOT NULL CHECK (result IN ('success', 'denied', 'failure')),
  request_id     TEXT,
  metadata       JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_created
  ON public.admin_audit_logs (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_action_target
  ON public.admin_audit_logs (action, target_type, created_at DESC);

CREATE TRIGGER trg_admin_audit_logs_immutable
  BEFORE UPDATE OR DELETE ON public.admin_audit_logs
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_immutable_mutation();

-- Atomic OTP challenge creation: invalidates prior unconsumed challenges for same purpose
CREATE OR REPLACE FUNCTION app_private.create_admin_otp_challenge(
  p_admin_id UUID,
  p_purpose TEXT,
  p_otp_hmac TEXT,
  p_expires_at TIMESTAMPTZ,
  p_max_attempts INTEGER DEFAULT 5,
  p_request_id TEXT DEFAULT NULL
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
    admin_id, purpose, otp_hmac, expires_at, max_attempts, request_id
  )
  VALUES (
    p_admin_id, p_purpose, p_otp_hmac, p_expires_at, p_max_attempts, p_request_id
  )
  RETURNING id INTO v_challenge_id;

  RETURN v_challenge_id;
END;
$$;

-- Atomic single-use OTP verification and attempt tracking
CREATE OR REPLACE FUNCTION app_private.consume_admin_otp_challenge(
  p_challenge_id UUID,
  p_expected_purpose TEXT,
  p_provided_hmac TEXT
)
RETURNS TABLE (
  verified BOOLEAN,
  reason TEXT,
  admin_id UUID
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_row public.admin_login_challenges%ROWTYPE;
BEGIN
  SELECT * INTO v_row
    FROM public.admin_login_challenges
   WHERE id = p_challenge_id
     FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT false, 'CHALLENGE_NOT_FOUND'::TEXT, NULL::UUID;
    RETURN;
  END IF;

  IF v_row.purpose <> p_expected_purpose THEN
    RETURN QUERY SELECT false, 'PURPOSE_MISMATCH'::TEXT, v_row.admin_id;
    RETURN;
  END IF;

  IF v_row.invalidated_at IS NOT NULL THEN
    RETURN QUERY SELECT false, 'CHALLENGE_INVALIDATED'::TEXT, v_row.admin_id;
    RETURN;
  END IF;

  IF v_row.consumed_at IS NOT NULL THEN
    RETURN QUERY SELECT false, 'CHALLENGE_ALREADY_USED'::TEXT, v_row.admin_id;
    RETURN;
  END IF;

  IF v_row.expires_at <= now() THEN
    RETURN QUERY SELECT false, 'CHALLENGE_EXPIRED'::TEXT, v_row.admin_id;
    RETURN;
  END IF;

  IF v_row.attempt_count >= v_row.max_attempts THEN
    RETURN QUERY SELECT false, 'MAX_ATTEMPTS_EXCEEDED'::TEXT, v_row.admin_id;
    RETURN;
  END IF;

  IF v_row.otp_hmac <> p_provided_hmac THEN
    UPDATE public.admin_login_challenges
       SET attempt_count = attempt_count + 1
     WHERE id = p_challenge_id;
    RETURN QUERY SELECT false, 'INVALID_OTP'::TEXT, v_row.admin_id;
    RETURN;
  END IF;

  UPDATE public.admin_login_challenges
     SET consumed_at = now()
   WHERE id = p_challenge_id;

  RETURN QUERY SELECT true, 'VERIFIED'::TEXT, v_row.admin_id;
END;
$$;
