import { z } from 'zod';

export const analyticsWindowQuerySchema = z.object({
  days: z.coerce
    .number()
    .int()
    .refine(
      (v): v is 1 | 7 | 30 | 90 => v === 1 || v === 7 || v === 30 || v === 90,
      'days must be 1, 7, 30, or 90',
    )
    .default(30),
});

export const auditLogFilterQuerySchema = z.object({
  action: z.string().trim().max(120).optional(),
  targetType: z.string().trim().max(120).optional(),
  result: z.enum(['all', 'success', 'denied', 'failure']).default('all'),
  search: z.string().trim().max(160).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(100),
});

export const integrationTestRequestSchema = z.object({
  provider: z.enum(['supabase', 'r2', 'resend', 'turnstile']),
});

export const maintenanceRunRequestSchema = z.object({
  analyticsRetentionDays: z.coerce.number().int().min(30).max(730).default(180),
});

export type AnalyticsWindowQuery = z.infer<typeof analyticsWindowQuerySchema>;
export type AuditLogFilterQuery = z.infer<typeof auditLogFilterQuerySchema>;
export type IntegrationTestRequest = z.infer<typeof integrationTestRequestSchema>;
export type MaintenanceRunRequest = z.infer<typeof maintenanceRunRequestSchema>;
