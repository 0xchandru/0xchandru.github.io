import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, permanentRedirect } from 'next/navigation';
import { CANONICAL_IDENTITY } from '@portfolio/shared';
import { StarfieldCanvas } from '@/components/legacy/StarfieldCanvas';
import { getPublishedProjectBySlug, lookupProjectBySlug } from '@/lib/public-data';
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
      title: `Project Not Found — ${CANONICAL_IDENTITY.primaryName} (${CANONICAL_IDENTITY.handle})`,
      description: formatSeoDescription(
        'Requested software engineering project case study could not be found',
        `Portfolio archive of ${CANONICAL_IDENTITY.primaryName} (${CANONICAL_IDENTITY.name} / ${CANONICAL_IDENTITY.handle})`,
      ),
    };
  }
  const title = formatSeoTitle(
    project.seoTitle ||
      `${project.title} — ${CANONICAL_IDENTITY.primaryName} (${CANONICAL_IDENTITY.handle})`,
  );
  const description = formatSeoDescription(
    project.seoDescription || project.summary,
    `${project.category} engineering project by ${CANONICAL_IDENTITY.primaryName} (${CANONICAL_IDENTITY.name} / ${CANONICAL_IDENTITY.handle})`,
  );
  return {
    title,
    description,
    alternates: { canonical: `/projects/${project.slug}` },
    openGraph: {
      title,
      description,
      url: `${CANONICAL_IDENTITY.websiteUrl}/projects/${project.slug}`,
      images: [
        {
          url: project.coverImageUrl || '/og-image.webp',
          width: 1200,
          height: 629,
          alt: title,
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [project.coverImageUrl || '/og-image.webp'],
    },
  };
}

export default async function ProjectDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ previewToken?: string }>;
}) {
  const { slug } = await params;
  const { previewToken } = await searchParams;
  const lookup = await lookupProjectBySlug(slug, previewToken);
  if (lookup.redirectToSlug) {
    permanentRedirect(`/projects/${lookup.redirectToSlug}`);
  }
  const project = lookup.project;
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
          {lookup.isPreview ? (
            <div
              role="status"
              style={{
                marginBottom: '16px',
                padding: '10px 14px',
                borderRadius: '10px',
                border: '1px solid rgba(245, 158, 11, 0.4)',
                background: 'rgba(245, 158, 11, 0.12)',
                color: '#fcd34d',
                fontSize: '0.85rem',
                fontWeight: 600,
              }}
            >
              Authenticated Admin Draft Preview — not yet publicly listed.
            </div>
          ) : null}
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

          {project.demoVideoUrl ? (
            <>
              <h2>Walkthrough Demo</h2>
              <div
                style={{
                  marginTop: '12px',
                  borderRadius: '14px',
                  overflow: 'hidden',
                  border: '1px solid rgba(255,255,255,0.08)',
                  background: '#050814',
                }}
              >
                <video
                  controls
                  playsInline
                  preload="metadata"
                  src={project.demoVideoUrl}
                  style={{ width: '100%', maxHeight: '460px', display: 'block' }}
                />
              </div>
            </>
          ) : null}

          {project.galleryUrls.length > 0 ? (
            <>
              <h2>Gallery</h2>
              <div
                style={{
                  marginTop: '12px',
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                  gap: '12px',
                }}
              >
                {project.galleryUrls.map((url, idx) => (
                  <a
                    key={`${url}-${idx}`}
                    href={url}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      display: 'block',
                      borderRadius: '12px',
                      overflow: 'hidden',
                      border: '1px solid rgba(255,255,255,0.08)',
                    }}
                  >
                    <img
                      src={url}
                      alt={`${project.title} screenshot ${idx + 1}`}
                      loading="lazy"
                      style={{
                        width: '100%',
                        height: '180px',
                        objectFit: 'cover',
                        display: 'block',
                      }}
                    />
                  </a>
                ))}
              </div>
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
