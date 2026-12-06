import { Router, type Request, type Response } from 'express';
import type { ApiEnv } from '../../config/env.js';
import type { Ga4AnalyticsService } from '../../integrations/ga4Provider.js';
import type { PortfolioStore } from '../../repositories/portfolioStore.js';

function getRequestOrigin(req: Request): string {
  const proto = req.header('x-forwarded-proto') || req.protocol || 'http';
  const host = req.header('x-forwarded-host') || req.header('host') || 'localhost:4000';
  return `${proto}://${host}`;
}

export function createGa4IntegrationRouter(deps: {
  env: ApiEnv;
  store: PortfolioStore;
  ga4Service: Ga4AnalyticsService;
}) {
  const router = Router();

  router.get('/ga4/callback', async (req: Request, res: Response) => {
    const fallbackAdminBase = deps.env.ADMIN_SITE_URL.replace(/\/+$/, '');
    const errorParam = typeof req.query.error === 'string' ? req.query.error : '';
    const code = typeof req.query.code === 'string' ? req.query.code : '';
    const rawState = typeof req.query.state === 'string' ? req.query.state : '';

    const verifiedState = rawState ? deps.ga4Service.verifySignedState(rawState) : null;
    const returnOrigin = verifiedState?.returnOrigin || fallbackAdminBase;

    if (errorParam) {
      res.redirect(`${returnOrigin}/analytics?ga4_error=${encodeURIComponent(errorParam)}`);
      return;
    }

    if (!code || !verifiedState) {
      res.redirect(`${returnOrigin}/analytics?ga4_error=invalid_or_expired_state`);
      return;
    }

    const activeAdmin = await deps.store.getActiveAdminAllowlist();
    if (!activeAdmin || activeAdmin.id !== verifiedState.uid) {
      res.redirect(`${returnOrigin}/analytics?ga4_error=admin_not_authorized`);
      return;
    }

    try {
      await deps.ga4Service.handleCallback({
        code,
        state: verifiedState,
        requestOrigin: getRequestOrigin(req),
      });

      await deps.store.appendAuditLog({
        actorAdminId: activeAdmin.id,
        sessionId: null,
        action: 'admin.ga4.connected',
        targetType: 'ga4_oauth_connections',
        targetId: 'default',
        result: 'success',
        requestId: (res.locals.requestId as string) ?? null,
        metadata: { connectedByEmail: verifiedState.email },
      });

      res.redirect(`${returnOrigin}/analytics?ga4_connected=1`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'ga4_oauth_failed';
      await deps.store.appendAuditLog({
        actorAdminId: activeAdmin.id,
        sessionId: null,
        action: 'admin.ga4.connected',
        targetType: 'ga4_oauth_connections',
        targetId: 'default',
        result: 'failure',
        requestId: (res.locals.requestId as string) ?? null,
        metadata: { error: msg },
      });
      res.redirect(`${returnOrigin}/analytics?ga4_error=${encodeURIComponent(msg)}`);
    }
  });

  return router;
}
