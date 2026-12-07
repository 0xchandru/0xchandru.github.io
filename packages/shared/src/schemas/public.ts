import { z } from 'zod';
import {
  availabilitySettingSchema,
  certificationClassificationSchema,
  projectStatusSchema,
  slugSchema,
  socialProviderSchema,
  uuidSchema,
} from './common.js';

export const publicEducationItemSchema = z.object({
  id: uuidSchema,
  degree: z.string(),
  institution: z.string(),
  university: z.string(),
  startYear: z.number().int(),
  endYear: z.number().int().nullable(),
  cgpa: z.string().nullable(),
  description: z.string(),
});

export const publicSkillItemSchema = z.object({
  id: uuidSchema,
  name: z.string(),
  categoryKey: z.string(),
  iconClass: z.string(),
});

export const publicSkillGroupSchema = z.object({
  id: uuidSchema,
  slug: z.string(),
  name: z.string(),
  description: z.string(),
  isSecondaryEdge: z.boolean(),
  skills: z.array(publicSkillItemSchema),
});

export const publicProfileResponseSchema = z.object({
  profile: z.object({
    fullName: z.string(),
    handle: z.string(),
    primaryRole: z.string(),
    secondaryPositioning: z.string(),
    location: z.string(),
    email: z.string().email(),
    tagline: z.string(),
    alternativeTagline: z.string(),
    heroSummary: z.string(),
    aboutMarkdown: z.string(),
  }),
  education: z.array(publicEducationItemSchema),
  skillGroups: z.array(publicSkillGroupSchema),
});

export const publicProjectItemSchema = z.object({
  id: uuidSchema,
  slug: slugSchema,
  title: z.string(),
  subtitle: z.string(),
  category: z.string(),
  status: projectStatusSchema,
  summary: z.string(),
  highlights: z.array(z.string()),
  techStack: z.array(z.string()),
  integrations: z.array(z.string()),
  githubUrl: z.string().nullable(),
  liveUrl: z.string().nullable(),
  ctaPrimaryLabel: z.string(),
  ctaSecondaryLabel: z.string(),
  coverImageUrl: z.string().nullable(),
  coverImageAlt: z.string(),
  featured: z.boolean(),
  sortOrder: z.number().int(),
  publishedAt: z.string().nullable(),
});

export const publicProjectDetailSchema = publicProjectItemSchema.extend({
  problemMd: z.string(),
  solutionMd: z.string(),
  architectureMd: z.string(),
  implementationMd: z.string(),
  securityMd: z.string(),
  caseStudyMd: z.string(),
  seoTitle: z.string().nullable(),
  seoDescription: z.string().nullable(),
  canonicalPath: z.string().nullable(),
  galleryUrls: z.array(z.string()).default([]),
  demoVideoUrl: z.string().nullable().default(null),
  redirectToSlug: z.string().nullable().optional(),
});

export const publicProjectsResponseSchema = z.object({
  items: z.array(publicProjectItemSchema),
  nextCursor: z.string().nullable(),
});

export const publicExperienceItemSchema = z.object({
  id: uuidSchema,
  role: z.string(),
  employer: z.string(),
  employmentType: z.string(),
  location: z.string(),
  startDate: z.string(),
  endDate: z.string().nullable(),
  isCurrent: z.boolean(),
  summary: z.string(),
  highlights: z.array(z.string()),
  externalUrl: z.string().nullable(),
});

export const publicCertificationItemSchema = z.object({
  id: uuidSchema,
  title: z.string(),
  issuer: z.string(),
  classification: certificationClassificationSchema,
  issueDate: z.string().nullable(),
  expiryDate: z.string().nullable(),
  credentialId: z.string().nullable(),
  credentialUrl: z.string().nullable(),
  imageUrl: z.string().nullable().default(null),
  description: z.string(),
});

export const publicSocialLinkItemSchema = z.object({
  provider: socialProviderSchema,
  label: z.string(),
  url: z.string(),
  iconKey: z.string(),
  iconUrl: z.string().default(''),
  showInHeader: z.boolean(),
  showInFooter: z.boolean(),
  showInContact: z.boolean(),
  sortOrder: z.number().int(),
});

export const publicSiteSettingsResponseSchema = z.object({
  availability: availabilitySettingSchema,
  socialLinks: z.array(publicSocialLinkItemSchema),
  resume: z.object({
    url: z.string().nullable(),
    updatedLabel: z.string().nullable(),
  }),
  announcement: z.object({
    enabled: z.boolean(),
    text: z.string(),
    href: z.string(),
  }),
});

export const contactSubmissionRequestSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(100),
  email: z.string().trim().email('Valid email is required').max(160),
  purpose: z.string().trim().min(1).max(100).default('General Inquiry'),
  subject: z.string().trim().max(150).optional(),
  company: z.string().trim().max(120).optional(),
  message: z.string().trim().min(5, 'Message must be at least 5 characters').max(3000),
  sourcePage: z.string().trim().max(200).default('/'),
  turnstileToken: z.string().trim().max(4096).optional(),
  _gotcha: z.string().max(200).optional(),
});

export const contactSubmissionResponseSchema = z.object({
  accepted: z.literal(true),
  enquiryId: uuidSchema.nullable(),
  message: z.string(),
});

export const analyticsEventRequestSchema = z.object({
  eventType: z.enum([
    'page_view',
    'project_open',
    'project_view',
    'github_click',
    'live_click',
    'resume_download',
    'contact_submit',
    'social_click',
  ]),
  path: z.string().trim().min(1).max(255),
  projectSlug: z.string().trim().max(120).optional(),
  referrerHost: z.string().trim().max(255).optional(),
  deviceCategory: z.enum(['desktop', 'tablet', 'mobile', 'other']).default('other'),
  consentState: z.enum(['essential_only', 'granted', 'opted_out']).default('essential_only'),
});

export type PublicProjectItem = z.infer<typeof publicProjectItemSchema>;
export type PublicProjectDetail = z.infer<typeof publicProjectDetailSchema>;
export type PublicSiteSettings = z.infer<typeof publicSiteSettingsResponseSchema>;
export type ContactSubmissionRequest = z.infer<typeof contactSubmissionRequestSchema>;
export type AnalyticsEventRequest = z.infer<typeof analyticsEventRequestSchema>;
