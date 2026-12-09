import Link from 'next/link';
import { CANONICAL_IDENTITY } from '@portfolio/shared';
import { FooterSection } from '@/components/legacy/FooterSection';
import { StarfieldCanvas } from '@/components/legacy/StarfieldCanvas';
import { STATIC_PORTFOLIO_SNAPSHOT } from '@/lib/public-data';

export default function NotFoundPage() {
  return (
    <>
      <StarfieldCanvas />
      <main id="main-content" tabIndex={-1} className="subpage-shell">
        <div className="subpage-card" style={{ textAlign: 'center', padding: '48px 24px' }}>
          <p
            className="purple-text"
            style={{ fontSize: '0.85rem', letterSpacing: '0.2em', textTransform: 'uppercase' }}
          >
            Error 404 &middot; {CANONICAL_IDENTITY.primaryName}
          </p>
          <h1>
            Page <span className="purple-text">Not Found</span>
          </h1>
          <p style={{ maxWidth: '520px', margin: '0 auto' }}>
            The requested route does not exist, has moved, or is no longer published.
          </p>
          <div
            style={{
              marginTop: '28px',
              display: 'flex',
              gap: '12px',
              justifyContent: 'center',
              flexWrap: 'wrap',
            }}
          >
            <Link href="/" className="btn-resume">
              Return Home
            </Link>
            <Link href="/projects" className="btn-resume">
              Projects Archive
            </Link>
          </div>
        </div>
      </main>
      <FooterSection
        tagline={STATIC_PORTFOLIO_SNAPSHOT.profile.alternativeTagline}
        hasExperience={false}
        hasCertifications={false}
        socialLinks={STATIC_PORTFOLIO_SNAPSHOT.siteSettings.socialLinks}
      />
    </>
  );
}
