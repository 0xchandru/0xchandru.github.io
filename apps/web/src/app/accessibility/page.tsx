import type { Metadata } from 'next';
import Link from 'next/link';
import { CANONICAL_IDENTITY } from '@portfolio/shared';
import { StarfieldCanvas } from '@/components/legacy/StarfieldCanvas';

export const metadata: Metadata = {
  title: 'Accessibility — Chandraprakash (Chandraprakash C | 0xchandru)',
  description:
    'Accessibility statement for Chandraprakash (Chandraprakash C / 0xchandru / Chandru) portfolio covering WCAG 2.2 AA navigation, reduced motion & feedback path.',
  alternates: { canonical: '/accessibility' },
};

export default function AccessibilityPage() {
  return (
    <>
      <StarfieldCanvas />
      <main className="subpage-shell">
        <Link href="/" className="subpage-back-link">
          <i className="fa-solid fa-arrow-left" aria-hidden="true" />
          <span>Back to Portfolio</span>
        </Link>

        <article className="subpage-card">
          <h1>
            Accessibility <span className="purple-text">Statement</span>
          </h1>
          <p>
            This portfolio targets WCAG 2.2 AA conformance across navigation, forms, and dialogs.
          </p>

          <h2>Implemented Measures</h2>
          <ul>
            <li>Keyboard-operable navigation links, custom dropdown controls, and modals.</li>
            <li>
              <code>prefers-reduced-motion</code> support that bypasses boot preloader, continuous
              3D animation loops, and scroll transitions while keeping all content visible.
            </li>
            <li>Screen-reader status announcements on contact form submission results.</li>
          </ul>

          <h2>Feedback</h2>
          <p>
            If you encounter any accessibility barrier, please write to{' '}
            <a href={`mailto:${CANONICAL_IDENTITY.email}`} style={{ color: '#c084fc' }}>
              {CANONICAL_IDENTITY.email}
            </a>
            .
          </p>
        </article>
      </main>
    </>
  );
}
