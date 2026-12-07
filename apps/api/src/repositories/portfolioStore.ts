import type { GmailParsedMessage } from '../integrations/gmailProvider.js';
import type {
  AdminCertificationCreate,
  AdminCertificationUpdate,
  AdminExperienceCreate,
  AdminExperienceUpdate,
  AdminProjectCreate,
  AdminProjectUpdate,
  AdminSocialLinkCreate,
  AdminSocialLinkUpdate,
  AnalyticsEventRequest,
  ContactSubmissionRequest,
  MediaAssetUpdateRequest,
  OtpPurpose,
  ProjectMediaAttachRequest,
} from '@portfolio/shared';

export interface AdminAllowlistRecord {
  id: string;
  authUserId: string;
  verifiedEmail: string;
  displayName: string;
  isActive: boolean;
}

export interface AdminChallengeRecord {
  id: string;
  adminId: string;
  purpose: OtpPurpose;
  otpHmac: string;
  expiresAt: Date;
  attemptCount: number;
  maxAttempts: number;
  resendCount: number;
  lastSentAt: Date;
  consumedAt: Date | null;
  invalidatedAt: Date | null;
  targetEmail?: string | null;
}

export interface AdminTotpFactorRecord {
  adminId: string;
  secretEnc: string;
  verifiedAt: Date | null;
  updatedAt: Date;
}

export interface AdminPasskeyRecord {
  id: string;
  adminId: string;
  credentialId: string;
  publicKeySpki: string;
  algorithm: string;
  counter: number;
  transports: string[];
  label: string;
  lastUsedAt: Date | null;
  createdAt: Date;
}

export interface AdminWebAuthnChallengeRecord {
  id: string;
  adminId: string;
  challengeB64u: string;
  purpose: 'register' | 'login';
  loginChallengeId: string | null;
  expiresAt: Date;
  consumedAt: Date | null;
}

export interface AdminSessionWithAllowlist {
  sessionId: string;
  tokenHmac: string;
  csrfHmac: string;
  adminId: string;
  authUserId: string;
  verifiedEmail: string;
  displayName: string;
  adminIsActive: boolean;
  userAgentSummary: string;
  lastReauthenticatedAt: Date;
  lastSeenAt: Date;
  idleExpiresAt: Date;
  absoluteExpiresAt: Date;
  revokedAt: Date | null;
  createdAt: Date;
}

export interface OutboxEventRecord {
  id: string;
  eventType: string;
  aggregateType: string;
  aggregateId: string;
  idempotencyKey: string;
  payload: Record<string, unknown>;
  status: string;
  attemptCount: number;
  maxAttempts: number;
}

export interface AuditLogInput {
  actorAdminId: string | null;
  sessionId: string | null;
  action: string;
  targetType: string;
  targetId?: string | null;
  result: 'success' | 'denied' | 'failure';
  requestId?: string | null;
  metadata?: Record<string, unknown>;
}

export interface EncryptedOAuthTokenRecord {
  ciphertextB64: string;
  nonceB64: string;
  authTagB64: string;
  keyVersion: number;
}

export interface GmailConnectionState {
  status: string;
  accountEmail: string | null;
  grantedScopes: string[];
  hasEncryptedToken: boolean;
  historyId: string | null;
  lastSyncedAt: string | null;
  watchExpiration: string | null;
  lastErrorSummary: string | null;
}

export interface PortfolioStore {
  ping(): Promise<boolean>;

  consumeRateLimit(
    bucketKey: string,
    windowSeconds: number,
    maxHits: number,
  ): Promise<{ allowed: boolean; remaining: number; resetAt: Date }>;

