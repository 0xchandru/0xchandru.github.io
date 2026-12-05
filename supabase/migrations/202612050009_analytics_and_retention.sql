-- ============================================================================
-- Migration 0009: Privacy-Safe Analytics, Rollups, and Durable Rate Limiter
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.analytics_events (
  id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  event_type      TEXT NOT NULL CHECK (
    event_type IN (
      'page_view',
      'project_open',
      'project_view',
      'github_click',
      'live_click',
      'resume_download',
      'contact_submit',
      'social_click'
    )
  ),
  path            TEXT NOT NULL,
  project_id      UUID REFERENCES public.projects(id) ON DELETE SET NULL,
  project_slug    TEXT,
  referrer_host   TEXT,
  device_category TEXT NOT NULL DEFAULT 'other' CHECK (device_category IN ('desktop', 'tablet', 'mobile', 'other')),
  consent_state   TEXT NOT NULL DEFAULT 'essential_only' CHECK (consent_state IN ('essential_only', 'granted', 'opted_out')),
  metadata        JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_analytics_events_created_type
  ON public.analytics_events (created_at DESC, event_type);

CREATE INDEX IF NOT EXISTS idx_analytics_events_project_slug
  ON public.analytics_events (project_slug, created_at DESC)
  WHERE project_slug IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.analytics_daily_rollups (
  day             DATE NOT NULL,
  event_type      TEXT NOT NULL,
  path            TEXT NOT NULL DEFAULT '',
  project_slug    TEXT NOT NULL DEFAULT '',
  referrer_host   TEXT NOT NULL DEFAULT '',
  device_category TEXT NOT NULL DEFAULT 'other',
  event_count     INTEGER NOT NULL DEFAULT 0 CHECK (event_count >= 0),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (day, event_type, path, project_slug, referrer_host, device_category)
);

CREATE TRIGGER trg_analytics_daily_rollups_updated_at
  BEFORE UPDATE ON public.analytics_daily_rollups
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- Durable multi-instance rate limiting table (used when Redis is not configured)
CREATE TABLE IF NOT EXISTS public.rate_limit_buckets (
  bucket_key        TEXT PRIMARY KEY,
  window_started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  hit_count         INTEGER NOT NULL DEFAULT 0 CHECK (hit_count >= 0),
  blocked_until     TIMESTAMPTZ,
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_rate_limit_buckets_updated_at
  BEFORE UPDATE ON public.rate_limit_buckets
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION app_private.consume_rate_limit(
  p_bucket_key TEXT,
  p_window_seconds INTEGER,
  p_max_hits INTEGER
)
RETURNS TABLE (
  allowed BOOLEAN,
  remaining INTEGER,
  reset_at TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_now TIMESTAMPTZ := now();
  v_row public.rate_limit_buckets%ROWTYPE;
  v_window INTERVAL := make_interval(secs => p_window_seconds);
BEGIN
  INSERT INTO public.rate_limit_buckets (bucket_key, window_started_at, hit_count)
  VALUES (p_bucket_key, v_now, 0)
  ON CONFLICT (bucket_key) DO NOTHING;

  SELECT * INTO v_row
    FROM public.rate_limit_buckets
   WHERE bucket_key = p_bucket_key
     FOR UPDATE;

  IF v_row.window_started_at + v_window <= v_now THEN
    UPDATE public.rate_limit_buckets
       SET window_started_at = v_now,
           hit_count = 1,
           blocked_until = NULL
     WHERE bucket_key = p_bucket_key
     RETURNING * INTO v_row;

    RETURN QUERY SELECT true, GREATEST(0, p_max_hits - 1), v_row.window_started_at + v_window;
    RETURN;
  END IF;

  IF v_row.hit_count >= p_max_hits THEN
    RETURN QUERY SELECT false, 0, v_row.window_started_at + v_window;
    RETURN;
  END IF;

  UPDATE public.rate_limit_buckets
     SET hit_count = hit_count + 1
   WHERE bucket_key = p_bucket_key
   RETURNING * INTO v_row;

  RETURN QUERY SELECT true, GREATEST(0, p_max_hits - v_row.hit_count), v_row.window_started_at + v_window;
END;
$$;
