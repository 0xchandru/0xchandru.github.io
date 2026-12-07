import { z } from 'zod';
import { slugSchema, uuidSchema } from './common.js';

export const compressionPresetSchema = z.enum([
  'project-cover',
  'gallery-hd',
  'card-thumb',
  'avatar-square',
  'hero-banner',
  'original-preserve',
]);

export type CompressionPreset = z.infer<typeof compressionPresetSchema>;

export interface ImageOptimizationProfile {
  preset: CompressionPreset;
  maxLongEdge: number | null;
  outputMime: 'image/webp' | null;
  quality: number | null;
  description: string;
}

export const IMAGE_OPTIMIZATION_PROFILES: Record<CompressionPreset, ImageOptimizationProfile> = {
  'project-cover': {
    preset: 'project-cover',
    maxLongEdge: 1280,
    outputMime: 'image/webp',
    quality: 0.84,
    description: 'Project card cover (1280px WebP)',
  },
  'gallery-hd': {
    preset: 'gallery-hd',
    maxLongEdge: 1600,
    outputMime: 'image/webp',
    quality: 0.85,
    description: 'Case-study gallery (1600px WebP)',
  },
  'card-thumb': {
    preset: 'card-thumb',
    maxLongEdge: 640,
    outputMime: 'image/webp',
    quality: 0.8,
    description: 'Thumbnail preview (640px WebP)',
  },
  'avatar-square': {
    preset: 'avatar-square',
    maxLongEdge: 512,
    outputMime: 'image/webp',
    quality: 0.85,
    description: 'Avatar portrait (512px WebP)',
  },
  'hero-banner': {
    preset: 'hero-banner',
    maxLongEdge: 1600,
    outputMime: 'image/webp',
    quality: 0.85,
    description: 'Wide hero banner (1600px WebP)',
  },
  'original-preserve': {
    preset: 'original-preserve',
    maxLongEdge: null,
    outputMime: null,
    quality: null,
    description: 'Preserve source dimensions and bytes',
  },
};

export const MEDIA_ACCEPTED_MIMES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/avif',
  'image/gif',
  'video/mp4',
  'video/webm',
  'application/pdf',
] as const;

export const mediaMimeSchema = z.enum(MEDIA_ACCEPTED_MIMES);
export const mediaBucketScopeSchema = z.enum(['public', 'private']);
export const mediaCategorySchema = z.enum([
  'project_cover',
  'project_gallery',
  'project_demo',
  'profile_avatar',
  'social_icon',
  'certificate',
  'resume_pdf',
  'email_attachment',
]);

export const MEDIA_CATEGORY_QUOTAS_BYTES: Record<z.infer<typeof mediaCategorySchema>, number> = {
  project_cover: 15 * 1024 * 1024,
  project_gallery: 20 * 1024 * 1024,
  project_demo: 100 * 1024 * 1024,
  profile_avatar: 8 * 1024 * 1024,
  social_icon: 5 * 1024 * 1024,
  certificate: 15 * 1024 * 1024,
  resume_pdf: 15 * 1024 * 1024,
  email_attachment: 25 * 1024 * 1024,
};

export const MEDIA_TOTAL_QUOTA_BYTES = 1024 * 1024 * 1024; // 1 GiB practical portfolio limit

export function inferMediaKind(mime: string): 'image' | 'video' | 'pdf' | 'attachment' | 'other' {
  if (mime.startsWith('image/')) return 'image';
  if (mime.startsWith('video/')) return 'video';
  if (mime === 'application/pdf') return 'pdf';
  return 'other';
}

export function sanitizeDisplayFilename(filename: string): string {
  const base = filename.split(/[\\/]/).pop() || 'file';
  const cleaned = base
    .replace(/[^\w.\- ]+/g, '_')
    .replace(/\s+/g, '_')
    .slice(0, 120);
  return cleaned || 'asset';
}

