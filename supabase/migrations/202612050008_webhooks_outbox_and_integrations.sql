-- ============================================================================
-- Migration 0008: Webhooks, Transactional Outbox, Integrations, and RPCs
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.webhook_events (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider          TEXT NOT NULL CHECK (provider IN ('resend', 'gmail')),
  provider_event_id TEXT NOT NULL,
  event_type        TEXT NOT NULL,
  status            TEXT NOT NULL DEFAULT 'received' CHECK (
    status IN ('received', 'processing', 'processed', 'failed', 'ignored')
  ),
  summary_json      JSONB NOT NULL DEFAULT '{}'::jsonb,
  error_summary     TEXT,
  received_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  processed_at      TIMESTAMPTZ,
  CONSTRAINT uq_webhook_events_provider_id UNIQUE (provider, provider_event_id)
);

CREATE INDEX IF NOT EXISTS idx_webhook_events_status_received
  ON public.webhook_events (status, received_at DESC);

CREATE TABLE IF NOT EXISTS public.outbox_events (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_type      TEXT NOT NULL,
  aggregate_type  TEXT NOT NULL,
  aggregate_id    TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  payload         JSONB NOT NULL DEFAULT '{}'::jsonb,
  status          TEXT NOT NULL DEFAULT 'pending' CHECK (
    status IN ('pending', 'processing', 'completed', 'dead_letter')
  ),
  attempt_count   INTEGER NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
  max_attempts    INTEGER NOT NULL DEFAULT 8 CHECK (max_attempts >= 1),
  available_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  leased_until    TIMESTAMPTZ,
  leased_by       TEXT,
  last_error      TEXT,
  processed_at    TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_outbox_events_poll
  ON public.outbox_events (status, available_at ASC)
  WHERE status IN ('pending', 'processing');

CREATE TRIGGER trg_outbox_events_updated_at
  BEFORE UPDATE ON public.outbox_events
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.integration_connections (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider           TEXT NOT NULL UNIQUE CHECK (provider IN ('supabase', 'r2', 'resend', 'gmail', 'turnstile')),
  status             TEXT NOT NULL DEFAULT 'disabled' CHECK (
    status IN ('disabled', 'configured', 'connected', 'error', 'revoked')
  ),
  account_email      TEXT,
  granted_scopes     TEXT[] NOT NULL DEFAULT '{}',
  last_checked_at    TIMESTAMPTZ,
  last_success_at    TIMESTAMPTZ,
  last_error_summary TEXT,
  metadata_json      JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_integration_connections_updated_at
  BEFORE UPDATE ON public.integration_connections
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- Encrypted OAuth tokens reside strictly in app_private (never in public schema).
CREATE TABLE IF NOT EXISTS app_private.oauth_tokens (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider        TEXT NOT NULL UNIQUE CHECK (provider IN ('gmail')),
  ciphertext_b64  TEXT NOT NULL,
  nonce_b64       TEXT NOT NULL,
  auth_tag_b64    TEXT NOT NULL,
  key_version     INTEGER NOT NULL DEFAULT 1 CHECK (key_version >= 1),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_oauth_tokens_updated_at
  BEFORE UPDATE ON app_private.oauth_tokens
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- Atomic outbox claim helper for worker process
CREATE OR REPLACE FUNCTION app_private.claim_outbox_events(
  p_worker_id TEXT,
  p_limit INTEGER DEFAULT 10,
  p_lease_seconds INTEGER DEFAULT 60
)
RETURNS SETOF public.outbox_events
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  RETURN QUERY
  WITH candidate AS (
    SELECT id
      FROM public.outbox_events
     WHERE (
       (status = 'pending' AND available_at <= now())
       OR (status = 'processing' AND leased_until IS NOT NULL AND leased_until <= now())
     )
       AND attempt_count < max_attempts
     ORDER BY available_at ASC, created_at ASC
     LIMIT p_limit
     FOR UPDATE SKIP LOCKED
  )
  UPDATE public.outbox_events o
     SET status = 'processing',
         leased_by = p_worker_id,
         leased_until = now() + make_interval(secs => p_lease_seconds),
         attempt_count = o.attempt_count + 1
    FROM candidate
   WHERE o.id = candidate.id
  RETURNING o.*;
END;
$$;

-- Atomic project publish: updates state + version, records immutable revision, enqueues revalidation
CREATE OR REPLACE FUNCTION app_private.publish_project_atomic(
  p_project_id UUID,
  p_actor_admin_id UUID,
  p_change_summary TEXT DEFAULT 'Published project'
)
RETURNS TABLE (
  project_id UUID,
  new_version INTEGER,
  revision_id UUID,
  outbox_id UUID
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_project public.projects%ROWTYPE;
  v_revision_id UUID;
  v_outbox_id UUID;
BEGIN
  UPDATE public.projects
     SET editorial_state = 'published',
         published_at = COALESCE(published_at, now()),
         version = version + 1
   WHERE id = p_project_id
   RETURNING * INTO v_project;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Project % not found', p_project_id
      USING ERRCODE = 'P0002';
  END IF;

  INSERT INTO public.content_revisions (
    entity_type,
    entity_id,
    version,
    editorial_state,
    snapshot_json,
    actor_admin_id,
    change_summary
  )
  VALUES (
    'project',
    v_project.id,
    v_project.version,
    v_project.editorial_state,
    to_jsonb(v_project),
    p_actor_admin_id,
    p_change_summary
  )
  RETURNING id INTO v_revision_id;

  INSERT INTO public.outbox_events (
    event_type,
    aggregate_type,
    aggregate_id,
    idempotency_key,
    payload
  )
  VALUES (
    'project.published',
    'project',
    v_project.id::TEXT,
    'project.published:' || v_project.id::TEXT || ':v' || v_project.version::TEXT,
    jsonb_build_object(
      'projectId', v_project.id,
      'slug', v_project.slug,
      'version', v_project.version
    )
  )
  RETURNING id INTO v_outbox_id;

  RETURN QUERY SELECT v_project.id, v_project.version, v_revision_id, v_outbox_id;
END;
$$;
