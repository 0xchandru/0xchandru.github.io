import crypto from 'node:crypto';
import {
  AbortMultipartUploadCommand,
  CompleteMultipartUploadCommand,
  CreateMultipartUploadCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
  UploadPartCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import type { ApiEnv } from '../config/env.js';

export function detectMagicMime(buf: Buffer): string | null {
  if (buf.length < 4) return null;

  // Reject obvious executable / markup / archive signatures first
  const textHead = buf.subarray(0, 64).toString('utf8').trimStart().toLowerCase();
  if (
    textHead.startsWith('<!doctype') ||
    textHead.startsWith('<html') ||
    textHead.startsWith('<script') ||
    textHead.startsWith('<svg') ||
    textHead.startsWith('<?xml')
  ) {
    return null;
  }
  if (
    (buf[0] === 0x4d && buf[1] === 0x5a) || // MZ (PE/EXE)
    (buf[0] === 0x7f && buf[1] === 0x45 && buf[2] === 0x4c && buf[3] === 0x46) // ELF
  ) {
    return null;
  }

  // PDF: %PDF-
  if (buf.length >= 5 && buf.subarray(0, 5).toString('ascii') === '%PDF-') {
    return 'application/pdf';
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return 'image/png';
  }
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'image/jpeg';
  }
  // GIF: GIF87a / GIF89a
  if (
    buf.length >= 6 &&
    (buf.subarray(0, 6).toString('ascii') === 'GIF87a' ||
      buf.subarray(0, 6).toString('ascii') === 'GIF89a')
  ) {
    return 'image/gif';
  }
  // WebP: RIFF....WEBP
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  // WebM / EBML: 1A 45 DF A3
  if (buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) {
    return 'video/webm';
  }
  // ISO BMFF (MP4 / AVIF): ....ftyp<brand>
  if (buf.length >= 12 && buf.subarray(4, 8).toString('ascii') === 'ftyp') {
    const brand = buf.subarray(8, 12).toString('ascii');
    if (brand === 'avif' || brand === 'avis') {
      return 'image/avif';
    }
    if (['isom', 'iso2', 'mp41', 'mp42', 'avc1', 'M4V ', 'qt  '].includes(brand)) {
      return 'video/mp4';
    }
  }

  return null;
}

export interface ObjectInspectionResult {
  exists: boolean;
  sizeBytes: number;
  contentType: string | null;
  headBytes: Buffer;
  sha256Hex: string | null;
}

export interface StorageProvider {
  isConfigured(): boolean;
  getBucketName(scope: 'public' | 'private'): string;
  buildPublicUrl(scope: 'public' | 'private', objectKey: string): string | null;
  createPresignedPutUrl(input: {
    scope: 'public' | 'private';
    objectKey: string;
    contentType: string;
    contentLength: number;
    ttlSeconds: number;
  }): Promise<string>;
  createMultipartUpload(input: {
    scope: 'public' | 'private';
    objectKey: string;
    contentType: string;
    partCount: number;
    ttlSeconds: number;
  }): Promise<{ uploadId: string; partUrls: Array<{ partNumber: number; url: string }> }>;
  completeMultipartUpload(input: {
    scope: 'public' | 'private';
    objectKey: string;
    uploadId: string;
    parts: Array<{ partNumber: number; etag: string }>;
  }): Promise<void>;
  abortMultipartUpload(input: {
    scope: 'public' | 'private';
    objectKey: string;
    uploadId: string;
  }): Promise<void>;
  inspectUploadedObject(input: {
    scope: 'public' | 'private';
    objectKey: string;
    computeSha256BelowBytes?: number;
  }): Promise<ObjectInspectionResult>;
  createSignedDownloadUrl(input: {
    scope: 'public' | 'private';
    objectKey: string;
    downloadFilename: string;
    ttlSeconds: number;
  }): Promise<string>;
  deleteObject(input: { scope: 'public' | 'private'; objectKey: string }): Promise<void>;
  listObjectKeys(input: { scope: 'public' | 'private'; prefix?: string }): Promise<string[]>;
}

