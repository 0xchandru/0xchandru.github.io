import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { CANONICAL_IDENTITY } from '@portfolio/shared';
import { StarfieldCanvas } from '@/components/legacy/StarfieldCanvas';
import { getPublishedProjectBySlug } from '@/lib/public-data';
import { buildProjectJsonLd, formatSeoDescription, formatSeoTitle } from '@/lib/seo';

export const revalidate = 60;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const project = await getPublishedProjectBySlug(slug);
  if (!project) {
    return {
      title: `Project Not Found — ${CANONICAL_IDENTITY.handle}`,
      description: 'Requested software engineering project case study could not be found.',
    };
  }
  return {
    title: formatSeoTitle(project.seoTitle || `${project.title} — ${CANONICAL_IDENTITY.handle}`),
    description: formatSeoDescription(
      project.seoDescription || project.summary,
      `${project.category} engineering project`,
    ),
    alternates: { canonical: `/projects/${project.slug}` },
  };
}

export default async function ProjectDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const project = await getPublishedProjectBySlug(slug);
  if (!project) {
    notFound();
  }

  const jsonLd = buildProjectJsonLd(project);

  return (
    <>
      <StarfieldCanvas />
      <main className="subpage-shell">
        <Link href="/projects" className="subpage-back-link">
          <i className="fa-solid fa-arrow-left" aria-hidden="true" />
          <span>Back to Projects</span>
        </Link>

        <article className="subpage-card">
          <div className="project-card-header" style={{ marginBottom: '16px' }}>
            <div className="project-tag">
              <span className="tag-dot" />
              <span>{project.category}</span>
            </div>
            <div className="experience-date">{project.status.toUpperCase()}</div>
          </div>

          <h1>{project.title}</h1>
          {project.subtitle ? <p style={{ color: '#c084fc' }}>{project.subtitle}</p> : null}
          <p style={{ marginTop: '14px' }}>{project.summary}</p>

          <div className="project-tech-stack" style={{ marginTop: '20px' }}>
            {project.techStack.map((tech) => (
              <span className="tech-chip" key={tech}>
                {tech}
              </span>
            ))}
          </div>

          {project.highlights.length > 0 ? (
            <>
              <h2>Engineering Highlights</h2>
              <ul>
                {project.highlights.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            </>
          ) : null}

          {project.problemMd ? (
            <>
              <h2>Problem &amp; Context</h2>
              <p style={{ whiteSpace: 'pre-wrap' }}>{project.problemMd}</p>
            </>
          ) : null}

          {project.architectureMd ? (
            <>
              <h2>Architecture</h2>
              <p style={{ whiteSpace: 'pre-wrap' }}>{project.architectureMd}</p>
            </>
          ) : null}

          {project.securityMd ? (
            <>
              <h2>Security Considerations</h2>
              <p style={{ whiteSpace: 'pre-wrap' }}>{project.securityMd}</p>
            </>
          ) : null}

          <div className="project-links-wrapper" style={{ maxWidth: '420px', marginTop: '28px' }}>
            {project.githubUrl ? (
              <a
                href={project.githubUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="project-btn primary-btn"
              >
                <i className="fa-brands fa-github" aria-hidden="true" /> {project.ctaSecondaryLabel}
              </a>
            ) : null}
            {project.liveUrl ? (
              <a
                href={project.liveUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="project-btn primary-btn"
              >
                <i className="fa-solid fa-arrow-up-right-from-square" aria-hidden="true" />{' '}
                {project.ctaPrimaryLabel}
              </a>
            ) : null}
          </div>
        </article>
      </main>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
    </>
  );
}
