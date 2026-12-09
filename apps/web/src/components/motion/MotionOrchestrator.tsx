'use client';

import { useEffect } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

export function MotionOrchestrator() {
  useEffect(() => {
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion) {
      document.body.classList.add('page-loaded');
      return;
    }

    gsap.registerPlugin(ScrollTrigger);

    let heroPlayed = false;

    const ctx = gsap.context(() => {
      const initHeroAnimation = () => {
        if (heroPlayed) return;
        const hero = document.querySelector('.hero');
        if (!hero) return;
        heroPlayed = true;

        const tl = gsap.timeline({ defaults: { ease: 'power2.out', duration: 1 } });
        tl.fromTo('.sub-title', { opacity: 0, y: 20 }, { opacity: 1, y: 0 })
          .fromTo('.year', { opacity: 0, y: 20 }, { opacity: 1, y: 0 }, '-=0.5')
          .fromTo(
            '.main-title',
            { opacity: 0, scale: 0.9, y: 20 },
            { opacity: 1, scale: 1, y: 0 },
            '-=0.5',
          )
          .fromTo(
            '.hero-buttons .btn-resume:first-child',
            { opacity: 0, x: -50 },
            { opacity: 1, x: 0 },
            '-=0.5',
          )
          .fromTo(
            '.hero-buttons .btn-resume:last-child',
            { opacity: 0, x: 50 },
            { opacity: 1, x: 0 },
            '<',
          );
      };

      if (
        document.body.classList.contains('page-loaded') ||
        !document.getElementById('preloader')
      ) {
        initHeroAnimation();
        ScrollTrigger.refresh();
      } else {
        window.addEventListener(
          'preloaderComplete',
          () => {
            initHeroAnimation();
            requestAnimationFrame(() => ScrollTrigger.refresh());
          },
          { once: true },
        );
      }

      if (typeof document !== 'undefined' && 'fonts' in document) {
        void document.fonts.ready.then(() => ScrollTrigger.refresh());
      }

      document.querySelectorAll('.section-title').forEach((title) => {
        gsap.fromTo(
          title,
          { opacity: 0, y: 32 },
          {
            opacity: 1,
            y: 0,
            duration: 0.65,
            ease: 'power3.out',
            scrollTrigger: {
              trigger: title,
              start: 'top 92%',
              toggleActions: 'play none none none',
            },
          },
        );
      });

      document.querySelectorAll('.timeline-item').forEach((item) => {
        const isLeft = item.classList.contains('left');
        gsap.fromTo(
          item,
          { opacity: 0, x: isLeft ? -80 : 80 },
          {
            opacity: 1,
            x: 0,
            duration: 0.85,
            ease: 'power2.out',
            scrollTrigger: {
              trigger: item,
              start: 'top 90%',
              toggleActions: 'play none none none',
            },
          },
        );
      });

      const projectCards = document.querySelectorAll('.experience-card');
      if (projectCards.length) {
        gsap.fromTo(
          projectCards,
          { opacity: 0, y: 48, scale: 0.96 },
          {
            opacity: 1,
            y: 0,
            scale: 1,
            duration: 0.65,
            ease: 'back.out(1.4)',
            stagger: 0.1,
            scrollTrigger: {
              trigger: '.experience-grid',
              start: 'top 90%',
              toggleActions: 'play none none none',
            },
          },
        );
      }

      const skillCards = document.querySelectorAll('.skill-grid .skill-card');
      if (skillCards.length) {
        gsap.fromTo(
          skillCards,
          { opacity: 0, y: 32, scale: 0.92 },
          {
            opacity: 1,
            y: 0,
            scale: 1,
            duration: 0.45,
            ease: 'power2.out',
            stagger: { each: 0.035, from: 'start' },
            scrollTrigger: {
              trigger: '.skill-grid',
              start: 'top 90%',
              toggleActions: 'play none none none',
            },
          },
        );
      }

      const isMobile = window.matchMedia('(pointer: coarse)').matches || window.innerWidth <= 768;

      const contactContainer = document.querySelector('.contact-container');
      if (contactContainer) {
        gsap.fromTo(
          contactContainer,
          isMobile ? { opacity: 0, y: 20 } : { opacity: 0, scale: 0.94, filter: 'blur(6px)' },
          {
            opacity: 1,
            ...(isMobile ? { y: 0 } : { scale: 1, filter: 'blur(0px)' }),
            duration: isMobile ? 0.45 : 0.7,
            ease: 'power3.out',
            scrollTrigger: {
              trigger: contactContainer,
              start: 'top 90%',
              toggleActions: 'play none none none',
            },
          },
        );
      }

      const certItems = document.querySelectorAll('.cert-item');
      if (certItems.length) {
        gsap.fromTo(
          certItems,
          isMobile ? { opacity: 0, y: 20 } : { opacity: 0, scale: 0.94, filter: 'blur(6px)' },
          {
            opacity: 1,
            ...(isMobile ? { y: 0 } : { scale: 1, filter: 'blur(0px)' }),
            duration: isMobile ? 0.45 : 0.7,
            ease: 'power3.out',
            stagger: isMobile ? 0.06 : 0.1,
            scrollTrigger: {
              trigger: '.cert-grid',
              start: 'top 90%',
              toggleActions: 'play none none none',
            },
          },
        );
      }
    });

    return () => {
      ctx.revert();
    };
  }, []);

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return;
    }

    let refreshTimer: ReturnType<typeof setTimeout> | null = null;
    let lastHeight = document.documentElement.scrollHeight;

    const scheduleRefresh = () => {
      const nextHeight = document.documentElement.scrollHeight;
      if (nextHeight === lastHeight) return;
      lastHeight = nextHeight;
      if (refreshTimer) clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => ScrollTrigger.refresh(), 80);
    };

    const observer =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(scheduleRefresh) : null;
    observer?.observe(document.body);

    return () => {
      observer?.disconnect();
      if (refreshTimer) clearTimeout(refreshTimer);
    };
  }, []);

  return null;
}
