import { describe, expect, it } from 'vitest';
import { CANONICAL_IDENTITY } from '@portfolio/shared';
import { STATIC_PORTFOLIO_SNAPSHOT } from './public-data.js';
import {
  SEO_PRIMARY_DESCRIPTION,
  SEO_PRIMARY_TITLE,
  buildHomeJsonLd,
  formatSeoDescription,
  formatSeoTitle,
} from './seo.js';

describe('Web Phase 4 snapshot & SEO invariants', () => {
  it('defaults availability OFF, experience empty, projects empty, and certifications empty until published', () => {
    expect(STATIC_PORTFOLIO_SNAPSHOT.siteSettings.availability.enabled).toBe(false);
    expect(STATIC_PORTFOLIO_SNAPSHOT.experiences).toEqual([]);
    expect(STATIC_PORTFOLIO_SNAPSHOT.projects).toEqual([]);
    expect(STATIC_PORTFOLIO_SNAPSHOT.certifications).toEqual([]);
  });

  it('builds factual Person + ProfilePage JSON-LD with normalized HTTPS sameAs URLs', () => {
    const graph = buildHomeJsonLd([
      CANONICAL_IDENTITY.githubUrl,
      'http://instagram.com/0xchandru',
      CANONICAL_IDENTITY.githubUrl,
    ]);
    const types = graph['@graph'].map((node) => node['@type']);
    expect(types).toEqual(['Person', 'WebSite', 'ProfilePage', 'BreadcrumbList']);
    const person = graph['@graph'][0]!;
    expect(person.name).toBe('Chandraprakash');
    expect(person.alternateName).toContain('Chandraprakash C');
    expect(person.alternateName).toContain('0xchandru');
    expect(person.alternateName).toContain('Chandru');
    expect(person.url).toBe('https://chandraprakash.me');
    expect(person.sameAs).toEqual([
      'https://github.com/0xchandru',
      'https://instagram.com/0xchandru',
    ]);
  });

  it('keeps SEO titles concise (< 60 chars) and descriptions strictly between 150 and 160 chars', () => {
    expect(SEO_PRIMARY_TITLE.length).toBeLessThanOrEqual(60);
    expect(SEO_PRIMARY_DESCRIPTION.length).toBeGreaterThanOrEqual(150);
    expect(SEO_PRIMARY_DESCRIPTION.length).toBeLessThanOrEqual(160);

    const longTitle = formatSeoTitle(
      'A Very Long Full-Stack Cloud Security Engineering Architecture Case Study — Chandraprakash',
    );
    expect(longTitle.length).toBeLessThan(70);

    const shortDesc = formatSeoDescription('Short summary');
    expect(shortDesc.length).toBeGreaterThanOrEqual(150);
    expect(shortDesc.length).toBeLessThanOrEqual(160);

    const longDesc = formatSeoDescription('Word '.repeat(50));
    expect(longDesc.length).toBeGreaterThanOrEqual(150);
    expect(longDesc.length).toBeLessThanOrEqual(160);
  });
});
