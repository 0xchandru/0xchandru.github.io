export function parseSentryDsn(dsn: string): {
  endpoint: string;
  publicKey: string;
} | null {
  const trimmed = dsn.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    const projectId = parsed.pathname.replace(/^\/+/, '').split('/')[0];
    if (!parsed.username || !parsed.host || !projectId) {
      return null;
    }
    return {
      endpoint: `${parsed.protocol}//${parsed.host}/api/${projectId}/store/`,
      publicKey: parsed.username,
    };
  } catch {
    return null;
  }
}

export async function reportUnhandledError(
  dsn: string,
  err: unknown,
  context: { requestId?: string | undefined; path?: string | undefined },
): Promise<void> {
  const target = parseSentryDsn(dsn);
  if (!target) return;

  const message = err instanceof Error ? err.message : String(err);
  const name = err instanceof Error ? err.name : 'UnhandledError';

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3000);
  try {
    await fetch(target.endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Sentry-Auth': `Sentry sentry_version=7, sentry_key=${target.publicKey}`,
      },
      body: JSON.stringify({
        platform: 'node',
        level: 'error',
        logger: 'portfolio.api',
        exception: {
          values: [{ type: name, value: message.slice(0, 500) }],
        },
        tags: {
          request_id: context.requestId || 'unknown',
          route: context.path || 'unknown',
        },
      }),
      signal: controller.signal,
    });
  } catch {
    // Non-blocking best-effort external reporting
  } finally {
    clearTimeout(timer);
  }
}
