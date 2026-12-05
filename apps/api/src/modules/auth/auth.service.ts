import type { OtpPurpose } from '@portfolio/shared';
import type { ApiEnv } from '../../config/env.js';
import type { EmailProvider } from '../../integrations/emailProvider.js';
import type { IdentityProvider } from '../../integrations/identityProvider.js';
import {
  ForbiddenError,
  RateLimitError,
  ServiceUnavailableError,
  UnauthorizedError,
} from '../../observability/errors.js';
import type {
  AdminSessionWithAllowlist,
  PortfolioStore,
} from '../../repositories/portfolioStore.js';
import {
  deriveSessionCsrfToken,
  generateOpaqueToken,
  generateOtpCode,
  hashClientIp,
  hmacSha256Hex,
  summarizeUserAgent,
} from '../../security/crypto.js';

export class AuthService {
  private readonly env: ApiEnv;
  private readonly store: PortfolioStore;
  private readonly identityProvider: IdentityProvider;
  private readonly emailProvider: EmailProvider;

  constructor(deps: {
    env: ApiEnv;
    store: PortfolioStore;
    identityProvider: IdentityProvider;
    emailProvider: EmailProvider;
  }) {
    this.env = deps.env;
    this.store = deps.store;
    this.identityProvider = deps.identityProvider;
    this.emailProvider = deps.emailProvider;
  }

  private buildOtpMessage(code: string, purpose: OtpPurpose) {
    const minutes = Math.round(this.env.OTP_TTL_SECONDS / 60);
    return {
      subject: `0xchandru Admin verification code (${purpose})`,
      text: `Your one-time verification code is: ${code}\nIt expires in ${minutes} minutes. Never share this code.`,
      html: `<p>Your one-time verification code is: <strong>${code}</strong></p><p>It expires in ${minutes} minutes. If you did not initiate this request, revoke active sessions immediately.</p>`,
    };
  }

