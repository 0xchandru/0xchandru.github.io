import {
  CANONICAL_IDENTITY,
  DEFAULT_AVAILABILITY,
  SOCIAL_PROVIDER_SLOTS,
  VERIFIED_CERTIFICATIONS,
  VERIFIED_EDUCATION,
  type PublicProjectDetail,
  type PublicProjectItem,
} from '@portfolio/shared';

export interface PublicSkill {
  id: string;
  name: string;
  categoryKey: string;
  iconClass: string;
}

export interface PublicSkillGroup {
  id: string;
  slug: string;
  name: string;
  description: string;
  isSecondaryEdge: boolean;
  skills: PublicSkill[];
}

export interface PublicExperience {
  id: string;
  role: string;
  employer: string;
  employmentType: string;
  location: string;
  startDate: string;
  endDate: string | null;
  isCurrent: boolean;
  summary: string;
  highlights: string[];
  externalUrl: string | null;
}

export interface PublicCertification {
  id: string;
  title: string;
  issuer: string;
  classification: 'certification' | 'course' | 'learning_path' | 'workshop' | 'other';
  issueDate: string | null;
  expiryDate: string | null;
  credentialId: string | null;
  credentialUrl: string | null;
  imageUrl: string | null;
  description: string;
}

export interface PublicSocialLink {
  provider: string;
  label: string;
  url: string;
  iconKey: string;
  iconUrl?: string;
  showInHeader: boolean;
  showInFooter: boolean;
  showInContact: boolean;
  sortOrder: number;
}

export interface PortfolioBootstrapData {
  profile: {
    fullName: string;
    handle: string;
    primaryRole: string;
    secondaryPositioning: string;
    location: string;
    email: string;
    tagline: string;
    alternativeTagline: string;
    heroSummary: string;
    aboutMarkdown: string;
  };
  education: Array<{
    id: string;
    degree: string;
    institution: string;
    university: string;
    startYear: number;
    endYear: number | null;
    cgpa: string | null;
    description: string;
  }>;
  skillGroups: PublicSkillGroup[];
  projects: PublicProjectItem[];
  experiences: PublicExperience[];
  certifications: PublicCertification[];
  siteSettings: {
    availability: { enabled: boolean; label: string };
    socialLinks: PublicSocialLink[];
    resume: { url: string | null; updatedLabel: string | null };
    announcement: { enabled: boolean; text: string; href: string };
  };
}

