export const CANONICAL_IDENTITY = {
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
  aliases: ['Chandraprakash C', '0xchandru', 'Chandraprakash', 'Chandrapraksh', 'Chandru'],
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

export const VERIFIED_CERTIFICATIONS = [
  {
    title: 'Google Cybersecurity Professional Certificate',
    issuer: 'Google / Coursera',
    classification: 'certification' as const,
    credentialUrl: null,
  },
  {
    title: 'IBM Cybersecurity Analyst Professional Certificate',
    issuer: 'IBM / Coursera',
    classification: 'certification' as const,
    credentialUrl: null,
  },
  {
    title: 'IBM Cybersecurity Fundamentals',
    issuer: 'IBM',
    classification: 'course' as const,
    credentialUrl: null,
  },
  {
    title: 'SOC Level 1 Learning Path',
    issuer: 'TryHackMe',
    classification: 'learning_path' as const,
    credentialUrl: 'https://tryhackme.com/p/0xchandru',
  },
] as const;

export const DEFAULT_AVAILABILITY = {
  enabled: false,
  label: 'Open to Full-Stack Opportunities',
} as const;

export const DEFAULT_EMAIL_ACKNOWLEDGEMENT = {
  enabled: true,
} as const;

export const SOCIAL_PROVIDER_SLOTS = [
  {
    provider: 'github',
    label: 'GitHub',
    url: 'https://github.com/0xchandru',
    enabled: true,
    sortOrder: 1,
  },
  {
    provider: 'tryhackme',
    label: 'TryHackMe',
    url: 'https://tryhackme.com/p/0xchandru',
    enabled: true,
    sortOrder: 2,
  },
  { provider: 'linkedin', label: 'LinkedIn', url: '', enabled: false, sortOrder: 3 },
  { provider: 'instagram', label: 'Instagram', url: '', enabled: false, sortOrder: 4 },
  { provider: 'whatsapp', label: 'WhatsApp', url: '', enabled: false, sortOrder: 5 },
  { provider: 'telegram', label: 'Telegram', url: '', enabled: false, sortOrder: 6 },
  { provider: 'x', label: 'X', url: '', enabled: false, sortOrder: 7 },
  { provider: 'youtube', label: 'YouTube', url: '', enabled: false, sortOrder: 8 },
  { provider: 'discord', label: 'Discord', url: '', enabled: false, sortOrder: 9 },
] as const;
