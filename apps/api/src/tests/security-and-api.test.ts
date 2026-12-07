import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import request from 'supertest';
import { Webhook } from 'svix';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { loadEnv, type ApiEnv } from '../config/env.js';
import { GoogleGmailProvider } from '../integrations/gmailProvider.js';
import { computeHotpCode } from '../security/totp.js';
import type {
  EmailProvider,
  SendEmailInput,
  SendEmailResult,
} from '../integrations/emailProvider.js';
import type { IdentityProvider, VerifiedIdentity } from '../integrations/identityProvider.js';
import { OutboxWorker } from '../jobs/outboxWorker.js';
import { createLogger } from '../observability/logger.js';
import { PostgresStore } from '../repositories/postgresStore.js';

const ROOT = path.resolve(process.cwd(), '..', '..');
const TEST_DB = `portfolio_api_test_${process.pid}`;
const PG_USER = process.env.PGUSER || 'postgres';
const PG_HOST = process.env.PGHOST || '127.0.0.1';
const PG_PORT = process.env.PGPORT || '5432';
const ADMIN_UUID = '11111111-1111-4111-8111-111111111111';
const ADMIN_EMAIL = 'chandraprakash.codes@gmail.com';
const TEST_WEBHOOK_SECRET = [
  'whsec',
  Buffer.from('test_secret_key_for_svix_tests').toString('base64'),
].join('_');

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
  const match = text.match(/\b(\d{8})\b/);
  if (!match) {
    throw new Error(`No 8-digit OTP found in email text: ${text}`);
  }
  return match[1]!;
}

