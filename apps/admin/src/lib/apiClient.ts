import type {
  ConfigStatusPayload,
  CoreReportPayload,
  DatePreset,
  Ga4StatusResponse,
  RealtimePayload,
  AdminCertificationCreate,
  AdminCertificationUpdate,
  AdminEnquiryReplyRequest,
  AdminEnquiryUpdateRequest,
  AdminExperienceCreate,
  AdminExperienceUpdate,
  AdminMailSendRequest,
  AdminProjectCreate,
  AdminProjectUpdate,
  AdminSocialLinkCreate,
  AdminSocialLinksReorder,
  AdminSocialLinkUpdate,
  EnquiryStatus,
  GmailConnectRequest,
  GmailDisconnectRequest,
  GmailSendRequest,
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

async function refreshCsrfTokenQuietly(): Promise<string | null> {
  try {
    const response = await fetch(`${API_BASE_URL}/v1/auth/csrf`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      credentials: 'include',
    });
    if (!response.ok) return null;
    const json = (await response.json()) as { data?: { csrfToken?: string } };
    const token = json?.data?.csrfToken ?? null;
    if (token) {
      inMemoryCsrfToken = token;
    }
    return token;
  } catch {
    return null;
  }
}

async function apiRequest<T>(
  path: string,
  init: RequestInit = {},
  isCsrfRetry = false,
): Promise<T> {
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
    if (
      !isCsrfRetry &&
      response.status === 403 &&
      problem.code === 'CSRF_INVALID' &&
      ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method) &&
      path !== '/v1/auth/login' &&
      path !== '/v1/auth/verify-otp'
    ) {
      const refreshedToken = await refreshCsrfTokenQuietly();
      if (refreshedToken) {
        return apiRequest<T>(path, init, true);
      }
    }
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
  totpRequired?: boolean;
  passkeyRequired?: boolean;
}

