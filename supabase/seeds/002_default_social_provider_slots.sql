-- ============================================================================
-- Seed 002: Default Social Provider Slots with Lucide Icon URLs
-- ============================================================================
-- GitHub and TryHackMe use verified URLs; all other slots start disabled/blank.

INSERT INTO public.social_links (
  provider, label, url, enabled, show_in_header, show_in_footer, show_in_contact, icon_key, icon_url, sort_order
)
VALUES
  ('github', 'GitHub', 'https://github.com/0xchandru', true, false, true, true, 'github', 'https://cdn.jsdelivr.net/npm/lucide-static@0.475.0/icons/github.svg', 1),
  ('tryhackme', 'TryHackMe', 'https://tryhackme.com/p/0xchandru', true, false, true, true, 'tryhackme', 'https://cdn.jsdelivr.net/npm/lucide-static@0.475.0/icons/shield-check.svg', 2),
  ('linkedin', 'LinkedIn', '', false, false, true, true, 'linkedin', 'https://cdn.jsdelivr.net/npm/lucide-static@0.475.0/icons/linkedin.svg', 3),
  ('instagram', 'Instagram', '', false, false, true, true, 'instagram', 'https://cdn.jsdelivr.net/npm/lucide-static@0.475.0/icons/instagram.svg', 4),
  ('whatsapp', 'WhatsApp', '', false, false, true, true, 'whatsapp', 'https://cdn.jsdelivr.net/npm/lucide-static@0.475.0/icons/message-circle.svg', 5),
  ('telegram', 'Telegram', '', false, false, true, true, 'telegram', 'https://cdn.jsdelivr.net/npm/lucide-static@0.475.0/icons/send.svg', 6),
  ('x', 'X (Twitter)', '', false, false, true, true, 'x', 'https://cdn.jsdelivr.net/npm/lucide-static@0.475.0/icons/twitter.svg', 7),
  ('youtube', 'YouTube', '', false, false, true, true, 'youtube', 'https://cdn.jsdelivr.net/npm/lucide-static@0.475.0/icons/youtube.svg', 8),
  ('discord', 'Discord', '', false, false, true, true, 'discord', 'https://cdn.jsdelivr.net/npm/lucide-static@0.475.0/icons/message-square.svg', 9),
  ('gitlab', 'GitLab', '', false, false, true, true, 'gitlab', 'https://cdn.jsdelivr.net/npm/lucide-static@0.475.0/icons/gitlab.svg', 10),
  ('facebook', 'Facebook', '', false, false, true, true, 'facebook', 'https://cdn.jsdelivr.net/npm/lucide-static@0.475.0/icons/facebook.svg', 11),
  ('threads', 'Threads', '', false, false, true, true, 'threads', 'https://cdn.jsdelivr.net/npm/lucide-static@0.475.0/icons/at-sign.svg', 12),
  ('website', 'Portfolio Website', '', false, false, true, true, 'website', 'https://cdn.jsdelivr.net/npm/lucide-static@0.475.0/icons/globe.svg', 13)
ON CONFLICT (provider) DO NOTHING;
