import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import request from 'supertest';
import { Webhook } from 'svix';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { loadEnv, type ApiEnv } from '../config/env.js';
import type {
  EmailProvider,
  ReceivedEmailDetails,
  SendEmailInput,
  SendEmailResult,
} from '../integrations/emailProvider.js';
import type { IdentityProvider, VerifiedIdentity } from '../integrations/identityProvider.js';
import type { StorageProvider } from '../integrations/r2Storage.js';
import { OutboxWorker } from '../jobs/outboxWorker.js';
import { createLogger } from '../observability/logger.js';
import { PostgresStore } from '../repositories/postgresStore.js';

const ROOT = path.resolve(process.cwd(), '..', '..');
const TEST_DB = `portfolio_phase7_test_${process.pid}`;
const PG_USER = process.env.PGUSER || 'postgres';
const PG_HOST = process.env.PGHOST || '127.0.0.1';
const PG_PORT = process.env.PGPORT || '5432';
const ADMIN_UUID = '11111111-1111-4111-8111-111111111111';
const ADMIN_EMAIL = 'chandraprakash.codes@gmail.com';
const ADMIN_PW = 'Phase7StrongPassword123!';
const TEST_WEBHOOK_SECRET = `whsec_${Buffer.from('phase7-webhook-secret-32bytes!!!').toString('base64')}`;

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

