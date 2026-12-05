import express, { Router, type Request, type Response } from 'express';
import type { EmailProvider } from '../../integrations/emailProvider.js';
import { ForbiddenError } from '../../observability/errors.js';
import type { PortfolioStore } from '../../repositories/portfolioStore.js';

export function createWebhookRouter(deps: { store: PortfolioStore; emailProvider: EmailProvider }) {
  const router = Router();

  // Raw bytes preserved exclusively on webhook route for cryptographic signature verification.
  router.post(
    '/resend',
    express.raw({ type: 'application/json', limit: '512kb' }),
    async (req: Request, res: Response) => {
      const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.from('');
      const headers: Record<string, string> = {};
      for (const key of ['svix-id', 'svix-timestamp', 'svix-signature']) {
        const val = req.header(key);
        if (val) headers[key] = val;
      }

      let verifiedPayload: Record<string, unknown>;
      try {
        verifiedPayload = deps.emailProvider.verifyWebhookSignature(rawBody, headers);
      } catch {
        throw new ForbiddenError('WEBHOOK_SIGNATURE_INVALID', 'Invalid webhook signature');
      }

      const eventId = headers['svix-id'] ?? String(verifiedPayload.id ?? '');
      const eventType = String(verifiedPayload.type ?? 'unknown');

      const deduped = await deps.store.recordWebhookEventIfNew({
        provider: 'resend',
        providerEventId: eventId,
        eventType,
        summaryJson: { type: eventType },
      });

      if (deduped.inserted && deduped.id) {
        await deps.store.enqueueOutboxEvent({
          eventType: 'webhook.resend.process',
          aggregateType: 'webhook_events',
          aggregateId: deduped.id,
          idempotencyKey: `webhook:resend:${eventId}`,
          payload: { webhookEventId: deduped.id, eventType },
        });
      }

      res.status(200).json({
        data: {
          received: true,
          duplicate: !deduped.inserted,
        },
      });
    },
  );

  return router;
}
