import { CANONICAL_IDENTITY, type PublicProjectDetail } from '@portfolio/shared';

export const SEO_PRIMARY_TITLE = 'Chandraprakash | Chandraprakash C (0xchandru) — Developer';
export const SEO_PRIMARY_DESCRIPTION =
  'Official site of Chandraprakash (Chandraprakash C, 0xchandru, Chandru) — Full-Stack Developer building scalable React, Next.js, Node.js & Postgres apps.';
export const SEO_KEYWORDS: string[] = [
  'Chandraprakash',
  'Chandraprakash C',
  'chandraprakash',
  'chandraprakash c',
  '0xchandru',
  'Chandru',
  'Chandraprakash portfolio',
  'Chandraprakash developer',
  'Full-Stack Developer',
  'Next.js Developer',
  'React TypeScript Engineer',
  'Node.js PostgreSQL Developer',
  'Security-Conscious Software Engineer',
];

/** Clamps any page title under 70 characters to satisfy strict SEO title-length audits. */
export function formatSeoTitle(rawTitle: string, maxLength = 69): string {
  const cleaned = rawTitle.replace(/\s+/g, ' ').trim();
  if (cleaned.length <= maxLength) {
    return cleaned;
  }
  return `${cleaned.slice(0, maxLength - 1).trimEnd()}…`;
}

/** Ensures meta description text falls strictly between 150 and 160 characters. */
export function formatSeoDescription(rawDescription: string, fallbackSuffix = ''): string {
  let cleaned = rawDescription.replace(/\s+/g, ' ').trim();
  if (cleaned.length < 150 && fallbackSuffix.trim()) {
    cleaned = `${cleaned.replace(/[.\s]+$/, '')}. ${fallbackSuffix.trim()}`
      .replace(/\s+/g, ' ')
      .trim();
  }
  if (cleaned.length < 150) {
    const extension = `Built by ${CANONICAL_IDENTITY.primaryName} (${CANONICAL_IDENTITY.name} / ${CANONICAL_IDENTITY.handle} / Chandru), Full-Stack Developer engineering React, Next.js, Node.js & PostgreSQL apps.`;
    cleaned = `${cleaned.replace(/[.\s]+$/, '')}. ${extension}`.replace(/\s+/g, ' ').trim();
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
        name: CANONICAL_IDENTITY.primaryName,
        givenName: CANONICAL_IDENTITY.primaryName,
        familyName: 'C',
        alternateName: [...CANONICAL_IDENTITY.aliases],
        identifier: CANONICAL_IDENTITY.handle,
        url: CANONICAL_IDENTITY.websiteUrl,
        mainEntityOfPage: CANONICAL_IDENTITY.websiteUrl,
        image: `${CANONICAL_IDENTITY.websiteUrl}/images/profile.webp`,
        jobTitle: CANONICAL_IDENTITY.primaryRole,
        description: SEO_PRIMARY_DESCRIPTION,
        disambiguatingDescription:
          'Chandraprakash (Chandraprakash C, alias Chandru, developer handle 0xchandru) is a Full-Stack Developer from Tamil Nadu, India specializing in React, Next.js, TypeScript, Node.js, Python FastAPI, PostgreSQL, Redis, and web security.',
        email: `mailto:${CANONICAL_IDENTITY.email}`,
        homeLocation: {
          '@type': 'Place',
          name: CANONICAL_IDENTITY.location,
        },
        alumniOf: {
          '@type': 'CollegeOrUniversity',
          name: 'G.T.N. Arts College, Dindigul (Madurai Kamaraj University)',
        },
        knowsAbout: [
          'React.js',
          'Next.js',
          'TypeScript',
          'Node.js',
          'Python',
          'FastAPI',
          'PostgreSQL',
          'Redis',
          'Cloudflare R2',
          'Web Application Security',
        ],
        sameAs:
          sameAsUrls.length > 0
            ? sameAsUrls
            : [CANONICAL_IDENTITY.githubUrl, CANONICAL_IDENTITY.tryHackMeUrl],
      },
      {
        '@type': 'WebSite',
        '@id': websiteId,
        url: CANONICAL_IDENTITY.websiteUrl,
        name: CANONICAL_IDENTITY.primaryName,
        alternateName: [...CANONICAL_IDENTITY.aliases, 'Portfolio'],
        description: SEO_PRIMARY_DESCRIPTION,
        keywords: SEO_KEYWORDS.join(', '),
        publisher: { '@id': personId },
        inLanguage: 'en-US',
      },
      {
        '@type': 'ProfilePage',
        url: CANONICAL_IDENTITY.websiteUrl,
        name: SEO_PRIMARY_TITLE,
        description: SEO_PRIMARY_DESCRIPTION,
        mainEntity: { '@id': personId },
        primaryImageOfPage: {
          '@type': 'ImageObject',
          url: `${CANONICAL_IDENTITY.websiteUrl}/og-image.jpg`,
          width: 1200,
          height: 629,
        },
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          {
            '@type': 'ListItem',
            position: 1,
            name: CANONICAL_IDENTITY.primaryName,
            item: CANONICAL_IDENTITY.websiteUrl,
          },
        ],
      },
      {
        '@type': 'FAQPage',
        mainEntity: [
          {
            '@type': 'Question',
            name: 'Who is Chandraprakash (Chandraprakash C / 0xchandru)?',
            acceptedAnswer: {
              '@type': 'Answer',
              text: 'Chandraprakash (Chandraprakash C, alias Chandru, developer handle 0xchandru) is a Full-Stack Developer from Tamil Nadu, India, pursuing B.Sc. Computer Science (2023–2026) at G.T.N. Arts College, Dindigul (Madurai Kamaraj University).',
            },
          },
          {
            '@type': 'Question',
            name: 'What technologies does Chandraprakash specialize in?',
            acceptedAnswer: {
              '@type': 'Answer',
              text: 'Chandraprakash builds scalable full-stack web applications using React, Next.js, TypeScript, Node.js, Python FastAPI, PostgreSQL, Redis, and Cloudflare R2, backed by Blue Team web application security fundamentals.',
            },
          },
        ],
      },
    ],
  };
}

export function buildProjectsArchiveJsonLd() {
  const personId = `${CANONICAL_IDENTITY.websiteUrl}/#person`;
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'CollectionPage',
        url: `${CANONICAL_IDENTITY.websiteUrl}/projects`,
        name: `Projects by ${CANONICAL_IDENTITY.primaryName} (${CANONICAL_IDENTITY.handle})`,
        about: { '@id': personId },
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          {
            '@type': 'ListItem',
            position: 1,
            name: CANONICAL_IDENTITY.primaryName,
            item: CANONICAL_IDENTITY.websiteUrl,
          },
          {
            '@type': 'ListItem',
            position: 2,
            name: 'Projects',
            item: `${CANONICAL_IDENTITY.websiteUrl}/projects`,
          },
        ],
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
          {
            '@type': 'ListItem',
            position: 1,
            name: CANONICAL_IDENTITY.primaryName,
            item: CANONICAL_IDENTITY.websiteUrl,
          },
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
          name: CANONICAL_IDENTITY.primaryName,
          alternateName: [...CANONICAL_IDENTITY.aliases],
          url: CANONICAL_IDENTITY.websiteUrl,
        },
      },
    ],
  };
}
