-- ============================================================================
-- RLS Allow and Deny Verification Tests (anon and authenticated roles)
-- ============================================================================
\set ON_ERROR_STOP on

BEGIN;

-- Prepare test fixtures as privileged role before switching to anon/authenticated
INSERT INTO public.media_assets (
  bucket_scope, bucket_name, object_key, public_url, original_filename, display_filename, declared_mime, detected_mime, kind, size_bytes, status
)
VALUES
  ('public', 'portfolio-public', 'public/ok.webp', 'https://media.chandraprakash.me/public/ok.webp', 'ok.webp', 'ok.webp', 'image/webp', 'image/webp', 'image', 512, 'ready'),
  ('private', 'portfolio-private', 'private/secret.pdf', NULL, 'secret.pdf', 'secret.pdf', 'application/pdf', 'application/pdf', 'pdf', 1024, 'ready');

INSERT INTO public.contact_enquiries (name, email, message)
VALUES ('Visitor', 'visitor@example.com', 'Hello there');

INSERT INTO public.admin_allowlist (auth_user_id, verified_email, display_name, is_active)
VALUES ('11111111-1111-1111-1111-111111111111', 'chandraprakash.codes@gmail.com', 'Chandraprakash C', true);

-- Switch to anon role
SET LOCAL ROLE anon;

DO $$
DECLARE
  v_cnt INTEGER;
  v_denied BOOLEAN;
BEGIN
  -- Allowed public reads
  SELECT count(*) INTO v_cnt FROM public.site_settings;
  IF v_cnt < 1 THEN RAISE EXCEPTION 'anon should read site_settings'; END IF;

  SELECT count(*) INTO v_cnt FROM public.certifications;
  IF v_cnt <> 0 THEN RAISE EXCEPTION 'anon should read 0 seeded certifications initially, got %', v_cnt; END IF;

  SELECT count(*) INTO v_cnt FROM public.social_links;
  IF v_cnt <> 2 THEN RAISE EXCEPTION 'anon should only see 2 enabled social_links, saw %', v_cnt; END IF;

  -- Draft projects must NOT be visible to anon
  SELECT count(*) INTO v_cnt FROM public.projects;
  IF v_cnt <> 0 THEN RAISE EXCEPTION 'anon saw % draft projects!', v_cnt; END IF;

  -- Private media assets must NOT be visible to anon
  SELECT count(*) INTO v_cnt FROM public.media_assets WHERE bucket_scope = 'private';
  IF v_cnt <> 0 THEN RAISE EXCEPTION 'anon saw private media assets!'; END IF;

  -- Private tables must raise insufficient_privilege
  v_denied := false;
  BEGIN
    PERFORM count(*) FROM public.contact_enquiries;
  EXCEPTION WHEN insufficient_privilege THEN
    v_denied := true;
  END;
  IF NOT v_denied THEN RAISE EXCEPTION 'anon could query contact_enquiries!'; END IF;

  v_denied := false;
  BEGIN
    PERFORM count(*) FROM public.admin_sessions;
  EXCEPTION WHEN insufficient_privilege THEN
    v_denied := true;
  END;
  IF NOT v_denied THEN RAISE EXCEPTION 'anon could query admin_sessions!'; END IF;

  v_denied := false;
  BEGIN
    PERFORM count(*) FROM public.admin_login_challenges;
  EXCEPTION WHEN insufficient_privilege THEN
    v_denied := true;
  END;
  IF NOT v_denied THEN RAISE EXCEPTION 'anon could query admin_login_challenges!'; END IF;

  v_denied := false;
  BEGIN
    PERFORM count(*) FROM public.admin_audit_logs;
  EXCEPTION WHEN insufficient_privilege THEN
    v_denied := true;
  END;
  IF NOT v_denied THEN RAISE EXCEPTION 'anon could query admin_audit_logs!'; END IF;

  v_denied := false;
  BEGIN
    PERFORM count(*) FROM public.email_messages;
  EXCEPTION WHEN insufficient_privilege THEN
    v_denied := true;
  END;
  IF NOT v_denied THEN RAISE EXCEPTION 'anon could query email_messages!'; END IF;

  v_denied := false;
  BEGIN
    PERFORM count(*) FROM app_private.oauth_tokens;
  EXCEPTION WHEN insufficient_privilege THEN
    v_denied := true;
  END;
  IF NOT v_denied THEN RAISE EXCEPTION 'anon could query app_private.oauth_tokens!'; END IF;

  v_denied := false;
  BEGIN
    PERFORM count(*) FROM public.admin_passkeys;
  EXCEPTION WHEN insufficient_privilege THEN
    v_denied := true;
  END;
  IF NOT v_denied THEN RAISE EXCEPTION 'anon could query public.admin_passkeys!'; END IF;

  -- Public writes must be denied
  v_denied := false;
  BEGIN
    INSERT INTO public.site_settings (key, value_json) VALUES ('hacked', '{}'::jsonb);
  EXCEPTION WHEN insufficient_privilege THEN
    v_denied := true;
  END;
  IF NOT v_denied THEN RAISE EXCEPTION 'anon could write to site_settings!'; END IF;
END
$$;

RESET ROLE;

-- Switch to authenticated role (ordinary authenticated JWT must also be denied private tables)
SET LOCAL ROLE authenticated;

DO $$
DECLARE
  v_denied BOOLEAN := false;
BEGIN
  BEGIN
    PERFORM count(*) FROM public.admin_allowlist;
  EXCEPTION WHEN insufficient_privilege THEN
    v_denied := true;
  END;
  IF NOT v_denied THEN RAISE EXCEPTION 'authenticated could query admin_allowlist!'; END IF;

  v_denied := false;
  BEGIN
    DELETE FROM public.projects;
  EXCEPTION WHEN insufficient_privilege THEN
    v_denied := true;
  END;
  IF NOT v_denied THEN RAISE EXCEPTION 'authenticated could delete projects!'; END IF;
END
$$;

RESET ROLE;
ROLLBACK;
