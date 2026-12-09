import type { Metadata } from 'next';
import Link from 'next/link';
import { CANONICAL_IDENTITY } from '@portfolio/shared';
import { AnalyticsTracker } from '@/components/analytics/AnalyticsTracker';
import { FooterSection } from '@/components/legacy/FooterSection';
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

      <main className="subpage-shell">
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

          {data.projects.length === 0 ? (
            <div className="projects-empty-panel" style={{ marginTop: '28px' }}>
              <p>
                Featured engineering case studies are currently staged as drafts for owner review in
                the Admin console. You can inspect public repositories directly on{' '}
                <a
                  href={CANONICAL_IDENTITY.githubUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ color: '#c084fc', fontWeight: 600 }}
                >
                  GitHub ({CANONICAL_IDENTITY.handle})
                </a>
                .
              </p>
            </div>
          ) : (
            <div className="experience-grid" style={{ marginTop: '32px' }}>
              {data.projects.map((project) => (
                <article
                  className="experience-card"
                  key={project.id}
                  data-project-slug={project.slug}
                >
                  <div className="project-card-header">
                    <div className="project-tag">
                      <span className="tag-dot" />
                      <span>{project.category}</span>
                    </div>
                    <div className="experience-date">{project.status.toUpperCase()}</div>
                  </div>

                  <Link
                    href={`/projects/${project.slug}`}
                    className="project-mockup"
                    aria-label={`Open ${project.title} case study`}
                  >
                    <div className="project-mockup-bar">
                      <span className="mockup-dot red" />
                      <span className="mockup-dot yellow" />
                      <span className="mockup-dot green" />
                      <span className="mockup-url">
                        {project.liveUrl ?? project.githubUrl ?? `/projects/${project.slug}`}
                      </span>
                    </div>
                    <div className="mockup-img-container">
                      {project.coverImageUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element -- Dynamic R2/external project covers
                        <img
                          src={project.coverImageUrl}
                          alt={project.coverImageAlt || `${project.title} preview`}
                          className="mockup-img"
                          loading="lazy"
                          decoding="async"
                        />
                      ) : (
                        <div
                          style={{
                            width: '100%',
                            height: '100%',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            color: '#a855f7',
                            fontWeight: 700,
                            letterSpacing: '1px',
                          }}
                        >
                          {project.title}
                        </div>
                      )}
                      <div className="mockup-overlay">
                        <span className="mockup-overlay-link">
                          <span>Case Study</span>
                          <i
                            className="fa-solid fa-arrow-up-right-from-square"
                            aria-hidden="true"
                          />
                        </span>
                      </div>
                    </div>
                  </Link>

                  <h3>{project.title}</h3>
                  <p>{project.summary}</p>

                  <div className="project-tech-stack">
                    {project.techStack.slice(0, 6).map((tech) => (
                      <span className="tech-chip" key={tech}>
                        {tech}
                      </span>
                    ))}
                  </div>

                  <div className="project-links-wrapper">
                    <Link href={`/projects/${project.slug}`} className="project-btn primary-btn">
                      <i className="fa-regular fa-eye" aria-hidden="true" /> Case Study
                    </Link>
                    {project.liveUrl ? (
                      <a
                        href={project.liveUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="project-btn primary-btn"
                      >
                        <i className="fa-solid fa-arrow-up-right-from-square" aria-hidden="true" />{' '}
                        {project.ctaPrimaryLabel || 'Live'}
                      </a>
                    ) : null}
                    {project.githubUrl ? (
                      <a
                        href={project.githubUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="project-btn primary-btn"
                      >
                        <i className="fa-brands fa-github" aria-hidden="true" />{' '}
                        {project.ctaSecondaryLabel || 'GitHub'}
                      </a>
                    ) : null}
                  </div>
                </article>
              ))}
            </div>
          )}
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