describe('API Phase 3 Security, Auth/OTP, CMS, Outbox & Webhook Integration', () => {
  let store: PostgresStore;
  let env: ApiEnv;
  const sentEmails: SendEmailInput[] = [];
  let currentAdminEmail = ADMIN_EMAIL;
  let currentAdminPassword = 'CorrectHorseBatteryStaple123!';

  const fakeIdentity: IdentityProvider = {
    isConfigured: () => true,
    async verifyPassword(email: string, password: string): Promise<VerifiedIdentity | null> {
      if (email === 'other-admin@example.com' && password === 'OtherPass123!') {
        return {
          authUserId: '22222222-2222-4222-8222-222222222222',
          email,
          emailVerified: true,
        };
      }
      if (email === currentAdminEmail && password === currentAdminPassword) {
        return {
          authUserId: ADMIN_UUID,
          email: currentAdminEmail,
          emailVerified: true,
        };
      }
      return null;
    },
    async updatePassword(authUserId: string, newPassword: string): Promise<boolean> {
      if (authUserId !== ADMIN_UUID) return false;
      currentAdminPassword = newPassword;
      return true;
    },
    async updateEmail(authUserId: string, newEmail: string): Promise<boolean> {
      if (authUserId !== ADMIN_UUID) return false;
      currentAdminEmail = newEmail;
      return true;
    },
  };

  const fakeEmail: EmailProvider = {
    isConfigured: () => true,
    async sendEmail(input: SendEmailInput): Promise<SendEmailResult> {
      sentEmails.push(input);
      return { status: 'sent', providerMessageId: `msg_${sentEmails.length}`, errorSummary: null };
    },
    verifyWebhookSignature(rawBody: Buffer, headers: Record<string, string>) {
      const rawString = rawBody.toString('utf8');
      const wh = new Webhook(TEST_WEBHOOK_SECRET);
      wh.verify(rawString, {
        'svix-id': headers['svix-id'] ?? '',
        'svix-timestamp': headers['svix-timestamp'] ?? '',
        'svix-signature': headers['svix-signature'] ?? '',
      });
      return JSON.parse(rawString) as Record<string, unknown>;
    },
  };

  let app: ReturnType<typeof createApp>;

  beforeAll(async () => {
    runPsql(['-d', 'postgres', '-c', `DROP DATABASE IF EXISTS ${TEST_DB} WITH (FORCE);`]);
    runPsql(['-d', 'postgres', '-c', `CREATE DATABASE ${TEST_DB};`]);

    for (const file of listSql(path.join(ROOT, 'supabase', 'migrations'))) {
      runPsql(['-d', TEST_DB, '-f', file]);
    }
    for (const file of listSql(path.join(ROOT, 'supabase', 'seeds'))) {
      runPsql(['-d', TEST_DB, '-f', file]);
    }

    const dbUrl = `postgresql://${PG_USER}@${PG_HOST}:${PG_PORT}/${TEST_DB}`;
    store = new PostgresStore(dbUrl);
    await store.pool.query(
      `INSERT INTO public.admin_allowlist (auth_user_id, verified_email, display_name, is_active)
       VALUES ($1, $2, 'Chandraprakash C', true)`,
      [ADMIN_UUID, ADMIN_EMAIL],
    );

    env = loadEnv({
      NODE_ENV: 'test',
      DATABASE_URL: dbUrl,
      ADMIN_SITE_URL: 'http://localhost:5173',
      CORS_ALLOWED_ORIGINS: 'http://localhost:3000,http://localhost:5173',
      SUPABASE_AUTH_ADMIN_USER_ID: ADMIN_UUID,
      SUPABASE_AUTH_ADMIN_EMAIL: ADMIN_EMAIL,
      APP_SESSION_HMAC_KEY: 'test-session-hmac-key-at-least-32-characters-long',
      OTP_HMAC_KEY: 'test-otp-hmac-key-at-least-32-characters-long',
      OTP_RESEND_BUDGET_15M: '10',
      RESEND_WEBHOOK_SECRET: TEST_WEBHOOK_SECRET,
    });

    app = createApp({
      env,
      store,
      identityProvider: fakeIdentity,
      emailProvider: fakeEmail,
    });
  }, 60_000);

  afterAll(async () => {
    await store?.close();
    try {
      runPsql(['-d', 'postgres', '-c', `DROP DATABASE IF EXISTS ${TEST_DB} WITH (FORCE);`]);
    } catch {
      // Ignore teardown cleanup errors if Postgres setup failed
    }
  });

  it('denies anonymous and password-only bearer access to admin routes', async () => {
    const anonRes = await request(app).get('/v1/admin/overview');
    expect(anonRes.status).toBe(401);
    expect(anonRes.body.code).toBe('AUTH_REQUIRED');

    const bearerOnlyRes = await request(app)
      .get('/v1/admin/overview')
      .set('Authorization', 'Bearer fake-supabase-password-only-jwt');
    expect(bearerOnlyRes.status).toBe(401);
    expect(bearerOnlyRes.body.code).toBe('AUTH_REQUIRED');
  });

  it('denies wrong-admin identity and wrong password without setting cookies', async () => {
    const wrongAdminRes = await request(app).post('/v1/auth/login').send({
      email: 'other-admin@example.com',
      password: 'OtherPass123!',
    });
    expect(wrongAdminRes.status).toBe(401);
    expect(wrongAdminRes.headers['set-cookie']).toBeUndefined();

    const wrongPassRes = await request(app).post('/v1/auth/login').send({
      email: ADMIN_EMAIL,
      password: 'WrongPassword123!',
    });
    expect(wrongPassRes.status).toBe(401);
    expect(wrongPassRes.headers['set-cookie']).toBeUndefined();
  });

  it('enforces password + OTP gate, rejects invalid/reused/expired OTP, enforces CSRF/Origin, and revokes sessions', async () => {
    // Step 1: password verified -> challenge issued, NO session cookie yet
    const loginRes = await request(app).post('/v1/auth/login').send({
      email: ADMIN_EMAIL,
      password: currentAdminPassword,
    });
    expect(loginRes.status).toBe(200);
    expect(loginRes.headers['set-cookie']).toBeUndefined();
    const challengeId = loginRes.body.data.challengeId as string;
    const otpCode = extractOtpCode(sentEmails.at(-1)!.text);

    // Invalid OTP denied
    const badOtpRes = await request(app).post('/v1/auth/verify-otp').send({
      challengeId,
      code: '00000000',
    });
    expect(badOtpRes.status).toBe(401);
    expect(badOtpRes.headers['set-cookie']).toBeUndefined();

    // Correct OTP succeeds and issues opaque session cookie + CSRF token
    const verifyRes = await request(app).post('/v1/auth/verify-otp').send({
      challengeId,
      code: otpCode,
    });
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.data.authenticated).toBe(true);
    const csrfToken = verifyRes.body.data.csrfToken as string;
    const cookies = verifyRes.headers['set-cookie'] as unknown as string[];
    expect(cookies?.length).toBeGreaterThan(0);

    // Replay of consumed OTP must fail
    const replayOtpRes = await request(app).post('/v1/auth/verify-otp').send({
      challengeId,
      code: otpCode,
    });
    expect(replayOtpRes.status).toBe(401);

    // Authenticated GET works
    const overviewRes = await request(app).get('/v1/admin/overview').set('Cookie', cookies);
    expect(overviewRes.status).toBe(200);
    expect(overviewRes.body.data.availability.enabled).toBe(false);

    // Mutation without Origin/CSRF must be denied
    const missingOriginRes = await request(app)
      .patch('/v1/admin/settings')
      .set('Cookie', cookies)
      .send({ availability: { enabled: true, label: 'Open to Full-Stack Opportunities' } });
    expect(missingOriginRes.status).toBe(403);
    expect(missingOriginRes.body.code).toBe('ORIGIN_FORBIDDEN');

    const badCsrfRes = await request(app)
      .patch('/v1/admin/settings')
      .set('Cookie', cookies)
      .set('Origin', 'http://localhost:5173')
      .set('X-CSRF-Token', 'deadbeef')
      .send({ availability: { enabled: true, label: 'Open to Full-Stack Opportunities' } });
    expect(badCsrfRes.status).toBe(403);
    expect(badCsrfRes.body.code).toBe('CSRF_INVALID');

    // Mutation with valid Origin + CSRF succeeds
    const updateAvailRes = await request(app)
      .patch('/v1/admin/settings')
      .set('Cookie', cookies)
      .set('Origin', 'http://localhost:5173')
      .set('X-CSRF-Token', csrfToken)
      .send({ availability: { enabled: true, label: 'Open to Full-Stack Opportunities' } });
    expect(updateAvailRes.status).toBe(200);
    expect(updateAvailRes.body.data.availability.enabled).toBe(true);

    // Logout revokes session immediately
    const logoutRes = await request(app)
      .post('/v1/auth/logout')
      .set('Cookie', cookies)
      .set('Origin', 'http://localhost:5173')
      .set('X-CSRF-Token', csrfToken);
    expect(logoutRes.status).toBe(200);

    const afterRevokeRes = await request(app).get('/v1/admin/overview').set('Cookie', cookies);
    expect(afterRevokeRes.status).toBe(401);
    expect(afterRevokeRes.body.code).toBe('SESSION_REVOKED');

    // Reset availability back to false for isolation
    await store.updateAdminSiteSettings({
      availability: { enabled: false, label: 'Open to Full-Stack Opportunities' },
    });
  });

  it('rejects expired OTP challenge, enforces max attempts and resend cooldown', async () => {
    const loginRes = await request(app).post('/v1/auth/login').send({
      email: ADMIN_EMAIL,
      password: currentAdminPassword,
    });
    const challengeId = loginRes.body.data.challengeId as string;
    const otpCode = extractOtpCode(sentEmails.at(-1)!.text);

    // Resend within cooldown window must be rate-limited
    const rapidResend = await request(app).post('/v1/auth/resend-otp').send({ challengeId });
    expect(rapidResend.status).toBe(429);

    // Exhaust 5 max attempts with wrong code; 6th attempt with real code must fail
    for (let i = 0; i < 5; i++) {
      const bad = await request(app).post('/v1/auth/verify-otp').send({
        challengeId,
        code: '99999999',
      });
      expect(bad.status).toBe(401);
    }
    const lockedRes = await request(app).post('/v1/auth/verify-otp').send({
      challengeId,
      code: otpCode,
    });
    expect(lockedRes.status).toBe(401);

    // Expired challenge test
    const login2 = await request(app).post('/v1/auth/login').send({
      email: ADMIN_EMAIL,
      password: currentAdminPassword,
    });
    const ch2 = login2.body.data.challengeId as string;
    const code2 = extractOtpCode(sentEmails.at(-1)!.text);
    await store.pool.query(
      `UPDATE public.admin_login_challenges SET expires_at = now() - INTERVAL '1 minute' WHERE id = $1`,
      [ch2],
    );

    const verifyRes = await request(app).post('/v1/auth/verify-otp').send({
      challengeId: ch2,
      code: code2,
    });
    expect(verifyRes.status).toBe(401);
  });

  it('supports password change with fresh OTP, revokes other sessions, and publishes projects atomically', async () => {
    // Sign in session A
    const l1 = await request(app).post('/v1/auth/login').send({
      email: ADMIN_EMAIL,
      password: currentAdminPassword,
    });
    const v1 = await request(app)
      .post('/v1/auth/verify-otp')
      .send({
        challengeId: l1.body.data.challengeId,
        code: extractOtpCode(sentEmails.at(-1)!.text),
      });
    const cookiesA = v1.headers['set-cookie'] as unknown as string[];

    // Sign in session B
    const l2 = await request(app).post('/v1/auth/login').send({
      email: ADMIN_EMAIL,
      password: currentAdminPassword,
    });
    const v2 = await request(app)
      .post('/v1/auth/verify-otp')
      .send({
        challengeId: l2.body.data.challengeId,
        code: extractOtpCode(sentEmails.at(-1)!.text),
      });
    const cookiesB = v2.headers['set-cookie'] as unknown as string[];
    const csrfB = v2.body.data.csrfToken as string;

    // Request password-change OTP on session B
    const pwChallengeRes = await request(app)
      .post('/v1/auth/password-challenge')
      .set('Cookie', cookiesB)
      .set('Origin', 'http://localhost:5173')
      .set('X-CSRF-Token', csrfB);
    expect(pwChallengeRes.status).toBe(200);
    const pwOtp = extractOtpCode(sentEmails.at(-1)!.text);

    // Wrong current password rejected
    const badPwRes = await request(app)
      .post('/v1/auth/change-password')
      .set('Cookie', cookiesB)
      .set('Origin', 'http://localhost:5173')
      .set('X-CSRF-Token', csrfB)
      .send({
        currentPassword: 'WrongCurrentPassword1!',
        newPassword: 'NewStrongPassword123!',
        challengeId: pwChallengeRes.body.data.challengeId,
        code: pwOtp,
      });
    expect(badPwRes.status).toBe(401);

    // Correct current password + fresh OTP succeeds and revokes session A
    const okPwRes = await request(app)
      .post('/v1/auth/change-password')
      .set('Cookie', cookiesB)
      .set('Origin', 'http://localhost:5173')
      .set('X-CSRF-Token', csrfB)
      .send({
        currentPassword: currentAdminPassword,
        newPassword: 'NewStrongPassword123!',
        challengeId: pwChallengeRes.body.data.challengeId,
        code: pwOtp,
      });
    expect(okPwRes.status).toBe(200);

    const sessionACheck = await request(app).get('/v1/admin/overview').set('Cookie', cookiesA);
    expect(sessionACheck.status).toBe(401);

    // Projects start empty until admin creates real records; create + publish via admin endpoint
    const createProjRes = await request(app)
      .post('/v1/admin/projects')
      .set('Cookie', cookiesB)
      .set('Origin', 'http://localhost:5173')
      .set('X-CSRF-Token', csrfB)
      .send({
        slug: 'secops-console',
        title: 'SecOps Console',
        category: 'Full-Stack Web Application',
        status: 'completed',
        editorialState: 'draft',
        summary: 'Admin-created integration test project.',
      });
    expect(createProjRes.status).toBe(201);
    const secopsIdCreated = createProjRes.body.data.project.id as string;

    const draftProjRes = await request(app)
      .post('/v1/admin/projects')
      .set('Cookie', cookiesB)
      .set('Origin', 'http://localhost:5173')
      .set('X-CSRF-Token', csrfB)
      .send({
        slug: 'threatlens',
        title: 'ThreatLens',
        category: 'Full-Stack Web Application',
        status: 'completed',
        editorialState: 'draft',
        summary: 'Draft project for privacy verification.',
      });
    expect(draftProjRes.status).toBe(201);

    const adminProjs = await request(app).get('/v1/admin/projects').set('Cookie', cookiesB);
    expect(adminProjs.status).toBe(200);
    const secops = (adminProjs.body.data.items as Array<{ id: string; slug: string }>).find(
      (p) => p.id === secopsIdCreated,
    );
    expect(secops).toBeDefined();

    const pubRes = await request(app)
      .post(`/v1/admin/projects/${secops!.id}/publish`)
      .set('Cookie', cookiesB)
      .set('Origin', 'http://localhost:5173')
      .set('X-CSRF-Token', csrfB);
    expect(pubRes.status).toBe(200);

    const publicProjsAfter = await request(app).get('/v1/public/projects');
    expect(publicProjsAfter.status).toBe(200);
    expect(publicProjsAfter.body.data.items.map((p: { slug: string }) => p.slug)).toEqual([
      'secops-console',
    ]);

    // Draft projects ('threatlens', 'soc-home-lab') remain excluded from public reads
    const draftDetail = await request(app).get('/v1/public/projects/threatlens');
    expect(draftDetail.status).toBe(404);
  });

  it('keeps drafts private, persists contact even if email fails, and deduplicates webhooks', async () => {
    const pubProjects = await request(app).get('/v1/public/projects');
    expect(pubProjects.status).toBe(200);
    expect(pubProjects.body.data.items.map((p: { slug: string }) => p.slug)).toEqual([
      'secops-console',
    ]);

    const pubExp = await request(app).get('/v1/public/experience');
    expect(pubExp.status).toBe(200);
    expect(pubExp.body.data.items).toEqual([]);

    const pubCerts = await request(app).get('/v1/public/certifications');
    expect(pubCerts.status).toBe(200);
    expect(pubCerts.body.data.items.length).toBe(0);

    // Contact submission persists enquiry + outbox event atomically
    const contactRes = await request(app).post('/v1/public/contact').send({
      name: 'Recruiter One',
      email: 'recruiter@example.com',
      purpose: 'Full-time / Internship Opportunity',
      message: 'We would like to discuss a Full-Stack Developer role.',
    });
    expect(contactRes.status).toBe(201);
    expect(contactRes.body.data.accepted).toBe(true);
    expect(contactRes.body.data.enquiryId).toBeTruthy();

    // Worker processes outbox event idempotently
    const worker = new OutboxWorker({
      env,
      store,
      emailProvider: fakeEmail,
      logger: createLogger('silent'),
    });
    const processed = await worker.runBatch(10);
    expect(processed).toBeGreaterThanOrEqual(1);

    // Forged Resend webhook rejected
    const forgedWebhook = await request(app)
      .post('/v1/webhooks/resend')
      .set('Content-Type', 'application/json')
      .set('svix-id', 'msg_forged')
      .set('svix-timestamp', String(Math.floor(Date.now() / 1000)))
      .set('svix-signature', 'v1,invalid')
      .send(JSON.stringify({ type: 'email.delivered' }));
    expect(forgedWebhook.status).toBe(403);

    // Valid Svix-signed webhook accepted & deduplicated on replay
    const payload = JSON.stringify({ type: 'email.delivered', data: { email_id: 're_123' } });
    const wh = new Webhook(TEST_WEBHOOK_SECRET);
    const msgId = 'msg_valid_1';
    const ts = new Date();
    const sig = wh.sign(msgId, ts, payload);

    const validWh1 = await request(app)
      .post('/v1/webhooks/resend')
      .set('Content-Type', 'application/json')
      .set('svix-id', msgId)
      .set('svix-timestamp', String(Math.floor(ts.getTime() / 1000)))
      .set('svix-signature', sig)
      .send(payload);
    expect(validWh1.status).toBe(200);
    expect(validWh1.body.data.duplicate).toBe(false);

    const validWh2 = await request(app)
      .post('/v1/webhooks/resend')
      .set('Content-Type', 'application/json')
      .set('svix-id', msgId)
      .set('svix-timestamp', String(Math.floor(ts.getTime() / 1000)))
      .set('svix-signature', sig)
      .send(payload);
    expect(validWh2.status).toBe(200);
    expect(validWh2.body.data.duplicate).toBe(true);
  });

  it('denies anonymous Phase 5 CMS routes and enforces CRUD, concurrency locks, and validation', async () => {
    // Anonymous requests must fail closed
    for (const path of [
      '/v1/admin/experiences',
      '/v1/admin/certifications',
      '/v1/admin/social-links',
      '/v1/admin/settings',
    ]) {
      const res = await request(app).get(path);
      expect(res.status).toBe(401);
    }

    // Simulate new challenge window before CMS suite
    await store.pool.query('DELETE FROM public.admin_login_challenges');

    // Authenticate session
    const l = await request(app).post('/v1/auth/login').send({
      email: ADMIN_EMAIL,
      password: currentAdminPassword,
    });
    expect(l.status).toBe(200);
    const v = await request(app)
      .post('/v1/auth/verify-otp')
      .send({
        challengeId: l.body.data.challengeId,
        code: extractOtpCode(sentEmails.at(-1)!.text),
      });
    const cookies = v.headers['set-cookie'] as unknown as string[];
    const csrf = v.body.data.csrfToken as string;

    // Invalid experience dates rejected by Zod
    const badExp = await request(app)
      .post('/v1/admin/experiences')
      .set('Cookie', cookies)
      .set('Origin', 'http://localhost:5173')
      .set('X-CSRF-Token', csrf)
      .send({
        role: 'Engineer',
        employer: 'Acme',
        startDate: '2026-06-01',
        endDate: '2025-01-01',
        isCurrent: false,
      });
    expect(badExp.status).toBe(400);

    // Valid experience create -> optimistic lock update -> public visibility check -> cleanup
    const expCreate = await request(app)
      .post('/v1/admin/experiences')
      .set('Cookie', cookies)
      .set('Origin', 'http://localhost:5173')
      .set('X-CSRF-Token', csrf)
      .send({
        role: 'Temporary Verification Role',
        employer: 'Test Org',
        startDate: '2025-01-01',
        endDate: '2025-06-01',
        isCurrent: false,
        editorialState: 'published',
        visible: true,
      });
    expect(expCreate.status).toBe(201);
    const expId = expCreate.body.data.experience.id as string;

    const expConflict = await request(app)
      .patch(`/v1/admin/experiences/${expId}`)
      .set('Cookie', cookies)
      .set('Origin', 'http://localhost:5173')
      .set('X-CSRF-Token', csrf)
      .send({ role: 'Stale', version: 99 });
    expect(expConflict.status).toBe(409);

    const expUpdate = await request(app)
      .patch(`/v1/admin/experiences/${expId}`)
      .set('Cookie', cookies)
      .set('Origin', 'http://localhost:5173')
      .set('X-CSRF-Token', csrf)
      .send({ role: 'Updated Verification Role', version: 1 });
    expect(expUpdate.status).toBe(200);
    expect(expUpdate.body.data.experience.version).toBe(2);

    const expDel = await request(app)
      .delete(`/v1/admin/experiences/${expId}`)
      .set('Cookie', cookies)
      .set('Origin', 'http://localhost:5173')
      .set('X-CSRF-Token', csrf);
    expect(expDel.status).toBe(200);

    // Project detail + revisions + duplicate draft
    const listProj = await request(app).get('/v1/admin/projects').set('Cookie', cookies);
    const secopsId = (listProj.body.data.items as Array<{ id: string; slug: string }>).find(
      (p) => p.slug === 'secops-console',
    )!.id;

    const projDetail = await request(app)
      .get(`/v1/admin/projects/${secopsId}`)
      .set('Cookie', cookies);
    expect(projDetail.status).toBe(200);

    const revs = await request(app)
      .get(`/v1/admin/projects/${secopsId}/revisions`)
      .set('Cookie', cookies);
    expect(revs.status).toBe(200);
    expect(revs.body.data.items.length).toBeGreaterThanOrEqual(1);

    const dup = await request(app)
      .post(`/v1/admin/projects/${secopsId}/duplicate`)
      .set('Cookie', cookies)
      .set('Origin', 'http://localhost:5173')
      .set('X-CSRF-Token', csrf);
    expect(dup.status).toBe(201);
    expect(dup.body.data.project.editorialState).toBe('draft');

    const delDup = await request(app)
      .delete(`/v1/admin/projects/${dup.body.data.project.id}`)
      .set('Cookie', cookies)
      .set('Origin', 'http://localhost:5173')
      .set('X-CSRF-Token', csrf);
    expect(delDup.status).toBe(200);

    // Site settings availability toggle + reset OFF
    const availOn = await request(app)
      .patch('/v1/admin/settings')
      .set('Cookie', cookies)
      .set('Origin', 'http://localhost:5173')
      .set('X-CSRF-Token', csrf)
      .send({ availability: { enabled: true, label: 'Open to Full-Stack Opportunities' } });
    expect(availOn.status).toBe(200);

    const availOff = await request(app)
      .patch('/v1/admin/settings')
      .set('Cookie', cookies)
      .set('Origin', 'http://localhost:5173')
      .set('X-CSRF-Token', csrf)
      .send({ availability: { enabled: false, label: 'Open to Full-Stack Opportunities' } });
    expect(availOff.status).toBe(200);
  });

  it('supports optional TOTP enrollment/login enforcement, project draft preview & slug redirects, admin preferences, R2 reconcile, Gmail callback fallback, and 2-step email change', async () => {
    await store.pool.query('DELETE FROM public.rate_limit_buckets');
    const signIn = await request(app).post('/v1/auth/login').send({
      email: currentAdminEmail,
      password: currentAdminPassword,
    });
    expect(signIn.status).toBe(200);
    const verified = await request(app)
      .post('/v1/auth/verify-otp')
      .send({
        challengeId: signIn.body.data.challengeId,
        code: extractOtpCode(sentEmails.at(-1)!.text),
      });
    expect(verified.status).toBe(200);
    let cookies = verified.headers['set-cookie'] as unknown as string[];
    let csrf = verified.body.data.csrfToken as string;

    // 1. Optional Authenticator App TOTP enroll -> login enforcement -> disable
    const statusBefore = await request(app).get('/v1/auth/totp/status').set('Cookie', cookies);
    expect(statusBefore.status).toBe(200);
    expect(statusBefore.body.data.enabled).toBe(false);

    const enrollRes = await request(app)
      .post('/v1/auth/totp/enroll')
      .set('Cookie', cookies)
      .set('Origin', 'http://localhost:5173')
      .set('X-CSRF-Token', csrf)
      .send({});
    expect(enrollRes.status).toBe(200);
    const secretBase32 = enrollRes.body.data.secretBase32 as string;
    const currentStep = Math.floor(Date.now() / 30_000);
    const totpCode = computeHotpCode(secretBase32, currentStep);

    const confirmTotp = await request(app)
      .post('/v1/auth/totp/confirm')
      .set('Cookie', cookies)
      .set('Origin', 'http://localhost:5173')
      .set('X-CSRF-Token', csrf)
      .send({ code: totpCode });
    expect(confirmTotp.status).toBe(200);
    expect(confirmTotp.body.data.enabled).toBe(true);

    // Next login must require Email OTP + TOTP
    const loginTotp = await request(app).post('/v1/auth/login').send({
      email: currentAdminEmail,
      password: currentAdminPassword,
    });
    expect(loginTotp.status).toBe(200);
    expect(loginTotp.body.data.totpRequired).toBe(true);
    const otpWithTotp = extractOtpCode(sentEmails.at(-1)!.text);

    const missingTotpVerify = await request(app).post('/v1/auth/verify-otp').send({
      challengeId: loginTotp.body.data.challengeId,
      code: otpWithTotp,
    });
    expect(missingTotpVerify.status).toBe(401);

    const okTotpVerify = await request(app)
      .post('/v1/auth/verify-otp')
      .send({
        challengeId: loginTotp.body.data.challengeId,
        code: otpWithTotp,
        totpCode: computeHotpCode(secretBase32, Math.floor(Date.now() / 30_000)),
      });
    expect(okTotpVerify.status).toBe(200);
    cookies = okTotpVerify.headers['set-cookie'] as unknown as string[];
    csrf = okTotpVerify.body.data.csrfToken as string;

    const disableChal = await request(app)
      .post('/v1/auth/totp/disable-challenge')
      .set('Cookie', cookies)
      .set('Origin', 'http://localhost:5173')
      .set('X-CSRF-Token', csrf)
      .send({});
    expect(disableChal.status).toBe(200);

    const disableRes = await request(app)
      .post('/v1/auth/totp/disable')
      .set('Cookie', cookies)
      .set('Origin', 'http://localhost:5173')
      .set('X-CSRF-Token', csrf)
      .send({
        currentPassword: currentAdminPassword,
        challengeId: disableChal.body.data.challengeId,
        code: extractOtpCode(sentEmails.at(-1)!.text),
      });
    expect(disableRes.status).toBe(200);
    expect(disableRes.body.data.disabled).toBe(true);

    // 2. Signed draft preview + slug redirect
    const createdProj = await request(app)
      .post('/v1/admin/projects')
      .set('Cookie', cookies)
      .set('Origin', 'http://localhost:5173')
      .set('X-CSRF-Token', csrf)
      .send({
        slug: 'draft-preview-alpha',
        title: 'Draft Preview Alpha',
        subtitle: 'Signed preview check',
        category: 'Security',
        status: 'ongoing',
        editorialState: 'draft',
        summary: 'Draft summary hidden from unauthenticated public viewers.',
        featured: false,
        sortOrder: 99,
      });
    expect(createdProj.status).toBe(201);
    const projId = createdProj.body.data.project.id as string;

    const anonDraft = await request(app).get('/v1/public/projects/draft-preview-alpha');
    expect(anonDraft.status).toBe(404);

    const previewTokenRes = await request(app)
      .post(`/v1/admin/projects/${projId}/preview-token`)
      .set('Cookie', cookies)
      .set('Origin', 'http://localhost:5173')
      .set('X-CSRF-Token', csrf)
      .send({});
    expect(previewTokenRes.status).toBe(200);
    const token = previewTokenRes.body.data.previewToken as string;

    const signedDraftRes = await request(app).get(
      `/v1/public/projects/draft-preview-alpha?previewToken=${encodeURIComponent(token)}`,
    );
    expect(signedDraftRes.status).toBe(200);
    expect(signedDraftRes.body.data.isPreview).toBe(true);
    expect(signedDraftRes.body.data.project.title).toBe('Draft Preview Alpha');

    // Publish + rename slug -> old slug returns redirectToSlug
    const pubProj = await request(app)
      .post(`/v1/admin/projects/${projId}/publish`)
      .set('Cookie', cookies)
      .set('Origin', 'http://localhost:5173')
      .set('X-CSRF-Token', csrf);
    expect(pubProj.status).toBe(200);

    const renamedProj = await request(app)
      .patch(`/v1/admin/projects/${projId}`)
      .set('Cookie', cookies)
      .set('Origin', 'http://localhost:5173')
      .set('X-CSRF-Token', csrf)
      .send({
        version: pubProj.body.data.newVersion,
        slug: 'published-preview-beta',
      });
    expect(renamedProj.status).toBe(200);

    const redirectLookup = await request(app).get('/v1/public/projects/draft-preview-alpha');
    expect(redirectLookup.status).toBe(200);
    expect(redirectLookup.body.data.redirectToSlug).toBe('published-preview-beta');

    await request(app)
      .delete(`/v1/admin/projects/${projId}`)
      .set('Cookie', cookies)
      .set('Origin', 'http://localhost:5173')
      .set('X-CSRF-Token', csrf);

    // 3. Admin preferences remain admin-only and R2 reconcile works safely without R2 creds
    const prefUpdate = await request(app)
      .patch('/v1/admin/settings')
      .set('Cookie', cookies)
      .set('Origin', 'http://localhost:5173')
      .set('X-CSRF-Token', csrf)
      .send({
        adminPreferences: {
          displayTimezone: 'UTC',
          reducedMotionOverride: 'reduce',
          notifyOnEnquiry: false,
          notifyOnSecurityAlert: true,
          compactDensity: true,
        },
      });
    expect(prefUpdate.status).toBe(200);
    expect(prefUpdate.body.data.adminPreferences.displayTimezone).toBe('UTC');

    const bootPublic = await request(app).get('/v1/public/site-settings');
    expect(bootPublic.status).toBe(200);
    expect(bootPublic.body.data.adminPreferences).toBeUndefined();

    const reconcileRes = await request(app).get('/v1/admin/media/reconcile').set('Cookie', cookies);
    expect(reconcileRes.status).toBe(200);
    expect(reconcileRes.body.data.storageConfigured).toBe(false);

    // 4. Gmail callback URI resolves live host when legacy unmapped api.chandraprakash.me is set
    const gmailProvider = new GoogleGmailProvider({
      ...env,
      GOOGLE_REDIRECT_URI: 'https://api.chandraprakash.me/v1/integrations/gmail/callback',
    });
    expect(gmailProvider.getRedirectUri('https://zeroxchandru-github-io.onrender.com')).toBe(
      'https://zeroxchandru-github-io.onrender.com/v1/integrations/gmail/callback',
    );
    expect(gmailProvider.getRedirectUri('https://api.chandraprakash.me')).toBe(
      'https://api.chandraprakash.me/v1/integrations/gmail/callback',
    );

    // 5. Verified 2-step admin email change (current OTP -> new email OTP -> confirmation + security notice)
    const emailChal = await request(app)
      .post('/v1/auth/email/challenge')
      .set('Cookie', cookies)
      .set('Origin', 'http://localhost:5173')
      .set('X-CSRF-Token', csrf)
      .send({
        currentPassword: currentAdminPassword,
        newEmail: 'updated-admin@example.com',
      });
    expect(emailChal.status).toBe(200);

    const emailInit = await request(app)
      .post('/v1/auth/email/initiate')
      .set('Cookie', cookies)
      .set('Origin', 'http://localhost:5173')
      .set('X-CSRF-Token', csrf)
      .send({
        currentPassword: currentAdminPassword,
        newEmail: 'updated-admin@example.com',
        challengeId: emailChal.body.data.challengeId,
        code: extractOtpCode(sentEmails.at(-1)!.text),
      });
    expect(emailInit.status).toBe(200);
    expect(sentEmails.at(-1)!.to).toBe('updated-admin@example.com');

    const emailConfirm = await request(app)
      .post('/v1/auth/email/confirm')
      .set('Cookie', cookies)
      .set('Origin', 'http://localhost:5173')
      .set('X-CSRF-Token', csrf)
      .send({
        challengeId: emailInit.body.data.challengeId,
        code: extractOtpCode(sentEmails.at(-1)!.text),
      });
    expect(emailConfirm.status).toBe(200);
    expect(emailConfirm.body.data.newEmail).toBe('updated-admin@example.com');
    expect(sentEmails.at(-1)!.to).toBe(ADMIN_EMAIL);
    expect(currentAdminEmail).toBe('updated-admin@example.com');

    // 6. Project Revision Restore + Experience & Certification Reorder + Optional Passkey MFA
    await store.pool.query(`DELETE FROM public.rate_limit_buckets`);
    const projListRes = await request(app).get('/v1/admin/projects').set('Cookie', cookies);
    expect(projListRes.status).toBe(200);
    const targetProject = (projListRes.body.data.items as Array<{ id: string; slug: string }>)[0]!;
    const publishForRev = await request(app)
      .post(`/v1/admin/projects/${targetProject.id}/publish`)
      .set('Cookie', cookies)
      .set('Origin', 'http://localhost:5173')
      .set('X-CSRF-Token', csrf);
    expect(publishForRev.status).toBe(200);
    const revListBefore = await request(app)
      .get(`/v1/admin/projects/${targetProject.id}/revisions`)
      .set('Cookie', cookies);
    expect(revListBefore.status).toBe(200);
    const revToRestore = (
      revListBefore.body.data.items as Array<{ id: string; version: number }>
    )[0]!;

    const detailBeforeEdit = await request(app)
      .get(`/v1/admin/projects/${targetProject.id}`)
      .set('Cookie', cookies);
    const origTitle = detailBeforeEdit.body.data.project.title as string;
    const mutatedProj = await request(app)
      .patch(`/v1/admin/projects/${targetProject.id}`)
      .set('Cookie', cookies)
      .set('Origin', 'http://localhost:5173')
      .set('X-CSRF-Token', csrf)
      .send({
        version: detailBeforeEdit.body.data.project.version,
        title: 'Temporarily Mutated Title',
      });
    expect(mutatedProj.status).toBe(200);

    const restoreRes = await request(app)
      .post(`/v1/admin/projects/${targetProject.id}/revisions/${revToRestore.id}/restore`)
      .set('Cookie', cookies)
      .set('Origin', 'http://localhost:5173')
      .set('X-CSRF-Token', csrf);
    expect(restoreRes.status).toBe(200);
    expect(restoreRes.body.data.project.title).toBe(origTitle);

    const exp1 = await request(app)
      .post('/v1/admin/experiences')
      .set('Cookie', cookies)
      .set('Origin', 'http://localhost:5173')
      .set('X-CSRF-Token', csrf)
      .send({
        role: 'SOC Analyst',
        employer: 'ShieldOps',
        startDate: '2024-01-01',
        sortOrder: 1,
      });
    const exp2 = await request(app)
      .post('/v1/admin/experiences')
      .set('Cookie', cookies)
      .set('Origin', 'http://localhost:5173')
      .set('X-CSRF-Token', csrf)
      .send({
        role: 'Security Engineer',
        employer: 'GuardCloud',
        startDate: '2025-01-01',
        sortOrder: 2,
      });
    expect(exp1.status).toBe(201);
    expect(exp2.status).toBe(201);
    const reorderExpRes = await request(app)
      .patch('/v1/admin/experiences/reorder')
      .set('Cookie', cookies)
      .set('Origin', 'http://localhost:5173')
      .set('X-CSRF-Token', csrf)
      .send({
        items: [
          { id: exp2.body.data.experience.id, sortOrder: 1 },
          { id: exp1.body.data.experience.id, sortOrder: 2 },
        ],
      });
    expect(reorderExpRes.status).toBe(200);

    const cert1 = await request(app)
      .post('/v1/admin/certifications')
      .set('Cookie', cookies)
      .set('Origin', 'http://localhost:5173')
      .set('X-CSRF-Token', csrf)
      .send({
        title: 'Blue Team Level 1',
        issuer: 'Security Blue Team',
        classification: 'certification',
        sortOrder: 1,
      });
    expect(cert1.status).toBe(201);
    const reorderCertRes = await request(app)
      .patch('/v1/admin/certifications/reorder')
      .set('Cookie', cookies)
      .set('Origin', 'http://localhost:5173')
      .set('X-CSRF-Token', csrf)
      .send({
        items: [{ id: cert1.body.data.certification.id, sortOrder: 5 }],
      });
    expect(reorderCertRes.status).toBe(200);

    // Register P-256 Passkey (fresh re-auth already active on session from login!)
    const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', {
      namedCurve: 'prime256v1',
    });
    const spkiB64 = (publicKey.export({ format: 'der', type: 'spki' }) as Buffer).toString(
      'base64',
    );
    const regOpts = await request(app)
      .post('/v1/auth/passkeys/register-options')
      .set('Cookie', cookies)
      .set('Origin', 'http://localhost:5173')
      .set('X-CSRF-Token', csrf)
      .send({});
    expect(regOpts.status).toBe(200);

    const credId = Buffer.from('test-passkey-cred-1').toString('base64url');
    const regClientData = Buffer.from(
      JSON.stringify({
        type: 'webauthn.create',
        challenge: regOpts.body.data.challenge,
        origin: 'http://localhost:5173',
      }),
    ).toString('base64url');
    const regVerify = await request(app)
      .post('/v1/auth/passkeys/register-verify')
      .set('Cookie', cookies)
      .set('Origin', 'http://localhost:5173')
      .set('X-CSRF-Token', csrf)
      .send({
        label: 'YubiKey Test',
        id: credId,
        clientDataJSON: regClientData,
        publicKeySpki: spkiB64,
        transports: ['usb'],
      });
    expect(regVerify.status).toBe(201);
    const passkeyId = regVerify.body.data.passkey.id as string;

    // Next login reports passkeyRequired: true alongside Email OTP
    const pkLogin = await request(app).post('/v1/auth/login').send({
      email: currentAdminEmail,
      password: currentAdminPassword,
    });
    expect(pkLogin.status).toBe(200);
    expect(pkLogin.body.data.passkeyRequired).toBe(true);
    const pkOtp = extractOtpCode(sentEmails.at(-1)!.text);

    // Email OTP alone rejected while passkey is enrolled
    const otpWithoutPk = await request(app).post('/v1/auth/verify-otp').send({
      challengeId: pkLogin.body.data.challengeId,
      code: pkOtp,
    });
    expect(otpWithoutPk.status).toBe(401);

    const loginOpts = await request(app)
      .post('/v1/auth/passkeys/login-options')
      .send({ challengeId: pkLogin.body.data.challengeId });
    expect(loginOpts.status).toBe(200);

    const assertClientDataRaw = Buffer.from(
      JSON.stringify({
        type: 'webauthn.get',
        challenge: loginOpts.body.data.challenge,
        origin: 'http://localhost:5173',
      }),
    );
    const rpHash = crypto.createHash('sha256').update(loginOpts.body.data.rpId).digest();
    const flagsCounter = Buffer.alloc(5);
    flagsCounter.writeUInt8(0x01, 0);
    flagsCounter.writeUInt32BE(1, 1);
    const authDataRaw = Buffer.concat([rpHash, flagsCounter]);
    const clientDataHash = crypto.createHash('sha256').update(assertClientDataRaw).digest();
    const sig = crypto.sign('sha256', Buffer.concat([authDataRaw, clientDataHash]), privateKey);

    const pkVerifyOk = await request(app)
      .post('/v1/auth/verify-otp')
      .send({
        challengeId: pkLogin.body.data.challengeId,
        code: pkOtp,
        passkeyAssertion: {
          id: credId,
          clientDataJSON: assertClientDataRaw.toString('base64url'),
          authenticatorData: authDataRaw.toString('base64url'),
          signature: sig.toString('base64url'),
        },
      });
    expect(pkVerifyOk.status).toBe(200);

    const delPkRes = await request(app)
      .delete(`/v1/auth/passkeys/${passkeyId}`)
      .set('Cookie', pkVerifyOk.headers['set-cookie'] as unknown as string[])
      .set('Origin', 'http://localhost:5173')
      .set('X-CSRF-Token', pkVerifyOk.body.data.csrfToken as string);
    expect(delPkRes.status).toBe(200);
  });
});
