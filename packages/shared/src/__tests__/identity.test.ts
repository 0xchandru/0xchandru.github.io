import { describe, expect, it } from 'vitest';
import {
  CANONICAL_IDENTITY,
  DEFAULT_AVAILABILITY,
  DEFAULT_EMAIL_ACKNOWLEDGEMENT,
  SOCIAL_PROVIDER_SLOTS,
  VERIFIED_CERTIFICATIONS,
  isSafeHttpUrl,
  safeHttpUrlSchema,
} from '../index.js';

describe('@portfolio/shared canonical invariants', () => {
  it('enforces availability OFF by default and acknowledgement ON', () => {
    expect(DEFAULT_AVAILABILITY.enabled).toBe(false);
    expect(DEFAULT_EMAIL_ACKNOWLEDGEMENT.enabled).toBe(true);
  });

  it('keeps SOC Level 1 classified as a learning_path', () => {
    const thm = VERIFIED_CERTIFICATIONS.find((c) => c.title.includes('SOC Level 1'));
    expect(thm?.classification).toBe('learning_path');
  });

  it('enables only GitHub and TryHackMe social slots by default', () => {
    const enabled = SOCIAL_PROVIDER_SLOTS.filter((s) => s.enabled).map((s) => s.provider);
    expect(enabled).toEqual(['github', 'tryhackme']);
    expect(CANONICAL_IDENTITY.handle).toBe('0xchandru');
  });

  it('rejects javascript: and data: URLs', () => {
    expect(isSafeHttpUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeHttpUrl('data:text/html,<script>alert(1)</script>')).toBe(false);
    expect(safeHttpUrlSchema.safeParse('https://chandraprakash.me').success).toBe(true);
    expect(safeHttpUrlSchema.safeParse('javascript:alert(1)').success).toBe(false);
  });
});
