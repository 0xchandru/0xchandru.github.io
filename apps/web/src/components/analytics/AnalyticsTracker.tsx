'use client';

import { usePathname } from 'next/navigation';
import { useEffect } from 'react';
import { trackPageView, trackPortfolioEvent } from '@/lib/analytics';

export function AnalyticsTracker() {
  const pathname = usePathname() || '/';

  useEffect(() => {
    const search = typeof window !== 'undefined' ? window.location.search : '';
    const fullPath = `${pathname}${search}`;
    trackPageView(fullPath);
    trackPortfolioEvent({ eventType: 'page_view', path: pathname });
  }, [pathname]);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const target = e.target instanceof Element ? e.target.closest('a, button') : null;
      if (!target) return;

      const href = target.getAttribute('href') || '';
      const cls = target.className || '';
      const projectCard = target.closest('[data-project-slug]');
      const projectSlug = projectCard?.getAttribute('data-project-slug') || undefined;

      if (href.startsWith('/projects/')) {
        const slug = href.replace('/projects/', '').split('/')[0];
        trackPortfolioEvent({
          eventType: 'project_open',
          path: href,
          ...(slug ? { projectSlug: slug } : {}),
        });
      } else if (href.includes('github.com') && projectSlug) {
        trackPortfolioEvent({
          eventType: 'github_click',
          path: window.location.pathname,
          projectSlug,
        });
      } else if (
        typeof cls === 'string' &&
        cls.includes('btn-resume') &&
        (href.endsWith('.pdf') || target.textContent?.toLowerCase().includes('resume'))
      ) {
        trackPortfolioEvent({ eventType: 'resume_download', path: window.location.pathname });
      } else if (target.closest('.social-card, .footer-socials')) {
        trackPortfolioEvent({ eventType: 'social_click', path: window.location.pathname });
      }
    };

    document.addEventListener('click', onClick, { passive: true });
    return () => document.removeEventListener('click', onClick);
  }, []);

  return null;
}