export const STATIC_PORTFOLIO_SNAPSHOT: PortfolioBootstrapData = {
  profile: {
    fullName: CANONICAL_IDENTITY.name,
    handle: CANONICAL_IDENTITY.handle,
    primaryRole: CANONICAL_IDENTITY.primaryRole,
    secondaryPositioning: CANONICAL_IDENTITY.secondaryPositioning,
    location: CANONICAL_IDENTITY.location,
    email: CANONICAL_IDENTITY.email,
    tagline: CANONICAL_IDENTITY.tagline,
    alternativeTagline: CANONICAL_IDENTITY.alternativeTagline,
    heroSummary:
      'Full-Stack Developer crafting modern React & Next.js interfaces, TypeScript/Node.js & Python FastAPI backends, and PostgreSQL/Redis architectures—with a security-conscious engineering foundation.',
    aboutMarkdown:
      'I am Chandraprakash C (0xchandru), a Computer Science undergraduate (B.Sc. Computer Science, G.T.N. Arts College, Dindigul — Madurai Kamaraj University, 2023–2026, CGPA 8.01) focused on designing, building, and deploying full-stack web applications end to end.\n\nAlongside full-stack engineering across React, Next.js, Node.js, Python FastAPI, PostgreSQL, Redis, and Cloudflare R2, my practical background in Blue Team fundamentals and web application security helps me build applications with stronger authentication, input validation, least-privilege access, and safer defaults from day one.',
  },
  education: VERIFIED_EDUCATION.map((edu, idx) => ({
    id: `edu-${idx + 1}`,
    degree: edu.degree,
    institution: edu.institution,
    university: edu.university,
    startYear: edu.startYear,
    endYear: edu.endYear,
    cgpa: edu.cgpa,
    description: '',
  })),
  skillGroups: [
    {
      id: 'grp-frontend',
      slug: 'frontend',
      name: 'Frontend Engineering',
      description: 'Modern React & Next.js interfaces and responsive design systems',
      isSecondaryEdge: false,
      skills: [
        {
          id: 'sk-html',
          name: 'HTML5',
          categoryKey: 'frontend',
          iconClass: 'devicon-html5-plain colored',
        },
        {
          id: 'sk-css',
          name: 'CSS3',
          categoryKey: 'frontend',
          iconClass: 'devicon-css3-plain colored',
        },
        {
          id: 'sk-js',
          name: 'JavaScript',
          categoryKey: 'languages',
          iconClass: 'devicon-javascript-plain colored',
        },
        {
          id: 'sk-ts',
          name: 'TypeScript',
          categoryKey: 'languages',
          iconClass: 'devicon-typescript-plain colored',
        },
        {
          id: 'sk-react',
          name: 'React.js',
          categoryKey: 'frontend',
          iconClass: 'devicon-react-original colored',
        },
        {
          id: 'sk-next',
          name: 'Next.js',
          categoryKey: 'frontend',
          iconClass: 'devicon-nextjs-plain',
        },
        {
          id: 'sk-tw',
          name: 'Tailwind CSS',
          categoryKey: 'frontend',
          iconClass: 'devicon-tailwindcss-original colored',
        },
        {
          id: 'sk-three',
          name: 'Three.js',
          categoryKey: 'frontend',
          iconClass: 'devicon-threejs-original',
        },
      ],
    },
    {
      id: 'grp-backend',
      slug: 'backend',
      name: 'Backend & API Engineering',
      description: 'Structured REST APIs, request validation, and auth middleware',
      isSecondaryEdge: false,
      skills: [
        {
          id: 'sk-node',
          name: 'Node.js',
          categoryKey: 'backend',
          iconClass: 'devicon-nodejs-plain-wordmark colored',
        },
        {
          id: 'sk-exp',
          name: 'Express.js',
          categoryKey: 'backend',
          iconClass: 'devicon-express-original',
        },
        { id: 'sk-py', name: 'Python', categoryKey: 'languages', iconClass: 'fa-brands fa-python' },
        {
          id: 'sk-fastapi',
          name: 'FastAPI',
          categoryKey: 'backend',
          iconClass: 'devicon-fastapi-plain colored',
        },
      ],
    },
    {
      id: 'grp-db',
      slug: 'databases',
      name: 'Databases & Caching',
      description: 'Relational data modelling, SQL optimization, and caching',
      isSecondaryEdge: false,
      skills: [
        {
          id: 'sk-pg',
          name: 'PostgreSQL',
          categoryKey: 'databases',
          iconClass: 'devicon-postgresql-plain colored',
        },
        {
          id: 'sk-mysql',
          name: 'MySQL',
          categoryKey: 'databases',
          iconClass: 'devicon-mysql-plain colored',
        },
        {
          id: 'sk-sqlite',
          name: 'SQLite',
          categoryKey: 'databases',
          iconClass: 'devicon-sqlite-plain colored',
        },
        {
          id: 'sk-redis',
          name: 'Redis',
          categoryKey: 'databases',
          iconClass: 'devicon-redis-plain colored',
        },
        {
          id: 'sk-supa',
          name: 'Supabase',
          categoryKey: 'databases',
          iconClass: 'devicon-supabase-plain colored',
        },
      ],
    },
    {
      id: 'grp-cloud',
      slug: 'cloud-devops',
      name: 'Cloud, DevOps & Platforms',
      description: 'Git workflows, deployments, DNS, and object storage',
      isSecondaryEdge: false,
      skills: [
        { id: 'sk-git', name: 'Git', categoryKey: 'tools', iconClass: 'devicon-git-plain colored' },
        { id: 'sk-gh', name: 'GitHub', categoryKey: 'tools', iconClass: 'devicon-github-original' },
        {
          id: 'sk-gl',
          name: 'GitLab',
          categoryKey: 'tools',
          iconClass: 'devicon-gitlab-plain colored',
        },
        {
          id: 'sk-pm',
          name: 'Postman',
          categoryKey: 'tools',
          iconClass: 'devicon-postman-plain colored',
        },
        {
          id: 'sk-vercel',
          name: 'Vercel',
          categoryKey: 'tools',
          iconClass: 'devicon-vercel-original',
        },
        {
          id: 'sk-cf',
          name: 'Cloudflare R2',
          categoryKey: 'tools',
          iconClass: 'fa-solid fa-cloud',
        },
        {
          id: 'sk-docker',
          name: 'Docker',
          categoryKey: 'tools',
          iconClass: 'devicon-docker-plain colored',
        },
      ],
    },
    {
      id: 'grp-sec',
      slug: 'security-edge',
      name: 'Security-Conscious Engineering',
      description: 'Secondary engineering edge informed by Blue Team fundamentals',
      isSecondaryEdge: true,
      skills: [
        { id: 'sk-bash', name: 'Bash', categoryKey: 'languages', iconClass: 'devicon-bash-plain' },
        {
          id: 'sk-splunk',
          name: 'Splunk',
          categoryKey: 'tools',
          iconClass: 'fa-solid fa-shield-halved',
        },
        {
          id: 'sk-wireshark',
          name: 'Wireshark',
          categoryKey: 'tools',
          iconClass: 'fa-solid fa-network-wired',
        },
        {
          id: 'sk-burp',
          name: 'Burp Suite',
          categoryKey: 'tools',
          iconClass: 'fa-solid fa-bug-slash',
        },
        { id: 'sk-nmap', name: 'Nmap', categoryKey: 'tools', iconClass: 'fa-solid fa-radar' },
      ],
    },
  ],
  projects: [],
  experiences: [],
  certifications: VERIFIED_CERTIFICATIONS.map((c, idx) => ({
    id: `cert-${idx + 1}`,
    title: c.title,
    issuer: c.issuer,
    classification: c.classification,
    issueDate: null,
    expiryDate: null,
    credentialId: null,
    credentialUrl: c.credentialUrl,
    imageUrl: null,
    description:
      c.classification === 'learning_path'
        ? 'Hands-on Blue Team and SOC Level 1 learning path on TryHackMe.'
        : `Verified credential record issued by ${c.issuer}.`,
  })),
  siteSettings: {
    availability: { ...DEFAULT_AVAILABILITY },
    socialLinks: SOCIAL_PROVIDER_SLOTS.filter((s) => s.enabled).map((s) => ({
      provider: s.provider,
      label: s.label,
      url: s.url,
      iconKey: s.provider,
      iconUrl: s.iconUrl,
      showInHeader: false,
      showInFooter: true,
      showInContact: true,
      sortOrder: s.sortOrder,
    })),
    resume: { url: null, updatedLabel: null },
    announcement: { enabled: false, text: '', href: '' },
  },
};

