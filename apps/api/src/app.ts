import crypto from 'node:crypto';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import { healthResponseSchema } from '@portfolio/shared';
import { loadEnv, type ApiEnv } from './config/env.js';
import { RuntimeFlagController } from './config/runtimeFlags.js';
import { ResendEmailProvider, type EmailProvider } from './integrations/emailProvider.js';
import { reportUnhandledError } from './integrations/errorReporter.js';
import { GoogleGmailProvider, type GmailProvider } from './integrations/gmailProvider.js';
import {
  SupabaseIdentityProvider,
  type IdentityProvider,
} from './integrations/identityProvider.js';
import { CloudflareR2StorageProvider, type StorageProvider } from './integrations/r2Storage.js';
import { CloudflareTurnstileVerifier, type TurnstileVerifier } from './integrations/turnstile.js';
import { Ga4AnalyticsService } from './integrations/ga4Provider.js';
import { createAuthMiddleware } from './middleware/auth.js';
import { createAdminRouter } from './modules/admin/admin.routes.js';
import { createAuthRouter } from './modules/auth/auth.routes.js';
import { AuthService } from './modules/auth/auth.service.js';
import { createGa4IntegrationRouter } from './modules/integrations/ga4Callback.routes.js';
import { createGmailIntegrationRouter } from './modules/integrations/gmailCallback.routes.js';
import { createPublicRouter } from './modules/public/public.routes.js';
import { buildOpenApiDocument } from './modules/system/openapi.js';
import { createWebhookRouter } from './modules/webhooks/webhook.routes.js';
import { AppError } from './observability/errors.js';
import { createLogger } from './observability/logger.js';
import type { PortfolioStore } from './repositories/portfolioStore.js';
import { PostgresStore } from './repositories/postgresStore.js';

export interface AppDeps {
  env?: ApiEnv;
  store?: PortfolioStore;
  runtimeFlags?: RuntimeFlagController;
  identityProvider?: IdentityProvider;
  emailProvider?: EmailProvider;
  gmailProvider?: GmailProvider;
  storage?: StorageProvider;
  turnstile?: TurnstileVerifier;
}

export function createApp(deps: AppDeps = {}) {
  const env = deps.env ?? loadEnv();
  const runtimeFlags = deps.runtimeFlags ?? new RuntimeFlagController(env);
  const logger = createLogger(env.NODE_ENV === 'test' ? 'silent' : env.LOG_LEVEL);

  const store: PortfolioStore =
    deps.store ??
    (env.DATABASE_URL
      ? new PostgresStore(env.DATABASE_URL)
      : (() => {
          throw new Error('DATABASE_URL or injected PortfolioStore is required');
        })());

  const identityProvider = deps.identityProvider ?? new SupabaseIdentityProvider(env);
  const emailProvider = deps.emailProvider ?? new ResendEmailProvider(env);
  const gmailProvider = deps.gmailProvider ?? new GoogleGmailProvider(env, runtimeFlags);
  const storage = deps.storage ?? new CloudflareR2StorageProvider(env);
  const turnstile = deps.turnstile ?? new CloudflareTurnstileVerifier(env);
  const ga4Service = new Ga4AnalyticsService(
    env,
    'pool' in store ? (store as PostgresStore).pool : null,
  );

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', env.TRUSTED_PROXY_HOPS);

  app.use((req, res, next) => {
    const requestId = req.header('x-request-id') || crypto.randomUUID();
    res.locals.requestId = requestId;
    res.locals.runtimeFlags = runtimeFlags;
    res.setHeader('x-request-id', requestId);
    next();
  });

  app.use(
    pinoHttp({
      logger,
      customProps: (_req, res) => ({
        requestId: (res as Response).locals.requestId,
      }),
    }),
  );

  app.use(helmet());

  const allowedOrigins = new Set(
    env.CORS_ALLOWED_ORIGINS.split(',')
      .map((origin) => origin.trim())
      .filter(Boolean),
  );

  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || allowedOrigins.has(origin)) {
          callback(null, true);
          return;
        }
        callback(new AppError(403, 'CORS_ORIGIN_FORBIDDEN', 'Origin not allowed by CORS'));
      },
      credentials: true,
    }),
  );

  // Mount raw-body webhooks BEFORE express.json() so signature verification receives exact bytes.
  app.use('/v1/webhooks', createWebhookRouter({ store, emailProvider, gmailProvider }));

  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());

  app.get('/', (_req: Request, res: Response) => {
    res.status(200).json({
      data: {
        status: 'ok',
        service: 'portfolio-api',
      },
    });
  });

  app.get('/v1/health', (_req: Request, res: Response) => {
    const payload = healthResponseSchema.parse({
      status: 'ok',
      service: 'portfolio-api',
      version: '1.0.0',
      timestamp: new Date().toISOString(),
    });
    res.status(200).json({ data: payload });
  });

  app.get('/v1/ready', async (_req: Request, res: Response) => {
    const dbOk = await store.ping();
    if (!dbOk) {
      res.status(503).json({
        data: { status: 'degraded', database: 'unavailable' },
      });
      return;
    }
    res.status(200).json({
      data: {
        status: 'ok',
        database: 'ok',
        integrations: {
          identity: identityProvider.isConfigured() ? 'configured' : 'disabled',
          resend: emailProvider.isConfigured() ? 'configured' : 'disabled',
          turnstile: turnstile.isConfigured() ? 'configured' : 'disabled',
        },
      },
    });
  });

  app.get('/v1/openapi.json', (_req: Request, res: Response) => {
    res.status(200).json(buildOpenApiDocument());
  });

  const authMiddleware = createAuthMiddleware(env, store);
  const authService = new AuthService({
    env,
    store,
    identityProvider,
    emailProvider,
  });

  app.use(
    '/v1/auth',
    createAuthRouter({
      env,
      store,
      authService,
      authMiddleware,
    }),
  );

  app.use(
    '/v1/integrations',
    createGmailIntegrationRouter({
      env,
      store,
      gmailProvider,
    }),
  );

  app.use(
    '/v1/integrations',
    createGa4IntegrationRouter({
      env,
      store,
      ga4Service,
    }),
  );

  app.use(
    '/v1/public',
    createPublicRouter({
      env,
      store,
      turnstile,
      runtimeFlags,
    }),
  );

  app.use(
    '/v1/admin',
    createAdminRouter({
      env,
      store,
      storage,
      emailProvider,
      gmailProvider,
      ga4Service,
      identityProvider,
      turnstile,
      authMiddleware,
      runtimeFlags,
    }),
  );

  app.use((_req: Request, res: Response) => {
    res.status(404).json({
      type: 'about:blank',
      title: 'Not Found',
      status: 404,
      code: 'ROUTE_NOT_FOUND',
      requestId: res.locals.requestId,
    });
  });

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof AppError) {
      res.status(err.status).json({
        type: 'about:blank',
        title: err.name,
        status: err.status,
        detail: err.detail,
        code: err.code,
        requestId: res.locals.requestId,
      });
      return;
    }

    logger.error({ err, requestId: res.locals.requestId }, 'Unhandled API error');
    void reportUnhandledError(env.SENTRY_DSN, err, {
      requestId: typeof res.locals.requestId === 'string' ? res.locals.requestId : undefined,
      path: _req.path,
    });
    res.status(500).json({
      type: 'about:blank',
      title: 'Internal Server Error',
      status: 500,
      code: 'INTERNAL_ERROR',
      requestId: res.locals.requestId,
    });
  });

  return app;
}
