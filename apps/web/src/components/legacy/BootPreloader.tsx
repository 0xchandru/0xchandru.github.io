'use client';

import { useEffect, useRef, useState } from 'react';

const SESSION_KEY = 'chandru_visited';

export function BootPreloader() {
  const [mounted, setMounted] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const fillRef = useRef<HTMLDivElement | null>(null);
  const particlesRef = useRef<HTMLDivElement | null>(null);
  const dismissedRef = useRef(false);

  const dismiss = (delayMs: number) => {
    if (dismissedRef.current) return;
    dismissedRef.current = true;
    try {
      sessionStorage.setItem(SESSION_KEY, 'true');
    } catch {
      // Ignore storage failures
    }
    if ('scrollRestoration' in history) {
      history.scrollRestoration = 'auto';
    }
    setLoaded(true);
    document.body.classList.remove('preloader-active');
    document.body.classList.add('page-loaded');
    window.dispatchEvent(new Event('preloaderComplete'));

    setTimeout(() => {
      setMounted(false);
    }, delayMs);
  };

  useEffect(() => {
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let alreadyVisited = false;
    try {
      alreadyVisited = sessionStorage.getItem(SESSION_KEY) === 'true';
    } catch {
      alreadyVisited = false;
    }

    if (alreadyVisited || prefersReducedMotion) {
      dismissedRef.current = true;
      document.body.classList.remove('preloader-active');
      document.body.classList.add('page-loaded');
      const timer = setTimeout(() => {
        setMounted(false);
        window.dispatchEvent(new Event('preloaderComplete'));
      }, 0);
      return () => clearTimeout(timer);
    }

    if ('scrollRestoration' in history) {
      history.scrollRestoration = 'manual';
    }
    window.scrollTo(0, 0);
    document.body.classList.add('preloader-active');

    const particlesContainer = particlesRef.current;
    if (particlesContainer && particlesContainer.childElementCount === 0) {
      for (let i = 0; i < 45; i++) {
        const p = document.createElement('div');
        p.classList.add('preloader-particle');
        p.style.left = `${Math.random() * 100}%`;
        p.style.bottom = `${-(Math.random() * 20)}%`;
        p.style.animationDuration = `${1.8 + Math.random() * 1.5}s`;
        p.style.animationDelay = `${Math.random() * 1.0}s`;
        const size = `${2 + Math.random() * 3}px`;
        p.style.width = size;
        p.style.height = size;
        particlesContainer.appendChild(p);
      }
    }

    const DURATION = 2400;
    const startTime = performance.now();
    let rafId = 0;

    const animate = (now: number) => {
      if (dismissedRef.current) return;
      const elapsed = now - startTime;
      const t = Math.min(elapsed / DURATION, 1);
      const easedT = 1 - Math.pow(1 - t, 3);

      if (fillRef.current) {
        fillRef.current.style.width = `${easedT * 100}%`;
      }

      if (easedT < 1) {
        rafId = requestAnimationFrame(animate);
      } else {
        dismiss(500);
      }
    };

    rafId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(rafId);
      document.body.classList.remove('preloader-active');
    };
  }, []);

  if (!mounted) return null;

  return (
    <div
      className={`preloader${loaded ? ' loaded' : ''}`}
      id="preloader"
      onClick={() => dismiss(300)}
      role="presentation"
    >
      <div className="preloader-particles" id="preloaderParticles" ref={particlesRef} />

      <div className="preloader-brand">
        <div className="preloader-brand-main">
          <span className="preloader-brand-name">Chandra</span>
          <span className="preloader-brand-accent">0xchandru</span>
        </div>
        <div className="preloader-brand-subtitle">
          <span className="subtitle-line" />
          <span>Full-Stack Portfolio</span>
          <span className="subtitle-line" />
        </div>
      </div>

      <div className="preloader-sleek-track">
        <div className="preloader-sleek-fill" id="preloaderSleekFill" ref={fillRef} />
      </div>

      <div className="preloader-tagline">
        <span className="tagline-word" style={{ '--w': 0 } as React.CSSProperties}>
          Ideate.
        </span>
        <span className="tagline-word" style={{ '--w': 1 } as React.CSSProperties}>
          Design.
        </span>
        <span className="tagline-word" style={{ '--w': 2 } as React.CSSProperties}>
          Develop.
        </span>
        <span className="tagline-word" style={{ '--w': 3 } as React.CSSProperties}>
          Secure.
        </span>
      </div>
    </div>
  );
}