  // Auth & Security
  getActiveAdminAllowlist(): Promise<AdminAllowlistRecord | null>;
  createOtpChallenge(input: {
    adminId: string;
    purpose: OtpPurpose;
    otpHmac: string;
    expiresAt: Date;
    maxAttempts: number;
    requestId: string | null;
    targetEmail?: string | null;
  }): Promise<string>;
  getAdminTotpFactor(adminId: string): Promise<AdminTotpFactorRecord | null>;
  upsertPendingAdminTotpFactor(adminId: string, secretEnc: string): Promise<void>;
  markAdminTotpVerified(adminId: string): Promise<void>;
  deleteAdminTotpFactor(adminId: string): Promise<void>;
  listAdminPasskeys(adminId: string): Promise<AdminPasskeyRecord[]>;
  getAdminPasskeyByCredentialId(
    adminId: string,
    credentialId: string,
  ): Promise<AdminPasskeyRecord | null>;
  insertAdminPasskey(input: {
    adminId: string;
    credentialId: string;
    publicKeySpki: string;
    counter: number;
    transports: string[];
    label: string;
  }): Promise<AdminPasskeyRecord>;
  updateAdminPasskeyCounter(id: string, counter: number): Promise<void>;
  deleteAdminPasskey(adminId: string, passkeyId: string): Promise<boolean>;
  createWebAuthnChallenge(input: {
    adminId: string;
    challengeB64u: string;
    purpose: 'register' | 'login';
    loginChallengeId?: string | null;
    expiresAt: Date;
  }): Promise<string>;
  consumeLatestWebAuthnChallenge(input: {
    adminId: string;
    purpose: 'register' | 'login';
    loginChallengeId?: string | null;
  }): Promise<AdminWebAuthnChallengeRecord | null>;
  updateAdminVerifiedEmail(adminId: string, newEmail: string): Promise<void>;
  getOtpChallengeById(challengeId: string): Promise<AdminChallengeRecord | null>;
  countRecentOtpChallenges(adminId: string, windowMinutes: number): Promise<number>;
  updateOtpChallengeForResend(input: {
    challengeId: string;
    otpHmac: string;
    expiresAt: Date;
  }): Promise<void>;
  consumeOtpChallenge(
    challengeId: string,
    expectedPurpose: OtpPurpose,
    providedHmac: string,
  ): Promise<{ verified: boolean; reason: string; adminId: string | null }>;

  createAdminSession(input: {
    tokenHmac: string;
    csrfHmac: string;
    adminId: string;
    userAgentSummary: string;
    ipHmac: string | null;
    idleExpiresAt: Date;
    absoluteExpiresAt: Date;
  }): Promise<AdminSessionWithAllowlist>;
  getSessionByTokenHmac(tokenHmac: string): Promise<AdminSessionWithAllowlist | null>;
  touchSession(sessionId: string, nextIdleExpiresAt: Date): Promise<void>;
  rotateSessionToken(input: {
    sessionId: string;
    newTokenHmac: string;
    newCsrfHmac: string;
    newIdleExpiresAt: Date;
    markReauthenticated: boolean;
  }): Promise<AdminSessionWithAllowlist | null>;
  listAdminSessions(adminId: string): Promise<AdminSessionWithAllowlist[]>;
  revokeSessionById(adminId: string, sessionId: string, reason: string): Promise<boolean>;
  revokeOtherSessions(adminId: string, keepSessionId: string, reason: string): Promise<number>;
  revokeAllSessions(adminId: string, reason: string): Promise<number>;
  appendAuditLog(input: AuditLogInput): Promise<void>;
  listAuditLogs(limit: number): Promise<Array<Record<string, unknown>>>;

  // Public Reads & Submissions
  listPublicProjects(): Promise<Array<Record<string, unknown>>>;
  getPublicProjectBySlug(slug: string): Promise<Record<string, unknown> | null>;
  getPublishedRedirectBySlug(oldSlug: string): Promise<string | null>;
  getProjectForPreviewBySlug(slug: string): Promise<Record<string, unknown> | null>;
  listPublicExperiences(): Promise<Array<Record<string, unknown>>>;
  listPublicCertifications(): Promise<Array<Record<string, unknown>>>;
  getPublicSiteSettings(): Promise<Record<string, unknown>>;
  createContactEnquiryWithOutbox(input: {
    data: ContactSubmissionRequest;
    ipHmac: string | null;
    idempotencyKey: string | null;
  }): Promise<{ enquiryId: string; deduplicated: boolean }>;
  recordAnalyticsEvent(input: AnalyticsEventRequest): Promise<void>;

  // Admin CMS
  getAdminOverview(): Promise<Record<string, unknown>>;
  listAdminProjects(): Promise<Array<Record<string, unknown>>>;
  getAdminProjectById(id: string): Promise<Record<string, unknown> | null>;
  listProjectRevisions(projectId: string): Promise<Array<Record<string, unknown>>>;
  createAdminProject(input: AdminProjectCreate): Promise<Record<string, unknown>>;
  duplicateAdminProject(id: string): Promise<Record<string, unknown> | null>;
  updateAdminProject(
    id: string,
    input: AdminProjectUpdate,
  ): Promise<Record<string, unknown> | null>;
  reorderAdminProjects(items: Array<{ id: string; sortOrder: number }>): Promise<void>;
  deleteAdminProject(id: string): Promise<boolean>;
  publishAdminProject(
    id: string,
    actorAdminId: string,
    changeSummary: string,
  ): Promise<{ projectId: string; newVersion: number; revisionId: string; outboxId: string }>;
  restoreProjectRevision(
    projectId: string,
    revisionId: string,
    actorAdminId: string,
  ): Promise<Record<string, unknown> | null>;

