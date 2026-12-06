import type { NextFunction, Request, Response } from 'express';
import type { ApiEnv } from '../config/env.js';
import type { RuntimeFlagController } from '../config/runtimeFlags.js';
import { ForbiddenError, UnauthorizedError } from '../observability/errors.js';
import type { PortfolioStore } from '../repositories/portfolioStore.js';
import { deriveSessionCsrfToken, hmacSha256Hex, timingSafeEqualHex } from '../security/crypto.js';

export interface AuthenticatedAdminContext {
  sessionId: string;
  adminId: string;
  authUserId: string;
  email: string;
  displayName: string;
  csrfToken: string;
  lastReauthenticatedAt: Date;
}

export function getSessionCookieName(env: ApiEnv): string {
  return env.NODE_ENV === 'production' ? '__Host-portfolio_session' : 'portfolio_session';
}

function isCrossSiteRequest(res: Response, env: ApiEnv): boolean {
  const flagState = (res.locals.runtimeFlags as RuntimeFlagController | undefined)?.get();
  if (flagState?.crossSiteCookieMode) {
    return true;
  }
  if (env.CORS_CROSS_SITE_COOKIE === 'true') {
    return true;
  }
  try {
    const adminHost = new URL(env.ADMIN_SITE_URL).hostname;
    const rawForwardedHost = res.req?.header('x-forwarded-host')?.split(',')[0]?.trim() || '';
    const rawHost = rawForwardedHost || res.req?.header('host') || res.req?.hostname || '';
    const reqHost = rawHost.replace(/:\d+$/, '').toLowerCase();
    const originHeader = res.req?.header('origin');
    const originHost = originHeader ? new URL(originHeader).hostname.toLowerCase() : '';
    const sourceHost = originHost || adminHost.toLowerCase();
    if (reqHost && sourceHost && reqHost !== sourceHost) {
      const sourceApex = sourceHost.split('.').slice(-2).join('.');
      const reqApex = reqHost.split('.').slice(-2).join('.');
      if (sourceApex !== reqApex) {
        return true;
      }
    }
  } catch {
    // ignore invalid URL
  }
  return false;
}

export function setSessionCookie(res: Response, env: ApiEnv, rawToken: string): void {
  const maxAgeMs = env.SESSION_ABSOLUTE_HOURS * 3600 * 1000;
  const crossSite = env.NODE_ENV === 'production' && isCrossSiteRequest(res, env);
  res.cookie(getSessionCookieName(env), rawToken, {
    httpOnly: true,
    secure: env.NODE_ENV === 'production',
    sameSite: crossSite ? 'none' : 'lax',
    path: '/',
    maxAge: maxAgeMs,
  });
}

export function clearSessionCookie(res: Response, env: ApiEnv): void {
  const crossSite = env.NODE_ENV === 'production' && isCrossSiteRequest(res, env);
  res.clearCookie(getSessionCookieName(env), {
    httpOnly: true,
    secure: env.NODE_ENV === 'production',
    sameSite: crossSite ? 'none' : 'lax',
    path: '/',
  });
}

