'use client';

import { useEffect, useRef } from 'react';
import { CANONICAL_IDENTITY } from '@portfolio/shared';

interface AboutSectionProps {
  heroSummary: string;
  education: Array<{
    id: string;
    degree: string;
    institution: string;
    university: string;
    startYear: number;
    endYear: number | null;
    cgpa: string | null;
  }>;
}

export function AboutSection({ heroSummary, education }: AboutSectionProps) {
  const cardRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const card = cardRef.current;
    if (!card) return;

    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion) {
      card.classList.add('expanded');
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('expanded');
          } else {
            entry.target.classList.remove('expanded');
          }
        });
      },
      { root: null, rootMargin: '0px', threshold: 0.3 },
    );

    observer.observe(card);

    const isFinePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    let resetTimer: ReturnType<typeof setTimeout> | null = null;

    const handleMouseMove = (e: MouseEvent) => {
      if (!card.classList.contains('expanded')) return;
      const rect = card.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      const centerX = rect.width / 2;
      const centerY = rect.height / 2;
      const rotateX = ((y - centerY) / centerY) * -10;
      const rotateY = ((x - centerX) / centerX) * 10;

      const title = card.querySelector('h2');
      const para = card.querySelector('p');
      if (title) title.style.transform = 'translateZ(40px)';
      if (para) para.style.transform = 'translateZ(20px)';

      card.style.transition = 'transform 0.1s ease-out';
      card.style.transform = `perspective(1000px) rotateX(${rotateX}deg) rotateY(${rotateY}deg) scale(1.02)`;
    };

    const handleMouseLeave = () => {
      if (!card.classList.contains('expanded')) return;
      card.style.transition = 'transform 0.6s cubic-bezier(0.23, 1, 0.32, 1)';
      card.style.transform = 'perspective(1000px) rotateX(0) rotateY(0) scale(1)';

      const title = card.querySelector('h2');
      const para = card.querySelector('p');
      if (title) title.style.transform = 'translateZ(0)';
      if (para) para.style.transform = 'translateZ(0)';

      resetTimer = setTimeout(() => {
        card.style.transition = '';
      }, 600);
    };

    if (isFinePointer) {
      card.addEventListener('mousemove', handleMouseMove, { passive: true });
      card.addEventListener('mouseleave', handleMouseLeave);
    }

    return () => {
      observer.disconnect();
      if (resetTimer) clearTimeout(resetTimer);
      card.removeEventListener('mousemove', handleMouseMove);
      card.removeEventListener('mouseleave', handleMouseLeave);
    };
  }, []);

  const primaryEdu = education[0];

  return (
    <section className="about-section" id="about">
      <div className="glass-card scroll-reveal" ref={cardRef}>
        <h2>
          About Me - <span className="purple-text">Behind The Code!</span>
        </h2>
        <p>
          <strong>{CANONICAL_IDENTITY.primaryName}</strong> ({CANONICAL_IDENTITY.name} /{' '}
          {CANONICAL_IDENTITY.handle} / Chandru) — {heroSummary}
          <br />
          <br />
          Based in {CANONICAL_IDENTITY.location}, {CANONICAL_IDENTITY.primaryName} builds end-to-end
          web applications across React, Next.js, TypeScript, Node.js, Python FastAPI, PostgreSQL,
          Redis, and Cloudflare R2, applying Blue Team fundamentals and web application security for
          stronger authentication, input validation, least-privilege access, and safer defaults from
          day one.
        </p>

        {primaryEdu ? (
          <div className="education-card-row">
            <span className="education-degree">
              {primaryEdu.degree} · {primaryEdu.startYear}–{primaryEdu.endYear ?? 'Present'}
              {primaryEdu.cgpa ? ` · CGPA ${primaryEdu.cgpa}` : ''}
            </span>
            <span className="education-meta">
              {primaryEdu.institution}, {primaryEdu.university}
            </span>
          </div>
        ) : null}

        <div className="about-cta-wrapper">
          <a
            href={CANONICAL_IDENTITY.githubUrl}
            target="_blank"
            rel="me noopener noreferrer"
            className="btn-resume about-readme-btn"
            aria-label="Explore GitHub profile of 0xchandru"
          >
            <i className="fa-brands fa-github" aria-hidden="true" />
            <span>Explore GitHub ({CANONICAL_IDENTITY.handle})</span>
            <i className="fa-solid fa-arrow-up-right-from-square" aria-hidden="true" />
          </a>
        </div>
      </div>
    </section>
  );
}
