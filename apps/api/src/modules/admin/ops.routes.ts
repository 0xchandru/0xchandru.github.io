import { Router, type Request, type Response } from 'express';
import {
  analyticsWindowQuerySchema,
  integrationTestRequestSchema,
  maintenanceRunRequestSchema,
  type AnalyticsWindowQuery,
  type IntegrationTestRequest,
  type MaintenanceRunRequest,
} from '@portfolio/shared';
import type { ApiEnv } from '../../config/env.js';
import type { RuntimeFlagController } from '../../config/runtimeFlags.js';
import type { EmailProvider } from '../../integrations/emailProvider.js';
import type { GmailProvider } from '../../integrations/gmailProvider.js';
import type { IdentityProvider } from '../../integrations/identityProvider.js';
import type { StorageProvider } from '../../integrations/r2Storage.js';
import type { TurnstileVerifier } from '../../integrations/turnstile.js';
import type { AuthenticatedAdminContext, createAuthMiddleware } from '../../middleware/auth.js';
import { createRateLimiter } from '../../middleware/rateLimit.js';
import { validateBody, validateQuery } from '../../middleware/validate.js';
import type { PortfolioStore } from '../../repositories/portfolioStore.js';

export function createOpsAdminRoutes(deps: {
  env: ApiEnv;
  store: PortfolioStore;
  storage: StorageProvider;
  emailProvider: EmailProvider;
  gmailProvider: GmailProvider;
  identityProvider: IdentityProvider;
  turnstile: TurnstileVerifier;
  authMiddleware: ReturnType<typeof createAuthMiddleware>;
  runtimeFlags?: RuntimeFlagController | undefined;
}) {
  const router = Router();

  const testConnectionLimiter = createRateLimiter({
    store: deps.store,
    hmacKey: deps.env.APP_SESSION_HMAC_KEY,
    prefix: 'admin:test_conn',
    windowSeconds: 60,
    maxHits: 12,
  });

  // Analytics Summary (7 / 30 / 90 days)
  router.get(
    '/analytics',
    validateQuery(analyticsWindowQuerySchema),
    async (_req: Request, res: Response) => {
      const query = res.locals.validatedQuery as AnalyticsWindowQuery;
      const summary = await deps.store.getAdminAnalyticsSummary(query.days);
      res.status(200).json({ data: summary });
    },
  );

  // Operations Health, Integration Status, Maintenance & Audited CMS Export
  router.get('/operations/status', async (_req: Request, res: Response) => {
    const [dbSummary, gmailState, allowlist] = await Promise.all([
      deps.store.getSystemOperationsSummary(),
      deps.store.getGmailConnectionState(),
      deps.store.getActiveAdminAllowlist(),
    ]);
    const dbConnected = Boolean(
      (dbSummary as { database?: { connected?: boolean } }).database?.connected,
    );
    const supabaseConfigured = deps.identityProvider.isConfigured();
    const supabaseLiveStatus =
      dbConnected && supabaseConfigured && Boolean(allowlist)
        ? 'connected'
        : supabaseConfigured
          ? 'configured'
          : 'disabled';
    res.status(200).json({
      data: {
        ...dbSummary,
        providers: {
          supabase: {
            configured: supabaseConfigured,
            liveStatus: supabaseLiveStatus,
            adminAllowlistConfigured: Boolean(allowlist || deps.env.SUPABASE_AUTH_ADMIN_USER_ID),
          },
          r2: {
            configured: deps.storage.isConfigured(),
            liveStatus: deps.storage.isConfigured() ? 'configured' : 'disabled',
            publicBucket: deps.env.R2_PUBLIC_BUCKET,
            privateBucket: deps.env.R2_PRIVATE_BUCKET,
            publicBaseUrl: deps.env.R2_PUBLIC_BASE_URL,
          },
          resend: {
            configured: deps.emailProvider.isConfigured(),
            liveStatus: deps.emailProvider.isConfigured() ? 'configured' : 'disabled',
            inboundEnabled:
              deps.runtimeFlags?.get().resendInboundEnabled ??
              deps.env.RESEND_INBOUND_ENABLED === 'true',
            webhookConfigured: Boolean(deps.env.RESEND_WEBHOOK_SECRET),
          },
          turnstile: {
            configured: deps.turnstile.isConfigured(),
            liveStatus: deps.turnstile.isConfigured() ? 'configured' : 'disabled',
          },
          gmail: {
            enabled: deps.gmailProvider.isOAuthConfigured(),
            status: !deps.gmailProvider.isOAuthConfigured()
              ? 'disabled'
              : gmailState.status === 'connected' && gmailState.hasEncryptedToken
                ? 'connected'
                : 'configured',
          },
        },
        crossSiteCookieMode:
          deps.runtimeFlags?.get().crossSiteCookieMode ??
          deps.env.CORS_CROSS_SITE_COOKIE === 'true',
        inlineOutboxPoller:
          deps.runtimeFlags?.get().inlineOutboxPoller ?? deps.env.OUTBOX_INLINE_POLLER === 'true',
        nodeEnv: deps.env.NODE_ENV,
      },
    });
  });

  router.post(
    '/operations/test-connection',
    testConnectionLimiter,
    validateBody(integrationTestRequestSchema),
    async (_req: Request, res: Response) => {
      const ctx = res.locals.adminContext as AuthenticatedAdminContext;
      const body = res.locals.validatedBody as IntegrationTestRequest;

      let status: 'disabled' | 'configured' | 'connected' | 'error' = 'disabled';
      let errorSummary: string | null = null;
      const metadata: Record<string, unknown> = {};

      try {
        if (body.provider === 'supabase') {
          const [dbOk, allowlist] = await Promise.all([
            deps.store.ping(),
            deps.store.getActiveAdminAllowlist(),
          ]);
          const authConfigured = deps.identityProvider.isConfigured();
          metadata.dbConnected = dbOk;
          metadata.authConfigured = authConfigured;
          metadata.adminAllowlistPresent = Boolean(allowlist);
          if (dbOk && authConfigured && allowlist) {
            status = 'connected';
          } else if (!dbOk) {
            status = 'error';
            errorSummary = 'Database ping failed';
          } else {
            status = 'configured';
            errorSummary = authConfigured
              ? 'Admin allowlist entry not provisioned in Supabase DB yet'
              : 'Supabase Auth env keys incomplete';
          }
        } else if (body.provider === 'r2') {
          if (!deps.storage.isConfigured()) {
            status = 'disabled';
            errorSummary = 'R2 credentials are not configured';
          } else {
            const keys = await deps.storage.listObjectKeys({ scope: 'public', prefix: '' });
            status = 'connected';
            metadata.sampledObjects = keys.length;
          }
        } else if (body.provider === 'resend') {
          if (!deps.emailProvider.isConfigured()) {
            status = 'disabled';
            errorSummary = 'RESEND_API_KEY is not configured';
          } else {
            status = 'configured';
            metadata.webhookSecretSet = Boolean(deps.env.RESEND_WEBHOOK_SECRET);
            metadata.inboundEnabled =
              deps.runtimeFlags?.get().resendInboundEnabled ??
              deps.env.RESEND_INBOUND_ENABLED === 'true';
          }
        } else if (body.provider === 'turnstile') {
          status = deps.turnstile.isConfigured() ? 'configured' : 'disabled';
          if (status === 'disabled') {
            errorSummary = 'TURNSTILE_SECRET_KEY is not configured';
          }
        }
      } catch (err) {
        status = 'error';
        errorSummary = err instanceof Error ? err.message.slice(0, 200) : 'Connection check failed';
      }

      const saved = await deps.store.upsertIntegrationHealth({
        provider: body.provider,
        status,
        lastSuccessAt: status === 'connected' || status === 'configured' ? new Date() : null,
        lastErrorSummary: errorSummary,
        metadata,
      });

      await deps.store.appendAuditLog({
        actorAdminId: ctx.adminId,
        sessionId: ctx.sessionId,
        action: 'admin.integration.tested',
        targetType: 'integration_connections',
        targetId: body.provider,
        result: status === 'error' ? 'failure' : 'success',
        requestId: (res.locals.requestId as string) ?? null,
        metadata: { status },
      });

      res.status(200).json({ data: { integration: saved } });
    },
  );

  router.post(
    '/operations/maintenance',
    validateBody(maintenanceRunRequestSchema),
    async (_req: Request, res: Response) => {
      const ctx = res.locals.adminContext as AuthenticatedAdminContext;
      const body = res.locals.validatedBody as MaintenanceRunRequest;

      const result = await deps.store.runMaintenanceCleanup(body.analyticsRetentionDays);

      await deps.store.appendAuditLog({
        actorAdminId: ctx.adminId,
        sessionId: ctx.sessionId,
        action: 'admin.operations.maintenance_run',
        targetType: 'system_maintenance',
        result: 'success',
        requestId: (res.locals.requestId as string) ?? null,
        metadata: result,
      });

      res.status(200).json({ data: { maintenance: result } });
    },
  );

  router.post(
    '/operations/export-content',
    deps.authMiddleware.requireFreshReauth,
    async (_req: Request, res: Response) => {
      const ctx = res.locals.adminContext as AuthenticatedAdminContext;
      const bundle = await deps.store.exportCmsContentBackup();

      await deps.store.appendAuditLog({
        actorAdminId: ctx.adminId,
        sessionId: ctx.sessionId,
        action: 'admin.operations.content_exported',
        targetType: 'cms_export',
        result: 'success',
        requestId: (res.locals.requestId as string) ?? null,
      });

      res.status(200).json({ data: bundle });
    },
  );

  return router;
}