  listAdminExperiences(): Promise<Array<Record<string, unknown>>>;
  createAdminExperience(input: AdminExperienceCreate): Promise<Record<string, unknown>>;
  updateAdminExperience(
    id: string,
    input: AdminExperienceUpdate,
  ): Promise<Record<string, unknown> | null>;
  reorderAdminExperiences(items: Array<{ id: string; sortOrder: number }>): Promise<void>;
  deleteAdminExperience(id: string): Promise<boolean>;

  listAdminCertifications(): Promise<Array<Record<string, unknown>>>;
  createAdminCertification(input: AdminCertificationCreate): Promise<Record<string, unknown>>;
  updateAdminCertification(
    id: string,
    input: AdminCertificationUpdate,
  ): Promise<Record<string, unknown> | null>;
  reorderAdminCertifications(items: Array<{ id: string; sortOrder: number }>): Promise<void>;
  deleteAdminCertification(id: string): Promise<boolean>;

  listAdminSocialLinks(): Promise<Array<Record<string, unknown>>>;
  createAdminSocialLink(input: AdminSocialLinkCreate): Promise<Record<string, unknown>>;
  updateAdminSocialLink(input: AdminSocialLinkUpdate): Promise<Record<string, unknown>>;
  deleteAdminSocialLink(provider: string): Promise<boolean>;
  reorderAdminSocialLinks(items: Array<{ provider: string; sortOrder: number }>): Promise<void>;
  getAdminSiteSettings(): Promise<Record<string, unknown>>;
  updateAdminSiteSettings(input: {
    availability?: { enabled: boolean; label: string } | undefined;
    emailAck?: { enabled: boolean } | undefined;
    announcement?: { enabled: boolean; text: string; href: string } | undefined;
    runtimeControls?:
      | {
          resendInboundEnabled: boolean;
          gmailIntegrationEnabled: boolean;
          crossSiteCookieMode: boolean;
          inlineOutboxPoller: boolean;
        }
      | undefined;
    analyticsConfig?: { enabled: boolean; respectDnt: boolean } | undefined;
    adminPreferences?:
      | {
          displayTimezone: string;
          reducedMotionOverride: 'system' | 'reduce' | 'no-preference';
          notifyOnEnquiry: boolean;
          notifyOnSecurityAlert: boolean;
          compactDensity: boolean;
        }
      | undefined;
  }): Promise<Record<string, unknown>>;