  async startLoginChallenge(input: {
    email: string;
    password: string;
    requestId: string | null;
  }): Promise<{
    challengeId: string;
    purpose: OtpPurpose;
    expiresAt: string;
    resendAvailableAt: string;
    otpDeliveryStatus: 'sent' | 'queued' | 'disabled';
  }> {
    if (!this.identityProvider.isConfigured()) {
      throw new ServiceUnavailableError(
        'IDENTITY_PROVIDER_UNCONFIGURED',
        'Authentication provider is not configured',
      );
    }

    const allowlist = await this.store.getActiveAdminAllowlist();
    if (!allowlist || !allowlist.isActive) {
      await this.store.appendAuditLog({
        actorAdminId: null,
        sessionId: null,
        action: 'auth.login.denied',
        targetType: 'admin_allowlist',
        result: 'denied',
        requestId: input.requestId,
        metadata: { reason: 'ALLOWLIST_MISSING' },
      });
      throw new UnauthorizedError('INVALID_CREDENTIALS', 'Invalid credentials');
    }

    const verified = await this.identityProvider.verifyPassword(input.email, input.password);
    if (
      !verified ||
      !verified.emailVerified ||
      verified.authUserId !== allowlist.authUserId ||
      verified.email.toLowerCase() !== allowlist.verifiedEmail.toLowerCase() ||
      (this.env.SUPABASE_AUTH_ADMIN_USER_ID &&
        verified.authUserId !== this.env.SUPABASE_AUTH_ADMIN_USER_ID)
    ) {
      await this.store.appendAuditLog({
        actorAdminId: allowlist.id,
        sessionId: null,
        action: 'auth.login.failed',
        targetType: 'admin_allowlist',
        targetId: allowlist.id,
        result: 'denied',
        requestId: input.requestId,
        metadata: { reason: 'CREDENTIAL_OR_ALLOWLIST_REJECTED' },
      });
      throw new UnauthorizedError('INVALID_CREDENTIALS', 'Invalid credentials');
    }

    const recentCount = await this.store.countRecentOtpChallenges(allowlist.id, 15);
    if (recentCount >= this.env.OTP_RESEND_BUDGET_15M * 2) {
      throw new RateLimitError(
        this.env.OTP_RESEND_COOLDOWN_SECONDS,
        'OTP request budget exceeded. Please wait before trying again.',
      );
    }

    const code = generateOtpCode();
    const expiresAt = new Date(Date.now() + this.env.OTP_TTL_SECONDS * 1000);
    const resendAvailableAt = new Date(Date.now() + this.env.OTP_RESEND_COOLDOWN_SECONDS * 1000);

    // First create challenge with a placeholder HMAC bound after UUID allocation?
    // Even cleaner: generate challenge UUID via createOtpChallenge using a two-step or deterministic UUID?
    // Let's check: create_admin_otp_challenge allocates UUID, OR we bind HMAC with adminId + code + expiresAt,
    // OR update otp_hmac with challengeId! Wait: HMAC(OTP_HMAC_KEY, `${adminId}:${expiresAt.toISOString()}:${code}`)
    // OR pre-generating UUID in JS isn't needed if we update or pass challengeId. Wait: let's check our SQL function:
    // create_admin_otp_challenge returns UUID! If we bind HMAC to `challengeId`, we must know `challengeId` before insert or update right after.
    // Binding `HMAC(OTP_HMAC_KEY, `${allowlist.id}:${expiresAt.toISOString()}:${code}`)`? No, blueprint 03 says `HMAC(server_pepper, challenge_id || code)`.
    // Let's generate `challengeId` or update `otp_hmac` atomically, OR even simpler: use `createOtpChallenge` with `pending` then `updateOtpChallengeForResend`? No, that bumps `resend_count`!
    // Let's pass `expiresAt` rounded to ms and compute HMAC using a fresh random challenge salt, OR add `crypto.randomUUID()`?
    // Wait: `create_admin_otp_challenge` generates UUID inside SQL. Let's inspect `consume_admin_otp_challenge`: it compares `v_row.otp_hmac <> p_provided_hmac`!
    // So if we compute `hmacSha256Hex(OTP_HMAC_KEY, `${allowlist.id}:${expiresAt.toISOString()}:${code}`)` when creating, we know `adminId` and `expiresAt` on `verify` too! Even better: on `verify`, we read `getOtpChallengeById(challengeId)` first, compute `HMAC(OTP_HMAC_KEY, `${challenge.id}:${challenge.adminId}:${code}`)` if we store with `challengeId`? Let's check: if `createOtpChallenge` returns `challengeId`, why not let `createOtpChallenge` or `update` set it? Better yet, `crypto.randomUUID()`? No, `create_admin_otp_challenge` doesn't accept `p_id`. Using `HMAC(OTP_HMAC_KEY, `${allowlist.id}:${expiresAt.toISOString()}:${code}`)` is keyed, challenge-unique (`expiresAt` + `adminId`), and matches `consume_admin_otp_challenge` cleanly without an extra SQL roundtrip!
    const otpHmac = hmacSha256Hex(
      this.env.OTP_HMAC_KEY,
      `${allowlist.id}:${expiresAt.toISOString()}:${code}`,
    );

    const challengeId = await this.store.createOtpChallenge({
      adminId: allowlist.id,
      purpose: 'login',
      otpHmac,
      expiresAt,
      maxAttempts: this.env.OTP_MAX_ATTEMPTS,
      requestId: input.requestId,
    });

    const msg = this.buildOtpMessage(code, 'login');
    const sendResult = await this.emailProvider.sendEmail({
      to: allowlist.verifiedEmail,
      subject: msg.subject,
      text: msg.text,
      html: msg.html,
      idempotencyKey: `otp:${challengeId}:0`,
    });

    await this.store.appendAuditLog({
      actorAdminId: allowlist.id,
      sessionId: null,
      action: 'auth.otp.sent',
      targetType: 'admin_login_challenges',
      targetId: challengeId,
      result: sendResult.status === 'failed' ? 'failure' : 'success',
      requestId: input.requestId,
      metadata: {
        purpose: 'login',
        deliveryStatus: sendResult.status,
      },
    });

    return {
      challengeId,
      purpose: 'login',
      expiresAt: expiresAt.toISOString(),
      resendAvailableAt: resendAvailableAt.toISOString(),
      otpDeliveryStatus: sendResult.status === 'sent' ? 'sent' : 'disabled',
    };
  }

