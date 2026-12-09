import type { Metadata } from 'next';
import Link from 'next/link';
import { CANONICAL_IDENTITY } from '@portfolio/shared';
import { AnalyticsTracker } from '@/components/analytics/AnalyticsTracker';
import { PrivacyOptOutControl } from '@/components/analytics/PrivacyOptOutControl';
import { FooterSection } from '@/components/legacy/FooterSection';
import { ScrollProgressAndCursor } from '@/components/legacy/ScrollProgressAndCursor';
import { StarfieldCanvas } from '@/components/legacy/StarfieldCanvas';
import { getPortfolioBootstrap } from '@/lib/public-data';

export const revalidate = 60;

export const metadata: Metadata = {
  title: 'Privacy Policy — Chandraprakash (Chandraprakash C | 0xchandru)',
  description:
    'Privacy policy for Chandraprakash (Chandraprakash C, 0xchandru, Chandru) portfolio detailing contact enquiries, Resend emails, rate limits, and telemetry.',
  alternates: { canonical: '/privacy' },
};

export default async function PrivacyPage() {
  const data = await getPortfolioBootstrap();

  return (
    <>
      <ScrollProgressAndCursor />
      <AnalyticsTracker />
      <StarfieldCanvas />

      <main id="main-content" tabIndex={-1} className="subpage-shell">
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
            marginBottom: '24px',
          }}
        >
          <Link href="/" className="subpage-back-link" style={{ marginBottom: 0 }}>
            <i className="fa-solid fa-arrow-left" aria-hidden="true" />
            <span>Back to Portfolio</span>
          </Link>

          <nav
            aria-label="Subpage links"
            style={{ display: 'flex', gap: '16px', fontSize: '0.85rem' }}
          >
            <Link href="/projects" style={{ color: '#c4b5fd', textDecoration: 'none' }}>
              Projects
            </Link>
            <Link href="/accessibility" style={{ color: '#c4b5fd', textDecoration: 'none' }}>
              Accessibility
            </Link>
          </nav>
        </div>

        <article className="subpage-card">
          <h1>
            Privacy <span className="purple-text">Policy</span>
          </h1>
          <p>
            Effective <strong>December 2026</strong> for{' '}
            <strong>{CANONICAL_IDENTITY.websiteUrl}</strong>, operated by{' '}
            <strong>{CANONICAL_IDENTITY.primaryName}</strong> ({CANONICAL_IDENTITY.name} /{' '}
            {CANONICAL_IDENTITY.handle}).
          </p>

          <h2>1. Contact Enquiries &amp; Transactional Email</h2>
          <p>
            When you submit the public contact form, your name, email address, selected enquiry
            purpose, and message are transmitted over HTTPS to{' '}
            <code>{CANONICAL_IDENTITY.apiUrl}</code> and stored in PostgreSQL (Supabase) solely so I
            can review and respond to your message. Delivery acknowledgements and replies are routed
            via Resend.
          </p>

          <h2>2. Bot Verification &amp; Rate Limiting</h2>
          <p>
            Public contact submissions use Cloudflare Turnstile to block automated spam and abuse.
            Rate-limiting buckets hash network identifiers with a server-side HMAC key rather than
            writing raw visitor IP addresses into analytics logs.
          </p>

          <h2>3. Analytics &amp; Opt-Out Preferences</h2>
          <p>
            First-party aggregate telemetry records page views, project opens, outbound clicks,
            screen category (<code>desktop</code>, <code>tablet</code>, or <code>mobile</code>), and
            referring hostname without browser fingerprinting or personal profiles. Google Tag
            Manager / Google Analytics 4 (GA4) are also configured alongside the first-party
            counter; enabling browser Do Not Track (<code>DNT=1</code>) or using the toggle below
            immediately suppresses first-party and <code>gtag</code> event dispatch from this
            browser.
          </p>
          <PrivacyOptOutControl />

          <h2>4. Media Hosting &amp; Security</h2>
          <p>
            Public portfolio assets (profile imagery, Open Graph previews, and project screenshots)
            are served from <code>{CANONICAL_IDENTITY.mediaUrl}</code> (Cloudflare R2). Any private
            administrator documents remain isolated in a non-public storage bucket accessed strictly
            via short-lived authenticated URLs.
          </p>

          <h2>5. Inspection &amp; Deletion Requests</h2>
          <p>
            To inspect, correct, or permanently delete a contact enquiry you submitted, email{' '}
            <a href={`mailto:${CANONICAL_IDENTITY.email}`} style={{ color: '#c084fc' }}>
              {CANONICAL_IDENTITY.email}
            </a>
            .
          </p>
        </article>
      </main>

      <FooterSection
        tagline={data.profile.alternativeTagline}
        hasExperience={data.experiences.length > 0}
        hasCertifications={data.certifications.length > 0}
        socialLinks={data.siteSettings.socialLinks}
      />
    </>
  );
}
