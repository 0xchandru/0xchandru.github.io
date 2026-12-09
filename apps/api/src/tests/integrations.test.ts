import { describe, expect, it, vi } from 'vitest';
import { loadEnv } from '../config/env.js';
import { parseSentryDsn } from '../integrations/errorReporter.js';
import { submitIndexNowUrls } from '../integrations/indexNow.js';

describe('IndexNow & Error Reporter Boundaries', () => {
  it('skips IndexNow submission cleanly when unconfigured or running on localhost', async () => {
    const unconfigured = loadEnv({});
    expect(
      await submitIndexNowUrls({ env: unconfigured, urls: ['https://chandraprakash.me/'] }),
    ).toEqual({ submitted: false, reason: 'not_configured' });

    const localHostEnv = loadEnv({ INDEXNOW_KEY: 'validindexnowkey123' });
    expect(
      await submitIndexNowUrls({ env: localHostEnv, urls: ['http://localhost:3000/'] }),
    ).toEqual({ submitted: false, reason: 'localhost_skipped' });
  });

  it('submits valid canonical URLs to IndexNow when configured for production host', async () => {
    const prodEnv = loadEnv({
      PUBLIC_SITE_URL: 'https://chandraprakash.me',
      INDEXNOW_KEY: 'validindexnowkey123',
    });

    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response('', { status: 202 }));

    const result = await submitIndexNowUrls({
      env: prodEnv,
      urls: [
        'https://chandraprakash.me/',
        'https://chandraprakash.me/projects/demo-app',
        'https://other-domain.example/ignored',
      ],
    });

    expect(result).toEqual({ submitted: true, status: 202 });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const callBody = JSON.parse(String(fetchSpy.mock.calls[0]?.[1]?.body));
    expect(callBody).toMatchObject({
      host: 'chandraprakash.me',
      key: 'validindexnowkey123',
      keyLocation: 'https://chandraprakash.me/indexnow-key.txt',
      urlList: ['https://chandraprakash.me/', 'https://chandraprakash.me/projects/demo-app'],
    });
    fetchSpy.mockRestore();
  });

  it('parses Sentry DSN into store endpoint without leaking on malformed input', () => {
    expect(parseSentryDsn('')).toBeNull();
    expect(parseSentryDsn('not-a-url')).toBeNull();
    expect(parseSentryDsn('https://abc123@o456.ingest.sentry.io/789')).toEqual({
      endpoint: 'https://o456.ingest.sentry.io/api/789/store/',
      publicKey: 'abc123',
    });
  });
});
