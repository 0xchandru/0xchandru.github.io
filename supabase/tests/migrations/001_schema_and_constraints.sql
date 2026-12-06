-- ============================================================================
-- Migration, Constraint, Seed Idempotency & Atomic RPC Verification Tests
-- ============================================================================
\set ON_ERROR_STOP on

BEGIN;

-- 1. Verify RLS is enabled on ALL public and app_private tables
DO $$
DECLARE
  v_unprotected TEXT;
BEGIN
  SELECT string_agg(schemaname || '.' || tablename, ', ')
    INTO v_unprotected
    FROM pg_tables
   WHERE schemaname IN ('public', 'app_private')
     AND rowsecurity = false;

  IF v_unprotected IS NOT NULL THEN
    RAISE EXCEPTION 'Tables missing RLS: %', v_unprotected;
  END IF;
END
$$;

-- 2. Verify initial seeded state & invariants
DO $$
DECLARE
  v_avail JSONB;
  v_ack JSONB;
  v_exp_count INTEGER;
  v_cert_count INTEGER;
  v_draft_proj INTEGER;
  v_pub_proj INTEGER;
  v_social_enabled INTEGER;
BEGIN
  SELECT value_json INTO v_avail FROM public.site_settings WHERE key = 'availability';
  IF (v_avail->>'enabled')::BOOLEAN IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'availability.enabled must default to false, got %', v_avail;
  END IF;

  SELECT value_json INTO v_ack FROM public.site_settings WHERE key = 'email_ack';
  IF (v_ack->>'enabled')::BOOLEAN IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'email_ack.enabled must default to true, got %', v_ack;
  END IF;

  SELECT count(*) INTO v_exp_count FROM public.experiences;
  IF v_exp_count <> 0 THEN
    RAISE EXCEPTION 'experiences must start empty, found %', v_exp_count;
  END IF;

  SELECT count(*) INTO v_cert_count FROM public.certifications;
  IF v_cert_count <> 0 THEN
    RAISE EXCEPTION 'certifications must start empty for manual owner additions, found %', v_cert_count;
  END IF;

  SELECT count(*) INTO v_draft_proj FROM public.projects WHERE editorial_state = 'draft';
  SELECT count(*) INTO v_pub_proj FROM public.projects WHERE editorial_state = 'published';
  IF v_draft_proj <> 0 OR v_pub_proj <> 0 THEN
    RAISE EXCEPTION 'projects must start empty for manual owner additions, got %/%', v_draft_proj, v_pub_proj;
  END IF;

  SELECT count(*) INTO v_social_enabled FROM public.social_links WHERE enabled = true;
  IF v_social_enabled <> 2 THEN
    RAISE EXCEPTION 'Expected exactly 2 enabled social links (github, tryhackme), got %', v_social_enabled;
  END IF;
END
$$;

-- 3. Verify seed repeatability does not overwrite owner edits
UPDATE public.site_settings
   SET value_json = '{"enabled": true, "label": "Custom Owner Label"}'::jsonb
 WHERE key = 'availability';

INSERT INTO public.site_settings (key, value_json)
VALUES ('availability', '{"enabled": false, "label": "Open to Full-Stack Opportunities"}'::jsonb)
ON CONFLICT (key) DO NOTHING;

DO $$
DECLARE
  v_val JSONB;
BEGIN
  SELECT value_json INTO v_val FROM public.site_settings WHERE key = 'availability';
  IF (v_val->>'enabled')::BOOLEAN IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Seed overwrote owner setting!';
  END IF;
END
$$;

-- 4. Verify single active super-admin constraint
DO $$
DECLARE
  v_err BOOLEAN := false;
BEGIN
  INSERT INTO public.admin_allowlist (auth_user_id, verified_email, display_name, is_active)
  VALUES ('11111111-1111-1111-1111-111111111111', 'chandraprakash.codes@gmail.com', 'Chandraprakash C', true);

  BEGIN
    INSERT INTO public.admin_allowlist (auth_user_id, verified_email, display_name, is_active)
    VALUES ('22222222-2222-2222-2222-222222222222', 'other@example.com', 'Other', true);
  EXCEPTION WHEN unique_violation THEN
    v_err := true;
  END;

  IF NOT v_err THEN
    RAISE EXCEPTION 'Expected unique_violation when inserting second active super admin';
  END IF;
END
$$;

-- 5. Verify OTP challenge creation + single-use + attempt limits
DO $$
DECLARE
  v_admin_id UUID;
  v_c1 UUID;
  v_c2 UUID;
  v_res RECORD;
