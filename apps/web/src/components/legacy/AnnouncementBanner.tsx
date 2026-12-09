'use client';

import Link from 'next/link';
import { useState } from 'react';

interface AnnouncementBannerProps {
  announcement: {
    enabled: boolean;
    text: string;
    href: string;
  };
}

function isSafeInternalOrHttpUrl(href: string): boolean {
  const trimmed = href.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/')) return !trimmed.startsWith('//');
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function AnnouncementBanner({ announcement }: AnnouncementBannerProps) {
  const [dismissed, setDismissed] = useState(false);

  const text = announcement.text.trim();
  if (!announcement.enabled || !text || dismissed) {
    return null;
  }

  const href = announcement.href.trim();
  const safeHref = isSafeInternalOrHttpUrl(href) ? href : null;
  const isExternal = Boolean(safeHref && /^https?:\/\//i.test(safeHref));

  return (
    <div className="announcement-banner" role="region" aria-label="Site announcement">
      <div className="announcement-banner-inner">
        <span className="announcement-dot" aria-hidden="true" />
        {safeHref ? (
          isExternal ? (
            <a
              href={safeHref}
              target="_blank"
              rel="noopener noreferrer"
              className="announcement-link"
            >
              <span>{text}</span>
              <i className="fa-solid fa-arrow-up-right-from-square" aria-hidden="true" />
            </a>
          ) : (
            <Link href={safeHref} className="announcement-link">
              <span>{text}</span>
              <i className="fa-solid fa-arrow-right" aria-hidden="true" />
            </Link>
          )
        ) : (
          <span className="announcement-text">{text}</span>
        )}
        <button
          type="button"
          className="announcement-dismiss"
          aria-label="Dismiss announcement"
          onClick={() => setDismissed(true)}
        >
          <i className="fa-solid fa-xmark" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
