# Admin Portal — Functional and UX Specification

## 1. Product goal

Build a private, polished operations console at `https://admin.chandraprakash.me`. It is a single-owner CMS and personal portfolio control plane, not a multi-tenant SaaS admin template.

Design direction: clear, restrained, professional, accessible, fast. Use the neutral design-system reference in `source-blueprints/03-DESIGN-SYSTEM-DARK-LIGHT.md` for the admin only. Keep the public website's legacy visual style unchanged.

## 2. Global shell

- Responsive collapsible desktop sidebar and mobile drawer.
- Sidebar: Overview, Analytics, Portfolio CMS, Media, Communications, Security, Integrations and Settings.
- Header: breadcrumbs, page title, command palette (`Ctrl/Cmd+K`), theme switcher, notifications, “View Live Site” and publishing status.
- Persistent admin identity menu with logout and current session summary.
- Light, dark and system themes; no theme flash on reload.
- Optional PWA install affordance if the app is configured as a PWA. Do not cache private API responses, inbox bodies or media attachments for offline use; offline mode must never grant stale admin access.
- Keyboard navigation, visible focus, semantic headings and minimum 44×44 px touch targets where appropriate.
- Every page must have real loading, empty, error, success, permission and offline states.
- Do not ship fake charts, lorem ipsum, hard-coded success toasts or buttons without actions.

## 3. Navigation and modules

### A. Overview dashboard

- Published/draft projects, featured projects, published experience/certifications, unread contact enquiries, analytics period, resume download count and public R2 storage usage.
- Recent enquiries and recent admin changes.
- Publishing status, API health, Supabase connectivity, Resend webhook status, R2 availability and last backup status (only if real health data exists).
- Quick actions: new project, upload media, edit availability, view enquiries, publish changes.
- Do not display made-up counts. Empty and unavailable states must be explicit.

### B. Projects and case studies

- Create/edit, draft/review/publish/archive, duplicate draft, preview, reorder and feature/unfeature.
- Separate content editorial state from project status: `completed`, `ongoing`, `lab`.
- Fields: title, slug, subtitle, category, summary, problem, solution, architecture, implementation, security considerations, outcomes (only verified), technologies, integrations, GitHub URL, live URL, cover asset, gallery, demo video, CTA labels, SEO title/description and canonical path.
- Markdown/MDX editing with safe sanitization and live preview. Raw HTML disabled by default.
- Autosave draft, explicit publish, optimistic concurrency/version conflict warning and content revision history.
- Slug change creates a redirect record and updates canonical/sitemap references.
- Media picker uses ready assets only.
- Seed the named sample projects as drafts until the owner confirms content and status.

### C. Experience management

- Starts empty unless verified real experience is present.
- Fields: role, employer, employment type (optional), location (optional), start/end dates, currently active flag, summary, highlights, external link (optional), sort order and visibility.
- Validate date order and overlapping/current state.
- Never invent employers, clients, dates, titles, metrics or employment claims.

### D. Certifications and learning paths

- Separate classification values: professional certification, course, learning path, workshop or other verified credential.
- Fields: exact name, issuer, issue/expiry dates (nullable), credential ID/URL (nullable), description, icon/media, sort order and visibility.
- Seed Google Cybersecurity Professional Certificate, IBM Cybersecurity Analyst Professional Certificate, IBM Cybersecurity Fundamentals and TryHackMe SOC Level 1 Learning Path as supplied.
- Do not present SOC Level 1 as an accredited certification or invent certificate IDs/dates.

### E. Profile, education and skills

- Editable profile copy only where requested; require a preview before publishing.
- Education initial record: B.Sc. Computer Science, G.T.N. Arts College, Dindigul, Madurai Kamaraj University, 2023–2026, CGPA 8.01.
- Skills displayed as capability groups. No fake numeric percentage bars or stars.
- Store canonical profile defaults in typed shared config as a fallback. Admin updates produce a published DB version and fallback snapshot only if the established release strategy supports it.

### F. Social links manager

Pre-create provider slots for GitHub, LinkedIn, Instagram, WhatsApp, Telegram, X, YouTube, Discord and TryHackMe.

- GitHub and TryHackMe use the supplied verified URLs and start enabled.
- All other slots start disabled and empty until the owner enters a real URL.
- Fields: provider, label, URL, enabled, show in header/footer/contact, icon and sort order.
- Toggle ON requires a valid URL. Toggle OFF hides the link everywhere; never render a blank icon.
- Drag reorder must also be keyboard accessible (move up/down controls).
- Validate host against the selected provider where practical, and warn on suspicious or shortened URLs.
- Do not invent a WhatsApp number or a LinkedIn profile.

