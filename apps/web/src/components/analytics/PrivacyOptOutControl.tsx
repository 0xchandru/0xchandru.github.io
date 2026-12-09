'use client';

import { useSyncExternalStore } from 'react';
import { isAnalyticsOptedOut, setAnalyticsOptOut, subscribeToAnalyticsPref } from '@/lib/analytics';

const noopSubscribe = () => () => {};

export function PrivacyOptOutControl() {
  const optedOut = useSyncExternalStore(
    subscribeToAnalyticsPref,
    () => isAnalyticsOptedOut(),
    () => true,
  );
  const dntActive = useSyncExternalStore(
    noopSubscribe,
    () => typeof window !== 'undefined' && window.navigator.doNotTrack === '1',
    () => false,
  );

  const handleToggle = () => {
    setAnalyticsOptOut(!optedOut);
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
