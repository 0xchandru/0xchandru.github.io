import { z } from 'zod';
import {
  availabilitySettingSchema,
  certificationClassificationSchema,
  editorialStateSchema,
  emailAckSettingSchema,
  optionalSafeHttpUrlSchema,
  projectStatusSchema,
  safeHttpUrlSchema,
  slugSchema,
  socialProviderSchema,
  uuidSchema,
} from './common.js';

export const adminProjectCreateSchema = z.object({
  slug: slugSchema,
  title: z.string().trim().min(1).max(160),
  subtitle: z.string().trim().max(240).default(''),
  category: z.string().trim().min(1).max(120),
  status: projectStatusSchema.default('completed'),
  editorialState: editorialStateSchema.default('draft'),
  summary: z.string().trim().min(1).max(500),
  problemMd: z.string().max(20000).default(''),
  solutionMd: z.string().max(20000).default(''),
  architectureMd: z.string().max(20000).default(''),
  implementationMd: z.string().max(20000).default(''),
  securityMd: z.string().max(20000).default(''),
  caseStudyMd: z.string().max(40000).default(''),
  highlights: z.array(z.string().trim().min(1).max(400)).max(20).default([]),
  techStack: z.array(z.string().trim().min(1).max(60)).max(30).default([]),
  integrations: z.array(z.string().trim().min(1).max(80)).max(30).default([]),
  githubUrl: optionalSafeHttpUrlSchema,
  liveUrl: optionalSafeHttpUrlSchema,
  ctaPrimaryLabel: z.string().trim().min(1).max(60).default('View Live'),
  ctaSecondaryLabel: z.string().trim().min(1).max(60).default('GitHub'),
  seoTitle: z.string().trim().max(120).nullable().optional(),
  seoDescription: z.string().trim().max(320).nullable().optional(),
  featured: z.boolean().default(false),
  sortOrder: z.number().int().min(0).max(10000).default(0),
});

export const adminProjectUpdateSchema = adminProjectCreateSchema.partial().extend({
  version: z.number().int().min(1),
  changeSummary: z.string().trim().max(240).optional(),
});

export const adminProjectReorderSchema = z.object({
  items: z
    .array(
      z.object({
        id: uuidSchema,
        sortOrder: z.number().int().min(0).max(10000),
      }),
    )
    .min(1)
    .max(200),
});

const adminExperienceBaseSchema = z.object({
  role: z.string().trim().min(1).max(140),
  employer: z.string().trim().min(1).max(140),
  employmentType: z.string().trim().max(80).default(''),
  location: z.string().trim().max(120).default(''),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
  isCurrent: z.boolean().default(false),
  summary: z.string().trim().max(2000).default(''),
  highlights: z.array(z.string().trim().min(1).max(400)).max(20).default([]),
  externalUrl: optionalSafeHttpUrlSchema,
  editorialState: editorialStateSchema.default('draft'),
  visible: z.boolean().default(false),
  sortOrder: z.number().int().min(0).max(10000).default(0),
});

export const adminExperienceCreateSchema = adminExperienceBaseSchema.superRefine((data, ctx) => {
  if (data.isCurrent && data.endDate) {
    ctx.addIssue({
      code: 'custom',
      message: 'Current role cannot specify an endDate',
      path: ['endDate'],
    });
  }
  if (data.endDate && data.endDate < data.startDate) {
    ctx.addIssue({
      code: 'custom',
      message: 'endDate must be on or after startDate',
      path: ['endDate'],
    });
  }
});

export const adminExperienceUpdateSchema = adminExperienceBaseSchema
  .partial()
  .extend({
    version: z.number().int().min(1),
  })
  .superRefine((data, ctx) => {
    if (data.isCurrent && data.endDate) {
      ctx.addIssue({
        code: 'custom',
        message: 'Current role cannot specify an endDate',
        path: ['endDate'],
      });
    }
    if (data.startDate && data.endDate && data.endDate < data.startDate) {
      ctx.addIssue({
        code: 'custom',
        message: 'endDate must be on or after startDate',
        path: ['endDate'],
      });
    }
  });

