import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { loadEnv, type ApiEnv } from '../config/env.js';
import type { EmailProvider, SendEmailInput } from '../integrations/emailProvider.js';
import type { IdentityProvider, VerifiedIdentity } from '../integrations/identityProvider.js';
import { createLogger } from '../observability/logger.js';
import { PostgresStore } from '../repositories/postgresStore.js';

const ROOT = path.resolve(process.cwd(), '..', '..');
const TEST_DB = `portfolio_phase8_test_${process.pid}`;
const PG_USER = process.env.PGUSER || 'postgres';
const PG_HOST = process.env.PGHOST || '127.0.0.1';
const PG_PORT = process.env.PGPORT || '5432';
const ADMIN_UUID = '11111111-1111-4111-8111-111111111111';
const ADMIN_EMAIL = 'chandraprakash.codes@gmail.com';
const ADMIN_PW = 'Phase8StrongPassword123!';

function runPsql(args: string[]) {
  const res = spawnSync(
    'psql',
    ['-U', PG_USER, '-h', PG_HOST, '-p', PG_PORT, '-v', 'ON_ERROR_STOP=1', ...args],
    { encoding: 'utf8' },
  );
  if (res.status !== 0) {
    throw new Error(`psql failed: ${res.stderr || res.stdout}`);
  }
}

function listSql(dir: string) {
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.sql'))
    .sort()
    .map((f) => path.join(dir, f));
}

function extractOtpCode(text: string): string {
  const m = text.match(/\b(\d{8})\b/);
  if (!m) throw new Error('Missing OTP code');
  return m[1]!;
}

