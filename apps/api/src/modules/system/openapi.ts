import {
  adminOverviewResponseSchema,
  adminProjectCreateSchema,
  adminProjectUpdateSchema,
  adminSiteSettingsUpdateSchema,
  adminSocialLinkUpdateSchema,
  analyticsEventRequestSchema,
  authChangePasswordRequestSchema,
  authLoginChallengeResponseSchema,
  authLoginRequestSchema,
  authSessionResponseSchema,
  authVerifyOtpRequestSchema,
  contactSubmissionRequestSchema,
  contactSubmissionResponseSchema,
  healthResponseSchema,
  publicProfileResponseSchema,
  publicProjectsResponseSchema,
  publicSiteSettingsResponseSchema,
} from '@portfolio/shared';
import { z } from 'zod';

function schemaRef(schema: z.ZodType) {
  return z.toJSONSchema(schema, { unrepresentable: 'any' });
}

export function buildOpenApiDocument() {
  return {
    openapi: '3.1.0',
    info: {
      title: '0xchandru Portfolio Platform API',
      version: '1.0.0',
      description: 'Versioned /v1 contracts generated from @portfolio/shared Zod schemas.',
    },
    servers: [{ url: '/v1' }],
    paths: {
      '/health': {
        get: {
          summary: 'API liveness check',
          responses: {
            '200': {
              description: 'Healthy',
              content: { 'application/json': { schema: schemaRef(healthResponseSchema) } },
            },
          },
        },
      },
      '/public/profile': {
        get: {
          summary: 'Canonical public profile, education, and skills',
          responses: {
            '200': {
              description: 'Profile payload',
              content: { 'application/json': { schema: schemaRef(publicProfileResponseSchema) } },
            },
          },
        },
      },
      '/public/projects': {
        get: {
          summary: 'Published public projects',
          responses: {
            '200': {
              description: 'Project list',
              content: { 'application/json': { schema: schemaRef(publicProjectsResponseSchema) } },
            },
          },
        },
      },
      '/public/site-settings': {
        get: {
          summary: 'Public availability, enabled socials, resume, announcement',
          responses: {
            '200': {
              description: 'Site settings',
              content: {
                'application/json': { schema: schemaRef(publicSiteSettingsResponseSchema) },
              },
            },
          },
        },
      },
      '/public/contact': {
        post: {
          summary: 'Submit public contact enquiry',
          requestBody: {
            required: true,
            content: {
              'application/json': { schema: schemaRef(contactSubmissionRequestSchema) },
            },
          },
          responses: {
            '201': {
              description: 'Enquiry persisted',
              content: {
                'application/json': { schema: schemaRef(contactSubmissionResponseSchema) },
              },
            },
          },
        },
      },
      '/public/analytics/events': {
        post: {
          summary: 'Record privacy-safe analytics event',
          requestBody: {
            required: true,
            content: { 'application/json': { schema: schemaRef(analyticsEventRequestSchema) } },
          },
          responses: { '202': { description: 'Accepted' } },
        },
      },
      '/auth/login': {
        post: {
          summary: 'Step 1: Verify password and issue email OTP challenge',
          requestBody: {
            required: true,
            content: { 'application/json': { schema: schemaRef(authLoginRequestSchema) } },
          },
          responses: {
            '200': {
              description: 'Pending OTP challenge',
              content: {
                'application/json': { schema: schemaRef(authLoginChallengeResponseSchema) },
              },
            },
          },
        },
      },
      '/auth/verify-otp': {
        post: {
          summary: 'Step 2: Verify email OTP and set opaque session cookie',
          requestBody: {
            required: true,
            content: { 'application/json': { schema: schemaRef(authVerifyOtpRequestSchema) } },
          },
          responses: {
            '200': {
              description: 'Authenticated application session',
              content: { 'application/json': { schema: schemaRef(authSessionResponseSchema) } },
            },
          },
        },
      },
      '/auth/change-password': {
        post: {
          summary: 'Change admin password with current password and fresh OTP',
          requestBody: {
            required: true,
            content: {
              'application/json': { schema: schemaRef(authChangePasswordRequestSchema) },
            },
          },
          responses: { '200': { description: 'Password updated' } },
        },
      },
      '/admin/overview': {
        get: {
          summary: 'Admin overview counts',
          responses: {
            '200': {
              description: 'Overview metrics',
              content: { 'application/json': { schema: schemaRef(adminOverviewResponseSchema) } },
            },
          },
        },
      },
      '/admin/projects': {
        post: {
          summary: 'Create project draft',
          requestBody: {
            required: true,
            content: { 'application/json': { schema: schemaRef(adminProjectCreateSchema) } },
          },
          responses: { '201': { description: 'Project created' } },
        },
      },
      '/admin/projects/{id}': {
        patch: {
          summary: 'Update project with optimistic version check',
          requestBody: {
            required: true,
            content: { 'application/json': { schema: schemaRef(adminProjectUpdateSchema) } },
          },
          responses: { '200': { description: 'Project updated' } },
        },
      },
      '/admin/social-links': {
        put: {
          summary: 'Update social provider slot',
          requestBody: {
            required: true,
            content: { 'application/json': { schema: schemaRef(adminSocialLinkUpdateSchema) } },
          },
          responses: { '200': { description: 'Social link updated' } },
        },
      },
      '/admin/settings': {
        patch: {
          summary: 'Update site settings (availability, emailAck, announcement)',
          requestBody: {
            required: true,
            content: { 'application/json': { schema: schemaRef(adminSiteSettingsUpdateSchema) } },
          },
          responses: { '200': { description: 'Settings updated' } },
        },
      },
    },
  };
}
