-- ============================================================================
-- Seed 002: Default Social Provider Slots (9 Supported Providers)
-- ============================================================================
-- GitHub and TryHackMe use verified URLs; all other slots start disabled/blank.

INSERT INTO public.social_links (
  provider, label, url, enabled, show_in_header, show_in_footer, show_in_contact, icon_key, sort_order
)
VALUES
  ('github', 'GitHub', 'https://github.com/0xchandru', true, false, true, true, 'github', 1),
  ('tryhackme', 'TryHackMe', 'https://tryhackme.com/p/0xchandru', true, false, true, true, 'tryhackme', 2),
  ('linkedin', 'LinkedIn', '', false, false, true, true, 'linkedin', 3),
  ('instagram', 'Instagram', '', false, false, true, true, 'instagram', 4),
  ('whatsapp', 'WhatsApp', '', false, false, true, true, 'whatsapp', 5),
  ('telegram', 'Telegram', '', false, false, true, true, 'telegram', 6),
  ('x', 'X', '', false, false, true, true, 'x', 7),
  ('youtube', 'YouTube', '', false, false, true, true, 'youtube', 8),
  ('discord', 'Discord', '', false, false, true, true, 'discord', 9)
ON CONFLICT (provider) DO NOTHING;
