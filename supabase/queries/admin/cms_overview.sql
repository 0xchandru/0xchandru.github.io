-- Reviewed Admin Query: Operational summary counts for Admin Overview Dashboard
SELECT
  (SELECT count(*) FROM public.projects WHERE editorial_state = 'published') AS published_projects,
  (SELECT count(*) FROM public.projects WHERE editorial_state = 'draft') AS draft_projects,
  (SELECT count(*) FROM public.projects WHERE featured = true AND editorial_state = 'published') AS featured_projects,
  (SELECT count(*) FROM public.experiences WHERE editorial_state = 'published' AND visible = true) AS published_experiences,
  (SELECT count(*) FROM public.certifications WHERE editorial_state = 'published' AND visible = true) AS published_certifications,
  (SELECT count(*) FROM public.contact_enquiries WHERE status = 'new') AS unread_enquiries,
  (SELECT COALESCE(sum(size_bytes), 0) FROM public.media_assets WHERE bucket_scope = 'public' AND status = 'ready') AS public_media_bytes,
  (SELECT count(*) FROM public.outbox_events WHERE status = 'dead_letter') AS dead_letter_jobs;
