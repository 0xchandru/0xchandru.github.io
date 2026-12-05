-- ============================================================================
-- Migration 0003: Projects, Slug Redirects, and Content Revisions
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.projects (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug                TEXT NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  title               TEXT NOT NULL,
  subtitle            TEXT NOT NULL DEFAULT '',
  category            TEXT NOT NULL,
  status              TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('completed', 'ongoing', 'lab')),
  editorial_state     TEXT NOT NULL DEFAULT 'draft' CHECK (editorial_state IN ('draft', 'review', 'published', 'archived')),
  summary             TEXT NOT NULL,
  problem_md          TEXT NOT NULL DEFAULT '',
  solution_md         TEXT NOT NULL DEFAULT '',
  architecture_md     TEXT NOT NULL DEFAULT '',
  implementation_md   TEXT NOT NULL DEFAULT '',
  security_md         TEXT NOT NULL DEFAULT '',
  case_study_md       TEXT NOT NULL DEFAULT '',
  highlights          JSONB NOT NULL DEFAULT '[]'::jsonb,
  tech_stack          TEXT[] NOT NULL DEFAULT '{}',
  integrations        TEXT[] NOT NULL DEFAULT '{}',
  github_url          TEXT CHECK (github_url IS NULL OR github_url = '' OR github_url ~* '^https?://'),
  live_url            TEXT CHECK (live_url IS NULL OR live_url = '' OR live_url ~* '^https?://'),
  cta_primary_label   TEXT NOT NULL DEFAULT 'View Live',
  cta_secondary_label TEXT NOT NULL DEFAULT 'GitHub',
  seo_title           TEXT,
  seo_description     TEXT,
  canonical_path      TEXT,
  featured            BOOLEAN NOT NULL DEFAULT false,
  sort_order          INTEGER NOT NULL DEFAULT 0,
  version             INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  published_at        TIMESTAMPTZ,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_projects_editorial_sort
  ON public.projects (editorial_state, featured DESC, sort_order ASC, created_at DESC);

CREATE TRIGGER trg_projects_updated_at
  BEFORE UPDATE ON public.projects
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.project_slug_redirects (
  old_slug   TEXT PRIMARY KEY CHECK (old_slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_project_slug_redirects_project_id
  ON public.project_slug_redirects (project_id);

-- Immutable revision snapshots for preview and rollback.
CREATE TABLE IF NOT EXISTS public.content_revisions (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type    TEXT NOT NULL CHECK (entity_type IN ('project', 'experience', 'certification', 'profile', 'site_settings')),
  entity_id      UUID NOT NULL,
  version        INTEGER NOT NULL CHECK (version >= 1),
  editorial_state TEXT NOT NULL,
  snapshot_json  JSONB NOT NULL,
  actor_admin_id UUID,
  change_summary TEXT NOT NULL DEFAULT '',
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_content_revisions_entity_version UNIQUE (entity_type, entity_id, version)
);

CREATE INDEX IF NOT EXISTS idx_content_revisions_lookup
  ON public.content_revisions (entity_type, entity_id, created_at DESC);

CREATE TRIGGER trg_content_revisions_immutable
  BEFORE UPDATE OR DELETE ON public.content_revisions
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_immutable_mutation();
