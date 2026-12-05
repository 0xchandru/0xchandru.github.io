// Initial TypeScript database definitions aligned with migrations 0001-0010.
// Regenerate via `pnpm db:types` when connected to a live Supabase instance; never hand-edit generated output.

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export interface Database {
  public: {
    Tables: {
      profile: {
        Row: {
          id: string;
          is_primary: boolean;
          full_name: string;
          handle: string;
          primary_role: string;
          secondary_positioning: string;
          location: string;
          email: string;
          tagline: string;
          alternative_tagline: string;
          hero_summary: string;
          about_markdown: string;
          avatar_media_id: string | null;
          version: number;
          created_at: string;
          updated_at: string;
        };
      };
      education: {
        Row: {
          id: string;
          degree: string;
          institution: string;
          university: string;
          start_year: number;
          end_year: number | null;
          cgpa: string | null;
          description: string;
          sort_order: number;
          published: boolean;
          created_at: string;
          updated_at: string;
        };
      };
      site_settings: {
        Row: {
          key: string;
          value_json: Json;
          version: number;
          updated_at: string;
        };
      };
      social_links: {
        Row: {
          id: string;
          provider:
            | 'github'
            | 'linkedin'
            | 'instagram'
            | 'whatsapp'
            | 'telegram'
            | 'x'
            | 'youtube'
            | 'discord'
            | 'tryhackme';
          label: string;
          url: string;
          enabled: boolean;
          show_in_header: boolean;
          show_in_footer: boolean;
          show_in_contact: boolean;
          icon_key: string;
          sort_order: number;
          created_at: string;
          updated_at: string;
        };
      };
      projects: {
        Row: {
          id: string;
          slug: string;
          title: string;
          subtitle: string;
          category: string;
          status: 'completed' | 'ongoing' | 'lab';
          editorial_state: 'draft' | 'review' | 'published' | 'archived';
          summary: string;
          problem_md: string;
          solution_md: string;
          architecture_md: string;
          implementation_md: string;
          security_md: string;
          case_study_md: string;
          highlights: Json;
          tech_stack: string[];
          integrations: string[];
          github_url: string | null;
          live_url: string | null;
          cta_primary_label: string;
          cta_secondary_label: string;
          seo_title: string | null;
          seo_description: string | null;
          canonical_path: string | null;
          featured: boolean;
          sort_order: number;
          version: number;
          published_at: string | null;
          created_at: string;
          updated_at: string;
        };
      };
      experiences: {
        Row: {
          id: string;
          role: string;
          employer: string;
          employment_type: string;
          location: string;
          start_date: string;
          end_date: string | null;
          is_current: boolean;
          summary: string;
          highlights: Json;
          external_url: string | null;
          logo_media_id: string | null;
          editorial_state: 'draft' | 'review' | 'published' | 'archived';
          visible: boolean;
          sort_order: number;
          version: number;
          created_at: string;
          updated_at: string;
        };
      };
      certifications: {
        Row: {
          id: string;
          title: string;
          issuer: string;
          classification: 'certification' | 'course' | 'learning_path' | 'workshop' | 'other';
          issue_date: string | null;
          expiry_date: string | null;
          credential_id: string | null;
          credential_url: string | null;
          description: string;
          media_asset_id: string | null;
          editorial_state: 'draft' | 'review' | 'published' | 'archived';
          visible: boolean;
          sort_order: number;
          version: number;
          created_at: string;
          updated_at: string;
        };
      };
      media_assets: {
        Row: {
          id: string;
          bucket_scope: 'public' | 'private';
          bucket_name: string;
          object_key: string;
          public_url: string | null;
          original_filename: string;
          display_filename: string;
          declared_mime: string;
          detected_mime: string;
          kind: 'image' | 'video' | 'pdf' | 'attachment' | 'other';
          size_bytes: number;
          original_bytes: number | null;
          checksum_sha256: string;
          width: number | null;
          height: number | null;
          duration_seconds: number | null;
          poster_asset_id: string | null;
          alt_text: string;
          compression_preset: string | null;
          status: 'pending' | 'ready' | 'trashed' | 'deleted';
          trashed_at: string | null;
          purge_after: string | null;
          uploaded_by: string | null;
          created_at: string;
          updated_at: string;
        };
      };
      contact_enquiries: {
        Row: {
          id: string;
          name: string;
          email: string;
          purpose: string;
          subject: string;
          company: string | null;
          message: string;
          status: 'new' | 'read' | 'replied' | 'archived' | 'spam';
          source_page: string;
          referrer_host: string | null;
          ip_hmac: string | null;
          idempotency_key: string | null;
          admin_notes: string;
          read_at: string | null;
          replied_at: string | null;
          created_at: string;
          updated_at: string;
        };
      };
      admin_allowlist: {
        Row: {
          id: string;
          auth_user_id: string;
          verified_email: string;
          display_name: string;
          is_active: boolean;
          provisioned_at: string;
          updated_at: string;
        };
      };
      admin_sessions: {
        Row: {
          id: string;
          token_hmac: string;
          csrf_hmac: string;
          admin_id: string;
          user_agent_summary: string;
          ip_hmac: string | null;
          last_reauthenticated_at: string;
          last_seen_at: string;
          idle_expires_at: string;
          absolute_expires_at: string;
          revoked_at: string | null;
          revoke_reason: string | null;
          created_at: string;
        };
      };
      outbox_events: {
        Row: {
          id: string;
          event_type: string;
          aggregate_type: string;
          aggregate_id: string;
          idempotency_key: string;
          payload: Json;
          status: 'pending' | 'processing' | 'completed' | 'dead_letter';
          attempt_count: number;
          max_attempts: number;
          available_at: string;
          leased_until: string | null;
          leased_by: string | null;
          last_error: string | null;
          processed_at: string | null;
          created_at: string;
          updated_at: string;
        };
      };
    };
  };
}