async function readStreamToBuffer(body: unknown): Promise<Buffer> {
  if (!body) return Buffer.alloc(0);
  if (Buffer.isBuffer(body)) return body;
  if (
    typeof (body as { transformToByteArray?: () => Promise<Uint8Array> }).transformToByteArray ===
    'function'
  ) {
    const arr = await (
      body as { transformToByteArray: () => Promise<Uint8Array> }
    ).transformToByteArray();
    return Buffer.from(arr);
  }
  const chunks: Buffer[] = [];
  for await (const chunk of body as AsyncIterable<Uint8Array | string>) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

export class CloudflareR2StorageProvider implements StorageProvider {
  private readonly env: ApiEnv;
  private readonly client: S3Client | null;

  constructor(env: ApiEnv) {
    this.env = env;
    if (env.R2_ACCOUNT_ID && env.R2_ACCESS_KEY_ID && env.R2_SECRET_ACCESS_KEY) {
      this.client = new S3Client({
        region: 'auto',
        endpoint: `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
        credentials: {
          accessKeyId: env.R2_ACCESS_KEY_ID,
          secretAccessKey: env.R2_SECRET_ACCESS_KEY,
        },
      });
    } else {
      this.client = null;
    }
  }

  isConfigured(): boolean {
    return this.client !== null;
  }

  getBucketName(scope: 'public' | 'private'): string {
    return scope === 'public' ? this.env.R2_PUBLIC_BUCKET : this.env.R2_PRIVATE_BUCKET;
  }

  buildPublicUrl(scope: 'public' | 'private', objectKey: string): string | null {
    if (scope !== 'public') return null;
    const base = this.env.R2_PUBLIC_BASE_URL.replace(/\/+$/, '');
    return `${base}/${objectKey}`;
  }

  private requireClient(): S3Client {
    if (!this.client) {
      throw new Error('Cloudflare R2 credentials are not configured');
    }
    return this.client;
  }

  async createPresignedPutUrl(input: {
    scope: 'public' | 'private';
    objectKey: string;
    contentType: string;
    contentLength: number;
    ttlSeconds: number;
  }): Promise<string> {
    const client = this.requireClient();
    const cmd = new PutObjectCommand({
      Bucket: this.getBucketName(input.scope),
      Key: input.objectKey,
      ContentType: input.contentType,
      ContentLength: input.contentLength,
      CacheControl:
        input.scope === 'public' ? 'public, max-age=31536000, immutable' : 'private, no-store',
    });
    return getSignedUrl(client, cmd, { expiresIn: input.ttlSeconds });
  }

  async createMultipartUpload(input: {
    scope: 'public' | 'private';
    objectKey: string;
    contentType: string;
    partCount: number;
    ttlSeconds: number;
  }): Promise<{ uploadId: string; partUrls: Array<{ partNumber: number; url: string }> }> {
    const client = this.requireClient();
    const bucket = this.getBucketName(input.scope);
    const created = await client.send(
      new CreateMultipartUploadCommand({
        Bucket: bucket,
        Key: input.objectKey,
        ContentType: input.contentType,
        CacheControl:
          input.scope === 'public' ? 'public, max-age=31536000, immutable' : 'private, no-store',
      }),
    );
    if (!created.UploadId) {
      throw new Error('R2 multipart initiation did not return an UploadId');
    }
    const partUrls: Array<{ partNumber: number; url: string }> = [];
    for (let partNumber = 1; partNumber <= input.partCount; partNumber += 1) {
      const cmd = new UploadPartCommand({
        Bucket: bucket,
        Key: input.objectKey,
        UploadId: created.UploadId,
        PartNumber: partNumber,
      });
      const url = await getSignedUrl(client, cmd, { expiresIn: input.ttlSeconds });
      partUrls.push({ partNumber, url });
    }
    return { uploadId: created.UploadId, partUrls };
  }

  async completeMultipartUpload(input: {
    scope: 'public' | 'private';
    objectKey: string;
    uploadId: string;
    parts: Array<{ partNumber: number; etag: string }>;
  }): Promise<void> {
    const client = this.requireClient();
    await client.send(
      new CompleteMultipartUploadCommand({
        Bucket: this.getBucketName(input.scope),
        Key: input.objectKey,
        UploadId: input.uploadId,
        MultipartUpload: {
          Parts: input.parts.map((p) => ({ PartNumber: p.partNumber, ETag: p.etag })),
        },
      }),
    );
  }

  async abortMultipartUpload(input: {
    scope: 'public' | 'private';
    objectKey: string;
    uploadId: string;
  }): Promise<void> {
    const client = this.requireClient();
    await client.send(
      new AbortMultipartUploadCommand({
        Bucket: this.getBucketName(input.scope),
        Key: input.objectKey,
        UploadId: input.uploadId,
      }),
    );
  }

  async inspectUploadedObject(input: {
    scope: 'public' | 'private';
    objectKey: string;
    computeSha256BelowBytes?: number;
  }): Promise<ObjectInspectionResult> {
    const client = this.requireClient();
    const bucket = this.getBucketName(input.scope);
    let head;
    try {
      head = await client.send(new HeadObjectCommand({ Bucket: bucket, Key: input.objectKey }));
    } catch {
      return {
        exists: false,
        sizeBytes: 0,
        contentType: null,
        headBytes: Buffer.alloc(0),
        sha256Hex: null,
      };
    }

    const sizeBytes = head.ContentLength ?? 0;
    const maxHashBytes = input.computeSha256BelowBytes ?? 25 * 1024 * 1024;
    if (sizeBytes > 0 && sizeBytes <= maxHashBytes) {
      const fullObj = await client.send(
        new GetObjectCommand({ Bucket: bucket, Key: input.objectKey }),
      );
      const buf = await readStreamToBuffer(fullObj.Body);
      const sha256Hex = crypto.createHash('sha256').update(buf).digest('hex');
      return {
        exists: true,
        sizeBytes: buf.length,
        contentType: head.ContentType ?? null,
        headBytes: buf.subarray(0, 64),
        sha256Hex,
      };
    }

    const headObj = await client.send(
      new GetObjectCommand({ Bucket: bucket, Key: input.objectKey, Range: 'bytes=0-63' }),
    );
    const headBytes = await readStreamToBuffer(headObj.Body);
    return {
      exists: true,
      sizeBytes,
      contentType: head.ContentType ?? null,
      headBytes,
      sha256Hex: null,
    };
  }

  async createSignedDownloadUrl(input: {
    scope: 'public' | 'private';
    objectKey: string;
    downloadFilename: string;
    ttlSeconds: number;
  }): Promise<string> {
    const client = this.requireClient();
    const cmd = new GetObjectCommand({
      Bucket: this.getBucketName(input.scope),
      Key: input.objectKey,
      ResponseContentDisposition: `attachment; filename="${input.downloadFilename.replace(/"/g, '')}"`,
    });
    return getSignedUrl(client, cmd, { expiresIn: input.ttlSeconds });
  }

  async deleteObject(input: { scope: 'public' | 'private'; objectKey: string }): Promise<void> {
    const client = this.requireClient();
    await client.send(
      new DeleteObjectCommand({
        Bucket: this.getBucketName(input.scope),
        Key: input.objectKey,
      }),
    );
  }

  async listObjectKeys(input: { scope: 'public' | 'private'; prefix?: string }): Promise<string[]> {
    const client = this.requireClient();
    const out = await client.send(
      new ListObjectsV2Command({
        Bucket: this.getBucketName(input.scope),
        Prefix: input.prefix,
        MaxKeys: 500,
      }),
    );
    return (out.Contents ?? []).map((c) => c.Key).filter((k): k is string => Boolean(k));
  }
}
