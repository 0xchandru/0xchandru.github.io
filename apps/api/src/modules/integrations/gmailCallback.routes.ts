import { Router, type Request, type Response } from 'express';
import type { ApiEnv } from '../../config/env.js';
import type { GmailProvider } from '../../integrations/gmailProvider.js';
import type { PortfolioStore } from '../../repositories/portfolioStore.js';
import { encryptSecretAesGcm, hmacSha256Hex } from '../../security/crypto.js';

function getRequestOrigin(req: Request): string {
  const proto = req.header('x-forwarded-proto') || req.protocol || 'http';
  const host = req.header('x-forwarded-host') || req.header('host') || 'localhost:4000';
  return `${proto}://${host}`;
}

export function createGmailIntegrationRouter(deps: {
  env: ApiEnv;
  store: PortfolioStore;
  gmailProvider: GmailProvider;
}) {
  const router = Router();

  router.get('/gmail/callback', async (req: Request, res: Response) => {
    const adminBase = deps.env.ADMIN_SITE_URL.replace(/\/+$/, '');
    const errorParam = typeof req.query.error === 'string' ? req.query.error : '';
    const code = typeof req.query.code === 'string' ? req.query.code : '';
    const state = typeof req.query.state === 'string' ? req.query.state : '';

    if (!deps.gmailProvider.isOAuthConfigured()) {
      res.redirect(`${adminBase}/gmail?error=oauth_not_configured`);
      return;
    }

    if (errorParam) {
      res.redirect(`${adminBase}/gmail?error=${encodeURIComponent(errorParam)}`);
      return;
    }

    if (!code || !state) {
      res.redirect(`${adminBase}/gmail?error=missing_code_or_state`);
      return;
    }

    const stateHmac = hmacSha256Hex(deps.env.APP_SESSION_HMAC_KEY, `gmail-oauth:${state}`);
    const pending = await deps.store.consumeGmailOauthPendingState(stateHmac);
    if (!pending) {
      res.redirect(`${adminBase}/gmail?error=invalid_or_expired_state`);
      return;
    }

    try {
      const redirectUri = deps.gmailProvider.getRedirectUri
        ? deps.gmailProvider.getRedirectUri(getRequestOrigin(req))
        : deps.env.GOOGLE_REDIRECT_URI;
      const tokens = await deps.gmailProvider.exchangeCode({
        code,
        codeVerifier: pending.codeVerifier,
        redirectUri,
      });
      const profile = await deps.gmailProvider.getProfile(tokens.accessToken);
      const grantedScopes = tokens.scope
        ? tokens.scope.split(/\s+/).filter(Boolean)
        : pending.requestedScopes;

      const existingToken = await deps.store.getGmailEncryptedRefreshToken();
      if (!tokens.refreshToken && !existingToken) {
        res.redirect(`${adminBase}/gmail?error=missing_refresh_token`);
        return;
      }

      const encryptedToken = tokens.refreshToken
        ? encryptSecretAesGcm(deps.env.OAUTH_TOKEN_ENCRYPTION_KEY, tokens.refreshToken, 1)
        : null;

      await deps.store.saveGmailConnectionAndToken({
        accountEmail: profile.emailAddress,
        grantedScopes,
        historyId: profile.historyId,
        encryptedToken,
      });

      if (deps.gmailProvider.isPubSubConfigured()) {
        const watch = await deps.gmailProvider
          .watchMailbox(tokens.accessToken, deps.env.GMAIL_PUBSUB_TOPIC)
          .catch(() => null);
        if (watch) {
          await deps.store.updateGmailSyncCursor({
            historyId: watch.historyId,
            watchExpiration: new Date(watch.expirationMs).toISOString(),
          });
        }
      }

      await deps.store.appendAuditLog({
        actorAdminId: pending.adminId,
        sessionId: null,
        action: 'admin.gmail.connected',
        targetType: 'integration_connections',
        targetId: 'gmail',
        result: 'success',
        requestId: (res.locals.requestId as string) ?? null,
        metadata: {
          accountEmail: profile.emailAddress,
          scopes: grantedScopes,
        },
      });

      res.redirect(`${adminBase}/gmail?connected=1`);
    } catch (err) {
      await deps.store.appendAuditLog({
        actorAdminId: pending.adminId,
        sessionId: null,
        action: 'admin.gmail.connected',
        targetType: 'integration_connections',
        targetId: 'gmail',
        result: 'failure',
        requestId: (res.locals.requestId as string) ?? null,
        metadata: {
          reason: err instanceof Error ? err.message.slice(0, 160) : 'exchange_failed',
        },
      });
      res.redirect(`${adminBase}/gmail?error=oauth_exchange_failed`);
    }
  });

  return router;
}
