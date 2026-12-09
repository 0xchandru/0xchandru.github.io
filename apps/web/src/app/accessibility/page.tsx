import type { Metadata } from 'next';
import Link from 'next/link';
import { CANONICAL_IDENTITY } from '@portfolio/shared';
import { AnalyticsTracker } from '@/components/analytics/AnalyticsTracker';
import { FooterSection } from '@/components/legacy/FooterSection';
import { ScrollProgressAndCursor } from '@/components/legacy/ScrollProgressAndCursor';
import { StarfieldCanvas } from '@/components/legacy/StarfieldCanvas';
import { getPortfolioBootstrap } from '@/lib/public-data';

export const revalidate = 60;

export const metadata: Metadata = {
  title: 'Accessibility — Chandraprakash (Chandraprakash C | 0xchandru)',
  description:
    'Accessibility statement for Chandraprakash (Chandraprakash C / 0xchandru / Chandru) portfolio covering WCAG 2.2 AA navigation, reduced motion & feedback path.',
  alternates: { canonical: '/accessibility' },
};

export default async function AccessibilityPage() {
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
            <Link href="/privacy" style={{ color: '#c4b5fd', textDecoration: 'none' }}>
              Privacy
            </Link>
          </nav>
        </div>

        <article className="subpage-card">
          <h1>
            Accessibility <span className="purple-text">Statement</span>
          </h1>
          <p>
            Last reviewed <strong>December 2026</strong>. This portfolio for{' '}
            <strong>{CANONICAL_IDENTITY.primaryName}</strong> ({CANONICAL_IDENTITY.name} /{' '}
            {CANONICAL_IDENTITY.handle}) targets <strong>WCAG 2.2 Level AA</strong> conformance
            across desktop, tablet, and narrow mobile viewports.
          </p>

          <h2>Implemented Measures</h2>
          <ul>
            <li>
              <strong>Keyboard &amp; Focus Support:</strong> Semantic landmarks (
              <code>&lt;main&gt;</code>, <code>&lt;nav&gt;</code>, <code>&lt;footer&gt;</code>),
              heading hierarchy (<code>h1</code> &rarr; <code>h2</code> &rarr; <code>h3</code>),
              keyboard-accessible floating navigation, custom contact purpose dropdown controls, and
              <code>Escape</code>-key dismissal on the Resume modal.
            </li>
            <li>
              <strong>Reduced Motion Support:</strong> Detects{' '}
              <code>prefers-reduced-motion: reduce</code> to bypass the boot preloader delay,
              disable continuous 3D WebGL starfield animation (<code>StarfieldCanvas</code>), and
              suppress card tilt or scroll transitions while keeping every section immediately
              visible.
            </li>
            <li>
              <strong>Screen-Reader Announcements:</strong> Decorative background canvases and icons
              are marked <code>aria-hidden=&quot;true&quot;</code>, while contact form submission,
              Turnstile verification, and live status banners expose accessible{' '}
              <code>role=&quot;status&quot;</code> alerts.
            </li>
            <li>
              <strong>Responsive &amp; Narrow-Viewport Safety:</strong> Tested across viewports down
              to <code>300px</code> width without horizontal overflow and with word-wrapping on long
              links and labels.
            </li>
          </ul>

          <h2>Known Limitations</h2>
          <p>
            Embedded PDF viewing inside the Resume modal relies on the visitor&apos;s browser PDF
            plug-in; a direct open/download fallback link is provided whenever inline PDF rendering
            is unavailable.
          </p>

          <h2>Feedback &amp; Assistance</h2>
          <p>
            If you encounter any accessibility barrier or need content in an alternative format,
            please contact{' '}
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
