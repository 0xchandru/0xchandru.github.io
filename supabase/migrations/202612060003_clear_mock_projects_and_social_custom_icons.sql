-- ============================================================================
-- Migration 0003 (2026-12-06): Clear Mock Projects & Custom Social Link Icons
-- ============================================================================

-- Remove seeded sample/mock projects and certifications so the portfolio contains
-- only verified real items authored by the owner.
DELETE FROM public.projects
 WHERE slug IN ('secops-console', 'threatlens', 'soc-home-lab');

DELETE FROM public.certifications
 WHERE title IN (
   'Google Cybersecurity Professional Certificate',
   'IBM Cybersecurity Analyst Professional Certificate',
   'IBM Cybersecurity Fundamentals',
   'SOC Level 1 Learning Path'
 );

-- Expand public.social_links to support custom platform slugs and Lucide/custom icon URLs.
ALTER TABLE public.social_links
  DROP CONSTRAINT IF EXISTS social_links_provider_check;

ALTER TABLE public.social_links
  DROP CONSTRAINT IF EXISTS chk_social_links_provider_slug;

ALTER TABLE public.social_links
  ADD CONSTRAINT chk_social_links_provider_slug
  CHECK (provider ~ '^[a-z0-9][a-z0-9_-]{0,48}$');

ALTER TABLE public.social_links
  ADD COLUMN IF NOT EXISTS icon_url TEXT NOT NULL DEFAULT '';

-- Backfill official Lucide static CDN icon URLs on existing rows if blank or broken 0.475.0.
UPDATE public.social_links
   SET icon_url = CASE provider
     WHEN 'github' THEN 'https://cdn.jsdelivr.net/npm/lucide-static@0.577.0/icons/github.svg'
     WHEN 'tryhackme' THEN 'https://cdn.jsdelivr.net/npm/lucide-static@0.577.0/icons/shield-check.svg'
     WHEN 'linkedin' THEN 'https://cdn.jsdelivr.net/npm/lucide-static@0.577.0/icons/linkedin.svg'
     WHEN 'instagram' THEN 'https://cdn.jsdelivr.net/npm/lucide-static@0.577.0/icons/instagram.svg'
     WHEN 'whatsapp' THEN 'https://cdn.jsdelivr.net/npm/lucide-static@0.577.0/icons/message-circle.svg'
     WHEN 'telegram' THEN 'https://cdn.jsdelivr.net/npm/lucide-static@0.577.0/icons/send.svg'
     WHEN 'x' THEN 'https://cdn.jsdelivr.net/npm/lucide-static@0.577.0/icons/twitter.svg'
     WHEN 'youtube' THEN 'https://cdn.jsdelivr.net/npm/lucide-static@0.577.0/icons/youtube.svg'
     WHEN 'discord' THEN 'https://cdn.jsdelivr.net/npm/lucide-static@0.577.0/icons/message-square.svg'
     WHEN 'gitlab' THEN 'https://cdn.jsdelivr.net/npm/lucide-static@0.577.0/icons/gitlab.svg'
     WHEN 'facebook' THEN 'https://cdn.jsdelivr.net/npm/lucide-static@0.577.0/icons/facebook.svg'
     WHEN 'threads' THEN 'https://cdn.jsdelivr.net/npm/lucide-static@0.577.0/icons/at-sign.svg'
     ELSE 'https://cdn.jsdelivr.net/npm/lucide-static@0.577.0/icons/globe.svg'
   END
 WHERE COALESCE(trim(icon_url), '') = ''
    OR icon_url LIKE '%lucide-static@0.475.0%';

-- Add extra developer/platform slots (disabled by default until URL verified).
INSERT INTO public.social_links (
  provider, label, url, enabled, show_in_header, show_in_footer, show_in_contact, icon_key, icon_url, sort_order
)
VALUES
  ('gitlab', 'GitLab', '', false, false, true, true, 'gitlab', 'https://cdn.jsdelivr.net/npm/lucide-static@0.577.0/icons/gitlab.svg', 10),
  ('facebook', 'Facebook', '', false, false, true, true, 'facebook', 'https://cdn.jsdelivr.net/npm/lucide-static@0.577.0/icons/facebook.svg', 11),
  ('threads', 'Threads', '', false, false, true, true, 'threads', 'https://cdn.jsdelivr.net/npm/lucide-static@0.577.0/icons/at-sign.svg', 12),
  ('website', 'Portfolio Website', '', false, false, true, true, 'website', 'https://cdn.jsdelivr.net/npm/lucide-static@0.577.0/icons/globe.svg', 13)
ON CONFLICT (provider) DO NOTHING;
