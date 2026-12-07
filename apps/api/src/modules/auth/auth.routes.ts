import { Router, type Request, type Response } from 'express';
import {
  authChangePasswordRequestSchema,
  authEmailChangeChallengeSchema,
  authEmailChangeConfirmSchema,
  authEmailChangeInitiateSchema,
  authLoginRequestSchema,
  authPasskeyLoginOptionsSchema,
  authPasskeyRegisterVerifySchema,
  authReauthenticateRequestSchema,
  authResendOtpRequestSchema,
  authTotpConfirmSchema,
  authTotpDisableSchema,
  authVerifyOtpRequestSchema,
  uuidSchema,
} from '@portfolio/shared';
import { z } from 'zod';
import type { ApiEnv } from '../../config/env.js';
import {
  clearSessionCookie,
  setSessionCookie,
  type AuthenticatedAdminContext,
  type createAuthMiddleware,
} from '../../middleware/auth.js';
import { createRateLimiter } from '../../middleware/rateLimit.js';
import { validateBody, validateParams } from '../../middleware/validate.js';
import type { PortfolioStore } from '../../repositories/portfolioStore.js';
import type { AuthService } from './auth.service.js';

export function createAuthRouter(deps: {
  env: ApiEnv;
  store: PortfolioStore;
  authService: AuthService;
  authMiddleware: ReturnType<typeof createAuthMiddleware>;
}) {
  const router = Router();
  const loginLimiter = createRateLimiter({
    store: deps.store,
    hmacKey: deps.env.APP_SESSION_HMAC_KEY,
    prefix: 'auth:login',
    windowSeconds: 900,
    maxHits: 10,
  });
  const otpLimiter = createRateLimiter({
    store: deps.store,
    hmacKey: deps.env.APP_SESSION_HMAC_KEY,
    prefix: 'auth:otp',
    windowSeconds: 300,
    maxHits: 15,
  });

  router.post(
    '/login',
    loginLimiter,
    validateBody(authLoginRequestSchema),
    async (req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const body = res.locals.validatedBody as { email: string; password: string };
      const challenge = await deps.authService.startLoginChallenge({
        email: body.email,
        password: body.password,
        requestId: (res.locals.requestId as string) ?? null,
      });

      res.status(200).json({
        data: {
          ...challenge,
          message:
            challenge.otpDeliveryStatus === 'sent'
              ? 'Verification code sent to your verified email address.'
              : 'Challenge created; email provider is not configured in this environment.',
        },
      });
    },
  );

  router.post(
    '/verify-otp',
    otpLimiter,
    validateBody(authVerifyOtpRequestSchema),
    async (req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const body = res.locals.validatedBody as {
        challengeId: string;
        code: string;
        totpCode?: string;
        passkeyAssertion?: {
          id: string;
          clientDataJSON: string;
          authenticatorData: string;
          signature: string;
        };
      };
      const result = await deps.authService.verifyLoginOtpAndIssueSession({
        challengeId: body.challengeId,
        code: body.code,
        totpCode: body.totpCode,
        passkeyAssertion: body.passkeyAssertion,
        userAgent: req.header('user-agent'),
        ip: req.ip,
        requestId: (res.locals.requestId as string) ?? null,
      });

      setSessionCookie(res, deps.env, result.rawToken);

      res.status(200).json({
        data: {
          authenticated: true,
          csrfToken: result.csrfToken,
          session: {
            sessionId: result.session.sessionId,
            adminId: result.session.adminId,
            email: result.session.verifiedEmail,
            displayName: result.session.displayName,
            createdAt: result.session.createdAt.toISOString(),
            lastSeenAt: result.session.lastSeenAt.toISOString(),
            lastReauthenticatedAt: result.session.lastReauthenticatedAt.toISOString(),
            idleExpiresAt: result.session.idleExpiresAt.toISOString(),
            absoluteExpiresAt: result.session.absoluteExpiresAt.toISOString(),
          },
        },
      });
    },
  );

  router.post(
    '/resend-otp',
    otpLimiter,
    validateBody(authResendOtpRequestSchema),
    async (_req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const body = res.locals.validatedBody as { challengeId: string };
      const result = await deps.authService.resendOtpChallenge({
        challengeId: body.challengeId,
        requestId: (res.locals.requestId as string) ?? null,
      });
      res.status(200).json({ data: result });
    },
  );

  router.get(
    '/session',
    deps.authMiddleware.requireAdminSession,
    async (_req: Request, res: Response) => {
      const ctx = res.locals.adminContext as AuthenticatedAdminContext;
      const sessions = await deps.store.listAdminSessions(ctx.adminId);
      const current = sessions.find((s) => s.sessionId === ctx.sessionId);
      if (!current) {
        res.status(401).json({
          type: 'about:blank',
          title: 'Unauthorized',
          status: 401,
          code: 'SESSION_INVALID',
          requestId: res.locals.requestId,
        });
        return;
      }

      res.status(200).json({
        data: {
          authenticated: true,
          csrfToken: ctx.csrfToken,
          session: {
            sessionId: current.sessionId,
            adminId: current.adminId,
            email: current.verifiedEmail,
            displayName: current.displayName,
            createdAt: current.createdAt.toISOString(),
            lastSeenAt: current.lastSeenAt.toISOString(),
            lastReauthenticatedAt: current.lastReauthenticatedAt.toISOString(),
            idleExpiresAt: current.idleExpiresAt.toISOString(),
            absoluteExpiresAt: current.absoluteExpiresAt.toISOString(),
          },
        },
      });
    },
  );

  router.get('/csrf', deps.authMiddleware.requireAdminSession, (_req: Request, res: Response) => {
    const ctx = res.locals.adminContext as AuthenticatedAdminContext;
    res.status(200).json({ data: { csrfToken: ctx.csrfToken } });
  });

  router.post(
    '/logout',
    deps.authMiddleware.requireAdminSession,
    deps.authMiddleware.requireCsrfAndOrigin,
    async (_req: Request, res: Response) => {
      const ctx = res.locals.adminContext as AuthenticatedAdminContext;
      await deps.store.revokeSessionById(ctx.adminId, ctx.sessionId, 'user_logout');
      await deps.store.appendAuditLog({
        actorAdminId: ctx.adminId,
        sessionId: ctx.sessionId,
        action: 'auth.logout',
        targetType: 'admin_sessions',
        targetId: ctx.sessionId,
        result: 'success',
        requestId: (res.locals.requestId as string) ?? null,
      });
      clearSessionCookie(res, deps.env);
      res.status(200).json({ data: { loggedOut: true } });
    },
  );

  router.post(
    '/reauthenticate',
    deps.authMiddleware.requireAdminSession,
    deps.authMiddleware.requireCsrfAndOrigin,
    validateBody(authReauthenticateRequestSchema),
    async (_req: Request, res: Response) => {
      const ctx = res.locals.adminContext as AuthenticatedAdminContext;
      const body = res.locals.validatedBody as {
        password?: string;
        challengeId?: string;
        code?: string;
      };
      const rotated = await deps.authService.reauthenticateSession({
        sessionId: ctx.sessionId,
        adminId: ctx.adminId,
        email: ctx.email,
        password: body.password,
        challengeId: body.challengeId,
        code: body.code,
        requestId: (res.locals.requestId as string) ?? null,
      });
      setSessionCookie(res, deps.env, rotated.rawToken);
      res.status(200).json({
        data: {
          reauthenticated: true,
          csrfToken: rotated.csrfToken,
          lastReauthenticatedAt: rotated.session.lastReauthenticatedAt.toISOString(),
        },
      });
    },
  );

  router.post(
    '/password-challenge',
    deps.authMiddleware.requireAdminSession,
    deps.authMiddleware.requireCsrfAndOrigin,
    async (_req: Request, res: Response) => {
      const ctx = res.locals.adminContext as AuthenticatedAdminContext;
      const challenge = await deps.authService.startSensitiveOtpChallenge({
        adminId: ctx.adminId,
        email: ctx.email,
        purpose: 'password_change',
        requestId: (res.locals.requestId as string) ?? null,
      });
      res.status(200).json({ data: challenge });
    },
  );

  router.post(
    '/change-password',
    deps.authMiddleware.requireAdminSession,
    deps.authMiddleware.requireCsrfAndOrigin,
    validateBody(authChangePasswordRequestSchema),
    async (_req: Request, res: Response) => {
      const ctx = res.locals.adminContext as AuthenticatedAdminContext;
      const body = res.locals.validatedBody as {
        currentPassword: string;
        newPassword: string;
        challengeId: string;
        code: string;
      };
      await deps.authService.changePassword({
        adminId: ctx.adminId,
        authUserId: ctx.authUserId,
        email: ctx.email,
        sessionId: ctx.sessionId,
        currentPassword: body.currentPassword,
        newPassword: body.newPassword,
        challengeId: body.challengeId,
        code: body.code,
        requestId: (res.locals.requestId as string) ?? null,
      });
      res.status(200).json({ data: { passwordChanged: true } });
    },
  );

  // Optional Authenticator TOTP (separate secondary factor; Email OTP stays Always ON)
  router.get(
    '/totp/status',
    deps.authMiddleware.requireAdminSession,
    async (_req: Request, res: Response) => {
      const ctx = res.locals.adminContext as AuthenticatedAdminContext;
      const status = await deps.authService.getTotpStatus(ctx.adminId);
      res.status(200).json({ data: status });
    },
  );

  router.post(
    '/totp/enroll',
    deps.authMiddleware.requireAdminSession,
    deps.authMiddleware.requireCsrfAndOrigin,
    async (_req: Request, res: Response) => {
      const ctx = res.locals.adminContext as AuthenticatedAdminContext;
      const enrollment = await deps.authService.beginTotpEnrollment({
        adminId: ctx.adminId,
        email: ctx.email,
        sessionId: ctx.sessionId,
        requestId: (res.locals.requestId as string) ?? null,
      });
      res.status(200).json({ data: enrollment });
    },
  );

  router.post(
    '/totp/confirm',
    deps.authMiddleware.requireAdminSession,
    deps.authMiddleware.requireCsrfAndOrigin,
    validateBody(authTotpConfirmSchema),
    async (_req: Request, res: Response) => {
      const ctx = res.locals.adminContext as AuthenticatedAdminContext;
      const body = res.locals.validatedBody as { code: string };
      const result = await deps.authService.confirmTotpEnrollment({
        adminId: ctx.adminId,
        sessionId: ctx.sessionId,
        code: body.code,
        requestId: (res.locals.requestId as string) ?? null,
      });
      res.status(200).json({ data: { enabled: true, ...result } });
    },
  );

  router.post(
    '/totp/disable-challenge',
    deps.authMiddleware.requireAdminSession,
    deps.authMiddleware.requireCsrfAndOrigin,
    async (_req: Request, res: Response) => {
      const ctx = res.locals.adminContext as AuthenticatedAdminContext;
      const challenge = await deps.authService.startSensitiveOtpChallenge({
        adminId: ctx.adminId,
        email: ctx.email,
        purpose: 'sensitive_action',
        requestId: (res.locals.requestId as string) ?? null,
      });
      res.status(200).json({ data: challenge });
    },
  );

  router.post(
    '/totp/disable',
    deps.authMiddleware.requireAdminSession,
    deps.authMiddleware.requireCsrfAndOrigin,
    validateBody(authTotpDisableSchema),
    async (_req: Request, res: Response) => {
      const ctx = res.locals.adminContext as AuthenticatedAdminContext;
      const body = res.locals.validatedBody as {
        currentPassword: string;
        challengeId: string;
        code: string;
      };
      await deps.authService.disableTotp({
        adminId: ctx.adminId,
        authUserId: ctx.authUserId,
        email: ctx.email,
        sessionId: ctx.sessionId,
        currentPassword: body.currentPassword,
        challengeId: body.challengeId,
        code: body.code,
        requestId: (res.locals.requestId as string) ?? null,
      });
      res.status(200).json({ data: { disabled: true } });
    },
  );

  // Verified 2-step Administrator Email Change
  router.post(
    '/email/challenge',
    deps.authMiddleware.requireAdminSession,
    deps.authMiddleware.requireCsrfAndOrigin,
    validateBody(authEmailChangeChallengeSchema),
    async (_req: Request, res: Response) => {
      const ctx = res.locals.adminContext as AuthenticatedAdminContext;
      const body = res.locals.validatedBody as { currentPassword: string; newEmail: string };
      const challenge = await deps.authService.requestOldEmailChangeOtp({
        adminId: ctx.adminId,
        authUserId: ctx.authUserId,
        currentEmail: ctx.email,
        currentPassword: body.currentPassword,
        newEmail: body.newEmail,
        requestId: (res.locals.requestId as string) ?? null,
      });
      res.status(200).json({ data: challenge });
    },
  );

  router.post(
    '/email/initiate',
    deps.authMiddleware.requireAdminSession,
    deps.authMiddleware.requireCsrfAndOrigin,
    validateBody(authEmailChangeInitiateSchema),
    async (_req: Request, res: Response) => {
      const ctx = res.locals.adminContext as AuthenticatedAdminContext;
      const body = res.locals.validatedBody as {
        currentPassword: string;
        newEmail: string;
        challengeId: string;
        code: string;
      };
      const challenge = await deps.authService.initiateNewEmailChangeOtp({
        adminId: ctx.adminId,
        authUserId: ctx.authUserId,
        currentEmail: ctx.email,
        currentPassword: body.currentPassword,
        newEmail: body.newEmail,
        challengeId: body.challengeId,
        code: body.code,
        requestId: (res.locals.requestId as string) ?? null,
      });
      res.status(200).json({ data: challenge });
    },
  );

  router.post(
    '/email/confirm',
    deps.authMiddleware.requireAdminSession,
    deps.authMiddleware.requireCsrfAndOrigin,
    validateBody(authEmailChangeConfirmSchema),
    async (_req: Request, res: Response) => {
      const ctx = res.locals.adminContext as AuthenticatedAdminContext;
      const body = res.locals.validatedBody as { challengeId: string; code: string };
      const result = await deps.authService.confirmEmailChangeOtp({
        adminId: ctx.adminId,
        authUserId: ctx.authUserId,
        oldEmail: ctx.email,
        sessionId: ctx.sessionId,
        challengeId: body.challengeId,
        code: body.code,
        requestId: (res.locals.requestId as string) ?? null,
      });
      res.status(200).json({ data: result });
    },
  );

  // Optional WebAuthn / Passkey MFA
  router.post(
    '/passkeys/login-options',
    otpLimiter,
    validateBody(authPasskeyLoginOptionsSchema),
    async (_req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const body = res.locals.validatedBody as { challengeId: string };
      const options = await deps.authService.createPasskeyLoginOptions(body.challengeId);
      res.status(200).json({ data: options });
    },
  );

  router.get(
    '/passkeys/status',
    deps.authMiddleware.requireAdminSession,
    async (_req: Request, res: Response) => {
      const ctx = res.locals.adminContext as AuthenticatedAdminContext;
      const result = await deps.authService.listPasskeys(ctx.adminId);
      res.status(200).json({ data: result });
    },
  );

  router.post(
    '/passkeys/register-options',
    deps.authMiddleware.requireAdminSession,
    deps.authMiddleware.requireCsrfAndOrigin,
    deps.authMiddleware.requireFreshReauth,
    async (_req: Request, res: Response) => {
      const ctx = res.locals.adminContext as AuthenticatedAdminContext;
      const options = await deps.authService.createPasskeyRegisterOptions({
        adminId: ctx.adminId,
        email: ctx.email,
        displayName: ctx.displayName,
      });
      res.status(200).json({ data: options });
    },
  );

  router.post(
    '/passkeys/register-verify',
    deps.authMiddleware.requireAdminSession,
    deps.authMiddleware.requireCsrfAndOrigin,
    deps.authMiddleware.requireFreshReauth,
    validateBody(authPasskeyRegisterVerifySchema),
    async (_req: Request, res: Response) => {
      const ctx = res.locals.adminContext as AuthenticatedAdminContext;
      const body = res.locals.validatedBody as {
        label: string;
        id: string;
        clientDataJSON: string;
        attestationObject?: string;
        publicKeySpki?: string;
        transports: string[];
      };
      const result = await deps.authService.verifyPasskeyRegistration({
        adminId: ctx.adminId,
        sessionId: ctx.sessionId,
        label: body.label,
        id: body.id,
        clientDataJSON: body.clientDataJSON,
        attestationObject: body.attestationObject,
        publicKeySpki: body.publicKeySpki,
        transports: body.transports,
        requestId: (res.locals.requestId as string) ?? null,
      });
      res.status(201).json({ data: result });
    },
  );

  router.delete(
    '/passkeys/:id',
    deps.authMiddleware.requireAdminSession,
    deps.authMiddleware.requireCsrfAndOrigin,
    deps.authMiddleware.requireFreshReauth,
    validateParams(z.object({ id: uuidSchema })),
    async (_req: Request, res: Response) => {
      const ctx = res.locals.adminContext as AuthenticatedAdminContext;
      const { id } = res.locals.validatedParams as { id: string };
      await deps.authService.deletePasskey({
        adminId: ctx.adminId,
        sessionId: ctx.sessionId,
        passkeyId: id,
        requestId: (res.locals.requestId as string) ?? null,
      });
      res.status(200).json({ data: { deleted: true } });
    },
  );

  return router;
}
