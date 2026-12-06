import { describe, expect, it } from 'vitest';
import { CANONICAL_IDENTITY } from '@portfolio/shared';
import { STATIC_PORTFOLIO_SNAPSHOT } from './public-data.js';
import { buildHomeJsonLd, formatSeoDescription, formatSeoTitle } from './seo.js';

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

  it('keeps formatted SEO titles under 70 chars and descriptions within 25..160 chars', () => {
    const longTitle = formatSeoTitle(
      'A Very Long Full-Stack Cloud Security Engineering Architecture Case Study — 0xchandru',
    );
    expect(longTitle.length).toBeLessThan(70);

    const shortDesc = formatSeoDescription('Short summary');
    expect(shortDesc.length).toBeGreaterThanOrEqual(25);
    expect(shortDesc.length).toBeLessThanOrEqual(160);

    const longDesc = formatSeoDescription('Word '.repeat(50));
    expect(longDesc.length).toBeGreaterThanOrEqual(25);
    expect(longDesc.length).toBeLessThanOrEqual(160);
  });
});
