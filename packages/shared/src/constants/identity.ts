export const CANONICAL_IDENTITY = {
  primaryName: 'Chandraprakash',
  name: 'Chandraprakash C',
  handle: '0xchandru',
  primaryRole: 'Full-Stack Developer',
  secondaryPositioning:
    'Cybersecurity and Blue Team fundamentals as a security-conscious engineering advantage',
  location: 'Tamil Nadu, India',
  email: 'chandraprakash.codes@gmail.com',
  websiteUrl: 'https://chandraprakash.me',
  adminUrl: 'https://admin.chandraprakash.me',
  apiUrl: 'https://api.chandraprakash.me',
  mediaUrl: 'https://media.chandraprakash.me',
  githubUrl: 'https://github.com/0xchandru',
  githubRepoUrl: 'https://github.com/0xchandru/0xchandru.github.io',
  tryHackMeUrl: 'https://tryhackme.com/p/0xchandru',
  tagline: 'Building scalable and user-focused web applications.',
  alternativeTagline: 'Turning ideas into reliable digital experiences.',
  aliases: [
    'Chandraprakash',
    'Chandraprakash C',
    'chandraprakash',
    'chandraprakash c',
    '0xchandru',
    'Chandru',
    'Chandrapraksh',
  ],
} as const;

export const VERIFIED_EDUCATION = [
  {
    degree: 'B.Sc. Computer Science',
    institution: 'G.T.N. Arts College, Dindigul',
    university: 'Madurai Kamaraj University',
    startYear: 2023,
    endYear: 2026,
    cgpa: '8.01',
  },
] as const;

// Certifications start empty in static fallback and are managed dynamically with images in Admin.
export const VERIFIED_CERTIFICATIONS: ReadonlyArray<{
  title: string;
  issuer: string;
  classification: 'certification' | 'course' | 'learning_path' | 'workshop' | 'other';
  credentialUrl: string | null;
}> = [];

export const DEFAULT_AVAILABILITY = {
  enabled: false,
  label: 'Open to Full-Stack Opportunities',
} as const;

export const DEFAULT_EMAIL_ACKNOWLEDGEMENT = {
  enabled: true,
} as const;

export const LUCIDE_ICON_BASE = 'https://cdn.jsdelivr.net/npm/lucide-static@0.577.0/icons';

export const SOCIAL_PROVIDER_SLOTS = [
  {
    provider: 'github',
    label: 'GitHub',
    url: 'https://github.com/0xchandru',
    iconUrl: `${LUCIDE_ICON_BASE}/github.svg`,
    enabled: true,
    sortOrder: 1,
  },
  {
    provider: 'tryhackme',
    label: 'TryHackMe',
    url: 'https://tryhackme.com/p/0xchandru',
    iconUrl: `${LUCIDE_ICON_BASE}/shield-check.svg`,
    enabled: true,
    sortOrder: 2,
  },
  {
    provider: 'linkedin',
    label: 'LinkedIn',
    url: '',
    iconUrl: `${LUCIDE_ICON_BASE}/linkedin.svg`,
    enabled: false,
    sortOrder: 3,
  },
  {
    provider: 'instagram',
    label: 'Instagram',
    url: '',
    iconUrl: `${LUCIDE_ICON_BASE}/instagram.svg`,
    enabled: false,
    sortOrder: 4,
  },
  {
    provider: 'whatsapp',
    label: 'WhatsApp',
    url: '',
    iconUrl: `${LUCIDE_ICON_BASE}/message-circle.svg`,
    enabled: false,
    sortOrder: 5,
  },
  {
    provider: 'telegram',
    label: 'Telegram',
    url: '',
    iconUrl: `${LUCIDE_ICON_BASE}/send.svg`,
    enabled: false,
    sortOrder: 6,
  },
  {
    provider: 'x',
    label: 'X (Twitter)',
    url: '',
    iconUrl: `${LUCIDE_ICON_BASE}/twitter.svg`,
    enabled: false,
    sortOrder: 7,
  },
  {
    provider: 'youtube',
    label: 'YouTube',
    url: '',
    iconUrl: `${LUCIDE_ICON_BASE}/youtube.svg`,
    enabled: false,
    sortOrder: 8,
  },
  {
    provider: 'discord',
    label: 'Discord',
    url: '',
    iconUrl: `${LUCIDE_ICON_BASE}/message-square.svg`,
    enabled: false,
    sortOrder: 9,
  },
  {
    provider: 'gitlab',
    label: 'GitLab',
    url: '',
    iconUrl: `${LUCIDE_ICON_BASE}/gitlab.svg`,
    enabled: false,
    sortOrder: 10,
  },
  {
    provider: 'facebook',
    label: 'Facebook',
    url: '',
    iconUrl: `${LUCIDE_ICON_BASE}/facebook.svg`,
    enabled: false,
    sortOrder: 11,
  },
  {
    provider: 'threads',
    label: 'Threads',
    url: '',
    iconUrl: `${LUCIDE_ICON_BASE}/at-sign.svg`,
    enabled: false,
    sortOrder: 12,
  },
  {
    provider: 'website',
    label: 'Portfolio Website',
    url: '',
    iconUrl: `${LUCIDE_ICON_BASE}/globe.svg`,
    enabled: false,
    sortOrder: 13,
  },
] as const;