const adminCertificationBaseSchema = z.object({
  title: z.string().trim().min(1).max(180),
  issuer: z.string().trim().min(1).max(140),
  classification: certificationClassificationSchema,
  issueDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
  expiryDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
  credentialId: z.string().trim().max(140).nullable().optional(),
  credentialUrl: optionalSafeHttpUrlSchema,
  mediaAssetId: uuidSchema.nullable().optional(),
  description: z.string().trim().max(2000).default(''),
  editorialState: editorialStateSchema.default('published'),
  visible: z.boolean().default(true),
  sortOrder: z.number().int().min(0).max(10000).default(0),
});

export const adminCertificationCreateSchema = adminCertificationBaseSchema.superRefine(
  (data, ctx) => {
    if (data.issueDate && data.expiryDate && data.expiryDate < data.issueDate) {
      ctx.addIssue({
        code: 'custom',
        message: 'expiryDate must be on or after issueDate',
        path: ['expiryDate'],
      });
    }
  },
);

export const adminCertificationUpdateSchema = adminCertificationBaseSchema
  .partial()
  .extend({
    version: z.number().int().min(1),
  })
  .superRefine((data, ctx) => {
    if (data.issueDate && data.expiryDate && data.expiryDate < data.issueDate) {
      ctx.addIssue({
        code: 'custom',
        message: 'expiryDate must be on or after issueDate',
        path: ['expiryDate'],
      });
    }
  });

export const adminProfileUpdateSchema = z.object({
  fullName: z.string().trim().min(1).max(120).optional(),
  handle: z.string().trim().min(2).max(60).optional(),
  primaryRole: z.string().trim().min(2).max(120).optional(),
  secondaryPositioning: z.string().trim().min(2).max(160).optional(),
  location: z.string().trim().min(2).max(120).optional(),
  email: z.string().trim().email().max(160).optional(),
  tagline: z.string().trim().min(2).max(200).optional(),
  alternativeTagline: z.string().trim().max(200).optional(),
  heroSummary: z.string().trim().max(600).optional(),
  aboutMarkdown: z.string().trim().max(10000).optional(),
  version: z.number().int().min(1),
});

export const adminEducationUpdateSchema = z
  .object({
    degree: z.string().trim().min(1).max(160).optional(),
    institution: z.string().trim().min(1).max(160).optional(),
    university: z.string().trim().min(1).max(160).optional(),
    startYear: z.number().int().min(1990).max(2100).optional(),
    endYear: z.number().int().min(1990).max(2100).nullable().optional(),
    cgpa: z.string().trim().max(20).nullable().optional(),
    description: z.string().trim().max(2000).optional(),
    published: z.boolean().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.startYear && data.endYear && data.endYear < data.startYear) {
      ctx.addIssue({
        code: 'custom',
        message: 'endYear must be >= startYear',
        path: ['endYear'],
      });
    }
  });

export const adminSkillCreateSchema = z.object({
  groupId: uuidSchema,
  name: z.string().trim().min(1).max(80),
  categoryKey: z.enum(['languages', 'frontend', 'backend', 'databases', 'tools']),
  iconClass: z.string().trim().max(120).default('fa-solid fa-code'),
  sortOrder: z.number().int().min(0).max(1000).default(0),
  published: z.boolean().default(true),
});

export const adminSkillUpdateSchema = adminSkillCreateSchema.partial();

export const adminSocialLinkUpdateSchema = z
  .object({
    provider: socialProviderSchema,
    label: z.string().trim().min(1).max(60),
    url: z.union([safeHttpUrlSchema, z.literal('')]),
    iconUrl: z.union([safeHttpUrlSchema, z.literal('')]).default(''),
    enabled: z.boolean(),
    showInHeader: z.boolean().default(false),
    showInFooter: z.boolean().default(true),
    showInContact: z.boolean().default(true),
    sortOrder: z.number().int().min(0).max(1000),
  })
  .refine((data) => !data.enabled || data.url.trim().length > 0, {
    message: 'Enabled social link must include a valid URL',
    path: ['url'],
  });

