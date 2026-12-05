-- ============================================================================
-- Migration 0006: Contact Enquiries and Separated Email Provider Tables
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.contact_enquiries (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name            TEXT NOT NULL,
  email           TEXT NOT NULL,
  purpose         TEXT NOT NULL DEFAULT 'General Inquiry',
  subject         TEXT NOT NULL DEFAULT 'Portfolio Enquiry',
  company         TEXT,
  message         TEXT NOT NULL,
  status          TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'read', 'replied', 'archived', 'spam')),
  source_page     TEXT NOT NULL DEFAULT '/',
  referrer_host   TEXT,
  ip_hmac         TEXT,
  idempotency_key TEXT UNIQUE,
  admin_notes     TEXT NOT NULL DEFAULT '',
  read_at         TIMESTAMPTZ,
  replied_at      TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_contact_enquiries_status_created
  ON public.contact_enquiries (status, created_at DESC);

CREATE TRIGGER trg_contact_enquiries_updated_at
  BEFORE UPDATE ON public.contact_enquiries
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- Provider account metadata only (never store secrets or refresh tokens here)
CREATE TABLE IF NOT EXISTS public.email_accounts (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider      TEXT NOT NULL CHECK (provider IN ('resend', 'gmail')),
  account_email TEXT NOT NULL,
  display_name  TEXT NOT NULL DEFAULT '',
  status        TEXT NOT NULL DEFAULT 'unconfigured' CHECK (
    status IN ('unconfigured', 'configured', 'connected', 'error', 'disconnected')
  ),
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_email_accounts_provider_email UNIQUE (provider, account_email)
);

CREATE TRIGGER trg_email_accounts_updated_at
  BEFORE UPDATE ON public.email_accounts
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.email_threads (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider           TEXT NOT NULL CHECK (provider IN ('resend', 'gmail')),
  provider_thread_id TEXT,
  subject            TEXT NOT NULL DEFAULT '',
  enquiry_id         UUID REFERENCES public.contact_enquiries(id) ON DELETE SET NULL,
  last_message_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_email_threads_provider_tid
  ON public.email_threads (provider, provider_thread_id)
  WHERE provider_thread_id IS NOT NULL;

CREATE TRIGGER trg_email_threads_updated_at
  BEFORE UPDATE ON public.email_threads
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.email_messages (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  thread_id           UUID REFERENCES public.email_threads(id) ON DELETE CASCADE,
  provider            TEXT NOT NULL CHECK (provider IN ('resend', 'gmail')),
  provider_message_id TEXT,
  direction           TEXT NOT NULL CHECK (direction IN ('inbound', 'outbound')),
  from_email          TEXT NOT NULL,
  to_emails           TEXT[] NOT NULL DEFAULT '{}',
  reply_to            TEXT,
  subject             TEXT NOT NULL DEFAULT '',
  body_text           TEXT NOT NULL DEFAULT '',
  sanitized_html      TEXT NOT NULL DEFAULT '',
  delivery_status     TEXT NOT NULL DEFAULT 'queued',
  is_read             BOOLEAN NOT NULL DEFAULT false,
  enquiry_id          UUID REFERENCES public.contact_enquiries(id) ON DELETE SET NULL,
  sent_at             TIMESTAMPTZ,
  received_at         TIMESTAMPTZ,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_email_messages_provider_mid
  ON public.email_messages (provider, provider_message_id)
  WHERE provider_message_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_email_messages_provider_created
  ON public.email_messages (provider, created_at DESC);

CREATE TABLE IF NOT EXISTS public.email_attachments (
  id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  message_id             UUID NOT NULL REFERENCES public.email_messages(id) ON DELETE CASCADE,
  provider_attachment_id TEXT,
  media_asset_id         UUID REFERENCES public.media_assets(id) ON DELETE SET NULL,
  filename               TEXT NOT NULL,
  mime_type              TEXT NOT NULL,
  size_bytes             BIGINT NOT NULL CHECK (size_bytes >= 0),
  scan_status            TEXT NOT NULL DEFAULT 'pending' CHECK (scan_status IN ('pending', 'clean', 'blocked')),
  created_at             TIMESTAMPTZ NOT NULL DEFAULT now()
);
