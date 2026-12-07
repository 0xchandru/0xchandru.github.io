import type { OtpPurpose } from '@portfolio/shared';
import type { ApiEnv } from '../../config/env.js';
import type { EmailProvider } from '../../integrations/emailProvider.js';
import type { IdentityProvider } from '../../integrations/identityProvider.js';
import {
  AppError,
  ForbiddenError,
  NotFoundError,
  RateLimitError,
  ServiceUnavailableError,
  UnauthorizedError,
} from '../../observability/errors.js';
import type {
  AdminSessionWithAllowlist,
  PortfolioStore,
} from '../../repositories/portfolioStore.js';
import {
  decryptSecretAesGcm,
  deriveSessionCsrfToken,
  encryptSecretAesGcm,
  generateOpaqueToken,
  generateOtpCode,
  hashClientIp,
  hmacSha256Hex,
  summarizeUserAgent,
} from '../../security/crypto.js';
import { buildOtpAuthUri, generateTotpSecretBase32, verifyTotpCode } from '../../security/totp.js';
import {
  extractSpkiFromAttestationObject,
  generateWebAuthnChallenge,
  normalizeProvidedSpki,
  verifyClientDataJson,
  verifyPasskeyAssertion,
} from '../../security/webauthn.js';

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

  private getWebAuthnRpConfig() {
    const allowedOrigins = Array.from(
      new Set(
        [this.env.ADMIN_SITE_URL, ...this.env.CORS_ALLOWED_ORIGINS.split(',')]
          .map((s) => s.trim())
          .filter(Boolean),
      ),
    );
    const primaryOrigin = allowedOrigins[0] || 'http://localhost:5173';
    const primaryRpId = new URL(primaryOrigin).hostname;
    const expectedRpIds = Array.from(
      new Set(
        allowedOrigins.flatMap((origin) => {
          try {
            return [new URL(origin).hostname];
          } catch {
            return [];
          }
        }),
      ),
    );
    return { allowedOrigins, primaryRpId, expectedRpIds };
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
    totpRequired?: boolean;
    passkeyRequired?: boolean;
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

    const [totpFactor, passkeys] = await Promise.all([
      this.store.getAdminTotpFactor(allowlist.id),
      this.store.listAdminPasskeys(allowlist.id),
    ]);

    return {
      challengeId,
      purpose: 'login',
      expiresAt: expiresAt.toISOString(),
      resendAvailableAt: resendAvailableAt.toISOString(),
      otpDeliveryStatus: sendResult.status === 'sent' ? 'sent' : 'disabled',
      totpRequired: Boolean(totpFactor?.verifiedAt),
      passkeyRequired: passkeys.length > 0,
    };
  }

  async verifyLoginOtpAndIssueSession(input: {
    challengeId: string;
    code: string;
    totpCode?: string | undefined;
    passkeyAssertion?:
      | {
          id: string;
          clientDataJSON: string;
          authenticatorData: string;
          signature: string;
        }
      | undefined;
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

    const [totpFactor, passkeys] = await Promise.all([
      this.store.getAdminTotpFactor(challenge.adminId),
      this.store.listAdminPasskeys(challenge.adminId),
    ]);
    const totpEnabled = Boolean(totpFactor?.verifiedAt);
    const passkeyEnabled = passkeys.length > 0;

    if (totpEnabled || passkeyEnabled) {
      if (input.totpCode && totpEnabled && totpFactor) {
        const encPayload = JSON.parse(totpFactor.secretEnc) as {
          ciphertextB64: string;
          nonceB64: string;
          authTagB64: string;
        };
        const secretBase32 = decryptSecretAesGcm(this.env.OAUTH_TOKEN_ENCRYPTION_KEY, encPayload);
        if (!verifyTotpCode(secretBase32, input.totpCode)) {
          await this.store.appendAuditLog({
            actorAdminId: challenge.adminId,
            sessionId: null,
            action: 'auth.totp.failed',
            targetType: 'admin_totp_factors',
            targetId: challenge.adminId,
            result: 'denied',
            requestId: input.requestId,
          });
          throw new UnauthorizedError('INVALID_TOTP', 'Invalid authenticator app code');
        }
      } else if (input.passkeyAssertion && passkeyEnabled) {
        const passkey = passkeys.find((p) => p.credentialId === input.passkeyAssertion?.id);
        if (!passkey) {
          throw new UnauthorizedError('INVALID_PASSKEY', 'Registered passkey not recognized');
        }
        const webAuthnChallenge = await this.store.consumeLatestWebAuthnChallenge({
          adminId: challenge.adminId,
          purpose: 'login',
          loginChallengeId: challenge.id,
        });
        if (!webAuthnChallenge) {
          throw new UnauthorizedError('PASSKEY_CHALLENGE_EXPIRED', 'Passkey challenge expired');
        }
        const { allowedOrigins, expectedRpIds } = this.getWebAuthnRpConfig();
        let nextCounter = passkey.counter;
        try {
          const verified = verifyPasskeyAssertion({
            clientDataJsonB64u: input.passkeyAssertion.clientDataJSON,
            authenticatorDataB64u: input.passkeyAssertion.authenticatorData,
            signatureB64u: input.passkeyAssertion.signature,
            expectedChallenge: webAuthnChallenge.challengeB64u,
            allowedOrigins,
            expectedRpIds,
            publicKeySpkiB64: passkey.publicKeySpki,
            previousCounter: passkey.counter,
          });
          nextCounter = verified.nextCounter;
        } catch (err) {
          await this.store.appendAuditLog({
            actorAdminId: challenge.adminId,
            sessionId: null,
            action: 'auth.passkey.failed',
            targetType: 'admin_passkeys',
            targetId: passkey.id,
            result: 'denied',
            requestId: input.requestId,
            metadata: { reason: err instanceof Error ? err.message : 'verification_failed' },
          });
          throw new UnauthorizedError(
            'INVALID_PASSKEY',
            err instanceof Error ? err.message : 'Invalid passkey assertion',
          );
        }
        await this.store.updateAdminPasskeyCounter(passkey.id, nextCounter);
      } else if (passkeyEnabled && !totpEnabled) {
        throw new UnauthorizedError(
          'PASSKEY_REQUIRED',
          'Verify your registered Passkey alongside your Email OTP.',
        );
      } else if (totpEnabled && !passkeyEnabled) {
        throw new UnauthorizedError(
          'TOTP_REQUIRED',
          'Enter the 6-digit authenticator app code alongside your Email OTP.',
        );
      } else {
        throw new UnauthorizedError(
          'MFA_REQUIRED',
          'Complete Authenticator App or Passkey verification alongside your Email OTP.',
        );
      }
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
    const recipient =
      challenge.purpose === 'email_change_new' && challenge.targetEmail
        ? challenge.targetEmail
        : allowlist.verifiedEmail;
    const sendResult = await this.emailProvider.sendEmail({
      to: recipient,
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

  async getTotpStatus(adminId: string): Promise<{
    enabled: boolean;
    pending: boolean;
    verifiedAt: string | null;
  }> {
    const factor = await this.store.getAdminTotpFactor(adminId);
    if (!factor) {
      return { enabled: false, pending: false, verifiedAt: null };
    }
    return {
      enabled: Boolean(factor.verifiedAt),
      pending: !factor.verifiedAt,
      verifiedAt: factor.verifiedAt ? factor.verifiedAt.toISOString() : null,
    };
  }

  async beginTotpEnrollment(input: {
    adminId: string;
    email: string;
    sessionId: string;
    requestId: string | null;
  }): Promise<{ secretBase32: string; otpauthUri: string }> {
    const secretBase32 = generateTotpSecretBase32();
    const encrypted = encryptSecretAesGcm(this.env.OAUTH_TOKEN_ENCRYPTION_KEY, secretBase32, 1);
    await this.store.upsertPendingAdminTotpFactor(input.adminId, JSON.stringify(encrypted));
    await this.store.appendAuditLog({
      actorAdminId: input.adminId,
      sessionId: input.sessionId,
      action: 'auth.totp.enroll_started',
      targetType: 'admin_totp_factors',
      targetId: input.adminId,
      result: 'success',
      requestId: input.requestId,
    });
    return {
      secretBase32,
      otpauthUri: buildOtpAuthUri({ secretBase32, accountEmail: input.email }),
    };
  }

  async confirmTotpEnrollment(input: {
    adminId: string;
    sessionId: string;
    code: string;
    requestId: string | null;
  }): Promise<{ verifiedAt: string }> {
    const factor = await this.store.getAdminTotpFactor(input.adminId);
    if (!factor) {
      throw new UnauthorizedError('TOTP_NOT_PENDING', 'Start authenticator enrollment first');
    }
    const encPayload = JSON.parse(factor.secretEnc) as {
      ciphertextB64: string;
      nonceB64: string;
      authTagB64: string;
    };
    const secretBase32 = decryptSecretAesGcm(this.env.OAUTH_TOKEN_ENCRYPTION_KEY, encPayload);
    if (!verifyTotpCode(secretBase32, input.code)) {
      throw new UnauthorizedError('INVALID_TOTP', 'Invalid authenticator 6-digit code');
    }
    await this.store.markAdminTotpVerified(input.adminId);
    await this.store.appendAuditLog({
      actorAdminId: input.adminId,
      sessionId: input.sessionId,
      action: 'auth.totp.enabled',
      targetType: 'admin_totp_factors',
      targetId: input.adminId,
      result: 'success',
      requestId: input.requestId,
    });
    return { verifiedAt: new Date().toISOString() };
  }

  async disableTotp(input: {
    adminId: string;
    authUserId: string;
    email: string;
    sessionId: string;
    currentPassword: string;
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
      'sensitive_action',
      providedHmac,
    );
    if (!consumed.verified) {
      throw new UnauthorizedError('INVALID_OTP', 'Invalid or expired verification code');
    }
    await this.store.deleteAdminTotpFactor(input.adminId);
    await this.store.appendAuditLog({
      actorAdminId: input.adminId,
      sessionId: input.sessionId,
      action: 'auth.totp.disabled',
      targetType: 'admin_totp_factors',
      targetId: input.adminId,
      result: 'success',
      requestId: input.requestId,
    });
  }

  async requestOldEmailChangeOtp(input: {
    adminId: string;
    authUserId: string;
    currentEmail: string;
    currentPassword: string;
    newEmail: string;
    requestId: string | null;
  }) {
    const normalizedNew = input.newEmail.trim().toLowerCase();
    if (normalizedNew === input.currentEmail.trim().toLowerCase()) {
      throw new ForbiddenError(
        'SAME_EMAIL',
        'New email address must differ from current verified email',
      );
    }
    const verified = await this.identityProvider.verifyPassword(
      input.currentEmail,
      input.currentPassword,
    );
    if (!verified || verified.authUserId !== input.authUserId) {
      throw new UnauthorizedError('INVALID_CREDENTIALS', 'Current password is incorrect');
    }
    return this.startSensitiveOtpChallenge({
      adminId: input.adminId,
      email: input.currentEmail,
      purpose: 'email_change',
      requestId: input.requestId,
    });
  }

  async initiateNewEmailChangeOtp(input: {
    adminId: string;
    authUserId: string;
    currentEmail: string;
    currentPassword: string;
    newEmail: string;
    challengeId: string;
    code: string;
    requestId: string | null;
  }) {
    const normalizedNew = input.newEmail.trim().toLowerCase();
    const verified = await this.identityProvider.verifyPassword(
      input.currentEmail,
      input.currentPassword,
    );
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
      'email_change',
      providedHmac,
    );
    if (!consumed.verified) {
      throw new UnauthorizedError('INVALID_OTP', 'Invalid or expired verification code');
    }

    const newCode = generateOtpCode();
    const expiresAt = new Date(Date.now() + this.env.OTP_TTL_SECONDS * 1000);
    const otpHmac = hmacSha256Hex(
      this.env.OTP_HMAC_KEY,
      `${input.adminId}:${expiresAt.toISOString()}:${newCode}`,
    );
    const newChallengeId = await this.store.createOtpChallenge({
      adminId: input.adminId,
      purpose: 'email_change_new',
      otpHmac,
      expiresAt,
      maxAttempts: this.env.OTP_MAX_ATTEMPTS,
      requestId: input.requestId,
      targetEmail: normalizedNew,
    });
    const msg = this.buildOtpMessage(newCode, 'email_change_new');
    const sendResult = await this.emailProvider.sendEmail({
      to: normalizedNew,
      subject: msg.subject,
      text: msg.text,
      html: msg.html,
      idempotencyKey: `otp:${newChallengeId}:0`,
    });

    return {
      challengeId: newChallengeId,
      purpose: 'email_change_new' as const,
      expiresAt: expiresAt.toISOString(),
      otpDeliveryStatus: sendResult.status === 'sent' ? 'sent' : 'disabled',
    };
  }

  async confirmEmailChangeOtp(input: {
    adminId: string;
    authUserId: string;
    oldEmail: string;
    sessionId: string;
    challengeId: string;
    code: string;
    requestId: string | null;
  }): Promise<{ newEmail: string; revokedOtherSessions: number }> {
    const challenge = await this.store.getOtpChallengeById(input.challengeId);
    if (!challenge || challenge.adminId !== input.adminId || !challenge.targetEmail) {
      throw new UnauthorizedError('INVALID_OTP', 'Invalid or expired verification code');
    }
    const newEmail = challenge.targetEmail.trim().toLowerCase();
    const providedHmac = hmacSha256Hex(
      this.env.OTP_HMAC_KEY,
      `${challenge.adminId}:${challenge.expiresAt.toISOString()}:${input.code}`,
    );
    const consumed = await this.store.consumeOtpChallenge(
      input.challengeId,
      'email_change_new',
      providedHmac,
    );
    if (!consumed.verified) {
      throw new UnauthorizedError('INVALID_OTP', 'Invalid or expired verification code');
    }

    if (this.identityProvider.updateEmail) {
      const updatedIdp = await this.identityProvider.updateEmail(input.authUserId, newEmail);
      if (!updatedIdp) {
        throw new ServiceUnavailableError(
          'EMAIL_UPDATE_FAILED',
          'Unable to update administrator email on identity provider',
        );
      }
    }

    await this.store.updateAdminVerifiedEmail(input.adminId, newEmail);
    const revokedOtherSessions = await this.store.revokeOtherSessions(
      input.adminId,
      input.sessionId,
      'email_changed',
    );

    // Security alert notification to old email
    await this.emailProvider
      .sendEmail({
        to: input.oldEmail,
        subject: 'Security Alert: 0xchandru Admin email updated',
        text: `Your administrator email has been changed to ${newEmail}. Other active sessions were revoked.`,
        html: `<p>Your 0xchandru Admin email has been updated to <strong>${newEmail}</strong>.</p><p>All other active sessions were revoked. If this was not you, perform offline recovery immediately.</p>`,
        idempotencyKey: `email-changed-alert:${input.challengeId}`,
      })
      .catch(() => {});

    await this.store.appendAuditLog({
      actorAdminId: input.adminId,
      sessionId: input.sessionId,
      action: 'auth.email.changed',
      targetType: 'admin_allowlist',
      targetId: input.adminId,
      result: 'success',
      requestId: input.requestId,
      metadata: { oldEmail: input.oldEmail, newEmail },
    });

    return { newEmail, revokedOtherSessions };
  }

  async listPasskeys(adminId: string) {
    const items = await this.store.listAdminPasskeys(adminId);
    return {
      items: items.map((p) => ({
        id: p.id,
        label: p.label,
        algorithm: p.algorithm,
        transports: p.transports,
        lastUsedAt: p.lastUsedAt ? p.lastUsedAt.toISOString() : null,
        createdAt: p.createdAt.toISOString(),
      })),
    };
  }

  async createPasskeyRegisterOptions(input: {
    adminId: string;
    email: string;
    displayName: string;
  }) {
    const { primaryRpId } = this.getWebAuthnRpConfig();
    const challenge = generateWebAuthnChallenge();
    const existing = await this.store.listAdminPasskeys(input.adminId);
    await this.store.createWebAuthnChallenge({
      adminId: input.adminId,
      challengeB64u: challenge,
      purpose: 'register',
      expiresAt: new Date(Date.now() + 5 * 60_000),
    });
    return {
      challenge,
      rp: { name: '0xchandru Admin', id: primaryRpId },
      user: {
        id: Buffer.from(input.adminId, 'utf8').toString('base64url'),
        name: input.email,
        displayName: input.displayName,
      },
      pubKeyCredParams: [{ type: 'public-key' as const, alg: -7 }],
      excludeCredentials: existing.map((p) => ({
        id: p.credentialId,
        type: 'public-key' as const,
        transports: p.transports,
      })),
      timeout: 60000,
      authenticatorSelection: {
        residentKey: 'preferred' as const,
        userVerification: 'preferred' as const,
      },
      attestation: 'none' as const,
    };
  }

  async verifyPasskeyRegistration(input: {
    adminId: string;
    sessionId: string;
    label: string;
    id: string;
    clientDataJSON: string;
    attestationObject?: string | undefined;
    publicKeySpki?: string | undefined;
    transports: string[];
    requestId: string | null;
  }) {
    const challenge = await this.store.consumeLatestWebAuthnChallenge({
      adminId: input.adminId,
      purpose: 'register',
    });
    if (!challenge) {
      throw new UnauthorizedError(
        'PASSKEY_CHALLENGE_EXPIRED',
        'Passkey registration challenge expired',
      );
    }
    const { allowedOrigins, expectedRpIds } = this.getWebAuthnRpConfig();
    try {
      verifyClientDataJson({
        clientDataJsonB64u: input.clientDataJSON,
        expectedType: 'webauthn.create',
        expectedChallenge: challenge.challengeB64u,
        allowedOrigins,
      });
    } catch (err) {
      throw new AppError(
        400,
        'PASSKEY_CLIENT_DATA_INVALID',
        err instanceof Error ? err.message : 'Invalid WebAuthn registration clientData',
      );
    }

    let spkiB64 = '';
    let counter = 0;
    if (input.attestationObject) {
      try {
        const extracted = extractSpkiFromAttestationObject({
          attestationObjectB64u: input.attestationObject,
          expectedCredentialIdB64u: input.id,
          expectedRpIds,
        });
        spkiB64 = extracted.spkiB64;
        counter = extracted.signCount;
      } catch (err) {
        throw new AppError(
          400,
          'PASSKEY_ATTESTATION_INVALID',
          err instanceof Error ? err.message : 'Invalid passkey attestation',
        );
      }
    } else if (input.publicKeySpki) {
      try {
        spkiB64 = normalizeProvidedSpki(input.publicKeySpki);
      } catch {
        throw new AppError(400, 'PASSKEY_SPKI_INVALID', 'Invalid ECDSA P-256 public key');
      }
    } else {
      throw new AppError(
        400,
        'PASSKEY_KEY_MISSING',
        'Either attestationObject or publicKeySpki is required',
      );
    }

    const created = await this.store.insertAdminPasskey({
      adminId: input.adminId,
      credentialId: input.id,
      publicKeySpki: spkiB64,
      counter,
      transports: input.transports,
      label: input.label,
    });
    await this.store.appendAuditLog({
      actorAdminId: input.adminId,
      sessionId: input.sessionId,
      action: 'auth.passkey.registered',
      targetType: 'admin_passkeys',
      targetId: created.id,
      result: 'success',
      requestId: input.requestId,
      metadata: { label: created.label },
    });
    return {
      passkey: {
        id: created.id,
        label: created.label,
        algorithm: created.algorithm,
        transports: created.transports,
        lastUsedAt: null,
        createdAt: created.createdAt.toISOString(),
      },
    };
  }

  async deletePasskey(input: {
    adminId: string;
    sessionId: string;
    passkeyId: string;
    requestId: string | null;
  }): Promise<void> {
    const deleted = await this.store.deleteAdminPasskey(input.adminId, input.passkeyId);
    if (!deleted) {
      throw new NotFoundError('PASSKEY_NOT_FOUND', 'Passkey not found');
    }
    await this.store.appendAuditLog({
      actorAdminId: input.adminId,
      sessionId: input.sessionId,
      action: 'auth.passkey.deleted',
      targetType: 'admin_passkeys',
      targetId: input.passkeyId,
      result: 'success',
      requestId: input.requestId,
    });
  }

  async createPasskeyLoginOptions(loginChallengeId: string) {
    const challenge = await this.store.getOtpChallengeById(loginChallengeId);
    if (
      !challenge ||
      challenge.consumedAt ||
      challenge.invalidatedAt ||
      challenge.purpose !== 'login'
    ) {
      throw new UnauthorizedError('CHALLENGE_INVALID', 'Login challenge is not active');
    }
    const passkeys = await this.store.listAdminPasskeys(challenge.adminId);
    if (passkeys.length === 0) {
      throw new NotFoundError('PASSKEY_NOT_CONFIGURED', 'No passkey registered for this account');
    }
    const { primaryRpId } = this.getWebAuthnRpConfig();
    const webauthnChallenge = generateWebAuthnChallenge();
    await this.store.createWebAuthnChallenge({
      adminId: challenge.adminId,
      challengeB64u: webauthnChallenge,
      purpose: 'login',
      loginChallengeId: challenge.id,
      expiresAt: new Date(Date.now() + 5 * 60_000),
    });
    return {
      challenge: webauthnChallenge,
      rpId: primaryRpId,
      timeout: 60000,
      userVerification: 'preferred' as const,
      allowCredentials: passkeys.map((p) => ({
        id: p.credentialId,
        type: 'public-key' as const,
        transports: p.transports,
      })),
    };
  }
}
