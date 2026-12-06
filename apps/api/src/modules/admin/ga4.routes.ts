import { Router, type Request, type Response } from 'express';
import { ga4ReportQuerySchema, type Ga4ReportQuery } from '@portfolio/shared';
import type { Ga4AnalyticsService } from '../../integrations/ga4Provider.js';
import type { AuthenticatedAdminContext } from '../../middleware/auth.js';
import { validateQuery } from '../../middleware/validate.js';
import { AppError } from '../../observability/errors.js';
import type { PortfolioStore } from '../../repositories/portfolioStore.js';

function getRequestOrigin(req: Request): string {
  const proto = req.header('x-forwarded-proto') || req.protocol || 'http';
  const host = req.header('x-forwarded-host') || req.header('host') || 'localhost:4000';
  return `${proto}://${host}`;
}

export function createGa4AdminRoutes(deps: {
  store: PortfolioStore;
  ga4Service: Ga4AnalyticsService;
}) {
  const router = Router();

  router.get('/analytics/ga4/status', async (req: Request, res: Response) => {
    const status = await deps.ga4Service.getStatus(getRequestOrigin(req));
    res.status(200).json({ data: status });
  });

  router.post('/analytics/ga4/oauth/start', async (req: Request, res: Response) => {
    const ctx = res.locals.adminContext as AuthenticatedAdminContext;
    const returnOrigin =
      (req.body as { returnOrigin?: string } | undefined)?.returnOrigin ||
      req.header('origin') ||
      '';
    const { authorizationUrl } = deps.ga4Service.startOAuth({
      adminId: ctx.adminId,
      email: ctx.email,
      returnOrigin,
      requestOrigin: getRequestOrigin(req),
    });

    await deps.store.appendAuditLog({
      actorAdminId: ctx.adminId,
      sessionId: ctx.sessionId,
      action: 'admin.ga4.oauth_started',
      targetType: 'ga4_oauth_connections',
      targetId: 'default',
      result: 'success',
      requestId: (res.locals.requestId as string) ?? null,
    });

    res.status(200).json({ data: { authorizationUrl } });
  });

  router.post('/analytics/ga4/disconnect', async (_req: Request, res: Response) => {
    const ctx = res.locals.adminContext as AuthenticatedAdminContext;
    await deps.ga4Service.disconnect();

    await deps.store.appendAuditLog({
      actorAdminId: ctx.adminId,
      sessionId: ctx.sessionId,
      action: 'admin.ga4.disconnected',
      targetType: 'ga4_oauth_connections',
      targetId: 'default',
      result: 'success',
      requestId: (res.locals.requestId as string) ?? null,
    });

    res.status(200).json({ data: { disconnected: true } });
  });

  router.get(
    '/analytics/ga4/reports',
    validateQuery(ga4ReportQuerySchema),
    async (req: Request, res: Response) => {
      const query = res.locals.validatedQuery as Ga4ReportQuery;
      try {
        const report = await deps.ga4Service.getCoreReports(query);
        res.status(200).json({ data: report });
      } catch (err) {
        if (
          err instanceof AppError &&
          (err.code === 'GA4_NOT_CONNECTED' ||
            err.code === 'GA4_REAUTH_REQUIRED' ||
            err.code === 'GA4_MIGRATION_REQUIRED' ||
            err.code === 'GA4_PROPERTY_MISSING')
        ) {
          const configStatus = await deps.ga4Service.getStatus(getRequestOrigin(req));
          res.status(200).json({
            data: {
              configured: false,
              reauthRequired: err.code === 'GA4_REAUTH_REQUIRED',
              message: err.message,
              configStatus,
            },
          });
          return;
        }
        throw err;
      }
    },
  );

  router.get('/analytics/ga4/realtime', async (req: Request, res: Response) => {
    const forceRefresh = req.query.refresh === 'true';
    try {
      const rt = await deps.ga4Service.getRealtimeReport(forceRefresh);
      res.status(200).json({ data: rt });
    } catch (err) {
      if (
        err instanceof AppError &&
        (err.code === 'GA4_NOT_CONNECTED' ||
          err.code === 'GA4_REAUTH_REQUIRED' ||
          err.code === 'GA4_MIGRATION_REQUIRED' ||
          err.code === 'GA4_PROPERTY_MISSING')
      ) {
        res.status(200).json({
          data: {
            configured: false,
            reauthRequired: err.code === 'GA4_REAUTH_REQUIRED',
          },
        });
        return;
      }
      throw err;
    }
  });

  return router;
}
