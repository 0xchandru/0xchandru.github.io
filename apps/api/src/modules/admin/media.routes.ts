import crypto from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import {
  inferMediaKind,
  MEDIA_TOTAL_QUOTA_BYTES,
  mediaAssetUpdateSchema,
  mediaReconcilePurgeSchema,
  mediaResumeActivateSchema,
  mediaUploadCompleteSchema,
  mediaUploadIntentRequestSchema,
  sanitizeDisplayFilename,
  uuidSchema,
  type MediaAssetUpdateRequest,
  type MediaReconcilePurgeRequest,
  type MediaResumeActivateRequest,
  type MediaUploadCompleteRequest,
  type MediaUploadIntentRequest,
} from '@portfolio/shared';
import { z } from 'zod';
import type { ApiEnv } from '../../config/env.js';
import { detectMagicMime, type StorageProvider } from '../../integrations/r2Storage.js';
import type { AuthenticatedAdminContext, createAuthMiddleware } from '../../middleware/auth.js';
import { validateBody, validateParams } from '../../middleware/validate.js';
import { AppError, ConflictError, NotFoundError } from '../../observability/errors.js';
import type { PortfolioStore } from '../../repositories/portfolioStore.js';

const MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/avif': 'avif',
  'image/gif': 'gif',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'application/pdf': 'pdf',
};

function buildControlledObjectKey(input: MediaUploadIntentRequest): string {
  const uid = crypto.randomUUID();
  const ext = MIME_TO_EXT[input.declaredMime] ?? 'bin';
  const hashPrefix = input.checksumSha256 ? input.checksumSha256.slice(0, 12) : uid.slice(0, 8);
  const safeName = sanitizeDisplayFilename(input.filename);

  if (input.bucketScope === 'private') {
    return `private/media/${uid}-${safeName}`;
  }
  switch (input.category) {
    case 'resume_pdf':
      return `resume/${uid}/resume.pdf`;
    case 'profile_avatar':
      return `profile/${hashPrefix}-${uid.slice(0, 8)}.${ext}`;
    case 'social_icon':
      return `icons/${hashPrefix}-${uid.slice(0, 8)}.${ext}`;
    case 'certificate':
      return `certificates/${hashPrefix}-${uid.slice(0, 8)}.${ext}`;
    case 'project_cover':
    case 'project_gallery':
    case 'project_demo': {
      const slug = input.projectSlug || 'library';
      return `projects/${slug}/${hashPrefix}-${uid.slice(0, 8)}.${ext}`;
    }
    default:
      return `uploads/${hashPrefix}-${uid.slice(0, 8)}.${ext}`;
  }
}

