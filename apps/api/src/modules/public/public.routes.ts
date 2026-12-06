import { Router, type Request, type Response } from 'express';
import {
  analyticsEventRequestSchema,
  contactSubmissionRequestSchema,
  slugSchema,
  type AnalyticsEventRequest,
  type ContactSubmissionRequest,
} from '@portfolio/shared';
import { z } from 'zod';
import type { ApiEnv } from '../../config/env.js';
import type { RuntimeFlagController } from '../../config/runtimeFlags.js';
import type { TurnstileVerifier } from '../../integrations/turnstile.js';
import { createRateLimiter } from '../../middleware/rateLimit.js';
import { validateBody, validateParams } from '../../middleware/validate.js';
import { ForbiddenError, NotFoundError } from '../../observability/errors.js';
import type { PortfolioStore } from '../../repositories/portfolioStore.js';
import { hashClientIp } from '../../security/crypto.js';

export function createPublicRouter(deps: {
  env: ApiEnv;
  store: PortfolioStore;
  turnstile: TurnstileVerifier;
  runtimeFlags?: RuntimeFlagController | undefined;
}) {
  const router = Router();

  const contactLimiter = createRateLimiter({
    store: deps.store,
    hmacKey: deps.env.APP_SESSION_HMAC_KEY,
    prefix: 'public:contact',
    windowSeconds: 600,
    maxHits: 5,
  });

  const analyticsLimiter = createRateLimiter({
    store: deps.store,
    hmacKey: deps.env.APP_SESSION_HMAC_KEY,
    prefix: 'public:analytics',
    windowSeconds: 60,
    maxHits: 60,
  });

  router.get('/profile', async (_req: Request, res: Response) => {
    const profile = await deps.store.getPublicProfile();
    if (!profile) {
      throw new NotFoundError('PROFILE_NOT_FOUND', 'Public profile not found');
    }
    res.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
    res.status(200).json({ data: profile });
  });

  router.get('/projects', async (_req: Request, res: Response) => {
    const items = await deps.store.listPublicProjects();
    res.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
    res.status(200).json({ data: { items, nextCursor: null } });
  });

  router.get(
    '/projects/:slug',
    validateParams(z.object({ slug: slugSchema })),
    async (_req: Request, res: Response) => {
      const { slug } = res.locals.validatedParams as { slug: string };
      const project = await deps.store.getPublicProjectBySlug(slug);
      if (!project) {
        throw new NotFoundError('PROJECT_NOT_FOUND', 'Project not found');
      }
      res.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
      res.status(200).json({ data: { project } });
    },
  );

  router.get('/experience', async (_req: Request, res: Response) => {
    const items = await deps.store.listPublicExperiences();
    res.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
    res.status(200).json({ data: { items } });
  });

  router.get('/certifications', async (_req: Request, res: Response) => {
    const items = await deps.store.listPublicCertifications();
    res.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
    res.status(200).json({ data: { items } });
  });

  router.get('/site-settings', async (_req: Request, res: Response) => {
    const settings = await deps.store.getPublicSiteSettings();
    res.setHeader('Cache-Control', 'public, max-age=30, stale-while-revalidate=120');
    res.status(200).json({ data: settings });
  });

  router.post(
    '/contact',
    contactLimiter,
    validateBody(contactSubmissionRequestSchema),
    async (req: Request, res: Response) => {
      const body = res.locals.validatedBody as ContactSubmissionRequest;
      if (body._gotcha && body._gotcha.trim().length > 0) {
        res.status(200).json({
          data: {
            accepted: true,
            enquiryId: null,
            message: 'Thank you! Your message has been received.',
          },
        });
        return;
      }

      if (deps.turnstile.isConfigured()) {
        const ok = await deps.turnstile.verify(body.turnstileToken, req.ip);
        if (!ok) {
          throw new ForbiddenError('TURNSTILE_FAILED', 'Verification check failed');
        }
      }

      const idempotencyKey = req.header('idempotency-key')?.slice(0, 128) ?? null;
      const result = await deps.store.createContactEnquiryWithOutbox({
        data: body,
        ipHmac: hashClientIp(deps.env.APP_SESSION_HMAC_KEY, req.ip),
        idempotencyKey,
      });

      res.status(201).json({
        data: {
          accepted: true,
          enquiryId: result.enquiryId,
          message: 'Thank you! Your message has been received.',
        },
      });
    },
  );

  router.post(
    '/analytics/events',
    analyticsLimiter,
    validateBody(analyticsEventRequestSchema),
    async (_req: Request, res: Response) => {
      const body = res.locals.validatedBody as AnalyticsEventRequest;
      const analyticsEnabled = deps.runtimeFlags ? deps.runtimeFlags.get().analyticsEnabled : true;
      if (analyticsEnabled && body.consentState !== 'opted_out') {
        await deps.store.recordAnalyticsEvent(body);
      }
      res.status(202).json({ data: { accepted: true } });
    },
  );

  return router;
}