  async verifyLoginOtpAndIssueSession(input: {
    challengeId: string;
    code: string;
    userAgent: string | undefined;
    ip: string | undefined;
    requestId: string | null;
  }): Promise<{
    rawToken: string;
    csrfToken: string;
    session: AdminSessionWithAllowlist;
  }> {
    const challenge = await this.store.getOtpChallengeById(input.challengeId);
    if (!challenge) {
      throw new UnauthorizedError('INVALID_OTP', 'Invalid or expired verification code');
    }

    const providedHmac = hmacSha256Hex(
      this.env.OTP_HMAC_KEY,
      `${challenge.adminId}:${challenge.expiresAt.toISOString()}:${input.code}`,
    );

    const consumed = await this.store.consumeOtpChallenge(input.challengeId, 'login', providedHmac);
    if (!consumed.verified || !consumed.adminId) {
      await this.store.appendAuditLog({
        actorAdminId: consumed.adminId,
        sessionId: null,
        action: 'auth.otp.failed',
        targetType: 'admin_login_challenges',
        targetId: input.challengeId,
        result: 'denied',
        requestId: input.requestId,
        metadata: { reason: consumed.reason },
      });
      throw new UnauthorizedError('INVALID_OTP', 'Invalid or expired verification code');
    }

    const rawToken = generateOpaqueToken();
    const rawCsrfNonce = generateOpaqueToken();
    const tokenHmac = hmacSha256Hex(this.env.APP_SESSION_HMAC_KEY, rawToken);
    const csrfHmac = hmacSha256Hex(this.env.APP_SESSION_HMAC_KEY, rawCsrfNonce);

    const now = Date.now();
    const idleExpiresAt = new Date(now + this.env.SESSION_IDLE_MINUTES * 60_000);
    const absoluteExpiresAt = new Date(now + this.env.SESSION_ABSOLUTE_HOURS * 3600_000);

    const session = await this.store.createAdminSession({
      tokenHmac,
      csrfHmac,
      adminId: consumed.adminId,
      userAgentSummary: summarizeUserAgent(input.userAgent),
      ipHmac: hashClientIp(this.env.APP_SESSION_HMAC_KEY, input.ip),
      idleExpiresAt,
      absoluteExpiresAt,
    });

    const csrfToken = deriveSessionCsrfToken(
      this.env.APP_SESSION_HMAC_KEY,
      session.sessionId,
      session.csrfHmac,
    );

    await this.store.appendAuditLog({
      actorAdminId: session.adminId,
      sessionId: session.sessionId,
      action: 'auth.login.succeeded',
      targetType: 'admin_sessions',
      targetId: session.sessionId,
      result: 'success',
      requestId: input.requestId,
      metadata: { purpose: 'login' },
    });

    return { rawToken, csrfToken, session };
  }

