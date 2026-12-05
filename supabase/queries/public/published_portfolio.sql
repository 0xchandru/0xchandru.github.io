-- Reviewed Public Query: Fetch published projects ordered for portfolio display
SELECT
  id,
  slug,
  title,
  subtitle,
  category,
  status,
  summary,
  highlights,
  tech_stack,
  integrations,
  github_url,
  live_url,
  cta_primary_label,
  cta_secondary_label,
  featured,
  sort_order,
  published_at
FROM public.projects
WHERE editorial_state = 'published'
ORDER BY featured DESC, sort_order ASC, created_at DESC;