function getApiBaseUrl(): string | null {
  const url = process.env.API_BASE_URL || process.env.NEXT_PUBLIC_API_BASE_URL;
  return url && url.trim().length > 0 ? url.replace(/\/+$/, '') : null;
}

async function fetchPublicJson<T>(path: string, tags: string[]): Promise<T | null> {
  const baseUrl = getApiBaseUrl();
  if (!baseUrl) return null;

  try {
    const response = await fetch(`${baseUrl}${path}`, {
      signal: AbortSignal.timeout(2500),
      next: { revalidate: 60, tags },
    });
    if (!response.ok) return null;
    const json = (await response.json()) as { data?: T };
    return json.data ?? null;
  } catch {
    return null;
  }
}

export async function getPortfolioBootstrap(): Promise<PortfolioBootstrapData> {
  const [projectsRes, expRes, certsRes, settingsRes] = await Promise.all([
    fetchPublicJson<{ items: PublicProjectItem[] }>('/v1/public/projects', [
      'portfolio-public',
      'portfolio-projects',
    ]),
    fetchPublicJson<{ items: PublicExperience[] }>('/v1/public/experience', [
      'portfolio-public',
      'portfolio-experience',
    ]),
    fetchPublicJson<{ items: PublicCertification[] }>('/v1/public/certifications', [
      'portfolio-public',
      'portfolio-certifications',
    ]),
    fetchPublicJson<PortfolioBootstrapData['siteSettings']>('/v1/public/site-settings', [
      'portfolio-public',
      'portfolio-settings',
    ]),
  ]);

  return {
    profile: STATIC_PORTFOLIO_SNAPSHOT.profile,
    education: STATIC_PORTFOLIO_SNAPSHOT.education,
    skillGroups: STATIC_PORTFOLIO_SNAPSHOT.skillGroups,
    projects: projectsRes?.items ?? STATIC_PORTFOLIO_SNAPSHOT.projects,
    experiences: expRes?.items ?? STATIC_PORTFOLIO_SNAPSHOT.experiences,
    certifications: certsRes?.items ?? STATIC_PORTFOLIO_SNAPSHOT.certifications,
    siteSettings: settingsRes ?? STATIC_PORTFOLIO_SNAPSHOT.siteSettings,
  };
}

export interface ProjectLookupResult {
  project: PublicProjectDetail | null;
  redirectToSlug: string | null;
  isPreview: boolean;
}

export async function getPublishedProjectBySlug(
  slug: string,
  previewToken?: string,
): Promise<PublicProjectDetail | null> {
  const res = await lookupProjectBySlug(slug, previewToken);
  return res.project;
}

export async function lookupProjectBySlug(
  slug: string,
  previewToken?: string,
): Promise<ProjectLookupResult> {
  const baseUrl = getApiBaseUrl();
  if (!baseUrl) {
    return { project: null, redirectToSlug: null, isPreview: false };
  }

  try {
    const query = previewToken ? `?previewToken=${encodeURIComponent(previewToken)}` : '';
    const response = await fetch(
      `${baseUrl}/v1/public/projects/${encodeURIComponent(slug)}${query}`,
      {
        signal: AbortSignal.timeout(2500),
        ...(previewToken
          ? { cache: 'no-store' as const }
          : { next: { revalidate: 60, tags: ['portfolio-public', `project-${slug}`] } }),
      },
    );
    if (!response.ok) {
      return { project: null, redirectToSlug: null, isPreview: false };
    }
    const json = (await response.json()) as {
      data?: {
        project?: PublicProjectDetail;
        redirectToSlug?: string;
        isPreview?: boolean;
      };
    };
    return {
      project: json.data?.project ?? null,
      redirectToSlug: json.data?.redirectToSlug ?? null,
      isPreview: Boolean(json.data?.isPreview),
    };
  } catch {
    return { project: null, redirectToSlug: null, isPreview: false };
  }
}
