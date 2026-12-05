import type {
  AdminCertificationCreate,
  AdminCertificationUpdate,
  AdminEducationUpdate,
  AdminExperienceCreate,
  AdminExperienceUpdate,
  AdminProfileUpdate,
  AdminProjectCreate,
  AdminProjectUpdate,
  AdminSkillCreate,
  AdminSkillUpdate,
  AdminSocialLinksReorder,
  AdminSocialLinkUpdate,
  MediaAssetUpdateRequest,
  MediaResumeActivateRequest,
  MediaUploadCompleteRequest,
  MediaUploadIntentRequest,
  ProjectMediaAttachRequest,
} from '@portfolio/shared';

export interface ApiProblemDetails {
  type?: string;
  title?: string;
  status?: number;
  detail?: string;
  code?: string;
  requestId?: string;
  fieldErrors?: Record<string, string[]>;
}

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;
  readonly requestId: string | null;
  readonly fieldErrors: Record<string, string[]>;

  constructor(status: number, payload: ApiProblemDetails) {
    super(payload.detail || payload.title || `Request failed (${status})`);
    this.status = status;
    this.code = payload.code || 'API_ERROR';
    this.requestId = payload.requestId ?? null;
    this.fieldErrors = payload.fieldErrors ?? {};
  }
}

const rawBase =
  (import.meta.env.VITE_API_BASE_URL as string | undefined) || 'http://127.0.0.1:4000';
export const API_BASE_URL = rawBase.replace(/\/+$/, '');

let inMemoryCsrfToken: string | null = null;

export function setCsrfToken(token: string | null) {
  inMemoryCsrfToken = token;
}

export function getCsrfToken(): string | null {
  return inMemoryCsrfToken;
}

async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const method = (init.method || 'GET').toUpperCase();
  const headers = new Headers(init.headers);
  headers.set('Accept', 'application/json');

  if (init.body !== undefined && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method) && inMemoryCsrfToken) {
    headers.set('X-CSRF-Token', inMemoryCsrfToken);
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    method,
    headers,
    credentials: 'include',
  });

  const text = await response.text();
  let json: unknown = {};
  if (text) {
    try {
      json = JSON.parse(text);
    } catch {
      json = {};
    }
  }

  if (!response.ok) {
    const problem = (json && typeof json === 'object' ? json : {}) as ApiProblemDetails;
    if (response.status === 401) {
      inMemoryCsrfToken = null;
    }
    throw new ApiClientError(response.status, problem);
  }

  const envelope = json as { data?: T };
  return (envelope?.data ?? json) as T;
}

export interface AdminSessionSummary {
  sessionId: string;
  adminId: string;
  email: string;
  displayName: string;
  createdAt: string;
  lastSeenAt: string;
  lastReauthenticatedAt: string;
  idleExpiresAt: string;
  absoluteExpiresAt: string;
}

export interface LoginChallengeResponse {
  challengeId: string;
  expiresAt: string;
  resendCooldownSeconds: number;
  otpDeliveryStatus: 'sent' | 'provider_disabled';
  message: string;
}

export interface VerifyOtpResponse {
  authenticated: boolean;
  csrfToken: string;
  session: AdminSessionSummary;
}