  // Phase 6: R2 Media Library & Resume Versioning
  getMediaUsageSummary(): Promise<{
    totalReadyBytes: number;
    publicBytes: number;
    privateBytes: number;
    totalAssets: number;
    abandonedIntents: number;
  }>;
  listMediaAssets(filters: {
    bucketScope?: 'public' | 'private';
    kind?: string;
    status?: string;
    search?: string;
    limit?: number;
  }): Promise<Array<Record<string, unknown>>>;
  getMediaAssetById(id: string): Promise<Record<string, unknown> | null>;
  getMediaAssetReferences(id: string): Promise<{
    projectLinks: number;
    profileAvatars: number;
    experienceLogos: number;
    certifications: number;
    resumeVersions: number;
    total: number;
  }>;
  createMediaUploadIntent(input: {
    bucketScope: 'public' | 'private';
    objectKey: string;
    category: string;
    expectedMime: string;
    maxSizeBytes: number;
    checksumSha256: string;
    compressionPreset: string | null;
    isMultipart: boolean;
    r2UploadId: string | null;
    expiresAt: Date;
    createdBySessionId: string;
  }): Promise<Record<string, unknown>>;
  getMediaUploadIntentById(id: string): Promise<Record<string, unknown> | null>;
  updateMediaUploadIntentStatus(
    id: string,
    status: 'expired' | 'aborted' | 'failed',
  ): Promise<void>;
  completeMediaUploadIntentAtomic(input: {
    intentId: string;
    bucketScope: 'public' | 'private';
    bucketName: string;
    objectKey: string;
    publicUrl: string | null;
    originalFilename: string;
    displayFilename: string;
    declaredMime: string;
    detectedMime: string;
    kind: string;
    sizeBytes: number;
    originalBytes: number | null;
    checksumSha256: string;
    width: number | null;
    height: number | null;
    durationSeconds: number | null;
    altText: string;
    compressionPreset: string | null;
    uploadedBy: string;
  }): Promise<Record<string, unknown>>;
  updateMediaAssetMetadata(
    id: string,
    input: MediaAssetUpdateRequest,
  ): Promise<Record<string, unknown> | null>;
  trashMediaAsset(id: string): Promise<Record<string, unknown> | null>;
  restoreMediaAsset(id: string): Promise<Record<string, unknown> | null>;
  purgeMediaAsset(id: string): Promise<boolean>;
  listProjectMedia(projectId: string): Promise<Array<Record<string, unknown>>>;
  attachProjectMedia(
    projectId: string,
    input: ProjectMediaAttachRequest,
  ): Promise<Record<string, unknown>>;
  detachProjectMedia(projectId: string, mediaAssetId: string, role: string): Promise<boolean>;
  listResumeVersions(): Promise<Array<Record<string, unknown>>>;
  activateResumeVersion(input: {
    mediaAssetId: string;
    versionLabel: string;
    actorAdminId: string;
  }): Promise<Record<string, unknown>>;
  listExpiredMediaIntents(limit: number): Promise<Array<Record<string, unknown>>>;
  listTrackedMediaObjectKeys(): Promise<{
    publicKeys: Set<string>;
    privateKeys: Set<string>;
    readyAssets: Array<{
      id: string;
      bucketScope: 'public' | 'private';
      objectKey: string;
      displayFilename: string;
    }>;
  }>;

  // Webhooks & Outbox Worker
  recordWebhookEventIfNew(input: {
    provider: 'resend' | 'gmail';
    providerEventId: string;
    eventType: string;
    summaryJson: Record<string, unknown>;
  }): Promise<{ inserted: boolean; id: string | null }>;
  claimOutboxEvents(
    workerId: string,
    limit: number,
    leaseSeconds: number,
  ): Promise<OutboxEventRecord[]>;
  completeOutboxEvent(outboxId: string): Promise<void>;
  failOutboxEvent(
    outboxId: string,
    errorSummary: string,
    nextAvailableAt: Date | null,
    deadLetter: boolean,
  ): Promise<void>;
  enqueueOutboxEvent(input: {
    eventType: string;
    aggregateType: string;
    aggregateId: string;
    idempotencyKey: string;
    payload: Record<string, unknown>;
  }): Promise<void>;

  // Phase 7: Contact Enquiries & Resend Portfolio Mail
  listAdminEnquiries(filters: {
    status?: string;
    search?: string;
    limit?: number;
  }): Promise<Array<Record<string, unknown>>>;
  getAdminEnquiryDetail(id: string): Promise<Record<string, unknown> | null>;
  updateAdminEnquiry(
    id: string,
    updates: { status?: string; adminNotes?: string },
  ): Promise<Record<string, unknown> | null>;
  exportAdminEnquiries(options: { includeSpam?: boolean }): Promise<Array<Record<string, unknown>>>;
  recordEmailMessage(input: {
    threadId?: string | null;
    provider: 'resend' | 'gmail';
    providerMessageId?: string | null;
    direction: 'inbound' | 'outbound';
    fromEmail: string;
    toEmails: string[];
    replyTo?: string | null;
    subject: string;
    bodyText: string;
    sanitizedHtml: string;
    deliveryStatus: string;
    isRead?: boolean;
    enquiryId?: string | null;
    sentAt?: Date | null;
    receivedAt?: Date | null;
  }): Promise<Record<string, unknown>>;
  updateEmailDeliveryStatusByProviderId(
    provider: 'resend' | 'gmail',
    providerMessageId: string,
    deliveryStatus: string,
  ): Promise<boolean>;
  recordInboundResendEmail(input: {
    providerMessageId: string;
    inReplyToHeader?: string | null;
    fromEmail: string;
    toEmails: string[];
    replyTo?: string | null;
    subject: string;
    bodyText: string;
    sanitizedHtml: string;
    receivedAt: Date;
    attachments: Array<{
      providerAttachmentId: string;
      filename: string;
      mimeType: string;
      sizeBytes: number;
      mediaAssetId?: string | null;
    }>;
  }): Promise<Record<string, unknown>>;
  updateWebhookEventStatus(
    webhookEventId: string,
    status: 'processed' | 'failed' | 'ignored',
    errorSummary?: string | null,
  ): Promise<void>;
  listPortfolioMailMessages(filters: {
    direction?: 'all' | 'inbound' | 'outbound';
    search?: string;
    limit?: number;
  }): Promise<Array<Record<string, unknown>>>;
  getPortfolioMailMessage(id: string): Promise<Record<string, unknown> | null>;
  markPortfolioMailRead(id: string, isRead: boolean): Promise<Record<string, unknown> | null>;
  getPortfolioMailAttachmentById(attachmentId: string): Promise<{
    id: string;
    messageId: string;
    providerMessageId: string | null;
    providerAttachmentId: string | null;
    filename: string;
    mimeType: string;
    sizeBytes: number;
    mediaAssetId: string | null;
    bucketScope: string | null;
    objectKey: string | null;
  } | null>;
  listResendWebhookEvents(limit?: number): Promise<Array<Record<string, unknown>>>;
  listMailOutboxJobs(limit?: number): Promise<Array<Record<string, unknown>>>;
  retryOutboxEvent(id: string): Promise<boolean>;

