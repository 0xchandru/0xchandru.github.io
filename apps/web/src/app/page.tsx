import { PortfolioShell } from '@/components/legacy/PortfolioShell';
import { getPortfolioBootstrap } from '@/lib/public-data';
import { buildHomeJsonLd } from '@/lib/seo';

export const revalidate = 60;

export default async function HomePage() {
  const data = await getPortfolioBootstrap();
  const sameAs = data.siteSettings.socialLinks.map((s) => s.url);
  const jsonLd = buildHomeJsonLd(sameAs);

  return (
    <>
      <PortfolioShell data={data} />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
    </>
  );
}
