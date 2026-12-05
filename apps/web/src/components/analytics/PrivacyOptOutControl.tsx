'use client';

import { useState } from 'react';
import { isAnalyticsOptedOut, setAnalyticsOptOut } from '@/lib/analytics';

export function PrivacyOptOutControl() {
  const [optedOut, setOptedOut] = useState<boolean>(() => isAnalyticsOptedOut());
  const dntActive = typeof window !== 'undefined' && window.navigator.doNotTrack === '1';

  const handleToggle = () => {
    const next = !optedOut;
    setAnalyticsOptOut(next);
    setOptedOut(next);
  };

  return (
    <div
      style={{
        marginTop: '1rem',
        padding: '1rem',
        borderRadius: '0.75rem',
        border: '1px solid rgba(255,255,255,0.14)',
        background: 'rgba(255,255,255,0.03)',
      }}
    >
      <p style={{ margin: 0, fontSize: '0.95rem', fontWeight: 600 }}>
        Your Telemetry Preference:{' '}
        <span style={{ color: optedOut ? '#fbbf24' : '#34d399' }}>
          {optedOut ? 'Opted Out' : 'Aggregate Telemetry Active'}
        </span>
      </p>
      {dntActive ? (
        <p style={{ margin: '0.4rem 0 0', fontSize: '0.85rem', opacity: 0.85 }}>
          Your browser&apos;s Do Not Track (DNT) signal is active, so telemetry stays disabled.
        </p>
      ) : (
        <button
          type="button"
          onClick={handleToggle}
          className="btn-resume"
          style={{ marginTop: '0.75rem' }}
        >
          <span>{optedOut ? 'Enable Aggregate Analytics' : 'Opt Out of Analytics'}</span>
        </button>
      )}
    </div>
  );
}
