import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  adminSocialLinkUpdateSchema,
  authVerifyOtpRequestSchema,
  contactSubmissionRequestSchema,
  publicSiteSettingsResponseSchema,
} from '../index.js';

describe('@portfolio/shared API contracts', () => {
  it('enforces 8-digit OTP format', () => {
    const valid = authVerifyOtpRequestSchema.safeParse({
      challengeId: '11111111-1111-4111-8111-111111111111',
      code: '01234567',
    });
    expect(valid.success).toBe(true);

    const invalid = authVerifyOtpRequestSchema.safeParse({
      challengeId: '11111111-1111-4111-8111-111111111111',
      code: '123456',
    });
    expect(invalid.success).toBe(false);
  });

  it('rejects enabled social link with empty or javascript URL', () => {
    expect(
      adminSocialLinkUpdateSchema.safeParse({
        provider: 'linkedin',
        label: 'LinkedIn',
        url: '',
        enabled: true,
        showInHeader: false,
        showInFooter: true,
        showInContact: true,
        sortOrder: 3,
      }).success,
    ).toBe(false);

    expect(
      adminSocialLinkUpdateSchema.safeParse({
        provider: 'linkedin',
        label: 'LinkedIn',
        url: 'javascript:alert(1)',
        enabled: true,
        showInHeader: false,
        showInFooter: true,
        showInContact: true,
        sortOrder: 3,
      }).success,
    ).toBe(false);
  });

  it('generates JSON Schema via Zod v4 toJSONSchema for OpenAPI', () => {
    const jsonSchema = z.toJSONSchema(contactSubmissionRequestSchema);
    expect(jsonSchema).toHaveProperty('type', 'object');
    expect(publicSiteSettingsResponseSchema).toBeDefined();
  });
});
