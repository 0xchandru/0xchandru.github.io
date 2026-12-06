'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

interface FloatingNavProps {
  hasExperience: boolean;
  hasCertifications?: boolean;
}

export function FloatingNav({ hasExperience, hasCertifications = true }: FloatingNavProps) {
  const navItems = useMemo(
    () => [
      { id: 'home', label: 'Home', icon: 'fa-solid fa-house' },
      { id: 'about', label: 'About', icon: 'fa-solid fa-user' },
      ...(hasExperience
        ? [{ id: 'experience', label: 'Experience', icon: 'fa-solid fa-briefcase' }]
        : []),
      { id: 'projects', label: 'Projects', icon: 'fa-solid fa-code' },
      { id: 'skills', label: 'Skills', icon: 'fa-solid fa-layer-group' },
      ...(hasCertifications
        ? [{ id: 'certifications', label: 'Certs', icon: 'fa-solid fa-award' }]
        : []),
      { id: 'profiles', label: 'Profiles', icon: 'fa-solid fa-globe' },
      { id: 'contact', label: 'Contact', icon: 'fa-solid fa-envelope' },
    ],
    [hasExperience, hasCertifications],
  );

  const [activeSection, setActiveSection] = useState('home');
  const [navVisible, setNavVisible] = useState(false);
  const pillRef = useRef<HTMLDivElement | null>(null);
  const indicatorRef = useRef<HTMLSpanElement | null>(null);

  const updateIndicator = useCallback(() => {
    const pill = pillRef.current;
    const indicator = indicatorRef.current;
    if (!pill || !indicator) return;

    const activeLink = pill.querySelector<HTMLAnchorElement>(
      `.nav-link[data-section="${activeSection}"]`,
    );
    if (!activeLink) return;

    const pillRect = pill.getBoundingClientRect();
    const linkRect = activeLink.getBoundingClientRect();
    indicator.style.left = `${linkRect.left - pillRect.left}px`;
    indicator.style.width = `${linkRect.width}px`;
  }, [activeSection]);

  useEffect(() => {
    const sections = navItems
      .map((item) => document.getElementById(item.id))
      .filter((el): el is HTMLElement => Boolean(el));

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            setActiveSection(entry.target.id);
          }
        });
      },
      { root: null, rootMargin: '-30% 0px -60% 0px', threshold: 0 },
    );

    sections.forEach((sec) => observer.observe(sec));

    const heroSection = document.getElementById('home');
    let heroHeight = heroSection ? heroSection.offsetHeight : window.innerHeight;

    const checkVisibility = () => {
      const y = window.scrollY;
      setNavVisible((prev) => {
        if (y > heroHeight * 0.4) return true;
        if (y <= heroHeight * 0.25) return false;
        return prev;
      });
    };

    const handleResize = () => {
      heroHeight = heroSection ? heroSection.offsetHeight : window.innerHeight;
      updateIndicator();
    };

    window.addEventListener('scroll', checkVisibility, { passive: true });
    window.addEventListener('resize', handleResize);
    checkVisibility();

    return () => {
      observer.disconnect();
      window.removeEventListener('scroll', checkVisibility);
      window.removeEventListener('resize', handleResize);
    };
  }, [navItems, updateIndicator]);

  useEffect(() => {
    if (navVisible) {
      const id = requestAnimationFrame(updateIndicator);
      return () => cancelAnimationFrame(id);
    }
  }, [navVisible, activeSection, updateIndicator]);

  return (
    <nav
      className={`site-nav${navVisible ? ' nav-visible' : ''}`}
      id="siteNav"
      aria-label="Primary"
    >
      <div className="nav-pill" ref={pillRef}>
        <span className="nav-indicator" id="navIndicator" ref={indicatorRef} />
        {navItems.map((item) => (
          <a
            key={item.id}
            href={`#${item.id}`}
            className={`nav-link${activeSection === item.id ? ' active' : ''}`}
            data-section={item.id}
            onClick={(e) => {
              e.preventDefault();
              document.getElementById(item.id)?.scrollIntoView({ behavior: 'smooth' });
            }}
          >
            <i className={`${item.icon} nav-icon`} aria-hidden="true" />
            <span className="nav-label">{item.label}</span>
          </a>
        ))}
      </div>
    </nav>
  );
}
