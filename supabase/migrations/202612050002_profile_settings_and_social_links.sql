-- ============================================================================
-- Migration 0002: Profile, Education, Skills, Site Settings, and Social Links
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.profile (
  id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  is_primary             BOOLEAN NOT NULL DEFAULT true,
  full_name              TEXT NOT NULL,
  handle                 TEXT NOT NULL,
  primary_role           TEXT NOT NULL,
  secondary_positioning  TEXT NOT NULL,
  location               TEXT NOT NULL,
  email                  TEXT NOT NULL,
  tagline                TEXT NOT NULL,
  alternative_tagline    TEXT NOT NULL DEFAULT '',
  hero_summary           TEXT NOT NULL DEFAULT '',
  about_markdown         TEXT NOT NULL DEFAULT '',
  version                INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at             TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_profile_single_primary
  ON public.profile (is_primary)
  WHERE is_primary = true;

CREATE TRIGGER trg_profile_updated_at
  BEFORE UPDATE ON public.profile
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.education (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  degree      TEXT NOT NULL,
  institution TEXT NOT NULL,
  university  TEXT NOT NULL,
  start_year  INTEGER NOT NULL CHECK (start_year >= 1990 AND start_year <= 2100),
  end_year    INTEGER CHECK (end_year IS NULL OR end_year >= start_year),
  cgpa        TEXT,
  description TEXT NOT NULL DEFAULT '',
  sort_order  INTEGER NOT NULL DEFAULT 0,
  published   BOOLEAN NOT NULL DEFAULT true,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_education_identity UNIQUE (degree, institution, start_year)
);

CREATE INDEX IF NOT EXISTS idx_education_published_sort
  ON public.education (published, sort_order ASC, start_year DESC);

CREATE TRIGGER trg_education_updated_at
  BEFORE UPDATE ON public.education
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.skill_groups (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug              TEXT NOT NULL UNIQUE,
  name              TEXT NOT NULL,
  description       TEXT NOT NULL DEFAULT '',
  is_secondary_edge BOOLEAN NOT NULL DEFAULT false,
  sort_order        INTEGER NOT NULL DEFAULT 0,
  published         BOOLEAN NOT NULL DEFAULT true,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_skill_groups_updated_at
  BEFORE UPDATE ON public.skill_groups
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.skills (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id     UUID NOT NULL REFERENCES public.skill_groups(id) ON DELETE CASCADE,
  name         TEXT NOT NULL,
  category_key TEXT NOT NULL,
  icon_class   TEXT NOT NULL DEFAULT '',
  sort_order   INTEGER NOT NULL DEFAULT 0,
  published    BOOLEAN NOT NULL DEFAULT true,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_skills_group_name UNIQUE (group_id, name)
);

CREATE INDEX IF NOT EXISTS idx_skills_group_sort
  ON public.skills (group_id, published, sort_order ASC);

CREATE TRIGGER trg_skills_updated_at
  BEFORE UPDATE ON public.skills
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- Public runtime settings only; never store secrets or tokens in site_settings.
CREATE TABLE IF NOT EXISTS public.site_settings (
  key        TEXT PRIMARY KEY CHECK (key ~ '^[a-z0-9_]+$'),
  value_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  version    INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_site_settings_updated_at
  BEFORE UPDATE ON public.site_settings
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.social_links (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider        TEXT NOT NULL UNIQUE CHECK (
    provider IN (
      'github',
      'linkedin',
      'instagram',
      'whatsapp',
      'telegram',
      'x',
      'youtube',
      'discord',
      'tryhackme'
    )
  ),
  label           TEXT NOT NULL,
  url             TEXT NOT NULL DEFAULT '',
  enabled         BOOLEAN NOT NULL DEFAULT false,
  show_in_header  BOOLEAN NOT NULL DEFAULT false,
  show_in_footer  BOOLEAN NOT NULL DEFAULT true,
  show_in_contact BOOLEAN NOT NULL DEFAULT true,
  icon_key        TEXT NOT NULL,
  sort_order      INTEGER NOT NULL DEFAULT 0,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_social_enabled_requires_url CHECK (
    enabled = false OR (
      length(trim(url)) > 0 AND url ~* '^https?://'
    )
  )
);

CREATE INDEX IF NOT EXISTS idx_social_links_sort
  ON public.social_links (enabled, sort_order ASC, provider ASC);

CREATE TRIGGER trg_social_links_updated_at
  BEFORE UPDATE ON public.social_links
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();