BEGIN
  SELECT id INTO v_admin_id FROM public.admin_allowlist WHERE is_active = true;

  v_c1 := app_private.create_admin_otp_challenge(v_admin_id, 'login', 'hmac_1', now() + INTERVAL '5 minutes', 2, 'req-1');
  v_c2 := app_private.create_admin_otp_challenge(v_admin_id, 'login', 'hmac_2', now() + INTERVAL '5 minutes', 2, 'req-2');

  -- Prior challenge must be invalidated
  SELECT * INTO v_res FROM app_private.consume_admin_otp_challenge(v_c1, 'login', 'hmac_1');
  IF v_res.verified OR v_res.reason <> 'CHALLENGE_INVALIDATED' THEN
    RAISE EXCEPTION 'Expected invalidated prior challenge, got %', v_res.reason;
  END IF;

  -- Wrong OTP increments attempt_count
  SELECT * INTO v_res FROM app_private.consume_admin_otp_challenge(v_c2, 'login', 'wrong_hmac');
  IF v_res.verified OR v_res.reason <> 'INVALID_OTP' THEN
    RAISE EXCEPTION 'Expected INVALID_OTP, got %', v_res.reason;
  END IF;

  -- Correct OTP succeeds once
  SELECT * INTO v_res FROM app_private.consume_admin_otp_challenge(v_c2, 'login', 'hmac_2');
  IF NOT v_res.verified OR v_res.reason <> 'VERIFIED' THEN
    RAISE EXCEPTION 'Expected VERIFIED, got %', v_res.reason;
  END IF;

  -- Replay must be rejected
  SELECT * INTO v_res FROM app_private.consume_admin_otp_challenge(v_c2, 'login', 'hmac_2');
  IF v_res.verified OR v_res.reason <> 'CHALLENGE_ALREADY_USED' THEN
    RAISE EXCEPTION 'Expected CHALLENGE_ALREADY_USED, got %', v_res.reason;
  END IF;
END
$$;

-- 6. Verify immutable audit log & FK media delete protection
DO $$
DECLARE
  v_audit_id UUID;
  v_asset_id UUID;
  v_proj_id UUID;
  v_blocked BOOLEAN := false;
BEGIN
  INSERT INTO public.admin_audit_logs (action, target_type, result)
  VALUES ('test_event', 'system', 'success')
  RETURNING id INTO v_audit_id;

  BEGIN
    UPDATE public.admin_audit_logs SET result = 'denied' WHERE id = v_audit_id;
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'Audit log UPDATE was not blocked';
  END IF;

  INSERT INTO public.projects (slug, title, category, summary)
  VALUES ('test-verification-project', 'Test Verification Project', 'Full-Stack Web', 'Integration verification project.')
  RETURNING id INTO v_proj_id;

  INSERT INTO public.media_assets (
    bucket_scope, bucket_name, object_key, public_url, original_filename, display_filename, declared_mime, detected_mime, kind, size_bytes, status
  )
  VALUES (
    'public', 'portfolio-public', 'projects/test-verification-project/test.webp', 'https://media.chandraprakash.me/projects/test-verification-project/test.webp',
    'test.webp', 'test.webp', 'image/webp', 'image/webp', 'image', 1024, 'ready'
  )
  RETURNING id INTO v_asset_id;

  INSERT INTO public.project_media (project_id, media_asset_id, role)
  VALUES (v_proj_id, v_asset_id, 'cover');

  v_blocked := false;
  BEGIN
    DELETE FROM public.media_assets WHERE id = v_asset_id;
  EXCEPTION WHEN restrict_violation OR foreign_key_violation THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'Referenced media_asset deletion should fail via FK RESTRICT';
  END IF;
END
$$;

-- 7. Verify atomic project publish creates revision and outbox event
DO $$
DECLARE
  v_admin_id UUID;
  v_proj_id UUID;
  v_pub RECORD;
  v_rev_count INTEGER;
  v_outbox_count INTEGER;
BEGIN
  SELECT id INTO v_admin_id FROM public.admin_allowlist WHERE is_active = true;
  SELECT id INTO v_proj_id FROM public.projects WHERE slug = 'test-verification-project';

  SELECT * INTO v_pub FROM app_private.publish_project_atomic(v_proj_id, v_admin_id, 'Initial publish test');
  SELECT count(*) INTO v_rev_count FROM public.content_revisions WHERE id = v_pub.revision_id;
  SELECT count(*) INTO v_outbox_count FROM public.outbox_events WHERE id = v_pub.outbox_id;

  IF v_rev_count <> 1 OR v_outbox_count <> 1 THEN
    RAISE EXCEPTION 'Atomic publish did not create revision (%) and outbox (%)', v_rev_count, v_outbox_count;
  END IF;
END
$$;

ROLLBACK;
