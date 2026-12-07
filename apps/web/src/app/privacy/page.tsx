import type { Metadata } from 'next';
import Link from 'next/link';
import { CANONICAL_IDENTITY } from '@portfolio/shared';
import { PrivacyOptOutControl } from '@/components/analytics/PrivacyOptOutControl';
import { StarfieldCanvas } from '@/components/legacy/StarfieldCanvas';

export const metadata: Metadata = {
  title: 'Privacy Policy — Chandraprakash (Chandraprakash C | 0xchandru)',
  description:
    'Privacy policy for Chandraprakash (Chandraprakash C, 0xchandru, Chandru) portfolio detailing contact enquiries, Resend emails, rate limits, and telemetry.',
  alternates: { canonical: '/privacy' },
};

export default function PrivacyPage() {
  return (
    <>
      <StarfieldCanvas />
      <main className="subpage-shell">
        <Link href="/" className="subpage-back-link">
          <i className="fa-solid fa-arrow-left" aria-hidden="true" />
          <span>Back to Portfolio</span>
        </Link>

        <article className="subpage-card">
          <h1>
            Privacy <span className="purple-text">Policy</span>
          </h1>
          <p>Effective for {CANONICAL_IDENTITY.websiteUrl}.</p>

          <h2>Contact Enquiries</h2>
          <p>
            When you submit the contact form, your name, email address, selected purpose, and
            message are stored securely in PostgreSQL to review and respond to your enquiry.
            Transactional notifications and replies are delivered via Resend.
          </p>

          <h2>Abuse Protection &amp; Rate Limiting</h2>
          <p>
            Public contact and authentication endpoints apply rate limiting using a one-way keyed
            cryptographic hash of network signals rather than storing raw visitor IP addresses in
            analytics tables.
          </p>

          <h2>Analytics</h2>
          <p>
            Product telemetry records aggregate event types (page views, project opens, outbound
            clicks) without cross-site tracking or browser fingerprinting, and respects opt-out
            signals.
          </p>
          <PrivacyOptOutControl />

          <h2>Contact &amp; Deletion Requests</h2>
          <p>
            To request inspection or deletion of a submitted enquiry, contact{' '}
            <a href={`mailto:${CANONICAL_IDENTITY.email}`} style={{ color: '#c084fc' }}>
              {CANONICAL_IDENTITY.email}
            </a>
            .
          </p>
        </article>
      </main>
    </>
  );
}
