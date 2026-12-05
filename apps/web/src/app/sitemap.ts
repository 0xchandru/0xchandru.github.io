import type { MetadataRoute } from 'next';
import { CANONICAL_IDENTITY } from '@portfolio/shared';
import { getPortfolioBootstrap } from '@/lib/public-data';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = CANONICAL_IDENTITY.websiteUrl;
  const data = await getPortfolioBootstrap();

  const staticRoutes: MetadataRoute.Sitemap = [
    { url: `${base}/`, changeFrequency: 'weekly', priority: 1.0 },
    { url: `${base}/projects`, changeFrequency: 'weekly', priority: 0.8 },
    { url: `${base}/privacy`, changeFrequency: 'monthly', priority: 0.3 },
    { url: `${base}/accessibility`, changeFrequency: 'monthly', priority: 0.3 },
  ];

  const projectRoutes: MetadataRoute.Sitemap = data.projects.map((p) => ({
    url: `${base}/projects/${p.slug}`,
    lastModified: p.publishedAt ? new Date(p.publishedAt) : new Date(),
    changeFrequency: 'monthly',
    priority: 0.85,
  }));

  return [...staticRoutes, ...projectRoutes];
}
