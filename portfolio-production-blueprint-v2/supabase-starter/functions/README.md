# Supabase Edge Functions

Use only when a workload genuinely benefits from Supabase-native execution. The main REST API, admin authentication gate, R2 presign/verification, Resend integration and CMS business logic remain in `apps/api` to avoid splitting the trust boundary unnecessarily.