export const adminSocialLinkCreateSchema = adminSocialLinkUpdateSchema;

export const adminSocialLinksReorderSchema = z.object({
  items: z
    .array(
      z.object({
        provider: socialProviderSchema,
        sortOrder: z.number().int().min(0).max(1000),
      }),
    )
    .min(1)
    .max(50),
});

export const runtimeControlsSchema = z.object({
  resendInboundEnabled: z.boolean(),
  gmailIntegrationEnabled: z.boolean(),
  crossSiteCookieMode: z.boolean(),
  inlineOutboxPoller: z.boolean(),
});

export const analyticsConfigSchema = z.object({
  enabled: z.boolean(),
  respectDnt: z.boolean(),
});

export const adminSiteSettingsUpdateSchema = z.object({
  availability: availabilitySettingSchema.optional(),
  emailAck: emailAckSettingSchema.optional(),
  announcement: z
    .object({
      enabled: z.boolean(),
      text: z.string().trim().max(240),
      href: z.union([safeHttpUrlSchema, z.literal('')]).default(''),
    })
    .optional(),
  runtimeControls: runtimeControlsSchema.optional(),
  analyticsConfig: analyticsConfigSchema.optional(),
});

export type RuntimeControlsSetting = z.infer<typeof runtimeControlsSchema>;
export type AnalyticsConfigSetting = z.infer<typeof analyticsConfigSchema>;

export const adminContactEnquiryUpdateSchema = z.object({
  status: z.enum(['new', 'read', 'replied', 'archived', 'spam']).optional(),
  adminNotes: z.string().max(4000).optional(),
});

export const adminSessionListItemSchema = z.object({
  id: uuidSchema,
  userAgentSummary: z.string(),
  lastSeenAt: z.string(),
  lastReauthenticatedAt: z.string(),
  idleExpiresAt: z.string(),
  absoluteExpiresAt: z.string(),
  revokedAt: z.string().nullable(),
  createdAt: z.string(),
  isCurrent: z.boolean(),
});

export const adminAuditLogItemSchema = z.object({
  id: uuidSchema,
  actorAdminId: uuidSchema.nullable(),
  sessionId: uuidSchema.nullable(),
  action: z.string(),
  targetType: z.string(),
  targetId: z.string().nullable(),
  result: z.enum(['success', 'denied', 'failure']),
  requestId: z.string().nullable(),
  metadata: z.record(z.string(), z.unknown()),
  createdAt: z.string(),
});

export const adminOverviewResponseSchema = z.object({
  counts: z.object({
    publishedProjects: z.number().int(),
    draftProjects: z.number().int(),
    featuredProjects: z.number().int(),
    publishedExperiences: z.number().int(),
    publishedCertifications: z.number().int(),
    unreadEnquiries: z.number().int(),
    publicMediaBytes: z.number().int(),
    deadLetterJobs: z.number().int(),
  }),
  availability: availabilitySettingSchema,
});

export type AdminProjectCreate = z.infer<typeof adminProjectCreateSchema>;
export type AdminProjectUpdate = z.infer<typeof adminProjectUpdateSchema>;
export type AdminExperienceCreate = z.infer<typeof adminExperienceCreateSchema>;
export type AdminExperienceUpdate = z.infer<typeof adminExperienceUpdateSchema>;
export type AdminCertificationCreate = z.infer<typeof adminCertificationCreateSchema>;
export type AdminCertificationUpdate = z.infer<typeof adminCertificationUpdateSchema>;
export type AdminProfileUpdate = z.infer<typeof adminProfileUpdateSchema>;
export type AdminEducationUpdate = z.infer<typeof adminEducationUpdateSchema>;
export type AdminSkillCreate = z.infer<typeof adminSkillCreateSchema>;
export type AdminSkillUpdate = z.infer<typeof adminSkillUpdateSchema>;
export type AdminSocialLinkUpdate = z.infer<typeof adminSocialLinkUpdateSchema>;
export type AdminSocialLinkCreate = z.infer<typeof adminSocialLinkCreateSchema>;
export type AdminSocialLinksReorder = z.infer<typeof adminSocialLinksReorderSchema>;
