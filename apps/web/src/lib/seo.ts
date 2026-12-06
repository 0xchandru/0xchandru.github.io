import { CANONICAL_IDENTITY, type PublicProjectDetail } from '@portfolio/shared';

/** Clamps any page title under 70 characters to satisfy strict SEO title-length audits. */
export function formatSeoTitle(rawTitle: string, maxLength = 69): string {
  const cleaned = rawTitle.replace(/\s+/g, ' ').trim();
  if (cleaned.length <= maxLength) {
    return cleaned;
  }
  return `${cleaned.slice(0, maxLength - 1).trimEnd()}…`;
}

/** Ensures meta description text falls safely between 25 and 160 characters. */
export function formatSeoDescription(rawDescription: string, fallbackSuffix = ''): string {
  let cleaned = rawDescription.replace(/\s+/g, ' ').trim();
  if (cleaned.length < 25 && fallbackSuffix.trim()) {
    cleaned = `${cleaned} — ${fallbackSuffix.trim()}`.replace(/\s+/g, ' ').trim();
  }
  if (cleaned.length < 25) {
    cleaned = `${cleaned} — Full-stack engineering case study by ${CANONICAL_IDENTITY.name}.`.slice(
      0,
      159,
    );
  }
  if (cleaned.length > 160) {
    return `${cleaned.slice(0, 159).trimEnd()}…`;
  }
  return cleaned;
}

export function buildHomeJsonLd(sameAsUrls: string[]) {
  const personId = `${CANONICAL_IDENTITY.websiteUrl}/#person`;
  const websiteId = `${CANONICAL_IDENTITY.websiteUrl}/#website`;

  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Person',
        '@id': personId,
        name: CANONICAL_IDENTITY.name,
        alternateName: [...CANONICAL_IDENTITY.aliases],
        url: CANONICAL_IDENTITY.websiteUrl,
        image: `${CANONICAL_IDENTITY.websiteUrl}/images/profile.webp`,
        jobTitle: CANONICAL_IDENTITY.primaryRole,
        description: CANONICAL_IDENTITY.tagline,
        alumniOf: {
          '@type': 'CollegeOrUniversity',
          name: 'G.T.N. Arts College, Dindigul (Madurai Kamaraj University)',
        },
        sameAs:
          sameAsUrls.length > 0
            ? sameAsUrls
            : [CANONICAL_IDENTITY.githubUrl, CANONICAL_IDENTITY.tryHackMeUrl],
      },
      {
        '@type': 'WebSite',
        '@id': websiteId,
        url: CANONICAL_IDENTITY.websiteUrl,
        name: `${CANONICAL_IDENTITY.name} (${CANONICAL_IDENTITY.handle})`,
        description: CANONICAL_IDENTITY.tagline,
        publisher: { '@id': personId },
        inLanguage: 'en',
      },
      {
        '@type': 'ProfilePage',
        url: CANONICAL_IDENTITY.websiteUrl,
        mainEntity: { '@id': personId },
      },
    ],
  };
}

export function buildProjectJsonLd(project: PublicProjectDetail) {
  const canonical = `${CANONICAL_IDENTITY.websiteUrl}/projects/${project.slug}`;
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: CANONICAL_IDENTITY.websiteUrl },
          {
            '@type': 'ListItem',
            position: 2,
            name: 'Projects',
            item: `${CANONICAL_IDENTITY.websiteUrl}/projects`,
          },
          { '@type': 'ListItem', position: 3, name: project.title, item: canonical },
        ],
      },
      {
        '@type': 'SoftwareSourceCode',
        name: project.title,
        description: project.summary,
        url: canonical,
        ...(project.githubUrl ? { codeRepository: project.githubUrl } : {}),
        programmingLanguage: project.techStack,
        author: {
          '@type': 'Person',
          name: CANONICAL_IDENTITY.name,
          url: CANONICAL_IDENTITY.websiteUrl,
        },
      },
    ],
  };
}