describe('Phase 8 Analytics, System Operations, Audit Filters & Cross-Site Staging', () => {
  let store: PostgresStore;
  let env: ApiEnv;
  let app: ReturnType<typeof createApp>;
  const sentEmails: SendEmailInput[] = [];

  const fakeEmail: EmailProvider = {
    isConfigured: () => true,
    async sendEmail(input) {
      sentEmails.push(input);
      return {
        status: 'sent',
        providerMessageId: `re_p8_${sentEmails.length}`,
        errorSummary: null,
      };
    },
    verifyWebhookSignature: () => ({}),
  };

  beforeAll(async () => {
    runPsql(['-d', 'postgres', '-c', `DROP DATABASE IF EXISTS "${TEST_DB}";`]);
    runPsql(['-d', 'postgres', '-c', `CREATE DATABASE "${TEST_DB}";`]);

    for (const file of listSql(path.join(ROOT, 'supabase', 'migrations'))) {
      runPsql(['-d', TEST_DB, '-f', file]);
    }
    for (const file of listSql(path.join(ROOT, 'supabase', 'seeds'))) {
      runPsql(['-d', TEST_DB, '-f', file]);
    }

    const dbUrl = `postgresql://${PG_USER}@${PG_HOST}:${PG_PORT}/${TEST_DB}`;
    env = loadEnv({
      NODE_ENV: 'test',
      DATABASE_URL: dbUrl,
      PUBLIC_SITE_URL: 'http://localhost:3000',
      ADMIN_SITE_URL: 'http://localhost:5173',
      CORS_ALLOWED_ORIGINS: 'http://localhost:3000,http://localhost:5173',
      APP_SESSION_HMAC_KEY: 'test-session-hmac-key-min-32-chars!!',
      OTP_HMAC_KEY: 'test-otp-hmac-key-min-32-chars-long!',
      OAUTH_TOKEN_ENCRYPTION_KEY: 'test-oauth-key-32-chars-min-length!!',
      SUPABASE_AUTH_ADMIN_USER_ID: ADMIN_UUID,
      SUPABASE_AUTH_ADMIN_EMAIL: ADMIN_EMAIL,
    });

    store = new PostgresStore(dbUrl);
    await store.pool.query(
      `INSERT INTO public.admin_allowlist (auth_user_id, verified_email, display_name, is_active)
       VALUES ($1, $2, 'Chandraprakash C', true)
       ON CONFLICT DO NOTHING`,
      [ADMIN_UUID, ADMIN_EMAIL],
    );

    const fakeIdentity: IdentityProvider = {
      isConfigured: () => true,
      async verifyPassword(email, password): Promise<VerifiedIdentity | null> {
        if (email === ADMIN_EMAIL && password === ADMIN_PW) {
          return { authUserId: ADMIN_UUID, email: ADMIN_EMAIL, emailVerified: true };
        }
        return null;
      },
      async updatePassword() {
        return true;
      },
    };

    app = createApp({ env, store, identityProvider: fakeIdentity, emailProvider: fakeEmail });
  }, 30000);

  afterAll(async () => {
    if (store) await store.close();
    try {
      runPsql([
        '-d',
        'postgres',
        '-c',
        `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${TEST_DB}' AND pid <> pg_backend_pid();`,
      ]);
      runPsql(['-d', 'postgres', '-c', `DROP DATABASE IF EXISTS "${TEST_DB}";`]);
    } catch {
      // ignore cleanup failures
    }
  });

  async function authenticateAdmin() {
    await store.pool.query('DELETE FROM public.admin_login_challenges');
    const loginRes = await request(app)
      .post('/v1/auth/login')
      .send({ email: ADMIN_EMAIL, password: ADMIN_PW });
    const verifyRes = await request(app)
      .post('/v1/auth/verify-otp')
      .send({
        challengeId: loginRes.body.data.challengeId,
        code: extractOtpCode(sentEmails.at(-1)!.text),
      });
    return {
      cookies: verifyRes.headers['set-cookie'] as unknown as string[],
      csrf: verifyRes.body.data.csrfToken as string,
    };
  }

  it('serves root health probe cleanly and denies anonymous ops endpoints', async () => {
    const rootRes = await request(app).get('/');
    expect(rootRes.status).toBe(200);
    expect(rootRes.body.data.status).toBe('ok');

    for (const p of ['/v1/admin/analytics', '/v1/admin/operations/status']) {
      const r = await request(app).get(p);
      expect(r.status).toBe(401);
    }
  });

  it('records privacy-safe telemetry, ignores opted_out events, runs health checks & maintenance, and exports CMS content', async () => {
    const { cookies, csrf } = await authenticateAdmin();

    // Verify clean empty state initially
    const emptyAnalytics = await request(app)
      .get('/v1/admin/analytics?days=7')
      .set('Cookie', cookies);
    expect(emptyAnalytics.status).toBe(200);
    expect(emptyAnalytics.body.data.totals.totalEvents).toBe(0);

    // Invalid window rejected
    const badWin = await request(app).get('/v1/admin/analytics?days=15').set('Cookie', cookies);
    expect(badWin.status).toBe(400);

    // Opted-out event ignored
    const optedOutRes = await request(app).post('/v1/public/analytics/events').send({
      eventType: 'page_view',
      path: '/',
      deviceCategory: 'desktop',
      consentState: 'opted_out',
    });
    expect(optedOutRes.status).toBe(202);

    // Valid events normalize referrer host & aggregate accurately
    const pvRes = await request(app).post('/v1/public/analytics/events').send({
      eventType: 'page_view',
      path: '/',
      referrerHost: 'https://github.com/0xchandru/0xchandru.github.io?ref=bio',
      deviceCategory: 'desktop',
      consentState: 'essential_only',
    });
    expect(pvRes.status).toBe(202);

    await request(app).post('/v1/public/analytics/events').send({
      eventType: 'project_open',
      path: '/projects/secops-console',
      projectSlug: 'secops-console',
      deviceCategory: 'mobile',
      consentState: 'granted',
    });

    const statsRes = await request(app).get('/v1/admin/analytics?days=7').set('Cookie', cookies);
    expect(statsRes.status).toBe(200);
    expect(statsRes.body.data.totals.totalEvents).toBe(2);
    expect(statsRes.body.data.totals.pageViews).toBe(1);
    expect(statsRes.body.data.totals.projectViews).toBe(1);
    expect(statsRes.body.data.topReferrers[0].referrerHost).toBe('github.com');
    expect(statsRes.body.data.topProjects[0].projectSlug).toBe('secops-console');

    // Run integration health probe (Supabase & Turnstile) and verify audit trail filter
    const testConnRes = await request(app)
      .post('/v1/admin/operations/test-connection')
      .set('Cookie', cookies)
      .set('Origin', 'http://localhost:5173')
      .set('X-CSRF-Token', csrf)
      .send({ provider: 'supabase' });
    expect(testConnRes.status).toBe(200);
    expect(testConnRes.body.data.integration.status).toBe('connected');

    const maintRes = await request(app)
      .post('/v1/admin/operations/maintenance')
      .set('Cookie', cookies)
      .set('Origin', 'http://localhost:5173')
      .set('X-CSRF-Token', csrf)
      .send({ analyticsRetentionDays: 180 });
    expect(maintRes.status).toBe(200);
    expect(maintRes.body.data.maintenance.rolledUpEvents).toBeGreaterThanOrEqual(2);

    const exportRes = await request(app)
      .post('/v1/admin/operations/export-content')
      .set('Cookie', cookies)
      .set('Origin', 'http://localhost:5173')
      .set('X-CSRF-Token', csrf)
      .send({});
    expect(exportRes.status).toBe(200);
    expect(exportRes.body.data.format).toBe('portfolio-cms-export-v1');

    const filteredAudit = await request(app)
      .get('/v1/admin/audit-logs?action=admin.operations.content_exported&result=success')
      .set('Cookie', cookies);
    expect(filteredAudit.status).toBe(200);
    expect(filteredAudit.body.data.items.length).toBeGreaterThanOrEqual(1);
    expect(createLogger('silent')).toBeDefined();
  });
});
