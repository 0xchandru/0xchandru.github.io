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

const adminProjectPatchSchema = z.object({
  slug: slugSchema,
  title: z.string().trim().min(1).max(160),
  subtitle: z.string().trim().max(240),
  category: z.string().trim().min(1).max(120),
  status: projectStatusSchema,
  editorialState: editorialStateSchema,
  summary: z.string().trim().min(1).max(500),
  problemMd: z.string().max(20000),
  solutionMd: z.string().max(20000),
  architectureMd: z.string().max(20000),
  implementationMd: z.string().max(20000),
  securityMd: z.string().max(20000),
  caseStudyMd: z.string().max(40000),
  highlights: z.array(z.string().trim().min(1).max(400)).max(20),
  techStack: z.array(z.string().trim().min(1).max(60)).max(30),
  integrations: z.array(z.string().trim().min(1).max(80)).max(30),
  githubUrl: optionalSafeHttpUrlSchema,
  liveUrl: optionalSafeHttpUrlSchema,
  ctaPrimaryLabel: z.string().trim().min(1).max(60),
  ctaSecondaryLabel: z.string().trim().min(1).max(60),
  seoTitle: z.string().trim().max(120).nullable().optional(),
  seoDescription: z.string().trim().max(320).nullable().optional(),
  featured: z.boolean(),
  sortOrder: z.number().int().min(0).max(10000),
});

export const adminProjectCreateSchema = adminProjectPatchSchema.extend({
  subtitle: adminProjectPatchSchema.shape.subtitle.default(''),
  status: projectStatusSchema.default('completed'),
  editorialState: editorialStateSchema.default('draft'),
  problemMd: adminProjectPatchSchema.shape.problemMd.default(''),
  solutionMd: adminProjectPatchSchema.shape.solutionMd.default(''),
  architectureMd: adminProjectPatchSchema.shape.architectureMd.default(''),
  implementationMd: adminProjectPatchSchema.shape.implementationMd.default(''),
  securityMd: adminProjectPatchSchema.shape.securityMd.default(''),
  caseStudyMd: adminProjectPatchSchema.shape.caseStudyMd.default(''),
  highlights: adminProjectPatchSchema.shape.highlights.default([]),
  techStack: adminProjectPatchSchema.shape.techStack.default([]),
  integrations: adminProjectPatchSchema.shape.integrations.default([]),
  ctaPrimaryLabel: adminProjectPatchSchema.shape.ctaPrimaryLabel.default('View Live'),
  ctaSecondaryLabel: adminProjectPatchSchema.shape.ctaSecondaryLabel.default('GitHub'),
  featured: z.boolean().default(false),
  sortOrder: adminProjectPatchSchema.shape.sortOrder.default(0),
});

export const adminProjectUpdateSchema = adminProjectPatchSchema.partial().extend({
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

export const adminExperienceReorderSchema = adminProjectReorderSchema;
export const adminCertificationReorderSchema = adminProjectReorderSchema;

const adminExperiencePatchSchema = z.object({
  role: z.string().trim().min(1).max(140),
  employer: z.string().trim().min(1).max(140),
  employmentType: z.string().trim().max(80),
  location: z.string().trim().max(120),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
  isCurrent: z.boolean(),
  summary: z.string().trim().max(2000),
  highlights: z.array(z.string().trim().min(1).max(400)).max(20),
  externalUrl: optionalSafeHttpUrlSchema,
  editorialState: editorialStateSchema,
  visible: z.boolean(),
  sortOrder: z.number().int().min(0).max(10000),
});

const adminExperienceBaseSchema = adminExperiencePatchSchema.extend({
  employmentType: adminExperiencePatchSchema.shape.employmentType.default(''),
  location: adminExperiencePatchSchema.shape.location.default(''),
  isCurrent: z.boolean().default(false),
  summary: adminExperiencePatchSchema.shape.summary.default(''),
  highlights: adminExperiencePatchSchema.shape.highlights.default([]),
  editorialState: editorialStateSchema.default('draft'),
  visible: z.boolean().default(false),
  sortOrder: adminExperiencePatchSchema.shape.sortOrder.default(0),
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

export const adminExperienceUpdateSchema = adminExperiencePatchSchema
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

const adminCertificationPatchSchema = z.object({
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
  description: z.string().trim().max(2000),
  editorialState: editorialStateSchema,
  visible: z.boolean(),
  sortOrder: z.number().int().min(0).max(10000),
});

const adminCertificationBaseSchema = adminCertificationPatchSchema.extend({
  description: adminCertificationPatchSchema.shape.description.default(''),
  editorialState: editorialStateSchema.default('published'),
  visible: z.boolean().default(true),
  sortOrder: adminCertificationPatchSchema.shape.sortOrder.default(0),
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

export const adminCertificationUpdateSchema = adminCertificationPatchSchema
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

export const adminPreferencesSchema = z.object({
  displayTimezone: z.string().trim().min(2).max(64).default('Asia/Kolkata'),
  reducedMotionOverride: z.enum(['system', 'reduce', 'no-preference']).default('system'),
  notifyOnEnquiry: z.boolean().default(true),
  notifyOnSecurityAlert: z.boolean().default(true),
  compactDensity: z.boolean().default(false),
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
  adminPreferences: adminPreferencesSchema.optional(),
});

export type RuntimeControlsSetting = z.infer<typeof runtimeControlsSchema>;
export type AnalyticsConfigSetting = z.infer<typeof analyticsConfigSchema>;
export type AdminPreferencesSetting = z.infer<typeof adminPreferencesSchema>;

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
