-- ============================================================================
-- Migration 0004: Experience and Certifications / Learning Paths
-- ============================================================================

-- Starts empty unless verified employment/internship records exist.
CREATE TABLE IF NOT EXISTS public.experiences (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  role            TEXT NOT NULL,
  employer        TEXT NOT NULL,
  employment_type TEXT NOT NULL DEFAULT '',
  location        TEXT NOT NULL DEFAULT '',
  start_date      DATE NOT NULL,
  end_date        DATE,
  is_current      BOOLEAN NOT NULL DEFAULT false,
  summary         TEXT NOT NULL DEFAULT '',
  highlights      JSONB NOT NULL DEFAULT '[]'::jsonb,
  external_url    TEXT CHECK (external_url IS NULL OR external_url = '' OR external_url ~* '^https?://'),
  editorial_state TEXT NOT NULL DEFAULT 'draft' CHECK (editorial_state IN ('draft', 'review', 'published', 'archived')),
  visible         BOOLEAN NOT NULL DEFAULT false,
  sort_order      INTEGER NOT NULL DEFAULT 0,
  version         INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_experience_dates CHECK (end_date IS NULL OR end_date >= start_date),
  CONSTRAINT chk_experience_current CHECK (NOT (is_current = true AND end_date IS NOT NULL))
);

CREATE INDEX IF NOT EXISTS idx_experiences_visible_sort
  ON public.experiences (editorial_state, visible, sort_order ASC, start_date DESC);

CREATE TRIGGER trg_experiences_updated_at
  BEFORE UPDATE ON public.experiences
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.certifications (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title           TEXT NOT NULL,
  issuer          TEXT NOT NULL,
  classification  TEXT NOT NULL CHECK (classification IN ('certification', 'course', 'learning_path', 'workshop', 'other')),
  issue_date      DATE,
  expiry_date     DATE,
  credential_id   TEXT,
  credential_url  TEXT CHECK (credential_url IS NULL OR credential_url = '' OR credential_url ~* '^https?://'),
  description     TEXT NOT NULL DEFAULT '',
  editorial_state TEXT NOT NULL DEFAULT 'published' CHECK (editorial_state IN ('draft', 'review', 'published', 'archived')),
  visible         BOOLEAN NOT NULL DEFAULT true,
  sort_order      INTEGER NOT NULL DEFAULT 0,
  version         INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_certifications_title_issuer UNIQUE (title, issuer),
  CONSTRAINT chk_cert_dates CHECK (expiry_date IS NULL OR issue_date IS NULL OR expiry_date >= issue_date)
);

CREATE INDEX IF NOT EXISTS idx_certifications_visible_sort
  ON public.certifications (editorial_state, visible, sort_order ASC, created_at ASC);

CREATE TRIGGER trg_certifications_updated_at
  BEFORE UPDATE ON public.certifications
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();