### G. Site controls and job-seeking availability

- Availability setting defaults `enabled=false`.
- ON: show a compact public status pill with the configured label, default `Open to Full-Stack Opportunities`.
- OFF: omit the entire availability component. Do not render “not seeking”, “unavailable”, “closed to work” or an empty placeholder.
- Publishing the toggle updates the public website and cache tags.
- Also manage resume version, announcement strip (off by default), contact acknowledgement (on by default), canonical metadata defaults and optional analytics controls.

### H. Resume manager

- Upload PDF to R2, preserve bytes, version files, set active resume, preview/download and show last-updated date only if known.
- No fake updated date.
- Public download uses a stable link/redirect to the active public resume asset.

### I. Media library

Implement the full design in `05-MEDIA-PIPELINE-AND-R2.md`: image/video/PDF categories, before/after compression, search, filtering, sort, pagination, previews, alt text, metadata, media picker, version/replace, storage usage, safe trash, reference checks and orphan cleanup.

### J. Contact enquiries

- Inbox statuses: New, Read, Replied, Archived, Spam.
- Search/filter by status/date/name/email/subject.
- Detail drawer with full message, source/referrer, internal notes, related sent reply and audit trail.
- Reply composer sends via Resend with verified sender, correct Reply-To and safe HTML/text templates.
- Persist enquiry before attempting email. If email fails, keep the enquiry and show a retryable notification status.
- Mark read/replied/archive/spam; export only through an authenticated audited action.

### K. Resend inbox

- Separate “Portfolio Mail” module for configured Resend inbound domain, inbound messages and outbound transactional/reply history.
- Thread only when provider IDs/references support it; do not fabricate conversation grouping.
- Attachment metadata and secure private-object access.
- Delivery events, bounced/complaint status and retry visibility.
- Distinguish inbound message delivery from outbound send/deliver/open/click events.

### L. Gmail integration (optional phase)

- Separate “Gmail” module, clearly marked connected/disconnected.
- Use Google OAuth with minimum scopes required by enabled functions.
- Show granted scopes and disconnect/revoke flow.
- Features only appear when OAuth is fully configured and authorisation is granted.
- Gmail sync state, watch expiry and last history cursor are visible.
- See `07-EMAIL-AND-GMAIL-INTEGRATIONS.md`; do not merge Gmail records with Resend records.

### M. Analytics

- 7/30/90-day filters.
- Page views, popular paths, project views/clicks, CTA clicks, resume downloads, referrer domains and broad device category.
- Daily trend charts, project engagement ranking and top referring domains.
- No IP fingerprinting, cross-site tracking or fabricated geographic precision.
- Empty state until real events exist. Show data source and date range.
- Respect configured consent/opt-out and privacy policy.

### N. Security and sessions

- Login email verification: **Always ON** (not toggleable).
- Optional authenticator/passkey factor: separate status and setup action if implemented.
- Change password with current-password verification and fresh OTP.
- Recent login history and active session list; show safe browser/device summary and last activity.
- Revoke individual session, revoke all other sessions and global sign-out.
- Show security events and password/email update alerts.
- Do not expose raw session tokens, OTP secrets or exact IP address.

### O. Activity log

Searchable append-only log with date/action/target/result filters. Include content changes, publish/unpublish, media operations, contact replies, login/OTP/session events and integration changes. Redact secrets and message bodies.

### P. Integrations and system status

- Supabase connection state, API health, R2 upload check, Resend sending/webhook health, Gmail OAuth status and worker/outbox backlog.
- Show last successful check and meaningful failure without revealing credentials.
- Test-connection operations must be safe and rate limited.
- Never display full provider secrets after saving.

### Q. Backup and data export

- Export portfolio content to versioned JSON/CSV/Markdown where appropriate.
- Backup status and restore runbook link.
- Export/download actions require fresh auth and audit records.
- Do not pretend that downloading a JSON export is a complete Supabase/R2 backup.

### R. Settings and preferences

- Admin profile, preferred theme, timezone display, notification settings, command palette shortcuts, accessibility preferences and connected integrations.
- Use `Asia/Kolkata` for dashboard display defaults if dates are displayed locally; persist timestamps in UTC.

## 4. Required interaction quality

- No decorative-only buttons.
- Forms validate client and server; server remains authoritative.
- Confirm destructive actions and provide undo/trash where feasible.
- Show unsaved changes and prevent accidental navigation loss.
- Use paginated API queries for long lists.
- Optimistic updates must roll back on API failure.
- Drag/drop has accessible alternatives.
- Provide empty/loading/error/success/disabled states.
- Never show secret fields or raw API responses.
