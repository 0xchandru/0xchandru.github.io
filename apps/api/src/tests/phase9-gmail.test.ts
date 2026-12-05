import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { loadEnv, type ApiEnv } from '../config/env.js';
import type { EmailProvider, SendEmailInput } from '../integrations/emailProvider.js';
import {
  GMAIL_SCOPES,
  type GmailParsedMessage,
  type GmailProvider,
} from '../integrations/gmailProvider.js';
import type { IdentityProvider, VerifiedIdentity } from '../integrations/identityProvider.js';
import { PostgresStore } from '../repositories/postgresStore.js';
import { decryptSecretAesGcm, encryptSecretAesGcm } from '../security/crypto.js';

const ROOT = path.resolve(process.cwd(), '..', '..');
const TEST_DB = `portfolio_phase9_test_${process.pid}`;
const PG_USER = process.env.PGUSER || 'postgres';
const PG_HOST = process.env.PGHOST || '127.0.0.1';
const PG_PORT = process.env.PGPORT || '5432';
const ADMIN_UUID = '11111111-1111-4111-8111-111111111111';
const ADMIN_EMAIL = 'chandraprakash.codes@gmail.com';
const ADMIN_PW = 'Phase9StrongPassword123!';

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

describe('Phase 9 Gmail OAuth Encryption, Scope Guards, Sync Isolation & Revocation', () => {
  let store: PostgresStore;
  let env: ApiEnv;
  let app: ReturnType<typeof createApp>;
  let appDisabled: ReturnType<typeof createApp>;

  const sentEmails: SendEmailInput[] = [];
  const revokedTokens: string[] = [];
  const gmailSentPayloads: Array<{ to: string; subject: string }> = [];
  let nextScopeGrant = `${GMAIL_SCOPES.EMAIL} ${GMAIL_SCOPES.READONLY}`;

  const sampleMessages: GmailParsedMessage[] = [
    {
      id: 'gm_msg_1',
      threadId: 'gm_thread_1',
      labelIds: ['INBOX', 'UNREAD'],
      direction: 'inbound',
      isRead: false,
      fromEmail: 'recruiter@partner.dev',
      toEmails: [ADMIN_EMAIL],
      subject: 'Interview follow-up',
      bodyText: 'Hello Chandru, please find attached schedule.',
      sanitizedHtml: '<p>Hello Chandru</p>',
      receivedAt: new Date(),
      attachments: [
        {
          attachmentId: 'gm_att_1',
          filename: 'schedule.pdf',
          mimeType: 'application/pdf',
          sizeBytes: 12,
        },
      ],
    },
  ];

  const fakeEmail: EmailProvider = {
    isConfigured: () => true,
    async sendEmail(input) {
      sentEmails.push(input);
      return {
        status: 'sent',
        providerMessageId: `re_p9_${sentEmails.length}`,
        errorSummary: null,
      };
    },
    verifyWebhookSignature: () => ({}),
  };

  const fakeGmail: GmailProvider = {
    isOAuthConfigured: () => true,
    isPubSubConfigured: () => false,
    buildAuthorizationUrl: ({ state, codeChallenge, scopes }) =>
      `https://accounts.google.com/o/oauth2/v2/auth?state=${encodeURIComponent(state)}&code_challenge=${codeChallenge}&scope=${encodeURIComponent(scopes.join(' '))}`,
    async exchangeCode() {
      return {
        accessToken: 'ya29.fake_access',
        refreshToken: '1//0fake_refresh_token_secret',
        expiresIn: 3600,
        scope: nextScopeGrant,
      };
    },
    async refreshAccessToken() {
      return { accessToken: 'ya29.refreshed_access', expiresIn: 3600 };
    },
    async revokeToken(token) {
      revokedTokens.push(token);
    },
    async getProfile() {
      return { emailAddress: ADMIN_EMAIL, historyId: '1001', messagesTotal: 1 };
    },
    async listMessageIds() {
      return { ids: ['gm_msg_1'], nextPageToken: null };
    },
    async listHistoryMessageIds() {
      return { ids: [], historyId: '1002' };
    },
    async getMessage(_accessToken, id) {
      const found = sampleMessages.find((m) => m.id === id);
      if (found) return found;
      return {
        id,
        threadId: 'gm_thread_sent',
        labelIds: ['SENT'],
        direction: 'outbound',
        isRead: true,
        fromEmail: ADMIN_EMAIL,
        toEmails: ['candidate@example.com'],
        subject: 'Re: Sent from Admin',
        bodyText: 'Sent via Gmail OAuth',
        sanitizedHtml: '',
        receivedAt: new Date(),
        attachments: [],
      };
    },
    async sendMessage(_accessToken, input) {
      gmailSentPayloads.push({ to: input.to, subject: input.subject });
      return { id: 'gm_sent_99', threadId: 'gm_thread_sent' };
    },
    async modifyReadState() {},
    async getAttachmentBytes() {
      return Buffer.from('%PDF-1.7\n%%EOF', 'utf8');
    },
    async watchMailbox() {
      return { historyId: '1003', expirationMs: Date.now() + 86400_000 };
    },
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
      OAUTH_TOKEN_ENCRYPTION_KEY:
        '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
      GMAIL_INTEGRATION_ENABLED: 'true',
      GOOGLE_CLIENT_ID: 'client-id.apps.googleusercontent.com',
      GOOGLE_CLIENT_SECRET: 'client-secret',
      GOOGLE_REDIRECT_URI: 'http://localhost:4000/v1/integrations/gmail/callback',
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

    app = createApp({
      env,
      store,
      identityProvider: fakeIdentity,
      emailProvider: fakeEmail,
      gmailProvider: fakeGmail,
    });
    appDisabled = createApp({
      env: { ...env, GMAIL_INTEGRATION_ENABLED: 'false' },
      store,
      identityProvider: fakeIdentity,
      emailProvider: fakeEmail,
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

  async function authenticateAdmin(targetApp: ReturnType<typeof createApp>) {
    await store.pool.query('DELETE FROM public.admin_login_challenges');
    const loginRes = await request(targetApp)
      .post('/v1/auth/login')
      .send({ email: ADMIN_EMAIL, password: ADMIN_PW });
    const verifyRes = await request(targetApp)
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

  it('encrypts/decrypts tokens with AES-256-GCM and rejects tampering', () => {
    const enc = encryptSecretAesGcm(env.OAUTH_TOKEN_ENCRYPTION_KEY, '1//secret-refresh');
    expect(enc.ciphertextB64).not.toContain('secret-refresh');
    expect(decryptSecretAesGcm(env.OAUTH_TOKEN_ENCRYPTION_KEY, enc)).toBe('1//secret-refresh');

    expect(() =>
      decryptSecretAesGcm(env.OAUTH_TOKEN_ENCRYPTION_KEY, {
        ...enc,
        authTagB64: Buffer.alloc(16, 1).toString('base64'),
      }),
    ).toThrow();
  });

  it('denies anonymous Gmail access and reports unconfigured when OAuth is disabled', async () => {
    const anon = await request(app).get('/v1/admin/gmail/status');
    expect(anon.status).toBe(401);

    const { cookies, csrf } = await authenticateAdmin(appDisabled);
    const statusRes = await request(appDisabled)
      .get('/v1/admin/gmail/status')
      .set('Cookie', cookies);
    expect(statusRes.status).toBe(200);
    expect(statusRes.body.data.oauthConfigured).toBe(false);

    const connectDisabled = await request(appDisabled)
      .post('/v1/admin/gmail/connect')
      .set('Cookie', cookies)
      .set('Origin', 'http://localhost:5173')
      .set('X-CSRF-Token', csrf)
      .send({ includeSend: false, includeModify: false });
    expect(connectDisabled.status).toBe(409);
  });

  it('runs PKCE connect, enforces granted scopes, isolates from Resend, and revokes/wipes on disconnect', async () => {
    const { cookies, csrf } = await authenticateAdmin(app);

    // 1. Readonly connect via PKCE OAuth
    nextScopeGrant = `${GMAIL_SCOPES.EMAIL} ${GMAIL_SCOPES.READONLY}`;
    const connInit = await request(app)
      .post('/v1/admin/gmail/connect')
      .set('Cookie', cookies)
      .set('Origin', 'http://localhost:5173')
      .set('X-CSRF-Token', csrf)
      .send({ includeSend: false, includeModify: false });
    expect(connInit.status).toBe(200);
    const authUrl = new URL(connInit.body.data.authorizeUrl as string);
    const state = authUrl.searchParams.get('state')!;

    const cbRes = await request(app).get(
      `/v1/integrations/gmail/callback?code=fake_code&state=${encodeURIComponent(state)}`,
    );
    expect(cbRes.status).toBe(302);
    expect(cbRes.headers.location).toContain('/gmail?connected=1');

    // Replaying consumed OAuth state fails
    const replayRes = await request(app).get(
      `/v1/integrations/gmail/callback?code=fake_code&state=${encodeURIComponent(state)}`,
    );
    expect(replayRes.headers.location).toContain('invalid_or_expired_state');

    // Encrypted token stored in app_private.oauth_tokens, zero secrets in public status
    const tokRow = await store.pool.query(
      `SELECT ciphertext_b64 FROM app_private.oauth_tokens WHERE provider = 'gmail'`,
    );
    expect(tokRow.rows.length).toBe(1);
    expect(tokRow.rows[0]!.ciphertext_b64).not.toContain('1//0fake_refresh_token_secret');

    const statusRes = await request(app).get('/v1/admin/gmail/status').set('Cookie', cookies);
    expect(statusRes.status).toBe(200);
    expect(statusRes.body.data.connected).toBe(true);
    expect(statusRes.body.data.capabilities).toEqual({
      canRead: true,
      canSend: false,
      canModify: false,
    });

    // 2. Sync Gmail & verify separation from Resend Portfolio Mail
    const syncRes = await request(app)
      .post('/v1/admin/gmail/sync')
      .set('Cookie', cookies)
      .set('Origin', 'http://localhost:5173')
      .set('X-CSRF-Token', csrf)
      .send({});
    expect(syncRes.status).toBe(200);
    expect(syncRes.body.data.syncedCount).toBe(1);

    const resendMail = await request(app).get('/v1/admin/mail/messages').set('Cookie', cookies);
    expect(resendMail.status).toBe(200);
    expect(
      resendMail.body.data.items.some((m: { provider: string }) => m.provider === 'gmail'),
    ).toBe(false);

    const gmailList = await request(app).get('/v1/admin/gmail/messages').set('Cookie', cookies);
    expect(gmailList.status).toBe(200);
    expect(gmailList.body.data.items.length).toBe(1);
    const msgId = gmailList.body.data.items[0].id as string;

    // 3. Enforce scope guard: readonly cannot send or modify
    const blockedSend = await request(app)
      .post('/v1/admin/gmail/send')
      .set('Cookie', cookies)
      .set('Origin', 'http://localhost:5173')
      .set('X-CSRF-Token', csrf)
      .send({ to: 'candidate@example.com', subject: 'Hi', message: 'Blocked' });
    expect(blockedSend.status).toBe(403);

    const blockedModify = await request(app)
      .patch(`/v1/admin/gmail/messages/${msgId}/read`)
      .set('Cookie', cookies)
      .set('Origin', 'http://localhost:5173')
      .set('X-CSRF-Token', csrf)
      .send({ isRead: true });
    expect(blockedModify.status).toBe(403);

    // 4. Download attachment on-demand with no-store header
    const detailRes = await request(app)
      .get(`/v1/admin/gmail/messages/${msgId}`)
      .set('Cookie', cookies);
    expect(detailRes.status).toBe(200);
    const attId = detailRes.body.data.message.attachments[0].id as string;

    const dlRes = await request(app)
      .get(`/v1/admin/gmail/attachments/${attId}/download`)
      .set('Cookie', cookies);
    expect(dlRes.status).toBe(200);
    expect(dlRes.headers['cache-control']).toBe('no-store');

    // 5. Reconnect with send scope and test send
    nextScopeGrant = `${GMAIL_SCOPES.EMAIL} ${GMAIL_SCOPES.READONLY} ${GMAIL_SCOPES.SEND}`;
    const connSendInit = await request(app)
      .post('/v1/admin/gmail/connect')
      .set('Cookie', cookies)
      .set('Origin', 'http://localhost:5173')
      .set('X-CSRF-Token', csrf)
      .send({ includeSend: true, includeModify: false });
    const sendState = new URL(connSendInit.body.data.authorizeUrl as string).searchParams.get(
      'state',
    )!;
    await request(app).get(
      `/v1/integrations/gmail/callback?code=fake_code2&state=${encodeURIComponent(sendState)}`,
    );

    const sendOk = await request(app)
      .post('/v1/admin/gmail/send')
      .set('Cookie', cookies)
      .set('Origin', 'http://localhost:5173')
      .set('X-CSRF-Token', csrf)
      .send({
        to: 'candidate@example.com',
        subject: 'Re: Sent from Admin',
        message: 'Sent via Gmail OAuth',
      });
    expect(sendOk.status).toBe(200);
    expect(gmailSentPayloads.length).toBe(1);

    // 6. Disconnect revokes token, deletes app_private.oauth_tokens, and purges synced Gmail data
    const discRes = await request(app)
      .post('/v1/admin/gmail/disconnect')
      .set('Cookie', cookies)
      .set('Origin', 'http://localhost:5173')
      .set('X-CSRF-Token', csrf)
      .send({ purgeSyncedData: true });
    expect(discRes.status).toBe(200);
    expect(discRes.body.data.disconnected).toBe(true);
    expect(discRes.body.data.deletedMessages).toBeGreaterThanOrEqual(2);
    expect(revokedTokens).toContain('1//0fake_refresh_token_secret');

    const tokensAfter = await store.pool.query(
      `SELECT count(*)::int AS c FROM app_private.oauth_tokens WHERE provider = 'gmail'`,
    );
    expect(tokensAfter.rows[0]!.c).toBe(0);

    const msgsAfter = await store.pool.query(
      `SELECT count(*)::int AS c FROM public.email_messages WHERE provider = 'gmail'`,
    );
    expect(msgsAfter.rows[0]!.c).toBe(0);
  });
});
