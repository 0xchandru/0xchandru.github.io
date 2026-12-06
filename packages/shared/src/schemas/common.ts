import { z } from 'zod';

const ALLOWED_EXTERNAL_PROTOCOLS = new Set(['https:', 'http:']);

export function isSafeHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return ALLOWED_EXTERNAL_PROTOCOLS.has(parsed.protocol);
  } catch {
    return false;
  }
}

export const safeHttpUrlSchema = z
  .string()
  .trim()
  .max(2048)
  .refine(isSafeHttpUrl, { message: 'Must be a valid http or https URL' });

export const optionalSafeHttpUrlSchema = z
  .union([safeHttpUrlSchema, z.literal(''), z.null()])
  .optional()
  .transform((val) => (val === '' ? null : (val ?? null)));

export const uuidSchema = z.uuid();

export const isoTimestampSchema = z.iso.datetime({ offset: true });

export const slugSchema = z
  .string()
  .trim()
  .min(1)
  .max(120)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Slug must be lowercase alphanumeric with hyphens');

export const projectStatusSchema = z.enum(['completed', 'ongoing', 'lab']);
export const editorialStateSchema = z.enum(['draft', 'review', 'published', 'archived']);
export const certificationClassificationSchema = z.enum([
  'certification',
  'course',
  'learning_path',
  'workshop',
  'other',
]);

export const BUILT_IN_SOCIAL_PROVIDERS = [
  'github',
  'linkedin',
  'instagram',
  'whatsapp',
  'telegram',
  'x',
  'youtube',
  'discord',
  'tryhackme',
  'gitlab',
  'facebook',
  'threads',
  'website',
] as const;

export const socialProviderSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(
    /^[a-z0-9][a-z0-9_-]{0,48}$/,
    'Platform key must be lowercase alphanumeric with hyphens or underscores',
  );

export const availabilitySettingSchema = z.object({
  enabled: z.boolean(),
  label: z.string().trim().min(1).max(80),
});

export const emailAckSettingSchema = z.object({
  enabled: z.boolean(),
});

export const cursorPaginationQuerySchema = z.object({
  cursor: z.string().trim().min(1).max(256).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const healthResponseSchema = z.object({
  status: z.literal('ok'),
  service: z.string(),
  version: z.string(),
  timestamp: z.string(),
});

export const apiErrorSchema = z.object({
  type: z.string(),
  title: z.string(),
  status: z.number().int(),
  detail: z.string().optional(),
  code: z.string(),
  requestId: z.string(),
});

export type ProjectStatus = z.infer<typeof projectStatusSchema>;
export type EditorialState = z.infer<typeof editorialStateSchema>;
export type CertificationClassification = z.infer<typeof certificationClassificationSchema>;
export type SocialProvider = z.infer<typeof socialProviderSchema>;
export type ApiErrorResponse = z.infer<typeof apiErrorSchema>;
