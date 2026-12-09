import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App.js';
import { API_BASE_URL } from './lib/apiClient.js';
import { prefetchRouteChunk } from './lib/routePrefetch.js';
import './styles/index.css';

// Warm API TLS connection & active route JS chunk at t=0ms in parallel with React mount
if (typeof document !== 'undefined') {
  try {
    const apiOrigin = new URL(API_BASE_URL).origin;
    if (!document.querySelector(`link[rel="preconnect"][href="${apiOrigin}"]`)) {
      const preconnect = document.createElement('link');
      preconnect.rel = 'preconnect';
      preconnect.href = apiOrigin;
      preconnect.crossOrigin = 'use-credentials';
      document.head.appendChild(preconnect);

      const dns = document.createElement('link');
      dns.rel = 'dns-prefetch';
      dns.href = apiOrigin;
      document.head.appendChild(dns);
    }
  } catch {
    // ignore malformed URL
  }
  prefetchRouteChunk(window.location.pathname);

  if ('serviceWorker' in navigator && window.location.hostname !== 'localhost') {
    window.addEventListener(
      'load',
      () => {
        navigator.serviceWorker.register('/sw.js').catch(() => {});
      },
      { once: true },
    );
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
