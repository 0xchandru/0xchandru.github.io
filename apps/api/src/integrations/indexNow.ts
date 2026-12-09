import type { Logger } from 'pino';
import type { ApiEnv } from '../config/env.js';

export interface IndexNowSubmitResult {
  submitted: boolean;
  status?: number;
  reason?: string;
}

export async function submitIndexNowUrls(deps: {
  env: ApiEnv;
  urls: string[];
  logger?: Logger;
}): Promise<IndexNowSubmitResult> {
  const key = deps.env.INDEXNOW_KEY.trim();
  if (!key || !/^[a-zA-Z0-9-]{8,128}$/.test(key)) {
    return { submitted: false, reason: 'not_configured' };
  }

  let siteUrl: URL;
  try {
    siteUrl = new URL(deps.env.PUBLIC_SITE_URL);
  } catch {
    return { submitted: false, reason: 'invalid_site_url' };
  }

  if (siteUrl.hostname === 'localhost' || siteUrl.hostname === '127.0.0.1') {
    return { submitted: false, reason: 'localhost_skipped' };
  }

  const keyLocation = deps.env.INDEXNOW_KEY_LOCATION.trim() || `${siteUrl.origin}/indexnow-key.txt`;

  const uniqueUrls = Array.from(
    new Set(
      deps.urls
        .map((u) => u.trim())
        .filter((u) => {
          try {
            return new URL(u).hostname === siteUrl.hostname;
          } catch {
            return false;
          }
        }),
    ),
  );

  if (uniqueUrls.length === 0) {
    return { submitted: false, reason: 'no_valid_urls' };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch('https://api.indexnow.org/indexnow', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({
        host: siteUrl.hostname,
        key,
        keyLocation,
        urlList: uniqueUrls,
      }),
      signal: controller.signal,
    });

    if (!res.ok) {
      deps.logger?.warn({ status: res.status }, 'IndexNow ping returned non-2xx status');
      return { submitted: false, status: res.status, reason: `http_${res.status}` };
    }

    deps.logger?.info({ count: uniqueUrls.length, status: res.status }, 'Submitted IndexNow ping');
    return { submitted: true, status: res.status };
  } catch (err) {
    deps.logger?.warn({ err }, 'IndexNow submission failed cleanly');
    return { submitted: false, reason: 'network_error' };
  } finally {
    clearTimeout(timer);
  }
}
