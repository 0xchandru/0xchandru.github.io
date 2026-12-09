import type { Metadata } from 'next';
import Link from 'next/link';
import { CANONICAL_IDENTITY } from '@portfolio/shared';
import { AnalyticsTracker } from '@/components/analytics/AnalyticsTracker';
import { FooterSection } from '@/components/legacy/FooterSection';
import { ProjectsArchiveFilter } from '@/components/legacy/ProjectsArchiveFilter';
import { ScrollProgressAndCursor } from '@/components/legacy/ScrollProgressAndCursor';
import { StarfieldCanvas } from '@/components/legacy/StarfieldCanvas';
import { getPortfolioBootstrap } from '@/lib/public-data';
import { buildProjectsArchiveJsonLd } from '@/lib/seo';

export const revalidate = 60;

const PROJECTS_TITLE = 'Projects by Chandraprakash (0xchandru) — Full-Stack Case Studies';
const PROJECTS_DESC =
  'Explore full-stack software engineering projects and case studies by Chandraprakash (Chandraprakash C, 0xchandru, Chandru) with Next.js, Node.js & PostgreSQL.';

export const metadata: Metadata = {
  title: PROJECTS_TITLE,
  description: PROJECTS_DESC,
  alternates: { canonical: '/projects' },
  openGraph: {
    title: PROJECTS_TITLE,
    description: PROJECTS_DESC,
    url: `${CANONICAL_IDENTITY.websiteUrl}/projects`,
    images: [
      { url: '/og-image.jpg', width: 1200, height: 629, type: 'image/jpeg', alt: PROJECTS_TITLE },
      { url: '/og-image.webp', width: 1200, height: 629, type: 'image/webp', alt: PROJECTS_TITLE },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: PROJECTS_TITLE,
    description: PROJECTS_DESC,
    images: ['/og-image.jpg'],
  },
};

export default async function ProjectsArchivePage() {
  const data = await getPortfolioBootstrap();
  const jsonLd = buildProjectsArchiveJsonLd();

  return (
    <>
      <ScrollProgressAndCursor />
      <AnalyticsTracker />
      <StarfieldCanvas />

      <main id="main-content" className="subpage-shell">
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
            <Link href="/privacy" style={{ color: '#c4b5fd', textDecoration: 'none' }}>
              Privacy
            </Link>
            <Link href="/accessibility" style={{ color: '#c4b5fd', textDecoration: 'none' }}>
              Accessibility
            </Link>
          </nav>
        </div>

        <section className="subpage-card" aria-labelledby="projects-archive-heading">
          <h1 id="projects-archive-heading">
            Projects <span className="purple-text">Archive</span>
          </h1>
          <p>
            Published full-stack web applications, system architectures, and engineering case
            studies built by <strong>{CANONICAL_IDENTITY.primaryName}</strong> (
            {CANONICAL_IDENTITY.name} &middot; {CANONICAL_IDENTITY.handle}).
          </p>

          <ProjectsArchiveFilter projects={data.projects} />
        </section>
      </main>

      <FooterSection
        tagline={data.profile.alternativeTagline}
        hasExperience={data.experiences.length > 0}
        hasCertifications={data.certifications.length > 0}
        socialLinks={data.siteSettings.socialLinks}
      />

      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
    </>
  );
}