export interface AdminPasskeyRecord {
  id: string;
  label: string;
  algorithm: string;
  transports: string[];
  lastUsedAt: string | null;
  createdAt: string;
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
  coverImageUrl?: string | null;
  coverMediaAssetId?: string | null;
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
  mediaAssetId?: string | null;
  imageUrl?: string | null;
  description: string;
  editorialState: 'draft' | 'review' | 'published' | 'archived';
  visible: boolean;
  sortOrder: number;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface SocialLinkRecord {
  id: string;
  provider: string;
  label: string;
  url: string;
  enabled: boolean;
  showInHeader: boolean;
  showInFooter: boolean;
  showInContact: boolean;
  iconKey: string;
  iconUrl: string;
  sortOrder: number;
}

export interface SiteSettingsRecord {
  availability: { enabled: boolean; label: string };
  emailAck: { enabled: boolean };
  announcement: { enabled: boolean; text: string; href: string };
  resume?: { activeMediaId: string | null; url: string | null; updatedAt: string | null };
  runtimeControls?: {
    resendInboundEnabled: boolean;
    gmailIntegrationEnabled: boolean;
    crossSiteCookieMode: boolean;
    inlineOutboxPoller: boolean;
  };
  analyticsConfig?: {
    enabled: boolean;
    respectDnt: boolean;
  };
  adminPreferences?: {
    displayTimezone: string;
    reducedMotionOverride: 'system' | 'reduce' | 'no-preference';
    notifyOnEnquiry: boolean;
    notifyOnSecurityAlert: boolean;
    compactDensity: boolean;
  };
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
  getTotpStatus: () =>
    apiRequest<{ enabled: boolean; pending: boolean; verifiedAt: string | null }>(
      '/v1/auth/totp/status',
    ),
  beginTotpEnroll: () =>
    apiRequest<{ secretBase32: string; otpauthUri: string }>('/v1/auth/totp/enroll', {
      method: 'POST',
      body: JSON.stringify({}),
    }),
  confirmTotpEnroll: (code: string) =>
    apiRequest<{ enabled: boolean; verifiedAt: string }>('/v1/auth/totp/confirm', {
      method: 'POST',
      body: JSON.stringify({ code }),
    }),
  requestTotpDisableChallenge: () =>
    apiRequest<LoginChallengeResponse>('/v1/auth/totp/disable-challenge', {
      method: 'POST',
      body: JSON.stringify({}),
    }),
  disableTotp: (payload: { currentPassword: string; challengeId: string; code: string }) =>
    apiRequest<{ disabled: boolean }>('/v1/auth/totp/disable', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  requestEmailChangeChallenge: (payload: { currentPassword: string; newEmail: string }) =>
    apiRequest<LoginChallengeResponse>('/v1/auth/email/challenge', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  initiateEmailChange: (payload: {
    currentPassword: string;
    newEmail: string;
    challengeId: string;
    code: string;
  }) =>
    apiRequest<LoginChallengeResponse>('/v1/auth/email/initiate', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  confirmEmailChange: (payload: { challengeId: string; code: string }) =>
    apiRequest<{ newEmail: string; revokedOtherSessions: number }>('/v1/auth/email/confirm', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  login: (payload: { email: string; password: string }) =>
    apiRequest<LoginChallengeResponse>('/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  verifyOtp: async (payload: {
    challengeId: string;
    code: string;
    totpCode?: string;
    passkeyAssertion?: {
      id: string;
      clientDataJSON: string;
      authenticatorData: string;
      signature: string;
    };
  }) => {
    const res = await apiRequest<VerifyOtpResponse>('/v1/auth/verify-otp', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    setCsrfToken(res.csrfToken);
    return res;
  },
  getPasskeysStatus: () => apiRequest<{ items: AdminPasskeyRecord[] }>('/v1/auth/passkeys/status'),
  createPasskeyRegisterOptions: () =>
    apiRequest<{
      challenge: string;
      rp: { name: string; id: string };
      user: { id: string; name: string; displayName: string };
      pubKeyCredParams: Array<{ type: 'public-key'; alg: number }>;
      excludeCredentials: Array<{ id: string; type: 'public-key'; transports?: string[] }>;
      timeout: number;
      authenticatorSelection?: AuthenticatorSelectionCriteria;
      attestation?: AttestationConveyancePreference;
    }>('/v1/auth/passkeys/register-options', {
      method: 'POST',
      body: JSON.stringify({}),
    }),
  verifyPasskeyRegistration: (payload: {
    label: string;
    id: string;
    clientDataJSON: string;
    attestationObject?: string;
    publicKeySpki?: string;
    transports: string[];
  }) =>
    apiRequest<{ passkey: AdminPasskeyRecord }>('/v1/auth/passkeys/register-verify', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  deletePasskey: (id: string) =>
    apiRequest<{ deleted: boolean }>(`/v1/auth/passkeys/${id}`, {
      method: 'DELETE',
    }),
  createPasskeyLoginOptions: (challengeId: string) =>
    apiRequest<{
      challenge: string;
      rpId: string;
      timeout: number;
      userVerification?: UserVerificationRequirement;
      allowCredentials: Array<{ id: string; type: 'public-key'; transports?: string[] }>;
    }>('/v1/auth/passkeys/login-options', {
      method: 'POST',
      body: JSON.stringify({ challengeId }),
    }),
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
  restoreProjectRevision: (projectId: string, revisionId: string) =>
    apiRequest<{ project: AdminProjectRecord }>(
      `/v1/admin/projects/${projectId}/revisions/${revisionId}/restore`,
      { method: 'POST' },
    ),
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
  createProjectPreviewToken: (id: string) =>
    apiRequest<{
      previewToken: string;
      slug: string;
      previewPath: string;
      expiresAt: string;
    }>(`/v1/admin/projects/${id}/preview-token`, { method: 'POST' }),
  deleteProject: (id: string) =>
    apiRequest<{ deleted: boolean }>(`/v1/admin/projects/${id}`, { method: 'DELETE' }),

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
  reorderExperiences: (items: Array<{ id: string; sortOrder: number }>) =>
    apiRequest<{ reordered: boolean }>('/v1/admin/experiences/reorder', {
      method: 'PATCH',
      body: JSON.stringify({ items }),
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
  reorderCertifications: (items: Array<{ id: string; sortOrder: number }>) =>
    apiRequest<{ reordered: boolean }>('/v1/admin/certifications/reorder', {
      method: 'PATCH',
      body: JSON.stringify({ items }),
    }),
  deleteCertification: (id: string) =>
    apiRequest<{ deleted: boolean }>(`/v1/admin/certifications/${id}`, { method: 'DELETE' }),

  // Social Links & Site Settings
  listSocialLinks: () => apiRequest<{ items: SocialLinkRecord[] }>('/v1/admin/social-links'),
  createSocialLink: (payload: AdminSocialLinkCreate) =>
    apiRequest<{ socialLink: SocialLinkRecord }>('/v1/admin/social-links', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateSocialLink: (payload: AdminSocialLinkUpdate) =>
    apiRequest<{ socialLink: SocialLinkRecord }>('/v1/admin/social-links', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  deleteSocialLink: (provider: string) =>
    apiRequest<{ deleted: boolean }>(`/v1/admin/social-links/${encodeURIComponent(provider)}`, {
      method: 'DELETE',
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
  listAuditLogs: (
    filters: {
      action?: string;
      targetType?: string;
      result?: 'all' | 'success' | 'denied' | 'failure';
      search?: string;
      limit?: number;
    } = {},
  ) => {
    const qs = new URLSearchParams();
    if (filters.action) qs.set('action', filters.action);
    if (filters.targetType) qs.set('targetType', filters.targetType);
    if (filters.result && filters.result !== 'all') qs.set('result', filters.result);
    if (filters.search) qs.set('search', filters.search);
    if (filters.limit) qs.set('limit', String(filters.limit));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return apiRequest<{ items: AuditLogRecord[] }>(`/v1/admin/audit-logs${suffix}`);
  },

  // Phase 6: Media Library, Project Media & Resume Versions
  listMedia: (
    filters: {
      bucketScope?: 'public' | 'private';
      kind?: string;
      status?: string;
      search?: string;
      limit?: number;
    } = {},
  ) => {
    const qs = new URLSearchParams();
    if (filters.bucketScope) qs.set('bucketScope', filters.bucketScope);
    if (filters.kind) qs.set('kind', filters.kind);
    if (filters.status) qs.set('status', filters.status);
    if (filters.search) qs.set('search', filters.search);
    if (filters.limit) qs.set('limit', String(filters.limit));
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
  reconcileMedia: () =>
    apiRequest<{
      storageConfigured: boolean;
      totalR2Objects: number;
      totalTrackedAssets: number;
      orphanObjects: Array<{ scope: 'public' | 'private'; objectKey: string }>;
      missingDbObjects: Array<{
        id: string;
        bucketScope: 'public' | 'private';
        objectKey: string;
        displayFilename: string;
      }>;
    }>('/v1/admin/media/reconcile'),
  purgeOrphanMediaObjects: (keys: Array<{ scope: 'public' | 'private'; objectKey: string }>) =>
    apiRequest<{ deletedCount: number; skippedTracked: string[] }>(
      '/v1/admin/media/reconcile/purge-orphans',
      {
        method: 'POST',
        body: JSON.stringify({ keys }),
      },
    ),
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

  // Phase 7: Contact Enquiries & Resend Portfolio Mail
  listEnquiries: (filters: { status?: string; search?: string } = {}) => {
    const qs = new URLSearchParams();
    if (filters.status && filters.status !== 'all') qs.set('status', filters.status);
    if (filters.search) qs.set('search', filters.search);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return apiRequest<{ items: EnquiryListItem[] }>(`/v1/admin/enquiries${suffix}`);
  },
  getEnquiryDetail: (id: string) =>
    apiRequest<{ enquiry: EnquiryDetailRecord }>(`/v1/admin/enquiries/${id}`),
  updateEnquiry: (id: string, payload: AdminEnquiryUpdateRequest) =>
    apiRequest<{ enquiry: EnquiryListItem }>(`/v1/admin/enquiries/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  replyEnquiry: (id: string, payload: AdminEnquiryReplyRequest) =>
    apiRequest<{
      emailMessage: PortfolioMailMessageRecord;
      sendStatus: 'sent' | 'disabled' | 'failed';
      errorSummary: string | null;
    }>(`/v1/admin/enquiries/${id}/reply`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  exportEnquiries: () =>
    apiRequest<{ exportedAt: string; count: number; items: Array<Record<string, unknown>> }>(
      '/v1/admin/enquiries/export',
      { method: 'POST', body: JSON.stringify({}) },
    ),

  listMailMessages: (
    filters: { direction?: 'all' | 'inbound' | 'outbound'; search?: string } = {},
  ) => {
    const qs = new URLSearchParams();
    if (filters.direction && filters.direction !== 'all') qs.set('direction', filters.direction);
    if (filters.search) qs.set('search', filters.search);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return apiRequest<{
      items: PortfolioMailMessageRecord[];
      config: PortfolioMailConfig;
    }>(`/v1/admin/mail/messages${suffix}`);
  },
  getMailMessageDetail: (id: string) =>
    apiRequest<{ message: PortfolioMailDetailRecord }>(`/v1/admin/mail/messages/${id}`),
  markMailMessageRead: (id: string, isRead: boolean) =>
    apiRequest<{ message: { id: string; isRead: boolean } }>(`/v1/admin/mail/messages/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ isRead }),
    }),
  sendPortfolioMail: (payload: AdminMailSendRequest) =>
    apiRequest<{
      emailMessage: PortfolioMailMessageRecord;
      sendStatus: 'sent' | 'disabled' | 'failed';
      errorSummary: string | null;
    }>('/v1/admin/mail/send', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getMailAttachmentDownload: (attachmentId: string) =>
    apiRequest<{ downloadUrl: string; expiresAt: string | null; source: string }>(
      `/v1/admin/mail/attachments/${attachmentId}/download`,
    ),
  listMailWebhooks: () =>
    apiRequest<{
      webhooks: ResendWebhookEventRecord[];
      jobs: MailOutboxJobRecord[];
    }>('/v1/admin/mail/webhooks'),
  retryMailOutboxJob: (jobId: string) =>
    apiRequest<{ retried: boolean }>(`/v1/admin/mail/outbox/${jobId}/retry`, {
      method: 'POST',
      body: JSON.stringify({}),
    }),

  // Phase 8 & 10: Analytics (First-Party + Google Analytics 4 OAuth Proxy) & Operations
  getAnalytics: (days: 1 | 7 | 30 | 90 = 30) =>
    apiRequest<AnalyticsSummaryResponse>(`/v1/admin/analytics?days=${days}`),
  getGa4Status: () => apiRequest<Ga4StatusResponse>('/v1/admin/analytics/ga4/status'),
  startGa4OAuth: (returnOrigin: string) =>
    apiRequest<{ authorizationUrl: string }>('/v1/admin/analytics/ga4/oauth/start', {
      method: 'POST',
      body: JSON.stringify({ returnOrigin }),
    }),
  disconnectGa4: () =>
    apiRequest<{ disconnected: boolean }>('/v1/admin/analytics/ga4/disconnect', {
      method: 'POST',
      body: JSON.stringify({}),
    }),
  getGa4Reports: (
    params: {
      preset: DatePreset;
      startDate?: string;
      endDate?: string;
      compare?: boolean;
      country?: string;
      device?: string;
      source?: string;
      landingPage?: string;
      refresh?: boolean;
    },
    signal?: AbortSignal,
  ) => {
    const sp = new URLSearchParams();
    sp.set('preset', params.preset);
    if (params.startDate) sp.set('startDate', params.startDate);
    if (params.endDate) sp.set('endDate', params.endDate);
    sp.set('compare', String(params.compare ?? true));
    if (params.country) sp.set('country', params.country);
    if (params.device) sp.set('device', params.device);
    if (params.source) sp.set('source', params.source);
    if (params.landingPage) sp.set('landingPage', params.landingPage);
    if (params.refresh) sp.set('refresh', 'true');
    return apiRequest<CoreReportPayload | ConfigStatusPayload>(
      `/v1/admin/analytics/ga4/reports?${sp.toString()}`,
      signal ? { signal } : {},
    );
  },
  getGa4Realtime: (refresh = false, signal?: AbortSignal) =>
    apiRequest<RealtimePayload>(
      `/v1/admin/analytics/ga4/realtime${refresh ? '?refresh=true' : ''}`,
      signal ? { signal } : {},
    ),
  getOperationsStatus: () =>
    apiRequest<SystemOperationsStatusResponse>('/v1/admin/operations/status'),
  testIntegrationConnection: (provider: 'supabase' | 'r2' | 'resend' | 'turnstile') =>
    apiRequest<{ integration: SavedIntegrationRecord }>('/v1/admin/operations/test-connection', {
      method: 'POST',
      body: JSON.stringify({ provider }),
    }),
  runOperationsMaintenance: (analyticsRetentionDays = 180) =>
    apiRequest<{ maintenance: MaintenanceRunResult }>('/v1/admin/operations/maintenance', {
      method: 'POST',
      body: JSON.stringify({ analyticsRetentionDays }),
    }),
  exportCmsContentBackup: () =>
    apiRequest<Record<string, unknown>>('/v1/admin/operations/export-content', {
      method: 'POST',
      body: JSON.stringify({}),
    }),

  // Phase 9: Optional Gmail OAuth Connector (strictly separated from Resend Portfolio Mail)
  getGmailStatus: () => apiRequest<GmailStatusResponse>('/v1/admin/gmail/status'),
  initiateGmailConnect: (payload: GmailConnectRequest) =>
    apiRequest<{ authorizeUrl: string; requestedScopes: string[]; expiresAt: string }>(
      '/v1/admin/gmail/connect',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    ),
  syncGmail: () =>
    apiRequest<{ syncedCount: number; historyId: string | null }>('/v1/admin/gmail/sync', {
      method: 'POST',
      body: JSON.stringify({}),
    }),
  listGmailMessages: (
    filters: { direction?: 'all' | 'inbound' | 'outbound'; search?: string } = {},
  ) => {
    const qs = new URLSearchParams();
    if (filters.direction && filters.direction !== 'all') qs.set('direction', filters.direction);
    if (filters.search) qs.set('search', filters.search);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return apiRequest<{ items: GmailMessageRecord[] }>(`/v1/admin/gmail/messages${suffix}`);
  },
  getGmailMessageDetail: (id: string) =>
    apiRequest<{ message: GmailMessageDetailRecord }>(`/v1/admin/gmail/messages/${id}`),
  sendGmailMessage: (payload: GmailSendRequest) =>
    apiRequest<{ sent: { id: string; threadId: string } }>('/v1/admin/gmail/send', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  modifyGmailRead: (id: string, isRead: boolean) =>
    apiRequest<{ message: { id: string; isRead: boolean } }>(
      `/v1/admin/gmail/messages/${id}/read`,
      {
        method: 'PATCH',
        body: JSON.stringify({ isRead }),
      },
    ),
  downloadGmailAttachment: async (attachmentId: string, filename: string) => {
    const res = await fetch(`${API_BASE_URL}/v1/admin/gmail/attachments/${attachmentId}/download`, {
      credentials: 'include',
    });
    if (!res.ok) {
      throw new Error(`Attachment download failed (${res.status})`);
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename || 'attachment';
    a.click();
    URL.revokeObjectURL(url);
  },
  disconnectGmail: (payload: GmailDisconnectRequest) =>
    apiRequest<{ disconnected: boolean; purged: boolean; deletedMessages: number }>(
      '/v1/admin/gmail/disconnect',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    ),
};

export interface EnquiryListItem {
  id: string;
  name: string;
  email: string;
  purpose: string;
  subject: string;
  company: string | null;
  message: string;
  status: EnquiryStatus;
  sourcePage: string;
  referrerHost: string | null;
  adminNotes: string;
  readAt: string | null;
  repliedAt: string | null;
  createdAt: string;
  updatedAt: string;
  notificationJobId: string | null;
  notificationStatus: string | null;
  notificationError: string | null;
  outboundCount?: number;
}

export interface EnquiryDetailRecord extends EnquiryListItem {
  notificationAttempts: number | null;
  messages: PortfolioMailMessageRecord[];
  auditTrail: Array<{
    id: string;
    action: string;
    result: string;
    createdAt: string;
    metadataJson: Record<string, unknown>;
  }>;
}

export interface PortfolioMailConfig {
  resendConfigured: boolean;
  inboundEnabled: boolean;
  fromEmail: string;
  replyTo: string;
  webhookConfigured: boolean;
}

export interface PortfolioMailAttachmentRecord {
  id: string;
  messageId: string;
  providerAttachmentId: string | null;
  mediaAssetId: string | null;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  scanStatus: string;
  createdAt: string;
}

export interface PortfolioMailMessageRecord {
  id: string;
  threadId: string | null;
  provider: 'resend' | 'gmail';
  providerMessageId: string | null;
  direction: 'inbound' | 'outbound';
  fromEmail: string;
  toEmails: string[];
  replyTo: string | null;
  subject: string;
  previewText?: string;
  bodyText?: string;
  deliveryStatus: string;
  isRead: boolean;
  enquiryId: string | null;
  sentAt: string | null;
  receivedAt: string | null;
  createdAt: string;
  attachmentCount?: number;
}

export interface PortfolioMailDetailRecord extends PortfolioMailMessageRecord {
  bodyText: string;
  sanitizedHtml: string;
  attachments: PortfolioMailAttachmentRecord[];
  threadMessages: Array<{
    id: string;
    direction: 'inbound' | 'outbound';
    fromEmail: string;
    toEmails: string[];
    subject: string;
    deliveryStatus: string;
    timestamp: string;
  }>;
}

export interface ResendWebhookEventRecord {
  id: string;
  provider: 'resend' | 'gmail';
  providerEventId: string;
  eventType: string;
  status: string;
  summaryJson: Record<string, unknown>;
  errorSummary: string | null;
  receivedAt: string;
  processedAt: string | null;
}

export interface MailOutboxJobRecord {
  id: string;
  eventType: string;
  aggregateType: string;
  aggregateId: string;
  status: string;
  attemptCount: number;
  maxAttempts: number;
  lastError: string | null;
  availableAt: string;
  processedAt: string | null;
  createdAt: string;
}

export interface AnalyticsSummaryResponse {
  windowDays: 1 | 7 | 30 | 90;
  fromDate: string;
  toDate: string;
  dataSource: string;
  privacyMode: string;
  totals: {
    totalEvents: number;
    pageViews: number;
    projectViews: number;
    githubClicks: number;
    liveClicks: number;
    resumeDownloads: number;
    contactSubmits: number;
    socialClicks: number;
  };
  dailySeries: Array<{ day: string; pageViews: number; interactions: number }>;
  popularPaths: Array<{ path: string; count: number }>;
  topProjects: Array<{
    projectSlug: string;
    views: number;
    githubClicks: number;
    liveClicks: number;
  }>;
  topReferrers: Array<{ referrerHost: string; count: number }>;
  deviceBreakdown: Array<{ deviceCategory: string; count: number }>;
  recentEvents?: Array<{
    id: string;
    eventType: string;
    path: string;
    projectSlug: string | null;
    referrerHost: string | null;
    deviceCategory: string;
    createdAt: string;
  }>;
}

export interface SavedIntegrationRecord {
  provider: string;
  status: string;
  lastCheckedAt: string | null;
  lastSuccessAt: string | null;
  lastErrorSummary: string | null;
  metadataJson: Record<string, unknown>;
}

export interface MaintenanceRunResult {
  deletedChallenges: number;
  deletedSessions: number;
  deletedRateLimits: number;
  expiredUploadIntents: number;
  rolledUpEvents: number;
  prunedAnalyticsEvents: number;
}

export interface SystemOperationsStatusResponse {
  database: { connected: boolean; latencyMs: number };
  outbox: { pending: number; processing: number; completed: number; deadLetter: number };
  retention: {
    analyticsEventsCount: number;
    analyticsRollupsCount: number;
    expiredChallengesCount: number;
    revokedOrExpiredSessionsCount: number;
  };
  activeAdminSessions: number;
  savedConnections: SavedIntegrationRecord[];
  providers: {
    supabase: { configured: boolean; liveStatus?: string; adminAllowlistConfigured: boolean };
    r2: {
      configured: boolean;
      liveStatus?: string;
      publicBucket: string;
      privateBucket: string;
      publicBaseUrl: string;
    };
    resend: {
      configured: boolean;
      liveStatus?: string;
      inboundEnabled: boolean;
      webhookConfigured: boolean;
    };
    turnstile: { configured: boolean; liveStatus?: string };
    gmail: { enabled: boolean; status: string };
  };
  crossSiteCookieMode: boolean;
  inlineOutboxPoller: boolean;
  nodeEnv: string;
}

export interface GmailStatusResponse {
  oauthConfigured: boolean;
  pubsubConfigured: boolean;
  connected: boolean;
  accountEmail: string | null;
  redirectUri?: string;
  grantedScopes: string[];
  capabilities: {
    canRead: boolean;
    canSend: boolean;
    canModify: boolean;
  };
  syncState: {
    historyId: string | null;
    lastSyncedAt: string | null;
    watchExpiration: string | null;
    lastErrorSummary: string | null;
  };
}

export interface GmailMessageRecord {
  id: string;
  threadId: string | null;
  gmailThreadId: string | null;
  provider: 'gmail';
  providerMessageId: string;
  direction: 'inbound' | 'outbound';
  fromEmail: string;
  toEmails: string[];
  subject: string;
  previewText: string;
  deliveryStatus: string;
  isRead: boolean;
  sentAt: string | null;
  receivedAt: string | null;
  createdAt: string;
  attachmentCount: number;
}

export interface GmailMessageDetailRecord extends GmailMessageRecord {
  bodyText: string;
  sanitizedHtml: string;
  attachments: Array<{
    id: string;
    providerAttachmentId: string;
    filename: string;
    mimeType: string;
    sizeBytes: number;
  }>;
  threadMessages: Array<{
    id: string;
    direction: 'inbound' | 'outbound';
    fromEmail: string;
    subject: string;
    isRead: boolean;
    timestamp: string;
  }>;
}