describe('Phase 7 Contact Enquiries, Webhooks, and Portfolio Mail', () => {
  let store: PostgresStore;
  let env: ApiEnv;
  let app: ReturnType<typeof createApp>;

  let failNextSend = false;
  const sentEmails: Array<SendEmailInput & { id: string }> = [];
  const receivedMap = new Map<string, ReceivedEmailDetails>();

  const fakeEmail: EmailProvider = {
    isConfigured: () => true,
    async sendEmail(input: SendEmailInput): Promise<SendEmailResult> {
      if (failNextSend) {
        return {
          status: 'failed',
          providerMessageId: null,
          errorSummary: 'Simulated Resend 503 outage',
        };
      }
      const id = `re_out_${sentEmails.length + 1}`;
      sentEmails.push({ ...input, id });
      return { status: 'sent', providerMessageId: id, errorSummary: null };
    },
    verifyWebhookSignature(rawBody: Buffer, headers: Record<string, string>) {
      const wh = new Webhook(TEST_WEBHOOK_SECRET);
      wh.verify(rawBody.toString('utf8'), {
        'svix-id': headers['svix-id'] ?? '',
        'svix-timestamp': headers['svix-timestamp'] ?? '',
        'svix-signature': headers['svix-signature'] ?? '',
      });
      return JSON.parse(rawBody.toString('utf8')) as Record<string, unknown>;
    },
    async getReceivedEmail(emailId: string) {
      return receivedMap.get(emailId) ?? null;
    },
    async getReceivedAttachment(emailId: string, attachmentId: string) {
      return {
        downloadUrl: `https://download.resend.test/${emailId}/${attachmentId}`,
        filename: 'proposal.pdf',
        mimeType: 'application/pdf',
        sizeBytes: 1200,
      };
    },
  };

  const fakeStorage: StorageProvider = {
    isConfigured: () => true,
    getBucketName: (s) => (s === 'public' ? 'pub' : 'priv'),
    buildPublicUrl: () => null,
    createPresignedPutUrl: async () => 'https://r2.test/put',
    createMultipartUpload: async () => ({ uploadId: 'u', partUrls: [] }),
    completeMultipartUpload: async () => {},
    abortMultipartUpload: async () => {},
    inspectUploadedObject: async () => ({
      exists: false,
      sizeBytes: 0,
      contentType: null,
      headBytes: Buffer.alloc(0),
      sha256Hex: null,
    }),
    createSignedDownloadUrl: async ({ objectKey }) => `https://r2.test/signed/${objectKey}`,
    deleteObject: async () => {},
    listObjectKeys: async () => [],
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

    const testDbUrl = `postgresql://${PG_USER}@${PG_HOST}:${PG_PORT}/${TEST_DB}`;
    env = loadEnv({
      NODE_ENV: 'test',
      DATABASE_URL: testDbUrl,
      PUBLIC_SITE_URL: 'http://localhost:3000',
      ADMIN_SITE_URL: 'http://localhost:5173',
      CORS_ALLOWED_ORIGINS: 'http://localhost:3000,http://localhost:5173',
      APP_SESSION_HMAC_KEY: 'test-session-hmac-key-min-32-chars!!',
      OTP_HMAC_KEY: 'test-otp-hmac-key-min-32-chars-long!',
      OAUTH_TOKEN_ENCRYPTION_KEY: 'test-oauth-key-32-chars-min-length!!',
      RESEND_WEBHOOK_SECRET: TEST_WEBHOOK_SECRET,
      RESEND_INBOUND_ENABLED: 'true',
      SUPABASE_AUTH_ADMIN_USER_ID: ADMIN_UUID,
      SUPABASE_AUTH_ADMIN_EMAIL: ADMIN_EMAIL,
    });

    store = new PostgresStore(testDbUrl);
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

    app = createApp({
      env,
      store,
      identityProvider: fakeIdentity,
      emailProvider: fakeEmail,
      storage: fakeStorage,
    });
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
    expect(loginRes.status).toBe(200);
    const verifyRes = await request(app)
      .post('/v1/auth/verify-otp')
      .send({
        challengeId: loginRes.body.data.challengeId,
        code: extractOtpCode(sentEmails.at(-1)!.text),
      });
    expect(verifyRes.status).toBe(200);
    return {
      cookies: verifyRes.headers['set-cookie'] as unknown as string[],
      csrf: verifyRes.body.data.csrfToken as string,
    };
  }

  it('denies anonymous admin enquiry and portfolio mail requests', async () => {
    for (const p of ['/v1/admin/enquiries', '/v1/admin/mail/messages', '/v1/admin/mail/webhooks']) {
      const res = await request(app).get(p);
      expect(res.status).toBe(401);
    }
  });

  it('persists enquiries through email outage, processes acks, deduplicates inbound webhooks, and supports replies & attachments', async () => {
    const worker = new OutboxWorker({
      env,
      store,
      emailProvider: fakeEmail,
      storage: fakeStorage,
      logger: createLogger('silent'),
    });

    const { cookies, csrf } = await authenticateAdmin();

    // 1. Contact persists even while Resend fails
    failNextSend = true;
    const submitRes = await request(app).post('/v1/public/contact').send({
      name: 'Ada Lovelace',
      email: 'ada@analytical.dev',
      purpose: 'Technical Advisory / Mentorship',
      message: '<script>alert(1)</script> Interested in your full-stack engineering roadmap.',
    });
    expect(submitRes.status).toBe(201);
    const enquiryId = submitRes.body.data.enquiryId as string;

    await worker.runBatch(10);

    // Enquiry still exists and notification outbox recorded failure for retry
    const detailAfterOutage = await request(app)
      .get(`/v1/admin/enquiries/${enquiryId}`)
      .set('Cookie', cookies);
    expect(detailAfterOutage.status).toBe(200);
    expect(detailAfterOutage.body.data.enquiry.status).toBe('new');
    expect(detailAfterOutage.body.data.enquiry.notificationStatus).toBe('pending');

    // Recover Resend and verify worker processes notification + visitor acknowledgement
    failNextSend = false;
    await store.pool.query(
      `UPDATE public.outbox_events SET available_at = now() - interval '1 second'`,
    );
    const sentBefore = sentEmails.length;
    await worker.runBatch(10);
    expect(sentEmails.length - sentBefore).toBe(2); // owner notify + visitor ack
    expect(sentEmails.at(-2)!.html).not.toContain('<script>alert(1)</script>');

    // 2. Admin marks enquiry read/notes and sends reply
    const patchRes = await request(app)
      .patch(`/v1/admin/enquiries/${enquiryId}`)
      .set('Cookie', cookies)
      .set('Origin', 'http://localhost:5173')
      .set('X-CSRF-Token', csrf)
      .send({ status: 'read', adminNotes: 'Strong candidate referral' });
    expect(patchRes.status).toBe(200);

    const replyRes = await request(app)
      .post(`/v1/admin/enquiries/${enquiryId}/reply`)
      .set('Cookie', cookies)
      .set('Origin', 'http://localhost:5173')
      .set('X-CSRF-Token', csrf)
      .send({
        subject: 'Re: Mentorship discussion',
        message: 'Thanks Ada! Happy to connect this week.',
      });
    expect(replyRes.status).toBe(200);
    expect(replyRes.body.data.sendStatus).toBe('sent');
    const outboundProviderId = replyRes.body.data.emailMessage.providerMessageId as string;

    // 3. Signed delivery webhook updates outbound status cleanly
    const wh = new Webhook(TEST_WEBHOOK_SECRET);
    const deliveredBody = JSON.stringify({
      type: 'email.delivered',
      data: { email_id: outboundProviderId },
    });
    const ts1 = new Date();
    const delivRes = await request(app)
      .post('/v1/webhooks/resend')
      .set('Content-Type', 'application/json')
      .set('svix-id', 'msg_deliv_1')
      .set('svix-timestamp', String(Math.floor(ts1.getTime() / 1000)))
      .set('svix-signature', wh.sign('msg_deliv_1', ts1, deliveredBody))
      .send(deliveredBody);
    expect(delivRes.status).toBe(200);
    await worker.runBatch(10);

    // 4. Signed inbound webhook with attachment + deduplicated replay + XSS sanitization
    const inboundId = 're_in_999';
    receivedMap.set(inboundId, {
      id: inboundId,
      messageId: `<${inboundId}@mail.resend.dev>`,
      from: 'ada@analytical.dev',
      to: ['reply@mail.chandraprakash.me'],
      replyTo: [],
      subject: 'Re: Mentorship discussion',
      text: 'Attached our architecture brief.',
      html: '<p>Attached our brief.</p><script>evil()</script><a href="javascript:alert(1)">bad</a>',
      headers: { 'in-reply-to': `<${outboundProviderId}>` },
      receivedAt: new Date().toISOString(),
      attachments: [
        { id: 'att_1', filename: 'proposal.pdf', mimeType: 'application/pdf', sizeBytes: 1200 },
      ],
    });

    const inboundPayload = JSON.stringify({
      type: 'email.received',
      data: {
        email_id: inboundId,
        from: 'ada@analytical.dev',
        to: ['reply@mail.chandraprakash.me'],
        subject: 'Re: Mentorship discussion',
      },
    });
    const ts2 = new Date();
    const sig2 = wh.sign('msg_in_999', ts2, inboundPayload);

    const whIn1 = await request(app)
      .post('/v1/webhooks/resend')
      .set('Content-Type', 'application/json')
      .set('svix-id', 'msg_in_999')
      .set('svix-timestamp', String(Math.floor(ts2.getTime() / 1000)))
      .set('svix-signature', sig2)
      .send(inboundPayload);
    expect(whIn1.status).toBe(200);
    expect(whIn1.body.data.duplicate).toBe(false);

    // Replay same Svix ID -> deduplicated!
    const whIn2 = await request(app)
      .post('/v1/webhooks/resend')
      .set('Content-Type', 'application/json')
      .set('svix-id', 'msg_in_999')
      .set('svix-timestamp', String(Math.floor(ts2.getTime() / 1000)))
      .set('svix-signature', sig2)
      .send(inboundPayload);
    expect(whIn2.status).toBe(200);
    expect(whIn2.body.data.duplicate).toBe(true);

    await worker.runBatch(10);

    // Verify inbound message listed once, HTML sanitized, and attachment download URL works
    const mailList = await request(app)
      .get('/v1/admin/mail/messages?direction=inbound')
      .set('Cookie', cookies);
    expect(mailList.status).toBe(200);
    expect(mailList.body.data.items.length).toBe(1);

    const mailDetail = await request(app)
      .get(`/v1/admin/mail/messages/${mailList.body.data.items[0].id}`)
      .set('Cookie', cookies);
    expect(mailDetail.status).toBe(200);
    expect(mailDetail.body.data.message.sanitizedHtml).not.toContain('<script>');
    expect(mailDetail.body.data.message.sanitizedHtml).not.toContain('javascript:');
    expect(mailDetail.body.data.message.attachments.length).toBe(1);

    const attId = mailDetail.body.data.message.attachments[0].id as string;
    const attDownload = await request(app)
      .get(`/v1/admin/mail/attachments/${attId}/download`)
      .set('Cookie', cookies);
    expect(attDownload.status).toBe(200);
    expect(attDownload.body.data.downloadUrl).toContain('att_1');

    // Verify authenticated export audits and returns non-spam enquiries
    const exportRes = await request(app)
      .post('/v1/admin/enquiries/export')
      .set('Cookie', cookies)
      .set('Origin', 'http://localhost:5173')
      .set('X-CSRF-Token', csrf)
      .send({});
    expect(exportRes.status).toBe(200);
    expect(exportRes.body.data.count).toBeGreaterThanOrEqual(1);
  });
});
