import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { loadEnv, type ApiEnv } from '../config/env.js';
import type {
  EmailProvider,
  SendEmailInput,
  SendEmailResult,
} from '../integrations/emailProvider.js';
import type { IdentityProvider, VerifiedIdentity } from '../integrations/identityProvider.js';
import { detectMagicMime, type StorageProvider } from '../integrations/r2Storage.js';
import { OutboxWorker } from '../jobs/outboxWorker.js';
import { createLogger } from '../observability/logger.js';
import { PostgresStore } from '../repositories/postgresStore.js';

const ROOT = path.resolve(process.cwd(), '..', '..');
const TEST_DB = `portfolio_media_test_${process.pid}`;
const PG_USER = process.env.PGUSER || 'postgres';
const PG_HOST = process.env.PGHOST || '127.0.0.1';
const PG_PORT = process.env.PGPORT || '5432';
const ADMIN_UUID = '11111111-1111-4111-8111-111111111111';
const ADMIN_EMAIL = 'chandraprakash.codes@gmail.com';
const ADMIN_PW = 'Phase6StrongPassword123!';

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

// Minimal valid binary payloads matching real headers
const VALID_PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.from('0000000d4948445200000001000000010802000000907753de', 'hex'),
]);
const VALID_PDF = Buffer.from('%PDF-1.7\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n', 'utf8');
const SPOOFED_HTML = Buffer.from('<html><body><script>alert(1)</script></body></html>', 'utf8');

class FakeR2StorageProvider implements StorageProvider {
  readonly objects = new Map<string, { contentType: string; bytes: Buffer }>();
  readonly multiparts = new Map<
    string,
    { scope: string; objectKey: string; contentType: string }
  >();

  isConfigured() {
    return true;
  }
  getBucketName(scope: 'public' | 'private') {
    return scope === 'public' ? 'test-public-bucket' : 'test-private-bucket';
  }
  buildPublicUrl(scope: 'public' | 'private', objectKey: string) {
    return scope === 'public' ? `https://media.chandraprakash.me/${objectKey}` : null;
  }
  async createPresignedPutUrl(input: {
    scope: 'public' | 'private';
    objectKey: string;
    ttlSeconds: number;
  }) {
    return `https://r2.fake.local/${this.getBucketName(input.scope)}/${input.objectKey}?ttl=${input.ttlSeconds}`;
  }
  async createMultipartUpload(input: {
    scope: 'public' | 'private';
    objectKey: string;
    contentType: string;
    partCount: number;
  }) {
    const uploadId = `mp-${crypto.randomUUID()}`;
    this.multiparts.set(uploadId, {
      scope: input.scope,
      objectKey: input.objectKey,
      contentType: input.contentType,
    });
    return {
      uploadId,
      partUrls: Array.from({ length: input.partCount }, (_, idx) => ({
        partNumber: idx + 1,
        url: `https://r2.fake.local/mp/${uploadId}/part/${idx + 1}`,
      })),
    };
  }
  async completeMultipartUpload(input: {
    scope: 'public' | 'private';
    objectKey: string;
    uploadId: string;
  }) {
    if (!this.multiparts.has(input.uploadId)) {
      throw new Error('Unknown multipart upload');
    }
    this.multiparts.delete(input.uploadId);
  }
  async abortMultipartUpload(input: { uploadId: string }) {
    this.multiparts.delete(input.uploadId);
  }
  async inspectUploadedObject(input: { scope: 'public' | 'private'; objectKey: string }) {
    const item = this.objects.get(`${input.scope}:${input.objectKey}`);
    if (!item) {
      return {
        exists: false,
        sizeBytes: 0,
        contentType: null,
        headBytes: Buffer.alloc(0),
        sha256Hex: null,
      };
    }
    return {
      exists: true,
      sizeBytes: item.bytes.length,
      contentType: item.contentType,
      headBytes: item.bytes.subarray(0, 64),
      sha256Hex: crypto.createHash('sha256').update(item.bytes).digest('hex'),
    };
  }
  async createSignedDownloadUrl(input: {
    scope: 'public' | 'private';
    objectKey: string;
    downloadFilename: string;
    ttlSeconds: number;
  }) {
    return `https://r2.fake.local/download/${input.scope}/${input.objectKey}?ttl=${input.ttlSeconds}&file=${encodeURIComponent(input.downloadFilename)}`;
  }
  async deleteObject(input: { scope: 'public' | 'private'; objectKey: string }) {
    this.objects.delete(`${input.scope}:${input.objectKey}`);
  }
  async listObjectKeys(input: { scope: 'public' | 'private'; prefix?: string }) {
    const pfx = `${input.scope}:${input.prefix ?? ''}`;
    return [...this.objects.keys()]
      .filter((k) => k.startsWith(pfx))
      .map((k) => k.slice(`${input.scope}:`.length));
  }
}

