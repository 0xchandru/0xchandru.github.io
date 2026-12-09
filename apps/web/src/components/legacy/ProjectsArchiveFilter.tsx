'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { CANONICAL_IDENTITY, type PublicProjectItem } from '@portfolio/shared';

export function ProjectsArchiveFilter({ projects }: { projects: PublicProjectItem[] }) {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [status, setStatus] = useState<'all' | 'completed' | 'ongoing' | 'lab'>('all');
  const gridRef = useRef<HTMLDivElement | null>(null);

  const categories = useMemo(
    () => Array.from(new Set(projects.map((p) => p.category).filter(Boolean))),
    [projects],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return projects.filter((project) => {
      if (category !== 'all' && project.category !== category) return false;
      if (status !== 'all' && project.status !== status) return false;
      if (!q) return true;
      return (
        project.title.toLowerCase().includes(q) ||
        project.summary.toLowerCase().includes(q) ||
        project.category.toLowerCase().includes(q) ||
        project.techStack.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [projects, search, category, status]);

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
  }, [filtered]);

  if (projects.length === 0) {
    return (
      <div className="projects-empty-panel" style={{ marginTop: '28px' }}>
        <p>
          Featured engineering case studies are currently staged as drafts for owner review in the
          Admin console. You can inspect public repositories directly on{' '}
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
    );
  }

  const hasFilters = Boolean(search.trim()) || category !== 'all' || status !== 'all';

  return (
    <div style={{ marginTop: '24px' }}>
      <div className="archive-filter-panel">
        <div className="archive-search-row">
          <label htmlFor="archive-project-search" className="sr-only">
            Search projects
          </label>
          <input
            id="archive-project-search"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by project title, summary, or tech stack..."
            className="archive-search-input"
          />
          <select
            aria-label="Filter by project status"
            value={status}
            onChange={(e) => setStatus(e.target.value as typeof status)}
            className="archive-select"
          >
            <option value="all">All Statuses</option>
            <option value="completed">Completed</option>
            <option value="ongoing">Ongoing</option>
            <option value="lab">Lab</option>
          </select>
        </div>

        <div className="archive-chips-row">
          <div className="skills-filter" style={{ marginBottom: 0 }}>
            <button
              type="button"
              className={`filter-btn${category === 'all' ? ' active' : ''}`}
              onClick={() => setCategory('all')}
            >
              All ({projects.length})
            </button>
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                className={`filter-btn${category === cat ? ' active' : ''}`}
                onClick={() => setCategory(cat)}
              >
                {cat}
              </button>
            ))}
          </div>

          <span style={{ fontSize: '0.82rem', color: '#9ca3af' }}>
            Showing {filtered.length} of {projects.length}
          </span>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="projects-empty-panel" style={{ marginTop: '24px' }}>
          <p>No published projects match the current filter.</p>
          {hasFilters ? (
            <button
              type="button"
              className="btn-resume"
              style={{ marginTop: '14px' }}
              onClick={() => {
                setSearch('');
                setCategory('all');
                setStatus('all');
              }}
            >
              Reset Filters
            </button>
          ) : null}
        </div>
      ) : (
        <div className="experience-grid" ref={gridRef} style={{ marginTop: '28px' }}>
          {filtered.map((project) => (
            <article className="experience-card" key={project.id} data-project-slug={project.slug}>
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
    </div>
  );
}