  // Phase 8: Analytics, Audit Filtering, Integration Health & Retention Operations
  listAuditLogsFiltered(filters: {
    action?: string;
    targetType?: string;
    result?: 'all' | 'success' | 'denied' | 'failure';
    search?: string;
    limit?: number;
  }): Promise<Array<Record<string, unknown>>>;
  getAdminAnalyticsSummary(days: 1 | 7 | 30 | 90): Promise<Record<string, unknown>>;
  getSystemOperationsSummary(): Promise<Record<string, unknown>>;
  upsertIntegrationHealth(input: {
    provider: 'supabase' | 'r2' | 'resend' | 'gmail' | 'turnstile';
    status: 'disabled' | 'configured' | 'connected' | 'error' | 'revoked';
    lastSuccessAt?: Date | null;
    lastErrorSummary?: string | null;
    metadata?: Record<string, unknown>;
  }): Promise<Record<string, unknown>>;
  runMaintenanceCleanup(analyticsRetentionDays: number): Promise<{
    deletedChallenges: number;
    deletedSessions: number;
    deletedRateLimits: number;
    expiredUploadIntents: number;
    rolledUpEvents: number;
    prunedAnalyticsEvents: number;
  }>;
  exportCmsContentBackup(): Promise<Record<string, unknown>>;

  // Phase 9: Optional Gmail OAuth Connector
  createGmailOauthPendingState(input: {
    stateHmac: string;
    adminId: string;
    codeVerifier: string;
    requestedScopes: string[];
    expiresAt: Date;
  }): Promise<void>;
  consumeGmailOauthPendingState(stateHmac: string): Promise<{
    adminId: string;
    codeVerifier: string;
    requestedScopes: string[];
  } | null>;
  saveGmailConnectionAndToken(input: {
    accountEmail: string;
    grantedScopes: string[];
    historyId: string;
    encryptedToken: EncryptedOAuthTokenRecord | null;
  }): Promise<void>;
  getGmailConnectionState(): Promise<GmailConnectionState>;
  getGmailEncryptedRefreshToken(): Promise<EncryptedOAuthTokenRecord | null>;
  updateGmailSyncCursor(input: {
    historyId: string | null;
    lastSyncedAt?: Date;
    watchExpiration?: string | null;
    lastErrorSummary?: string | null;
  }): Promise<void>;
  upsertSyncedGmailMessages(
    messages: GmailParsedMessage[],
    nextHistoryId: string | null,
  ): Promise<number>;
  listGmailMessages(filters: {
    direction?: 'all' | 'inbound' | 'outbound';
    search?: string;
    limit?: number;
  }): Promise<Array<Record<string, unknown>>>;
  getGmailMessageDetail(id: string): Promise<Record<string, unknown> | null>;
  updateGmailMessageReadLocal(id: string, isRead: boolean): Promise<Record<string, unknown> | null>;
  getGmailAttachmentById(attachmentId: string): Promise<{
    id: string;
    providerMessageId: string;
    providerAttachmentId: string;
    filename: string;
    mimeType: string;
    sizeBytes: number;
  } | null>;
  disconnectAndWipeGmail(purgeSyncedData: boolean): Promise<{ deletedMessages: number }>;
}
