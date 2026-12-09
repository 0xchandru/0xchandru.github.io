'use client';

import Link from 'next/link';

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <main id="main-content" tabIndex={-1} className="subpage-shell">
      <div
        className="subpage-card"
        role="alert"
        style={{ textAlign: 'center', padding: '48px 24px' }}
      >
        <p
          className="purple-text"
          style={{ fontSize: '0.85rem', letterSpacing: '0.2em', textTransform: 'uppercase' }}
        >
          Unexpected Application State
        </p>
        <h1>
          Something went <span className="purple-text">wrong</span>
        </h1>
        <p style={{ maxWidth: '520px', margin: '0 auto' }}>
          An unexpected error occurred while rendering this view. Retry below or return to the main
          portfolio.
        </p>
        <div
          style={{
            marginTop: '28px',
            display: 'flex',
            gap: '14px',
            justifyContent: 'center',
            flexWrap: 'wrap',
          }}
        >
          <button type="button" className="btn-resume" onClick={reset}>
            Try Again
          </button>
          <Link href="/" className="btn-resume">
            Return Home
          </Link>
          <Link href="/projects" className="btn-resume">
            Projects Archive
          </Link>
        </div>
      </div>
    </main>
  );
}
