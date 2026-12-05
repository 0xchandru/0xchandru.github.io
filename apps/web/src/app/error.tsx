'use client';

import Link from 'next/link';

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="subpage-shell">
      <div className="subpage-card" style={{ textAlign: 'center' }}>
        <h1>
          Something went <span className="purple-text">wrong</span>
        </h1>
        <p>An unexpected error occurred while rendering this view.</p>
        <div
          style={{
            marginTop: '24px',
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
        </div>
      </div>
    </main>
  );
}