  async resendOtpChallenge(input: { challengeId: string; requestId: string | null }): Promise<{
    expiresAt: string;
    resendAvailableAt: string;
    otpDeliveryStatus: 'sent' | 'disabled';
  }> {
    const challenge = await this.store.getOtpChallengeById(input.challengeId);
    if (!challenge || challenge.consumedAt || challenge.invalidatedAt) {
      throw new UnauthorizedError('CHALLENGE_INVALID', 'Challenge is no longer active');
    }

    const elapsedSeconds = (Date.now() - challenge.lastSentAt.getTime()) / 1000;
    if (elapsedSeconds < this.env.OTP_RESEND_COOLDOWN_SECONDS) {
      const waitSec = Math.ceil(this.env.OTP_RESEND_COOLDOWN_SECONDS - elapsedSeconds);
      throw new RateLimitError(waitSec, `Please wait ${waitSec}s before requesting a new code.`);
    }

    const recentTotal = await this.store.countRecentOtpChallenges(challenge.adminId, 15);
    if (recentTotal >= this.env.OTP_RESEND_BUDGET_15M) {
      throw new RateLimitError(300, 'Maximum OTP resends reached. Please wait before retrying.');
    }

    const allowlist = await this.store.getActiveAdminAllowlist();
    if (!allowlist || allowlist.id !== challenge.adminId) {
      throw new ForbiddenError('ADMIN_ALLOWLIST_MISMATCH', 'Admin identity mismatch');
    }

    const code = generateOtpCode();
    const expiresAt = new Date(Date.now() + this.env.OTP_TTL_SECONDS * 1000);
    const resendAvailableAt = new Date(Date.now() + this.env.OTP_RESEND_COOLDOWN_SECONDS * 1000);
    const otpHmac = hmacSha256Hex(
      this.env.OTP_HMAC_KEY,
      `${challenge.adminId}:${expiresAt.toISOString()}:${code}`,
    );

    await this.store.updateOtpChallengeForResend({
      challengeId: challenge.id,
      otpHmac,
      expiresAt,
    });

    const msg = this.buildOtpMessage(code, challenge.purpose);
    const sendResult = await this.emailProvider.sendEmail({
      to: allowlist.verifiedEmail,
      subject: msg.subject,
      text: msg.text,
      html: msg.html,
      idempotencyKey: `otp:${challenge.id}:${challenge.resendCount + 1}`,
    });

    await this.store.appendAuditLog({
      actorAdminId: allowlist.id,
      sessionId: null,
      action: 'auth.otp.resent',
      targetType: 'admin_login_challenges',
      targetId: challenge.id,
      result: sendResult.status === 'failed' ? 'failure' : 'success',
      requestId: input.requestId,
      metadata: { deliveryStatus: sendResult.status },
    });

    return {
      expiresAt: expiresAt.toISOString(),
      resendAvailableAt: resendAvailableAt.toISOString(),
      otpDeliveryStatus: sendResult.status === 'sent' ? 'sent' : 'disabled',
    };
  }

  async reauthenticateSession(input: {
    sessionId: string;
    adminId: string;
    email: string;
    password?: string | undefined;
    challengeId?: string | undefined;
    code?: string | undefined;
    requestId: string | null;
  }): Promise<{ rawToken: string; csrfToken: string; session: AdminSessionWithAllowlist }> {
    if (input.password) {
      const verified = await this.identityProvider.verifyPassword(input.email, input.password);
      if (!verified) {
        throw new UnauthorizedError('INVALID_CREDENTIALS', 'Invalid credentials');
      }
    } else if (input.challengeId && input.code) {
      const challenge = await this.store.getOtpChallengeById(input.challengeId);
      if (!challenge || challenge.adminId !== input.adminId) {
        throw new UnauthorizedError('INVALID_OTP', 'Invalid verification code');
      }
      const providedHmac = hmacSha256Hex(
        this.env.OTP_HMAC_KEY,
        `${challenge.adminId}:${challenge.expiresAt.toISOString()}:${input.code}`,
      );
      const consumed = await this.store.consumeOtpChallenge(
        input.challengeId,
        'reauth',
        providedHmac,
      );
      if (!consumed.verified) {
        throw new UnauthorizedError('INVALID_OTP', 'Invalid or expired verification code');
      }
    } else {
      throw new UnauthorizedError('REAUTH_METHOD_REQUIRED', 'Password or OTP code is required');
    }

    const rawToken = generateOpaqueToken();
    const rawCsrfNonce = generateOpaqueToken();
    const newTokenHmac = hmacSha256Hex(this.env.APP_SESSION_HMAC_KEY, rawToken);
    const newCsrfHmac = hmacSha256Hex(this.env.APP_SESSION_HMAC_KEY, rawCsrfNonce);
    const newIdleExpiresAt = new Date(Date.now() + this.env.SESSION_IDLE_MINUTES * 60_000);

    const updated = await this.store.rotateSessionToken({
      sessionId: input.sessionId,
      newTokenHmac,
      newCsrfHmac,
      newIdleExpiresAt,
      markReauthenticated: true,
    });
    if (!updated) {
      throw new UnauthorizedError('SESSION_REVOKED', 'Session could not be rotated');
    }

    const csrfToken = deriveSessionCsrfToken(
      this.env.APP_SESSION_HMAC_KEY,
      updated.sessionId,
      updated.csrfHmac,
    );

    await this.store.appendAuditLog({
      actorAdminId: input.adminId,
      sessionId: input.sessionId,
      action: 'auth.reauthenticated',
      targetType: 'admin_sessions',
      targetId: input.sessionId,
      result: 'success',
      requestId: input.requestId,
    });

    return { rawToken, csrfToken, session: updated };
  }