export function createMediaAdminRoutes(deps: {
  env: ApiEnv;
  store: PortfolioStore;
  storage: StorageProvider;
  authMiddleware?: ReturnType<typeof createAuthMiddleware> | undefined;
}) {
  const router = Router();

  const requireConfiguredStorage = () => {
    if (!deps.storage.isConfigured()) {
      throw new AppError(
        503,
        'STORAGE_NOT_CONFIGURED',
        'Cloudflare R2 credentials are not configured in this environment.',
      );
    }
  };

  router.get('/media', async (req: Request, res: Response) => {
    const scopeParam = req.query.bucketScope;
    const kindParam = req.query.kind;
    const statusParam = req.query.status;
    const searchParam = req.query.search;
    const rawLimit = Number(req.query.limit);
    const limit = Number.isFinite(rawLimit) && rawLimit >= 1 && rawLimit <= 200 ? rawLimit : 60;

    const bucketScope =
      scopeParam === 'public' || scopeParam === 'private' ? scopeParam : undefined;
    const kind = typeof kindParam === 'string' && kindParam ? kindParam : undefined;
    const status = typeof statusParam === 'string' && statusParam ? statusParam : undefined;
    const search = typeof searchParam === 'string' && searchParam ? searchParam : undefined;

    const [items, usage] = await Promise.all([
      deps.store.listMediaAssets({
        ...(bucketScope ? { bucketScope } : {}),
        ...(kind ? { kind } : {}),
        ...(status ? { status } : {}),
        ...(search ? { search } : {}),
        limit,
      }),
      deps.store.getMediaUsageSummary(),
    ]);

    res.status(200).json({
      data: {
        items,
        usage: {
          ...usage,
          quotaBytes: MEDIA_TOTAL_QUOTA_BYTES,
        },
        storageConfigured: deps.storage.isConfigured(),
        publicBaseUrl: deps.env.R2_PUBLIC_BASE_URL,
      },
    });
  });

  router.post(
    '/media/upload-intents',
    validateBody(mediaUploadIntentRequestSchema),
    async (_req: Request, res: Response) => {
      requireConfiguredStorage();
      const ctx = res.locals.adminContext as AuthenticatedAdminContext;
      const body = res.locals.validatedBody as MediaUploadIntentRequest;

      const usage = await deps.store.getMediaUsageSummary();
      if (usage.totalReadyBytes + body.sizeBytes > MEDIA_TOTAL_QUOTA_BYTES) {
        throw new AppError(400, 'QUOTA_EXCEEDED', 'Total media storage quota would be exceeded');
      }

      const objectKey = buildControlledObjectKey(body);
      const ttlSeconds = deps.env.R2_PRESIGN_TTL_SECONDS;
      const expiresAt = new Date(Date.now() + ttlSeconds * 1000);

      let presignedPutUrl: string | null = null;
      let multipart: {
        uploadId: string;
        partUrls: Array<{ partNumber: number; url: string }>;
      } | null = null;

      if (body.isMultipart) {
        multipart = await deps.storage.createMultipartUpload({
          scope: body.bucketScope,
          objectKey,
          contentType: body.declaredMime,
          partCount: body.partCount ?? 2,
          ttlSeconds,
        });
      } else {
        presignedPutUrl = await deps.storage.createPresignedPutUrl({
          scope: body.bucketScope,
          objectKey,
          contentType: body.declaredMime,
          contentLength: body.sizeBytes,
          ttlSeconds,
        });
      }

      const intent = await deps.store.createMediaUploadIntent({
        bucketScope: body.bucketScope,
        objectKey,
        category: body.category,
        expectedMime: body.declaredMime,
        maxSizeBytes: body.sizeBytes,
        checksumSha256: body.checksumSha256.toLowerCase(),
        compressionPreset: body.preset,
        isMultipart: body.isMultipart,
        r2UploadId: multipart?.uploadId ?? null,
        expiresAt,
        createdBySessionId: ctx.sessionId,
      });

      await deps.store.appendAuditLog({
        actorAdminId: ctx.adminId,
        sessionId: ctx.sessionId,
        action: 'admin.media.intent_created',
        targetType: 'media_upload_intents',
        targetId: String(intent.id),
        result: 'success',
        requestId: (res.locals.requestId as string) ?? null,
        metadata: { bucketScope: body.bucketScope, category: body.category, objectKey },
      });

      res.status(201).json({
        data: {
          intent,
          upload: {
            mode: body.isMultipart ? 'multipart' : 'single',
            url: presignedPutUrl,
            multipart,
            requiredHeaders: {
              'Content-Type': body.declaredMime,
            },
            expiresAt: expiresAt.toISOString(),
          },
        },
      });
    },
  );

  router.post(
    '/media/upload-intents/:id/complete',
    validateParams(z.object({ id: uuidSchema })),
    validateBody(mediaUploadCompleteSchema),
    async (_req: Request, res: Response) => {
      requireConfiguredStorage();
      const ctx = res.locals.adminContext as AuthenticatedAdminContext;
      const { id } = res.locals.validatedParams as { id: string };
      const body = res.locals.validatedBody as MediaUploadCompleteRequest;

      const intent = await deps.store.getMediaUploadIntentById(id);
      if (!intent) {
        throw new NotFoundError('UPLOAD_INTENT_NOT_FOUND', 'Upload intent not found');
      }
      if (intent.status !== 'initiated' && intent.status !== 'uploading') {
        throw new ConflictError(
          'UPLOAD_INTENT_FINALIZED',
          `Upload intent already in state ${String(intent.status)}`,
        );
      }

      const expiresAt = new Date(String(intent.expiresAt));
      if (expiresAt.getTime() <= Date.now()) {
        await deps.store.updateMediaUploadIntentStatus(id, 'expired');
        if (intent.isMultipart && intent.r2UploadId) {
          await deps.storage
            .abortMultipartUpload({
              scope: intent.bucketScope as 'public' | 'private',
              objectKey: String(intent.objectKey),
              uploadId: String(intent.r2UploadId),
            })
            .catch(() => {});
        }
        throw new AppError(410, 'UPLOAD_INTENT_EXPIRED', 'Upload intent has expired');
      }

      const scope = intent.bucketScope as 'public' | 'private';
      const objectKey = String(intent.objectKey);

      if (intent.isMultipart) {
        if (!intent.r2UploadId || !body.parts || body.parts.length === 0) {
          throw new AppError(
            400,
            'MULTIPART_PARTS_REQUIRED',
            'Completed multipart upload parts are required',
          );
        }
        await deps.storage.completeMultipartUpload({
          scope,
          objectKey,
          uploadId: String(intent.r2UploadId),
          parts: body.parts,
        });
      }

      const inspection = await deps.storage.inspectUploadedObject({ scope, objectKey });
      if (!inspection.exists || inspection.sizeBytes <= 0) {
        await deps.store.updateMediaUploadIntentStatus(id, 'failed');
        throw new AppError(400, 'OBJECT_NOT_UPLOADED', 'Uploaded object not found in storage');
      }

      const maxBytes = Number(intent.maxSizeBytes);
      if (inspection.sizeBytes > maxBytes) {
        await deps.store.updateMediaUploadIntentStatus(id, 'failed');
        await deps.storage.deleteObject({ scope, objectKey }).catch(() => {});
        await deps.store.appendAuditLog({
          actorAdminId: ctx.adminId,
          sessionId: ctx.sessionId,
          action: 'admin.media.complete_rejected_size',
          targetType: 'media_upload_intents',
          targetId: id,
          result: 'denied',
          requestId: (res.locals.requestId as string) ?? null,
        });
        throw new AppError(400, 'OBJECT_TOO_LARGE', 'Uploaded object exceeded declared max size');
      }

      const detectedMime = detectMagicMime(inspection.headBytes);
      const expectedMime = String(intent.expectedMime);
      if (!detectedMime || detectedMime !== expectedMime) {
        await deps.store.updateMediaUploadIntentStatus(id, 'failed');
        await deps.storage.deleteObject({ scope, objectKey }).catch(() => {});
        await deps.store.appendAuditLog({
          actorAdminId: ctx.adminId,
          sessionId: ctx.sessionId,
          action: 'admin.media.mime_spoof_rejected',
          targetType: 'media_upload_intents',
          targetId: id,
          result: 'denied',
          requestId: (res.locals.requestId as string) ?? null,
          metadata: { expectedMime, detectedMime: detectedMime ?? 'unknown' },
        });
        throw new AppError(
          400,
          'MIME_MISMATCH',
          `Uploaded bytes do not match declared MIME ${expectedMime}`,
        );
      }

      const expectedChecksum = String(intent.checksumSha256 || '').toLowerCase();
      if (expectedChecksum && inspection.sha256Hex && inspection.sha256Hex !== expectedChecksum) {
        await deps.store.updateMediaUploadIntentStatus(id, 'failed');
        await deps.storage.deleteObject({ scope, objectKey }).catch(() => {});
        await deps.store.appendAuditLog({
          actorAdminId: ctx.adminId,
          sessionId: ctx.sessionId,
          action: 'admin.media.checksum_mismatch',
          targetType: 'media_upload_intents',
          targetId: id,
          result: 'denied',
          requestId: (res.locals.requestId as string) ?? null,
        });
        throw new AppError(
          400,
          'CHECKSUM_MISMATCH',
          'Uploaded object SHA-256 checksum does not match declared checksum',
        );
      }

      const bucketName = deps.storage.getBucketName(scope);
      const publicUrl = deps.storage.buildPublicUrl(scope, objectKey);
      const baseName = sanitizeDisplayFilename(objectKey.split('/').pop() || 'asset');

      const asset = await deps.store.completeMediaUploadIntentAtomic({
        intentId: id,
        bucketScope: scope,
        bucketName,
        objectKey,
        publicUrl,
        originalFilename: baseName,
        displayFilename: body.displayFilename || baseName,
        declaredMime: expectedMime,
        detectedMime,
        kind: inferMediaKind(detectedMime),
        sizeBytes: inspection.sizeBytes,
        originalBytes: null,
        checksumSha256: inspection.sha256Hex || expectedChecksum,
        width: body.width ?? null,
        height: body.height ?? null,
        durationSeconds: body.durationSeconds ?? null,
        altText: body.altText ?? '',
        compressionPreset:
          typeof intent.compressionPreset === 'string' ? intent.compressionPreset : null,
        uploadedBy: ctx.adminId,
      });

      await deps.store.appendAuditLog({
        actorAdminId: ctx.adminId,
        sessionId: ctx.sessionId,
        action: 'admin.media.completed',
        targetType: 'media_assets',
        targetId: String(asset.id),
        result: 'success',
        requestId: (res.locals.requestId as string) ?? null,
        metadata: { bucketScope: scope, sizeBytes: inspection.sizeBytes },
      });

      res.status(201).json({ data: { asset } });
    },
  );

  router.post(
    '/media/upload-intents/:id/abort',
    validateParams(z.object({ id: uuidSchema })),
    async (_req: Request, res: Response) => {
      requireConfiguredStorage();
      const ctx = res.locals.adminContext as AuthenticatedAdminContext;
      const { id } = res.locals.validatedParams as { id: string };
      const intent = await deps.store.getMediaUploadIntentById(id);
      if (!intent) {
        throw new NotFoundError('UPLOAD_INTENT_NOT_FOUND', 'Upload intent not found');
      }
      if (intent.isMultipart && intent.r2UploadId) {
        await deps.storage
          .abortMultipartUpload({
            scope: intent.bucketScope as 'public' | 'private',
            objectKey: String(intent.objectKey),
            uploadId: String(intent.r2UploadId),
          })
          .catch(() => {});
      }
      await deps.store.updateMediaUploadIntentStatus(id, 'aborted');
      await deps.store.appendAuditLog({
        actorAdminId: ctx.adminId,
        sessionId: ctx.sessionId,
        action: 'admin.media.intent_aborted',
        targetType: 'media_upload_intents',
        targetId: id,
        result: 'success',
        requestId: (res.locals.requestId as string) ?? null,
      });
      res.status(200).json({ data: { aborted: true } });
    },
  );

  router.patch(
    '/media/:id',
    validateParams(z.object({ id: uuidSchema })),
    validateBody(mediaAssetUpdateSchema),
    async (_req: Request, res: Response) => {
      const ctx = res.locals.adminContext as AuthenticatedAdminContext;
      const { id } = res.locals.validatedParams as { id: string };
      const body = res.locals.validatedBody as MediaAssetUpdateRequest;
      const asset = await deps.store.updateMediaAssetMetadata(id, body);
      if (!asset) {
        throw new NotFoundError('MEDIA_NOT_FOUND', 'Media asset not found');
      }
      await deps.store.appendAuditLog({
        actorAdminId: ctx.adminId,
        sessionId: ctx.sessionId,
        action: 'admin.media.updated',
        targetType: 'media_assets',
        targetId: id,
        result: 'success',
        requestId: (res.locals.requestId as string) ?? null,
      });
      res.status(200).json({ data: { asset } });
    },
  );

  router.get(
    '/media/:id/download-url',
    validateParams(z.object({ id: uuidSchema })),
    async (_req: Request, res: Response) => {
      requireConfiguredStorage();
      const ctx = res.locals.adminContext as AuthenticatedAdminContext;
      const { id } = res.locals.validatedParams as { id: string };
      const asset = await deps.store.getMediaAssetById(id);
      if (!asset) {
        throw new NotFoundError('MEDIA_NOT_FOUND', 'Media asset not found');
      }
      const ttlSeconds = 60;
      const url = await deps.storage.createSignedDownloadUrl({
        scope: asset.bucketScope as 'public' | 'private',
        objectKey: String(asset.objectKey),
        downloadFilename: String(asset.displayFilename || 'download'),
        ttlSeconds,
      });
      await deps.store.appendAuditLog({
        actorAdminId: ctx.adminId,
        sessionId: ctx.sessionId,
        action: 'admin.media.download_signed',
        targetType: 'media_assets',
        targetId: id,
        result: 'success',
        requestId: (res.locals.requestId as string) ?? null,
      });
      res.status(200).json({
        data: {
          url,
          expiresAt: new Date(Date.now() + ttlSeconds * 1000).toISOString(),
        },
      });
    },
  );

  router.delete(
    '/media/:id',
    validateParams(z.object({ id: uuidSchema })),
    async (req: Request, res: Response) => {
      const ctx = res.locals.adminContext as AuthenticatedAdminContext;
      const { id } = res.locals.validatedParams as { id: string };
      const asset = await deps.store.getMediaAssetById(id);
      if (!asset) {
        throw new NotFoundError('MEDIA_NOT_FOUND', 'Media asset not found');
      }

      const refs = await deps.store.getMediaAssetReferences(id);
      if (refs.total > 0) {
        throw new ConflictError(
          'MEDIA_REFERENCED',
          `Cannot delete asset while referenced (${refs.projectLinks} project links, ${refs.resumeVersions} resume versions). Detach references first.`,
        );
      }

      const hardPurge = req.query.purge === 'true' || asset.status === 'trashed';
      if (hardPurge) {
        const deleted = await deps.store.purgeMediaAsset(id);
        if (!deleted) {
          throw new NotFoundError('MEDIA_NOT_FOUND', 'Media asset not found');
        }
        await deps.store.enqueueOutboxEvent({
          eventType: 'media.object.delete',
          aggregateType: 'media_assets',
          aggregateId: id,
          idempotencyKey: `media.object.delete:${id}:${String(asset.objectKey)}`,
          payload: {
            bucketScope: asset.bucketScope,
            objectKey: asset.objectKey,
          },
        });
        await deps.store.appendAuditLog({
          actorAdminId: ctx.adminId,
          sessionId: ctx.sessionId,
          action: 'admin.media.purged',
          targetType: 'media_assets',
          targetId: id,
          result: 'success',
          requestId: (res.locals.requestId as string) ?? null,
        });
        res.status(200).json({ data: { purged: true } });
        return;
      }

      const trashed = await deps.store.trashMediaAsset(id);
      await deps.store.appendAuditLog({
        actorAdminId: ctx.adminId,
        sessionId: ctx.sessionId,
        action: 'admin.media.trashed',
        targetType: 'media_assets',
        targetId: id,
        result: 'success',
        requestId: (res.locals.requestId as string) ?? null,
      });
      res.status(200).json({ data: { asset: trashed } });
    },
  );

  router.post(
    '/media/:id/restore',
    validateParams(z.object({ id: uuidSchema })),
    async (_req: Request, res: Response) => {
      const ctx = res.locals.adminContext as AuthenticatedAdminContext;
      const { id } = res.locals.validatedParams as { id: string };
      const restored = await deps.store.restoreMediaAsset(id);
      if (!restored) {
        throw new NotFoundError('MEDIA_NOT_TRASHED', 'Trashed media asset not found');
      }
      await deps.store.appendAuditLog({
        actorAdminId: ctx.adminId,
        sessionId: ctx.sessionId,
        action: 'admin.media.restored',
        targetType: 'media_assets',
        targetId: id,
        result: 'success',
        requestId: (res.locals.requestId as string) ?? null,
      });
      res.status(200).json({ data: { asset: restored } });
    },
  );

  router.get('/resumes', async (_req: Request, res: Response) => {
    const items = await deps.store.listResumeVersions();
    res.status(200).json({ data: { items } });
  });

  router.post(
    '/resumes/activate',
    validateBody(mediaResumeActivateSchema),
    async (_req: Request, res: Response) => {
      const ctx = res.locals.adminContext as AuthenticatedAdminContext;
      const body = res.locals.validatedBody as MediaResumeActivateRequest;
      try {
        const version = await deps.store.activateResumeVersion({
          mediaAssetId: body.mediaAssetId,
          versionLabel: body.versionLabel,
          actorAdminId: ctx.adminId,
        });
        await deps.store.appendAuditLog({
          actorAdminId: ctx.adminId,
          sessionId: ctx.sessionId,
          action: 'admin.resume.activated',
          targetType: 'resume_versions',
          targetId: String(version.id),
          result: 'success',
          requestId: (res.locals.requestId as string) ?? null,
          metadata: { versionLabel: body.versionLabel },
        });
        res.status(200).json({ data: { version } });
      } catch (err) {
        if (err instanceof Error && err.message === 'RESUME_ASSET_INVALID') {
          throw new AppError(
            400,
            'RESUME_ASSET_INVALID',
            'Selected asset must be a ready public PDF media record',
          );
        }
        throw err;
      }
    },
  );

  router.get('/media/reconcile', async (_req: Request, res: Response) => {
    const tracked = await deps.store.listTrackedMediaObjectKeys();
    if (!deps.storage.isConfigured()) {
      res.status(200).json({
        data: {
          storageConfigured: false,
          totalR2Objects: 0,
          totalTrackedAssets: tracked.readyAssets.length,
          orphanObjects: [],
          missingDbObjects: [],
        },
      });
      return;
    }

    const [pubObjects, privObjects] = await Promise.all([
      deps.storage.listObjectKeys({ scope: 'public', prefix: '' }),
      deps.storage.listObjectKeys({ scope: 'private', prefix: '' }),
    ]);

    const pubSet = new Set(pubObjects);
    const privSet = new Set(privObjects);
    const orphanObjects: Array<{ scope: 'public' | 'private'; objectKey: string }> = [];

    for (const key of pubObjects) {
      if (!tracked.publicKeys.has(key)) orphanObjects.push({ scope: 'public', objectKey: key });
    }
    for (const key of privObjects) {
      if (!tracked.privateKeys.has(key)) orphanObjects.push({ scope: 'private', objectKey: key });
    }

    const missingDbObjects = tracked.readyAssets.filter((a) =>
      a.bucketScope === 'private' ? !privSet.has(a.objectKey) : !pubSet.has(a.objectKey),
    );

    res.status(200).json({
      data: {
        storageConfigured: true,
        totalR2Objects: pubObjects.length + privObjects.length,
        totalTrackedAssets: tracked.readyAssets.length,
        orphanObjects,
        missingDbObjects,
      },
    });
  });

  const requireFreshReauth =
    deps.authMiddleware?.requireFreshReauth ??
    ((_req: Request, _res: Response, next: () => void) => next());

  router.post(
    '/media/reconcile/purge-orphans',
    requireFreshReauth,
    validateBody(mediaReconcilePurgeSchema),
    async (_req: Request, res: Response) => {
      requireConfiguredStorage();
      const ctx = res.locals.adminContext as AuthenticatedAdminContext;
      const body = res.locals.validatedBody as MediaReconcilePurgeRequest;
      const tracked = await deps.store.listTrackedMediaObjectKeys();

      let deletedCount = 0;
      const skippedTracked: string[] = [];

      for (const item of body.keys) {
        const isTracked =
          item.scope === 'private'
            ? tracked.privateKeys.has(item.objectKey)
            : tracked.publicKeys.has(item.objectKey);
        if (isTracked) {
          skippedTracked.push(item.objectKey);
          continue;
        }
        await deps.storage.deleteObject({ scope: item.scope, objectKey: item.objectKey });
        deletedCount += 1;
      }

      await deps.store.appendAuditLog({
        actorAdminId: ctx.adminId,
        sessionId: ctx.sessionId,
        action: 'admin.media.orphans_purged',
        targetType: 'media_assets',
        result: 'success',
        requestId: (res.locals.requestId as string) ?? null,
        metadata: { deletedCount, skippedTrackedCount: skippedTracked.length },
      });

      res.status(200).json({ data: { deletedCount, skippedTracked } });
    },
  );

  return router;
}
