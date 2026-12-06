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

  it('starts VERIFIED_CERTIFICATIONS empty for manual admin curation', () => {
    expect(VERIFIED_CERTIFICATIONS).toEqual([]);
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