export function createAuthMiddleware(env: ApiEnv, store: PortfolioStore) {
  const cookieName = getSessionCookieName(env);
  const allowedOrigins = new Set(
    [env.ADMIN_SITE_URL, ...env.CORS_ALLOWED_ORIGINS.split(',')]
      .map((s) => s.trim())
      .filter(Boolean),
  );

  async function requireAdminSession(req: Request, res: Response, next: NextFunction) {
    try {
      res.setHeader('Cache-Control', 'no-store');

      // Password-only Supabase bearer tokens must never grant admin API access.
      const rawToken = req.cookies?.[cookieName] as string | undefined;
      if (!rawToken || typeof rawToken !== 'string' || rawToken.length < 20) {
        next(new UnauthorizedError('AUTH_REQUIRED', 'Active admin session is required'));
        return;
      }

      const tokenHmac = hmacSha256Hex(env.APP_SESSION_HMAC_KEY, rawToken);
      const session = await store.getSessionByTokenHmac(tokenHmac);
      if (!session) {
        next(new UnauthorizedError('SESSION_INVALID', 'Session is invalid'));
        return;
      }

      const now = Date.now();
      if (session.revokedAt !== null) {
        next(new UnauthorizedError('SESSION_REVOKED', 'Session has been revoked'));
        return;
      }
      if (session.idleExpiresAt.getTime() <= now || session.absoluteExpiresAt.getTime() <= now) {
        next(new UnauthorizedError('SESSION_EXPIRED', 'Session has expired'));
        return;
      }
      if (!session.adminIsActive) {
        next(new ForbiddenError('ADMIN_DISABLED', 'Admin account is inactive'));
        return;
      }
      if (
        env.SUPABASE_AUTH_ADMIN_USER_ID &&
        session.authUserId !== env.SUPABASE_AUTH_ADMIN_USER_ID
      ) {
        next(new ForbiddenError('ADMIN_ALLOWLIST_MISMATCH', 'Admin identity mismatch'));
        return;
      }

      const nextIdle = new Date(now + env.SESSION_IDLE_MINUTES * 60_000);
      await store.touchSession(session.sessionId, nextIdle);

      const csrfToken = deriveSessionCsrfToken(
        env.APP_SESSION_HMAC_KEY,
        session.sessionId,
        session.csrfHmac,
      );

      res.locals.adminContext = {
        sessionId: session.sessionId,
        adminId: session.adminId,
        authUserId: session.authUserId,
        email: session.verifiedEmail,
        displayName: session.displayName,
        csrfToken,
        lastReauthenticatedAt: session.lastReauthenticatedAt,
      } satisfies AuthenticatedAdminContext;

      next();
    } catch (err) {
      next(err);
    }
  }

  function requireCsrfAndOrigin(req: Request, res: Response, next: NextFunction) {
    if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
      next();
      return;
    }

    const fetchSite = req.header('sec-fetch-site');
    const allowCrossSiteOrigin =
      env.NODE_ENV === 'production' &&
      (isCrossSiteRequest(res, env) ||
        Boolean(req.header('origin') && allowedOrigins.has(req.header('origin')!)));
    if (fetchSite && fetchSite.toLowerCase() === 'cross-site' && !allowCrossSiteOrigin) {
      next(new ForbiddenError('CROSS_SITE_FORBIDDEN', 'Cross-site mutation rejected'));
      return;
    }

    const origin = req.header('origin');
    if (!origin || !allowedOrigins.has(origin)) {
      next(new ForbiddenError('ORIGIN_FORBIDDEN', 'Missing or disallowed request Origin'));
      return;
    }

    const adminCtx = res.locals.adminContext as AuthenticatedAdminContext | undefined;
    if (!adminCtx) {
      next(new UnauthorizedError('AUTH_REQUIRED', 'Admin session required'));
      return;
    }

    const providedCsrf = req.header('x-csrf-token') ?? '';
    if (!timingSafeEqualHex(providedCsrf, adminCtx.csrfToken)) {
      next(new ForbiddenError('CSRF_INVALID', 'Invalid or missing CSRF token'));
      return;
    }

    next();
  }

  function requireFreshReauth(req: Request, res: Response, next: NextFunction) {
    const adminCtx = res.locals.adminContext as AuthenticatedAdminContext | undefined;
    if (!adminCtx) {
      next(new UnauthorizedError('AUTH_REQUIRED', 'Admin session required'));
      return;
    }
    const maxAgeMs = env.REAUTH_FRESH_MINUTES * 60_000;
    if (Date.now() - adminCtx.lastReauthenticatedAt.getTime() > maxAgeMs) {
      next(
        new ForbiddenError(
          'REAUTH_REQUIRED',
          'Recent reauthentication is required for this sensitive action',
        ),
      );
      return;
    }
    void req;
    next();
  }

  return {
    requireAdminSession,
    requireCsrfAndOrigin,
    requireFreshReauth,
  };
}
