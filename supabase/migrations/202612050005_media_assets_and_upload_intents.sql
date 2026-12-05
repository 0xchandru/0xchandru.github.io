-- ============================================================================
-- Migration 0005: Media Assets, Upload Intents, Project Media, and Resume
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.media_assets (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  bucket_scope       TEXT NOT NULL CHECK (bucket_scope IN ('public', 'private')),
  bucket_name        TEXT NOT NULL,
  object_key         TEXT NOT NULL UNIQUE,
  public_url         TEXT,
  original_filename  TEXT NOT NULL,
  display_filename   TEXT NOT NULL,
  declared_mime      TEXT NOT NULL,
  detected_mime      TEXT NOT NULL,
  kind               TEXT NOT NULL CHECK (kind IN ('image', 'video', 'pdf', 'attachment', 'other')),
  size_bytes         BIGINT NOT NULL CHECK (size_bytes >= 0),
  original_bytes     BIGINT CHECK (original_bytes IS NULL OR original_bytes >= 0),
  checksum_sha256    TEXT NOT NULL DEFAULT '',
  width              INTEGER CHECK (width IS NULL OR width > 0),
  height             INTEGER CHECK (height IS NULL OR height > 0),
  duration_seconds   NUMERIC(8, 2) CHECK (duration_seconds IS NULL OR duration_seconds >= 0),
  poster_asset_id    UUID REFERENCES public.media_assets(id) ON DELETE SET NULL,
  alt_text           TEXT NOT NULL DEFAULT '',
  compression_preset TEXT,
  status             TEXT NOT NULL DEFAULT 'ready' CHECK (status IN ('pending', 'ready', 'trashed', 'deleted')),
  trashed_at         TIMESTAMPTZ,
  purge_after        TIMESTAMPTZ,
  uploaded_by        UUID,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_media_private_no_public_url CHECK (
    bucket_scope = 'public' OR public_url IS NULL
  )
);

CREATE INDEX IF NOT EXISTS idx_media_assets_scope_status_created
  ON public.media_assets (bucket_scope, status, kind, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_media_assets_checksum
  ON public.media_assets (checksum_sha256)
  WHERE checksum_sha256 <> '';

CREATE TRIGGER trg_media_assets_updated_at
  BEFORE UPDATE ON public.media_assets
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.media_upload_intents (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  bucket_scope          TEXT NOT NULL CHECK (bucket_scope IN ('public', 'private')),
  object_key            TEXT NOT NULL UNIQUE,
  category              TEXT NOT NULL,
  expected_mime         TEXT NOT NULL,
  max_size_bytes        BIGINT NOT NULL CHECK (max_size_bytes > 0),
  actual_size_bytes     BIGINT CHECK (actual_size_bytes IS NULL OR actual_size_bytes >= 0),
  checksum_sha256       TEXT NOT NULL DEFAULT '',
  compression_preset    TEXT,
  is_multipart          BOOLEAN NOT NULL DEFAULT false,
  r2_upload_id          TEXT,
  parts_json            JSONB NOT NULL DEFAULT '[]'::jsonb,
  status                TEXT NOT NULL DEFAULT 'initiated' CHECK (
    status IN ('initiated', 'uploading', 'completed', 'expired', 'aborted', 'failed')
  ),
  expires_at            TIMESTAMPTZ NOT NULL,
  created_by_session_id UUID,
  completed_asset_id    UUID REFERENCES public.media_assets(id) ON DELETE SET NULL,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_media_upload_intents_status_expires
  ON public.media_upload_intents (status, expires_at ASC);

CREATE TRIGGER trg_media_upload_intents_updated_at
  BEFORE UPDATE ON public.media_upload_intents
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- Join table linking projects to media assets; ON DELETE RESTRICT prevents deleting live assets.
CREATE TABLE IF NOT EXISTS public.project_media (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id     UUID NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  media_asset_id UUID NOT NULL REFERENCES public.media_assets(id) ON DELETE RESTRICT,
  role           TEXT NOT NULL CHECK (role IN ('cover', 'gallery', 'demo_video', 'attachment')),
  caption        TEXT NOT NULL DEFAULT '',
  alt_text       TEXT NOT NULL DEFAULT '',
  sort_order     INTEGER NOT NULL DEFAULT 0,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_project_media_role UNIQUE (project_id, media_asset_id, role)
);

CREATE INDEX IF NOT EXISTS idx_project_media_project_sort
  ON public.project_media (project_id, role, sort_order ASC);

-- Optional media links on profile, experience, and certifications (also RESTRICT on delete)
ALTER TABLE public.profile
  ADD COLUMN IF NOT EXISTS avatar_media_id UUID REFERENCES public.media_assets(id) ON DELETE RESTRICT;

ALTER TABLE public.experiences
  ADD COLUMN IF NOT EXISTS logo_media_id UUID REFERENCES public.media_assets(id) ON DELETE RESTRICT;

ALTER TABLE public.certifications
  ADD COLUMN IF NOT EXISTS media_asset_id UUID REFERENCES public.media_assets(id) ON DELETE RESTRICT;

-- Versioned resume records pointing to a public PDF asset
CREATE TABLE IF NOT EXISTS public.resume_versions (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  media_asset_id UUID NOT NULL REFERENCES public.media_assets(id) ON DELETE RESTRICT,
  version_label  TEXT NOT NULL,
  is_active      BOOLEAN NOT NULL DEFAULT false,
  uploaded_by    UUID,
  published_at   TIMESTAMPTZ,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_resume_versions_single_active
  ON public.resume_versions (is_active)
  WHERE is_active = true;
