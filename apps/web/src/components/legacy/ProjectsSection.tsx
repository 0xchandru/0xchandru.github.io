'use client';

import Link from 'next/link';
import { useEffect, useRef } from 'react';
import { CANONICAL_IDENTITY, type PublicProjectItem } from '@portfolio/shared';

interface ProjectsSectionProps {
  projects: PublicProjectItem[];
}

export function ProjectsSection({ projects }: ProjectsSectionProps) {
  const gridRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const grid = gridRef.current;
    if (!grid) return;

    const cards = grid.querySelectorAll<HTMLElement>('.experience-card');
    const handlers: Array<{ card: HTMLElement; fn: (e: MouseEvent) => void }> = [];

    cards.forEach((card) => {
      const fn = (e: MouseEvent) => {
        const rect = card.getBoundingClientRect();
        card.style.setProperty('--mouse-x', `${e.clientX - rect.left}px`);
        card.style.setProperty('--mouse-y', `${e.clientY - rect.top}px`);
      };
      card.addEventListener('mousemove', fn, { passive: true });
      handlers.push({ card, fn });
    });

    return () => {
      handlers.forEach(({ card, fn }) => card.removeEventListener('mousemove', fn));
    };
  }, [projects]);

  return (
    <section className="projects-section" id="projects">
      <h2 className="section-title">
        Projects Showcase - <span className="purple-text">What I&apos;ve Built!</span>
      </h2>
      <br />

      {projects.length === 0 ? (
        <div className="projects-empty-panel">
          <p>
            Featured engineering case studies are currently staged as drafts for owner review. You
            can inspect repositories directly on{' '}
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
        <div className="experience-grid" ref={gridRef}>
          {projects.map((project) => (
            <div className="experience-card" key={project.id}>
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
                      <i className="fa-solid fa-arrow-up-right-from-square" aria-hidden="true" />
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
                {project.githubUrl ? (
                  <a
                    href={project.githubUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="project-btn primary-btn"
                  >
                    <i className="fa-brands fa-github" aria-hidden="true" />{' '}
                    {project.ctaSecondaryLabel}
                  </a>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
