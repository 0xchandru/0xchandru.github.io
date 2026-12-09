'use client';

import { useEffect, useState } from 'react';
import { CANONICAL_IDENTITY } from '@portfolio/shared';

interface HeroSectionProps {
  fullName: string;
  handle?: string;
  primaryRole: string;
  tagline: string;
  availability: { enabled: boolean; label: string };
  resumeUrl: string | null;
  onOpenResume: () => void;
}

const TYPING_WORDS = ['DEVELOPER', 'FULL-STACK', 'ENGINEER', 'BUILDER', 'CODER'];

export function HeroSection({
  fullName,
  handle,
  primaryRole,
  tagline,
  availability,
  resumeUrl,
  onOpenResume,
}: HeroSectionProps) {
  const [displayWord, setDisplayWord] = useState('DEVELOPER');

  useEffect(() => {
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion) {
      return;
    }

    let wordIndex = 0;
    let charIndex = TYPING_WORDS[0]!.length;
    let isDeleting = false;
    let timerId: ReturnType<typeof setTimeout> | null = null;
    let cancelled = false;

    const typeStep = () => {
      if (cancelled) return;
      const currentWord = TYPING_WORDS[wordIndex]!;

      if (isDeleting) {
        charIndex = Math.max(0, charIndex - 1);
      } else {
        charIndex = Math.min(currentWord.length, charIndex + 1);
      }

      setDisplayWord(currentWord.substring(0, charIndex));

      let speed = isDeleting ? 60 : 100;
      if (!isDeleting && charIndex === currentWord.length) {
        speed = 1500;
        isDeleting = true;
      } else if (isDeleting && charIndex === 0) {
        isDeleting = false;
        wordIndex = (wordIndex + 1) % TYPING_WORDS.length;
        speed = 500;
      }

      timerId = setTimeout(typeStep, speed);
    };

    const startTyping = () => {
      if (cancelled) return;
      timerId = setTimeout(typeStep, 1500);
    };

    if (document.body.classList.contains('page-loaded') || !document.getElementById('preloader')) {
      startTyping();
    } else {
      window.addEventListener('preloaderComplete', startTyping, { once: true });
    }

    return () => {
      cancelled = true;
      if (timerId) clearTimeout(timerId);
      window.removeEventListener('preloaderComplete', startTyping);
    };
  }, []);

  return (
    <main className="hero" id="main-content" tabIndex={-1}>
      <span id="home" style={{ position: 'absolute', top: 0 }} aria-hidden="true" />
      <div className="floating-icon icon-top-left" aria-hidden="true">
        <i className="fa-solid fa-code" />
      </div>
      <div className="floating-icon icon-top-right" aria-hidden="true">
        <i className="fa-solid fa-server" />
      </div>
      <div className="floating-icon icon-bottom-left" aria-hidden="true">
        <i className="fa-solid fa-database" />
      </div>
      <div className="floating-icon icon-bottom-right" aria-hidden="true">
        <i className="fa-solid fa-shield-halved" />
      </div>

      <div className="content-wrapper">
        {availability.enabled ? (
          <div className="availability-pill" role="status">
            <span className="availability-dot" aria-hidden="true" />
            <span>{availability.label}</span>
          </div>
        ) : null}

        <p className="sub-title">{tagline}</p>

        <div className="main-title" aria-hidden="true">
          <span className="purple-text" id="typing-text">
            {displayWord || '\u00A0'}
          </span>
        </div>

        <h1 className="year">
          {CANONICAL_IDENTITY.primaryName} ({handle || CANONICAL_IDENTITY.handle}) | {primaryRole}
          <span className="sr-only"> — {fullName} (Chandru) Portfolio</span>
        </h1>

        <div className="hero-buttons">
          <a
            href="#contact"
            className="btn-resume"
            onClick={(e) => {
              e.preventDefault();
              document.getElementById('contact')?.scrollIntoView({ behavior: 'smooth' });
            }}
          >
            Let&apos;s Connect
          </a>
          {resumeUrl ? (
            <button type="button" id="openResumeBtn" className="btn-resume" onClick={onOpenResume}>
              View Resume
            </button>
          ) : (
            <a
              href="#projects"
              className="btn-resume"
              onClick={(e) => {
                e.preventDefault();
                document.getElementById('projects')?.scrollIntoView({ behavior: 'smooth' });
              }}
            >
              View Projects
            </a>
          )}
        </div>
      </div>
    </main>
  );
}