export const mediaUploadIntentRequestSchema = z
  .object({
    bucketScope: mediaBucketScopeSchema,
    category: mediaCategorySchema,
    filename: z.string().trim().min(1).max(200),
    declaredMime: mediaMimeSchema,
    sizeBytes: z
      .number()
      .int()
      .min(1)
      .max(100 * 1024 * 1024),
    originalBytes: z
      .number()
      .int()
      .min(1)
      .max(200 * 1024 * 1024)
      .nullable()
      .optional(),
    checksumSha256: z
      .string()
      .trim()
      .regex(/^[a-f0-9]{64}$/i, 'SHA-256 checksum must be 64 hex characters')
      .optional()
      .default(''),
    preset: compressionPresetSchema.default('project-cover'),
    width: z.number().int().min(1).max(16384).nullable().optional(),
    height: z.number().int().min(1).max(16384).nullable().optional(),
    durationSeconds: z.number().min(0).max(3600).nullable().optional(),
    isMultipart: z.boolean().default(false),
    partCount: z.number().int().min(1).max(100).optional(),
    projectSlug: slugSchema.optional(),
    altText: z.string().trim().max(400).default(''),
  })
  .superRefine((data, ctx) => {
    const quota = MEDIA_CATEGORY_QUOTAS_BYTES[data.category];
    if (data.sizeBytes > quota) {
      ctx.addIssue({
        code: 'custom',
        message: `File size exceeds maximum limit for ${data.category} (${Math.round(quota / (1024 * 1024))} MB)`,
        path: ['sizeBytes'],
      });
    }
    if (data.category === 'resume_pdf') {
      if (data.declaredMime !== 'application/pdf') {
        ctx.addIssue({
          code: 'custom',
          message: 'Resume upload must be application/pdf',
          path: ['declaredMime'],
        });
      }
      if (data.bucketScope !== 'public') {
        ctx.addIssue({
          code: 'custom',
          message: 'Public resume must target public bucketScope',
          path: ['bucketScope'],
        });
      }
    }
    if (data.category === 'email_attachment' && data.bucketScope !== 'private') {
      ctx.addIssue({
        code: 'custom',
        message: 'Email attachments must stay in private bucketScope',
        path: ['bucketScope'],
      });
    }
    if (data.isMultipart && (!data.partCount || data.partCount < 2)) {
      ctx.addIssue({
        code: 'custom',
        message: 'Multipart upload requires partCount >= 2',
        path: ['partCount'],
      });
    }
  });

export const mediaUploadCompleteSchema = z.object({
  parts: z
    .array(
      z.object({
        partNumber: z.number().int().min(1).max(100),
        etag: z.string().trim().min(1).max(200),
      }),
    )
    .optional(),
  altText: z.string().trim().max(400).optional(),
  displayFilename: z.string().trim().min(1).max(140).optional(),
  width: z.number().int().min(1).max(16384).nullable().optional(),
  height: z.number().int().min(1).max(16384).nullable().optional(),
  durationSeconds: z.number().min(0).max(3600).nullable().optional(),
});

export const mediaAssetUpdateSchema = z.object({
  altText: z.string().trim().max(400).optional(),
  displayFilename: z.string().trim().min(1).max(140).optional(),
});

export const mediaResumeActivateSchema = z.object({
  mediaAssetId: uuidSchema,
  versionLabel: z.string().trim().min(1).max(80),
});

export const projectMediaAttachSchema = z.object({
  mediaAssetId: uuidSchema,
  role: z.enum(['cover', 'gallery', 'demo_video', 'attachment']).default('cover'),
  caption: z.string().trim().max(240).default(''),
  altText: z.string().trim().max(400).default(''),
  sortOrder: z.number().int().min(0).max(1000).default(0),
});

export const mediaReconcilePurgeSchema = z.object({
  keys: z
    .array(
      z.object({
        scope: mediaBucketScopeSchema,
        objectKey: z.string().trim().min(1).max(320),
      }),
    )
    .min(1)
    .max(50),
});

export type MediaUploadIntentRequest = z.infer<typeof mediaUploadIntentRequestSchema>;
export type MediaUploadCompleteRequest = z.infer<typeof mediaUploadCompleteSchema>;
export type MediaAssetUpdateRequest = z.infer<typeof mediaAssetUpdateSchema>;
export type MediaResumeActivateRequest = z.infer<typeof mediaResumeActivateSchema>;
export type ProjectMediaAttachRequest = z.infer<typeof projectMediaAttachSchema>;
export type MediaReconcilePurgeRequest = z.infer<typeof mediaReconcilePurgeSchema>;