export interface AdminProjectRecord {
  id: string;
  slug: string;
  title: string;
  subtitle: string;
  category: string;
  status: 'completed' | 'ongoing' | 'lab';
  editorialState: 'draft' | 'review' | 'published' | 'archived';
  summary: string;
  problemMd?: string;
  solutionMd?: string;
  architectureMd?: string;
  implementationMd?: string;
  securityMd?: string;
  caseStudyMd?: string;
  highlights: string[];
  techStack: string[];
  integrations: string[];
  githubUrl: string | null;
  liveUrl: string | null;
  ctaPrimaryLabel?: string;
  ctaSecondaryLabel?: string;
  seoTitle?: string | null;
  seoDescription?: string | null;
  canonicalPath?: string | null;
  featured: boolean;
  sortOrder: number;
  version: number;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectRevisionRecord {
  id: string;
  entityType: string;
  entityId: string;
  version: number;
  editorialState: string;
  snapshotJson: Record<string, unknown>;
  actorAdminId: string | null;
  changeSummary: string;
  createdAt: string;
}

export interface ExperienceRecord {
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
  editorialState: 'draft' | 'review' | 'published' | 'archived';
  visible: boolean;
  sortOrder: number;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface CertificationRecord {
  id: string;
  title: string;
  issuer: string;
  classification: 'certification' | 'course' | 'learning_path' | 'workshop' | 'other';
  issueDate: string | null;
  expiryDate: string | null;
  credentialId: string | null;
  credentialUrl: string | null;
  description: string;
  editorialState: 'draft' | 'review' | 'published' | 'archived';
  visible: boolean;
  sortOrder: number;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface ProfileBundleResponse {
  profile: {
    id: string;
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
    version: number;
    updatedAt: string;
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
    sortOrder: number;
    published: boolean;
  }>;
  skillGroups: Array<{
    id: string;
    slug: string;
    name: string;
    description: string;
    isSecondaryEdge: boolean;
    sortOrder: number;
    published: boolean;
    skills: Array<{
      id: string;
      groupId: string;
      name: string;
      categoryKey: 'languages' | 'frontend' | 'backend' | 'databases' | 'tools';
      iconClass: string;
      sortOrder: number;
      published: boolean;
    }>;
  }>;
}

export interface SocialLinkRecord {
  id: string;
  provider:
    | 'github'
    | 'linkedin'
    | 'instagram'
    | 'whatsapp'
    | 'telegram'
    | 'x'
    | 'youtube'
    | 'discord'
    | 'tryhackme';
  label: string;
  url: string;
  enabled: boolean;
  showInHeader: boolean;
  showInFooter: boolean;
  showInContact: boolean;
  iconKey: string;
  sortOrder: number;
}

export interface SiteSettingsRecord {
  availability: { enabled: boolean; label: string };
  emailAck: { enabled: boolean };
  announcement: { enabled: boolean; text: string; href: string };
  resume?: { activeMediaId: string | null; url: string | null; updatedAt: string | null };
}

export interface AdminOverviewResponse {
  counts: {
    publishedProjects: number;
    draftProjects: number;
    featuredProjects: number;
    publishedExperiences: number;
    publishedCertifications: number;
    unreadEnquiries: number;
    publicMediaBytes: number;
    deadLetterJobs: number;
  };
  availability: { enabled: boolean; label: string };
}

export interface SessionListItem {
  id: string;
  userAgentSummary: string;
  lastSeenAt: string;
  lastReauthenticatedAt: string;
  idleExpiresAt: string;
  absoluteExpiresAt: string;
  revokedAt: string | null;
  createdAt: string;
  isCurrent: boolean;
}

export interface AuditLogRecord {
  id: string;
  actorAdminId: string | null;
  sessionId: string | null;
  action: string;
  targetType: string;
  targetId: string | null;
  result: 'success' | 'denied' | 'failure';
  requestId: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface MediaAssetRecord {
  id: string;
  bucketScope: 'public' | 'private';
  bucketName: string;
  objectKey: string;
  publicUrl: string | null;
  originalFilename: string;
  displayFilename: string;
  declaredMime: string;
  detectedMime: string;
  kind: 'image' | 'video' | 'pdf' | 'attachment' | 'other';
  sizeBytes: number;
  originalBytes: number | null;
  checksumSha256: string;
  width: number | null;
  height: number | null;
  durationSeconds: number | null;
  altText: string;
  compressionPreset: string | null;
  status: 'pending' | 'ready' | 'trashed' | 'deleted';
  trashedAt: string | null;
  purgeAfter: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface MediaUsageSummary {
  totalReadyBytes: number;
  publicBytes: number;
  privateBytes: number;
  totalAssets: number;
  abandonedIntents: number;
  quotaBytes: number;
}

export interface MediaListResponse {
  items: MediaAssetRecord[];
  usage: MediaUsageSummary;
  storageConfigured: boolean;
  publicBaseUrl: string;
}

export interface MediaUploadIntentResponse {
  intent: {
    id: string;
    bucketScope: 'public' | 'private';
    objectKey: string;
    expectedMime: string;
    maxSizeBytes: number;
    expiresAt: string;
  };
  upload: {
    mode: 'single' | 'multipart';
    url: string | null;
    multipart: {
      uploadId: string;
      partUrls: Array<{ partNumber: number; url: string }>;
    } | null;
    requiredHeaders: Record<string, string>;
    expiresAt: string;
  };
}

export interface ResumeVersionRecord {
  id: string;
  mediaAssetId: string;
  versionLabel: string;
  isActive: boolean;
  publishedAt: string | null;
  createdAt: string;
  displayFilename: string;
  publicUrl: string | null;
  sizeBytes: number;
}

export interface ProjectMediaLinkRecord {
  id: string;
  projectId: string;
  mediaAssetId: string;
  role: 'cover' | 'gallery' | 'demo_video' | 'attachment';
  caption: string;
  altText: string;
  sortOrder: number;
  publicUrl: string | null;
  displayFilename: string;
  kind: string;
  status: string;
}

export const adminApi = {
  // Health
  getHealth: () => apiRequest<{ status: string; timestamp: string }>('/v1/health'),

  // Auth & Security
  getSession: async () => {
    const res = await apiRequest<VerifyOtpResponse>('/v1/auth/session');
    if (res.csrfToken) {
      setCsrfToken(res.csrfToken);
    }
    return res;
  },
  login: (payload: { email: string; password: string }) =>
    apiRequest<LoginChallengeResponse>('/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  verifyOtp: async (payload: { challengeId: string; code: string }) => {
    const res = await apiRequest<VerifyOtpResponse>('/v1/auth/verify-otp', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    setCsrfToken(res.csrfToken);
    return res;
  },
  resendOtp: (challengeId: string) =>
    apiRequest<LoginChallengeResponse>('/v1/auth/resend-otp', {
      method: 'POST',
      body: JSON.stringify({ challengeId }),
    }),
  logout: async () => {
    try {
      await apiRequest('/v1/auth/logout', { method: 'POST' });
    } finally {
      setCsrfToken(null);
    }
  },
  requestPasswordChallenge: () =>
    apiRequest<LoginChallengeResponse>('/v1/auth/password-challenge', {
      method: 'POST',
    }),
  changePassword: (payload: {
    currentPassword: string;
    newPassword: string;
    challengeId: string;
    code: string;
  }) =>
    apiRequest<{ passwordChanged: boolean; revokedOtherSessions: number }>(
      '/v1/auth/change-password',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    ),
  requestReauthChallenge: () =>
    apiRequest<LoginChallengeResponse>('/v1/auth/reauth-challenge', {
      method: 'POST',
    }),
  reauthenticate: async (payload: { password: string; challengeId: string; code: string }) => {
    const res = await apiRequest<{ reauthenticated: boolean; csrfToken: string }>(
      '/v1/auth/reauthenticate',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    );
    if (res.csrfToken) {
      setCsrfToken(res.csrfToken);
    }
    return res;
  },

  // Overview
  getOverview: () => apiRequest<AdminOverviewResponse>('/v1/admin/overview'),

  // Projects
  listProjects: () => apiRequest<{ items: AdminProjectRecord[] }>('/v1/admin/projects'),
  getProject: (id: string) =>
    apiRequest<{ project: AdminProjectRecord }>(`/v1/admin/projects/${id}`),
  listProjectRevisions: (id: string) =>
    apiRequest<{ items: ProjectRevisionRecord[] }>(`/v1/admin/projects/${id}/revisions`),
  createProject: (payload: AdminProjectCreate) =>
    apiRequest<{ project: AdminProjectRecord }>('/v1/admin/projects', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  duplicateProject: (id: string) =>
    apiRequest<{ project: AdminProjectRecord }>(`/v1/admin/projects/${id}/duplicate`, {
      method: 'POST',
    }),
  updateProject: (id: string, payload: AdminProjectUpdate) =>
    apiRequest<{ project: AdminProjectRecord }>(`/v1/admin/projects/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  reorderProjects: (items: Array<{ id: string; sortOrder: number }>) =>
    apiRequest<{ reordered: boolean }>('/v1/admin/projects/reorder', {
      method: 'PATCH',
      body: JSON.stringify({ items }),
    }),
  publishProject: (id: string) =>
    apiRequest<{ projectId: string; newVersion: number; revisionId: string; outboxId: string }>(
      `/v1/admin/projects/${id}/publish`,
      { method: 'POST' },
    ),

  // Experience
  listExperiences: () => apiRequest<{ items: ExperienceRecord[] }>('/v1/admin/experiences'),
  createExperience: (payload: AdminExperienceCreate) =>
    apiRequest<{ experience: ExperienceRecord }>('/v1/admin/experiences', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateExperience: (id: string, payload: AdminExperienceUpdate) =>
    apiRequest<{ experience: ExperienceRecord }>(`/v1/admin/experiences/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteExperience: (id: string) =>
    apiRequest<{ deleted: boolean }>(`/v1/admin/experiences/${id}`, { method: 'DELETE' }),

  // Certifications
  listCertifications: () =>
    apiRequest<{ items: CertificationRecord[] }>('/v1/admin/certifications'),
  createCertification: (payload: AdminCertificationCreate) =>
    apiRequest<{ certification: CertificationRecord }>('/v1/admin/certifications', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateCertification: (id: string, payload: AdminCertificationUpdate) =>
    apiRequest<{ certification: CertificationRecord }>(`/v1/admin/certifications/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteCertification: (id: string) =>
    apiRequest<{ deleted: boolean }>(`/v1/admin/certifications/${id}`, { method: 'DELETE' }),

  // Profile, Education & Skills
  getProfileBundle: () => apiRequest<ProfileBundleResponse>('/v1/admin/profile'),
  updateProfile: (payload: AdminProfileUpdate) =>
    apiRequest<{ profile: ProfileBundleResponse['profile'] }>('/v1/admin/profile', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  updateEducation: (id: string, payload: AdminEducationUpdate) =>
    apiRequest<{ education: ProfileBundleResponse['education'][number] }>(
      `/v1/admin/education/${id}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      },
    ),
  createSkill: (payload: AdminSkillCreate) =>
    apiRequest<{ skill: ProfileBundleResponse['skillGroups'][number]['skills'][number] }>(
      '/v1/admin/skills',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    ),
  updateSkill: (id: string, payload: AdminSkillUpdate) =>
    apiRequest<{ skill: ProfileBundleResponse['skillGroups'][number]['skills'][number] }>(
      `/v1/admin/skills/${id}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      },
    ),
  deleteSkill: (id: string) =>
    apiRequest<{ deleted: boolean }>(`/v1/admin/skills/${id}`, { method: 'DELETE' }),

  // Social Links & Site Settings
  listSocialLinks: () => apiRequest<{ items: SocialLinkRecord[] }>('/v1/admin/social-links'),
  updateSocialLink: (payload: AdminSocialLinkUpdate) =>
    apiRequest<{ socialLink: SocialLinkRecord }>('/v1/admin/social-links', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  reorderSocialLinks: (payload: AdminSocialLinksReorder) =>
    apiRequest<{ reordered: boolean }>('/v1/admin/social-links/reorder', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  getSiteSettings: () => apiRequest<SiteSettingsRecord>('/v1/admin/settings'),
  updateSiteSettings: (payload: Partial<SiteSettingsRecord>) =>
    apiRequest<SiteSettingsRecord>('/v1/admin/settings', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  // Sessions & Audit Log
  listSessions: () => apiRequest<{ items: SessionListItem[] }>('/v1/admin/sessions'),
  revokeSession: (id: string) =>
    apiRequest<{ revoked: boolean }>(`/v1/admin/sessions/${id}`, { method: 'DELETE' }),
  revokeOtherSessions: () =>
    apiRequest<{ revokedCount: number }>('/v1/admin/sessions/revoke-others', {
      method: 'POST',
    }),
  revokeAllSessions: () =>
    apiRequest<{ revokedCount: number }>('/v1/admin/sessions/revoke-all', { method: 'POST' }),
  listAuditLogs: () => apiRequest<{ items: AuditLogRecord[] }>('/v1/admin/audit-logs'),

  // Phase 6: Media Library, Project Media & Resume Versions
  listMedia: (
    filters: {
      bucketScope?: 'public' | 'private';
      kind?: string;
      status?: string;
      search?: string;
    } = {},
  ) => {
    const qs = new URLSearchParams();
    if (filters.bucketScope) qs.set('bucketScope', filters.bucketScope);
    if (filters.kind) qs.set('kind', filters.kind);
    if (filters.status) qs.set('status', filters.status);
    if (filters.search) qs.set('search', filters.search);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return apiRequest<MediaListResponse>(`/v1/admin/media${suffix}`);
  },
  createMediaUploadIntent: (payload: MediaUploadIntentRequest) =>
    apiRequest<MediaUploadIntentResponse>('/v1/admin/media/upload-intents', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  completeMediaUploadIntent: (intentId: string, payload: MediaUploadCompleteRequest) =>
    apiRequest<{ asset: MediaAssetRecord }>(`/v1/admin/media/upload-intents/${intentId}/complete`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  abortMediaUploadIntent: (intentId: string) =>
    apiRequest<{ aborted: boolean }>(`/v1/admin/media/upload-intents/${intentId}/abort`, {
      method: 'POST',
      body: JSON.stringify({}),
    }),
  updateMediaMetadata: (id: string, payload: MediaAssetUpdateRequest) =>
    apiRequest<{ asset: MediaAssetRecord }>(`/v1/admin/media/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  getMediaDownloadUrl: (id: string) =>
    apiRequest<{ url: string; expiresAt: string }>(`/v1/admin/media/${id}/download-url`),
  deleteMediaAsset: (id: string, purge = false) =>
    apiRequest<{ purged?: boolean; asset?: MediaAssetRecord }>(
      `/v1/admin/media/${id}${purge ? '?purge=true' : ''}`,
      { method: 'DELETE' },
    ),
  restoreMediaAsset: (id: string) =>
    apiRequest<{ asset: MediaAssetRecord }>(`/v1/admin/media/${id}/restore`, {
      method: 'POST',
      body: JSON.stringify({}),
    }),
  listProjectMedia: (projectId: string) =>
    apiRequest<{ items: ProjectMediaLinkRecord[] }>(`/v1/admin/projects/${projectId}/media`),
  attachProjectMedia: (projectId: string, payload: ProjectMediaAttachRequest) =>
    apiRequest<{ projectMedia: ProjectMediaLinkRecord }>(`/v1/admin/projects/${projectId}/media`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  detachProjectMedia: (projectId: string, mediaAssetId: string, role = 'cover') =>
    apiRequest<{ detached: boolean }>(
      `/v1/admin/projects/${projectId}/media/${mediaAssetId}?role=${encodeURIComponent(role)}`,
      { method: 'DELETE' },
    ),
  listResumes: () => apiRequest<{ items: ResumeVersionRecord[] }>('/v1/admin/resumes'),
  activateResume: (payload: MediaResumeActivateRequest) =>
    apiRequest<{ version: ResumeVersionRecord }>('/v1/admin/resumes/activate', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};
