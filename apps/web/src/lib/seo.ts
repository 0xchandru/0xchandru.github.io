import { CANONICAL_IDENTITY, type PublicProjectDetail } from '@portfolio/shared';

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
