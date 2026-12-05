-- Reviewed Analytics Query: Incremental daily rollup aggregation
INSERT INTO public.analytics_daily_rollups (
  day, event_type, path, project_slug, referrer_host, device_category, event_count
)
SELECT
  (created_at AT TIME ZONE 'UTC')::DATE AS day,
  event_type,
  path,
  COALESCE(project_slug, ''),
  COALESCE(referrer_host, ''),
  device_category,
  count(*)::INTEGER
FROM public.analytics_events
WHERE created_at >= (now() - INTERVAL '2 days')
  AND consent_state <> 'opted_out'
GROUP BY 1, 2, 3, 4, 5, 6
ON CONFLICT (day, event_type, path, project_slug, referrer_host, device_category)
DO UPDATE SET
  event_count = EXCLUDED.event_count,
  updated_at = now();
