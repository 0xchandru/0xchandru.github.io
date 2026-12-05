'use client';

import { useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import type { PublicSkillGroup } from '@/lib/public-data';

interface SkillsSectionProps {
  skillGroups: PublicSkillGroup[];
}

const FILTER_OPTIONS = [
  { key: 'all', label: 'All' },
  { key: 'languages', label: 'Languages' },
  { key: 'frontend', label: 'Frontend' },
  { key: 'backend', label: 'Backend' },
  { key: 'databases', label: 'Databases' },
  { key: 'tools', label: 'Tools' },
];

export function SkillsSection({ skillGroups }: SkillsSectionProps) {
  const [activeFilter, setActiveFilter] = useState('all');
  const gridRef = useRef<HTMLDivElement | null>(null);
  const isFilteringRef = useRef(false);

  const allSkills = useMemo(
    () =>
      skillGroups.flatMap((group) =>
        group.skills.map((skill) => ({
          ...skill,
          groupSlug: group.slug,
          isSecondaryEdge: group.isSecondaryEdge,
        })),
      ),
    [skillGroups],
  );

  const handleFilterClick = (nextFilter: string) => {
    if (nextFilter === activeFilter || isFilteringRef.current) return;
    const grid = gridRef.current;
    if (!grid) {
      setActiveFilter(nextFilter);
      return;
    }

    const cards = Array.from(grid.querySelectorAll<HTMLElement>('.skill-card[data-category]'));
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    setActiveFilter(nextFilter);

    if (prefersReducedMotion) {
      cards.forEach((card) => {
        const matches = nextFilter === 'all' || card.dataset.category === nextFilter;
        card.classList.toggle('d-none', !matches);
        card.style.opacity = matches ? '1' : '0';
      });
      return;
    }

    const toHide: HTMLElement[] = [];
    const toShow: HTMLElement[] = [];

    cards.forEach((card) => {
      const matches = nextFilter === 'all' || card.dataset.category === nextFilter;
      const isVisible = !card.classList.contains('d-none');
      if (matches) {
        toShow.push(card);
      } else if (isVisible) {
        toHide.push(card);
      }
    });

    isFilteringRef.current = true;
    gsap.killTweensOf(cards);

    const showFilteredCards = (targets: HTMLElement[]) => {
      targets.forEach((c) => c.classList.remove('d-none', 'filter-hide'));
      if (!targets.length) {
        isFilteringRef.current = false;
        return;
      }
      gsap.fromTo(
        targets,
        { opacity: 0, scale: 0.86, y: 14 },
        {
          opacity: 1,
          scale: 1,
          y: 0,
          duration: 0.28,
          stagger: 0.02,
          ease: 'back.out(1.4)',
          overwrite: 'auto',
          onComplete: () => {
            isFilteringRef.current = false;
          },
        },
      );
    };

    if (toHide.length > 0) {
      gsap.to(toHide, {
        opacity: 0,
        scale: 0.86,
        y: 8,
        duration: 0.14,
        ease: 'power2.in',
        overwrite: 'auto',
        onComplete: () => {
          toHide.forEach((c) => c.classList.add('d-none'));
          showFilteredCards(toShow);
        },
      });
    } else {
      showFilteredCards(toShow);
    }
  };

  return (
    <section className="skills-section" id="skills">
      <h2 className="section-title">
        Technical Skills - <span className="purple-text">Core Expertise!</span>
      </h2>

      <div className="skill-filters" id="skillFilters" role="tablist" aria-label="Filter skills">
        {FILTER_OPTIONS.map((opt) => (
          <button
            key={opt.key}
            type="button"
            className={`filter-btn${activeFilter === opt.key ? ' active' : ''}`}
            data-filter={opt.key}
            onClick={() => handleFilterClick(opt.key)}
          >
            {opt.label}
          </button>
        ))}
      </div>

      <div className="skill-grid" id="skillGrid" ref={gridRef}>
        {allSkills.map((skill) => (
          <div className="skill-card" data-category={skill.categoryKey} key={skill.id}>
            <i className={skill.iconClass} aria-hidden="true" />
            <span>{skill.name}</span>
          </div>
        ))}
      </div>
    </section>
  );
}
