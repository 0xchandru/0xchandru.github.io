import type { Metadata } from 'next';
import Link from 'next/link';
import { CANONICAL_IDENTITY } from '@portfolio/shared';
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
      <StarfieldCanvas />
      <main className="subpage-shell">
        <Link href="/" className="subpage-back-link">
          <i className="fa-solid fa-arrow-left" aria-hidden="true" />
          <span>Back to Portfolio</span>
        </Link>

        <div className="subpage-card">
          <h1>
            Projects <span className="purple-text">Archive</span>
          </h1>
          <p>
            Published full-stack applications and infrastructure engineering case studies by{' '}
            {CANONICAL_IDENTITY.name} ({CANONICAL_IDENTITY.handle}).
          </p>

          {data.projects.length === 0 ? (
            <div className="projects-empty-panel" style={{ marginTop: '28px' }}>
              <p>
                No projects are published yet. Seeded reference drafts are pending owner review in
                the Admin console. Visit{' '}
                <a
                  href={CANONICAL_IDENTITY.githubUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ color: '#c084fc', fontWeight: 600 }}
                >
                  github.com/0xchandru
                </a>{' '}
                to inspect public repositories.
              </p>
            </div>
          ) : (
            <div className="experience-grid" style={{ marginTop: '32px' }}>
              {data.projects.map((project) => (
                <div className="experience-card" key={project.id}>
                  <div className="project-card-header">
                    <div className="project-tag">
                      <span className="tag-dot" />
                      <span>{project.category}</span>
                    </div>
                    <div className="experience-date">{project.status.toUpperCase()}</div>
                  </div>
                  <h2 style={{ marginTop: '16px', marginBottom: '10px' }}>{project.title}</h2>
                  <p>{project.summary}</p>
                  <div className="project-tech-stack">
                    {project.techStack.map((tech) => (
                      <span className="tech-chip" key={tech}>
                        {tech}
                      </span>
                    ))}
                  </div>
                  <div className="project-links-wrapper">
                    <Link href={`/projects/${project.slug}`} className="project-btn primary-btn">
                      <i className="fa-regular fa-eye" aria-hidden="true" /> Case Study
                    </Link>
                    {project.githubUrl ? (
                      <a
                        href={project.githubUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="project-btn primary-btn"
                      >
                        <i className="fa-brands fa-github" aria-hidden="true" /> GitHub
                      </a>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </main>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
    </>
  );
}