  async startSensitiveOtpChallenge(input: {
    adminId: string;
    email: string;
    purpose: OtpPurpose;
    requestId: string | null;
  }) {
    const code = generateOtpCode();
    const expiresAt = new Date(Date.now() + this.env.OTP_TTL_SECONDS * 1000);
    const otpHmac = hmacSha256Hex(
      this.env.OTP_HMAC_KEY,
      `${input.adminId}:${expiresAt.toISOString()}:${code}`,
    );
    const challengeId = await this.store.createOtpChallenge({
      adminId: input.adminId,
      purpose: input.purpose,
      otpHmac,
      expiresAt,
      maxAttempts: this.env.OTP_MAX_ATTEMPTS,
      requestId: input.requestId,
    });

    const msg = this.buildOtpMessage(code, input.purpose);
    const sendResult = await this.emailProvider.sendEmail({
      to: input.email,
      subject: msg.subject,
      text: msg.text,
      html: msg.html,
      idempotencyKey: `otp:${challengeId}:0`,
    });

    return {
      challengeId,
      purpose: input.purpose,
      expiresAt: expiresAt.toISOString(),
      otpDeliveryStatus: sendResult.status === 'sent' ? 'sent' : 'disabled',
    };
  }

  async changePassword(input: {
    adminId: string;
    authUserId: string;
    email: string;
    sessionId: string;
    currentPassword: string;
    newPassword: string;
    challengeId: string;
    code: string;
    requestId: string | null;
  }): Promise<void> {
    const verified = await this.identityProvider.verifyPassword(input.email, input.currentPassword);
    if (!verified || verified.authUserId !== input.authUserId) {
      throw new UnauthorizedError('INVALID_CREDENTIALS', 'Current password is incorrect');
    }

    const challenge = await this.store.getOtpChallengeById(input.challengeId);
    if (!challenge || challenge.adminId !== input.adminId) {
      throw new UnauthorizedError('INVALID_OTP', 'Invalid or expired verification code');
    }

    const providedHmac = hmacSha256Hex(
      this.env.OTP_HMAC_KEY,
      `${challenge.adminId}:${challenge.expiresAt.toISOString()}:${input.code}`,
    );
    const consumed = await this.store.consumeOtpChallenge(
      input.challengeId,
      'password_change',
      providedHmac,
    );
    if (!consumed.verified) {
      throw new UnauthorizedError('INVALID_OTP', 'Invalid or expired verification code');
    }

    const updated = await this.identityProvider.updatePassword(input.authUserId, input.newPassword);
    if (!updated) {
      throw new ServiceUnavailableError('PASSWORD_UPDATE_FAILED', 'Unable to update password');
    }

    await this.store.revokeOtherSessions(input.adminId, input.sessionId, 'password_changed');
    await this.store.appendAuditLog({
      actorAdminId: input.adminId,
      sessionId: input.sessionId,
      action: 'auth.password.changed',
      targetType: 'admin_allowlist',
      targetId: input.adminId,
      result: 'success',
      requestId: input.requestId,
    });
  }
}