describe('API Phase 6 R2 Media Pipeline & Reference Protection', () => {
  let store: PostgresStore;
  let env: ApiEnv;
  let app: ReturnType<typeof createApp>;
  const fakeStorage = new FakeR2StorageProvider();
  const sentEmails: SendEmailInput[] = [];
  let cookies: string[] = [];
  let csrf = '';

  const fakeIdentity: IdentityProvider = {
    isConfigured: () => true,
    async verifyPassword(email: string, password: string): Promise<VerifiedIdentity | null> {
      if (email === ADMIN_EMAIL && password === ADMIN_PW) {
        return { authUserId: ADMIN_UUID, email: ADMIN_EMAIL, emailVerified: true };
      }
      return null;
    },
    async updatePassword() {
      return true;
    },
  };

  const fakeEmail: EmailProvider = {
    isConfigured: () => true,
    async sendEmail(input: SendEmailInput): Promise<SendEmailResult> {
      sentEmails.push(input);
      return { status: 'sent', providerMessageId: `m_${sentEmails.length}`, errorSummary: null };
    },
    verifyWebhookSignature() {
      return {};
    },
  };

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
    runPsql([
      '-d',
      TEST_DB,
      '-c',
      `INSERT INTO public.admin_allowlist (auth_user_id, verified_email, display_name, is_active) VALUES ('${ADMIN_UUID}', '${ADMIN_EMAIL}', 'Chandraprakash C', true) ON CONFLICT DO NOTHING;`,
    ]);

    env = loadEnv({
      NODE_ENV: 'test',
      DATABASE_URL: dbUrl,
      CORS_ALLOWED_ORIGINS: 'http://localhost:5173',
      APP_SESSION_HMAC_KEY: 'test-session-hmac-key-at-least-32-bytes-long',
      OTP_HMAC_KEY: 'test-otp-hmac-key-at-least-32-bytes-long',
      SUPABASE_AUTH_ADMIN_USER_ID: ADMIN_UUID,
      SUPABASE_AUTH_ADMIN_EMAIL: ADMIN_EMAIL,
      R2_PUBLIC_BASE_URL: 'https://media.chandraprakash.me',
    });

    store = new PostgresStore(dbUrl);
    app = createApp({
      env,
      store,
      identityProvider: fakeIdentity,
      emailProvider: fakeEmail,
      storage: fakeStorage,
    });

    const loginRes = await request(app)
      .post('/v1/auth/login')
      .send({ email: ADMIN_EMAIL, password: ADMIN_PW });
    const verifyRes = await request(app)
      .post('/v1/auth/verify-otp')
      .send({
        challengeId: loginRes.body.data.challengeId,
        code: extractOtpCode(sentEmails.at(-1)!.text),
      });
    cookies = verifyRes.headers['set-cookie'] as unknown as string[];
    csrf = verifyRes.body.data.csrfToken as string;
  }, 30_000);

  afterAll(async () => {
    await store?.close();
    try {
      runPsql(['-d', 'postgres', '-c', `DROP DATABASE IF EXISTS ${TEST_DB} WITH (FORCE);`]);
    } catch {
      // Ignore teardown cleanup errors if Postgres setup failed
    }
  });

  it('rejects disallowed MIME types, oversized payloads, and detects magic bytes accurately', async () => {
    expect(detectMagicMime(VALID_PNG)).toBe('image/png');
    expect(detectMagicMime(VALID_PDF)).toBe('application/pdf');
    expect(detectMagicMime(SPOOFED_HTML)).toBeNull();

    const svgRes = await request(app)
      .post('/v1/admin/media/upload-intents')
      .set('Cookie', cookies)
      .set('Origin', 'http://localhost:5173')
      .set('X-CSRF-Token', csrf)
      .send({
        bucketScope: 'public',
        category: 'project_cover',
        filename: 'xss.svg',
        declaredMime: 'image/svg+xml',
        sizeBytes: 512,
      });
    expect(svgRes.status).toBe(400);

    const hugeAvatarRes = await request(app)
      .post('/v1/admin/media/upload-intents')
      .set('Cookie', cookies)
      .set('Origin', 'http://localhost:5173')
      .set('X-CSRF-Token', csrf)
      .send({
        bucketScope: 'public',
        category: 'profile_avatar',
        filename: 'huge.png',
        declaredMime: 'image/png',
        sizeBytes: 20 * 1024 * 1024,
      });
    expect(hugeAvatarRes.status).toBe(400);
  });

  it('rejects MIME spoofing, checksum mismatches, and expired presigned intents', async () => {
    // 1. MIME Spoof
    const spoofIntent = await request(app)
      .post('/v1/admin/media/upload-intents')
      .set('Cookie', cookies)
      .set('Origin', 'http://localhost:5173')
      .set('X-CSRF-Token', csrf)
      .send({
        bucketScope: 'public',
        category: 'project_cover',
        filename: 'evil.png',
        declaredMime: 'image/png',
        sizeBytes: SPOOFED_HTML.length,
        checksumSha256: crypto.createHash('sha256').update(SPOOFED_HTML).digest('hex'),
      });
    expect(spoofIntent.status).toBe(201);
    const spoofKey = spoofIntent.body.data.intent.objectKey as string;
    fakeStorage.objects.set(`public:${spoofKey}`, {
      contentType: 'image/png',
      bytes: SPOOFED_HTML,
    });

    const spoofComplete = await request(app)
      .post(`/v1/admin/media/upload-intents/${spoofIntent.body.data.intent.id}/complete`)
      .set('Cookie', cookies)
      .set('Origin', 'http://localhost:5173')
      .set('X-CSRF-Token', csrf)
      .send({});
    expect(spoofComplete.status).toBe(400);
    expect(spoofComplete.body.code).toBe('MIME_MISMATCH');
    expect(fakeStorage.objects.has(`public:${spoofKey}`)).toBe(false);

    // 2. Checksum Mismatch
    const badHashIntent = await request(app)
      .post('/v1/admin/media/upload-intents')
      .set('Cookie', cookies)
      .set('Origin', 'http://localhost:5173')
      .set('X-CSRF-Token', csrf)
      .send({
        bucketScope: 'public',
        category: 'project_cover',
        filename: 'cover.png',
        declaredMime: 'image/png',
        sizeBytes: VALID_PNG.length,
        checksumSha256: '0'.repeat(64),
      });
    expect(badHashIntent.status).toBe(201);
    const hashKey = badHashIntent.body.data.intent.objectKey as string;
    fakeStorage.objects.set(`public:${hashKey}`, {
      contentType: 'image/png',
      bytes: VALID_PNG,
    });
    const badHashComplete = await request(app)
      .post(`/v1/admin/media/upload-intents/${badHashIntent.body.data.intent.id}/complete`)
      .set('Cookie', cookies)
      .set('Origin', 'http://localhost:5173')
      .set('X-CSRF-Token', csrf)
      .send({});
    expect(badHashComplete.status).toBe(400);
    expect(badHashComplete.body.code).toBe('CHECKSUM_MISMATCH');

    // 3. Expired presigned intent
    const expIntent = await request(app)
      .post('/v1/admin/media/upload-intents')
      .set('Cookie', cookies)
      .set('Origin', 'http://localhost:5173')
      .set('X-CSRF-Token', csrf)
      .send({
        bucketScope: 'public',
        category: 'project_cover',
        filename: 'late.png',
        declaredMime: 'image/png',
        sizeBytes: VALID_PNG.length,
      });
    const expId = expIntent.body.data.intent.id as string;
    await store.pool.query(
      `UPDATE public.media_upload_intents SET expires_at = now() - interval '10 seconds' WHERE id = $1`,
      [expId],
    );
    const expComplete = await request(app)
      .post(`/v1/admin/media/upload-intents/${expId}/complete`)
      .set('Cookie', cookies)
      .set('Origin', 'http://localhost:5173')
      .set('X-CSRF-Token', csrf)
      .send({});
    expect(expComplete.status).toBe(410);
    expect(expComplete.body.code).toBe('UPLOAD_INTENT_EXPIRED');
  });

  it('completes valid public/private uploads, handles multipart, protects referenced assets, and activates resume PDFs', async () => {
    // 1. Valid public PNG + project cover reference protection
    const pngHash = crypto.createHash('sha256').update(VALID_PNG).digest('hex');
    const coverIntent = await request(app)
      .post('/v1/admin/media/upload-intents')
      .set('Cookie', cookies)
      .set('Origin', 'http://localhost:5173')
      .set('X-CSRF-Token', csrf)
      .send({
        bucketScope: 'public',
        category: 'project_cover',
        filename: 'secops-cover.png',
        declaredMime: 'image/png',
        sizeBytes: VALID_PNG.length,
        checksumSha256: pngHash,
        projectSlug: 'secops-console',
        altText: 'SecOps Console Dashboard',
      });
    expect(coverIntent.status).toBe(201);
    const coverKey = coverIntent.body.data.intent.objectKey as string;
    fakeStorage.objects.set(`public:${coverKey}`, {
      contentType: 'image/png',
      bytes: VALID_PNG,
    });

    const coverComplete = await request(app)
      .post(`/v1/admin/media/upload-intents/${coverIntent.body.data.intent.id}/complete`)
      .set('Cookie', cookies)
      .set('Origin', 'http://localhost:5173')
      .set('X-CSRF-Token', csrf)
      .send({ altText: 'SecOps Cover' });
    expect(coverComplete.status).toBe(201);
    const coverAssetId = coverComplete.body.data.asset.id as string;
    expect(coverComplete.body.data.asset.publicUrl).toContain('https://media.chandraprakash.me/');

    // Create project and attach uploaded cover media
    const projRes = await request(app)
      .post('/v1/admin/projects')
      .set('Cookie', cookies)
      .set('Origin', 'http://localhost:5173')
      .set('X-CSRF-Token', csrf)
      .send({
        slug: 'secops-console',
        title: 'SecOps Console',
        category: 'Full-Stack Web Application',
        status: 'completed',
        editorialState: 'draft',
        summary: 'Media attachment test project.',
      });
    expect(projRes.status).toBe(201);
    const secopsId = projRes.body.data.project.id as string;

    const attachRes = await request(app)
      .post(`/v1/admin/projects/${secopsId}/media`)
      .set('Cookie', cookies)
      .set('Origin', 'http://localhost:5173')
      .set('X-CSRF-Token', csrf)
      .send({ mediaAssetId: coverAssetId, role: 'cover', altText: 'SecOps cover image' });
    expect(attachRes.status).toBe(201);

    // Deleting referenced media must fail 409
    const blockedDel = await request(app)
      .delete(`/v1/admin/media/${coverAssetId}`)
      .set('Cookie', cookies)
      .set('Origin', 'http://localhost:5173')
      .set('X-CSRF-Token', csrf);
    expect(blockedDel.status).toBe(409);
    expect(blockedDel.body.code).toBe('MEDIA_REFERENCED');

    // Detach -> soft trash -> restore -> soft trash -> purge -> outbox deletes R2 object
    await request(app)
      .delete(`/v1/admin/projects/${secopsId}/media/${coverAssetId}?role=cover`)
      .set('Cookie', cookies)
      .set('Origin', 'http://localhost:5173')
      .set('X-CSRF-Token', csrf);

    const trashRes = await request(app)
      .delete(`/v1/admin/media/${coverAssetId}`)
      .set('Cookie', cookies)
      .set('Origin', 'http://localhost:5173')
      .set('X-CSRF-Token', csrf);
    expect(trashRes.status).toBe(200);
    expect(trashRes.body.data.asset.status).toBe('trashed');

    const restoreRes = await request(app)
      .post(`/v1/admin/media/${coverAssetId}/restore`)
      .set('Cookie', cookies)
      .set('Origin', 'http://localhost:5173')
      .set('X-CSRF-Token', csrf);
    expect(restoreRes.status).toBe(200);

    const purgeRes = await request(app)
      .delete(`/v1/admin/media/${coverAssetId}?purge=true`)
      .set('Cookie', cookies)
      .set('Origin', 'http://localhost:5173')
      .set('X-CSRF-Token', csrf);
    expect(purgeRes.status).toBe(200);

    const worker = new OutboxWorker({
      env,
      store,
      emailProvider: fakeEmail,
      storage: fakeStorage,
      logger: createLogger('silent'),
    });
    await worker.runBatch(10);
    expect(fakeStorage.objects.has(`public:${coverKey}`)).toBe(false);

    // 2. Private attachment never exposes publicUrl & requires signed download URL
    const privIntent = await request(app)
      .post('/v1/admin/media/upload-intents')
      .set('Cookie', cookies)
      .set('Origin', 'http://localhost:5173')
      .set('X-CSRF-Token', csrf)
      .send({
        bucketScope: 'private',
        category: 'email_attachment',
        filename: 'private-note.pdf',
        declaredMime: 'application/pdf',
        sizeBytes: VALID_PDF.length,
      });
    expect(privIntent.status).toBe(201);
    const privKey = privIntent.body.data.intent.objectKey as string;
    fakeStorage.objects.set(`private:${privKey}`, {
      contentType: 'application/pdf',
      bytes: VALID_PDF,
    });
    const privComplete = await request(app)
      .post(`/v1/admin/media/upload-intents/${privIntent.body.data.intent.id}/complete`)
      .set('Cookie', cookies)
      .set('Origin', 'http://localhost:5173')
      .set('X-CSRF-Token', csrf)
      .send({});
    expect(privComplete.status).toBe(201);
    expect(privComplete.body.data.asset.publicUrl).toBeNull();

    const dlRes = await request(app)
      .get(`/v1/admin/media/${privComplete.body.data.asset.id}/download-url`)
      .set('Cookie', cookies);
    expect(dlRes.status).toBe(200);
    expect(dlRes.body.data.url).toContain('r2.fake.local/download/private/');

    // 3. Multipart initiation & interrupted abort cleanup
    const mpIntent = await request(app)
      .post('/v1/admin/media/upload-intents')
      .set('Cookie', cookies)
      .set('Origin', 'http://localhost:5173')
      .set('X-CSRF-Token', csrf)
      .send({
        bucketScope: 'public',
        category: 'project_gallery',
        filename: 'large-gal.png',
        declaredMime: 'image/png',
        sizeBytes: VALID_PNG.length,
        isMultipart: true,
        partCount: 2,
      });
    expect(mpIntent.status).toBe(201);
    expect(mpIntent.body.data.upload.mode).toBe('multipart');
    expect(mpIntent.body.data.upload.multipart.partUrls.length).toBe(2);

    const abortRes = await request(app)
      .post(`/v1/admin/media/upload-intents/${mpIntent.body.data.intent.id}/abort`)
      .set('Cookie', cookies)
      .set('Origin', 'http://localhost:5173')
      .set('X-CSRF-Token', csrf)
      .send({});
    expect(abortRes.status).toBe(200);

    // 4. Resume PDF activation + public site_settings sync
    const resIntent = await request(app)
      .post('/v1/admin/media/upload-intents')
      .set('Cookie', cookies)
      .set('Origin', 'http://localhost:5173')
      .set('X-CSRF-Token', csrf)
      .send({
        bucketScope: 'public',
        category: 'resume_pdf',
        filename: 'Chandraprakash_Resume.pdf',
        declaredMime: 'application/pdf',
        sizeBytes: VALID_PDF.length,
      });
    const resKey = resIntent.body.data.intent.objectKey as string;
    fakeStorage.objects.set(`public:${resKey}`, {
      contentType: 'application/pdf',
      bytes: VALID_PDF,
    });
    const resComplete = await request(app)
      .post(`/v1/admin/media/upload-intents/${resIntent.body.data.intent.id}/complete`)
      .set('Cookie', cookies)
      .set('Origin', 'http://localhost:5173')
      .set('X-CSRF-Token', csrf)
      .send({});
    const resumeAssetId = resComplete.body.data.asset.id as string;

    const actRes = await request(app)
      .post('/v1/admin/resumes/activate')
      .set('Cookie', cookies)
      .set('Origin', 'http://localhost:5173')
      .set('X-CSRF-Token', csrf)
      .send({ mediaAssetId: resumeAssetId, versionLabel: '2026.12' });
    expect(actRes.status).toBe(200);

    const pubSettings = await request(app).get('/v1/public/site-settings');
    expect(pubSettings.status).toBe(200);
    expect(pubSettings.body.data.resume.url).toContain('https://media.chandraprakash.me/resume/');
  });
});
