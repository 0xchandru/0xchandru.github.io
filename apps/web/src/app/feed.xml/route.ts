import { CANONICAL_IDENTITY } from '@portfolio/shared';
import { getPortfolioBootstrap } from '@/lib/public-data';

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export const revalidate = 300;

export async function GET() {
  const data = await getPortfolioBootstrap();
  const siteUrl = CANONICAL_IDENTITY.websiteUrl;
  const nowRfc822 = new Date().toUTCString();

  const itemsXml = data.projects
    .map((project) => {
      const url = `${siteUrl}/projects/${project.slug}`;
      const pubDate = project.publishedAt ? new Date(project.publishedAt).toUTCString() : nowRfc822;
      const category = project.category.replace(/_/g, ' ');
      return `    <item>
      <title>${escapeXml(project.title)}</title>
      <link>${escapeXml(url)}</link>
      <guid isPermaLink="true">${escapeXml(url)}</guid>
      <pubDate>${escapeXml(pubDate)}</pubDate>
      <category>${escapeXml(category)}</category>
      <description>${escapeXml(project.summary)}</description>
    </item>`;
    })
    .join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${escapeXml(`${CANONICAL_IDENTITY.primaryName} (${CANONICAL_IDENTITY.handle}) — Engineering Projects`)}</title>
    <link>${escapeXml(siteUrl)}</link>
    <description>${escapeXml(CANONICAL_IDENTITY.tagline)}</description>
    <language>en-us</language>
    <lastBuildDate>${escapeXml(nowRfc822)}</lastBuildDate>
    <atom:link href="${escapeXml(`${siteUrl}/feed.xml`)}" rel="self" type="application/rss+xml" />
${itemsXml}
  </channel>
</rss>
`;

  return new Response(xml, {
    status: 200,
    headers: {
      'Content-Type': 'application/rss+xml; charset=utf-8',
      'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600',
    },
  });
}
