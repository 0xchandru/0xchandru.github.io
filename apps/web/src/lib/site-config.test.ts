import { describe, expect, it } from 'vitest';
import { CANONICAL_IDENTITY } from '@portfolio/shared';
import { STATIC_PORTFOLIO_SNAPSHOT } from './public-data.js';
import { buildHomeJsonLd } from './seo.js';

describe('Web Phase 4 snapshot & SEO invariants', () => {
  it('defaults availability OFF, experience empty, and projects empty until published', () => {
    expect(STATIC_PORTFOLIO_SNAPSHOT.siteSettings.availability.enabled).toBe(false);
    expect(STATIC_PORTFOLIO_SNAPSHOT.experiences).toEqual([]);
    expect(STATIC_PORTFOLIO_SNAPSHOT.projects).toEqual([]);
  });

  it('classifies TryHackMe SOC Level 1 as learning_path', () => {
    const thm = STATIC_PORTFOLIO_SNAPSHOT.certifications.find((c) =>
      c.title.includes('SOC Level 1'),
    );
    expect(thm?.classification).toBe('learning_path');
  });

  it('builds factual Person + ProfilePage JSON-LD for canonical site', () => {
    const graph = buildHomeJsonLd([CANONICAL_IDENTITY.githubUrl]);
    expect(graph['@graph'][0]?.name).toBe('Chandraprakash C');
    expect(graph['@graph'][0]?.url).toBe('https://chandraprakash.me');
  });
});
