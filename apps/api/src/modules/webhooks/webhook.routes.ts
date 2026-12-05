import express, { Router, type Request, type Response } from 'express';
import type { GmailProvider } from '../../integrations/gmailProvider.js';
import type { EmailProvider } from '../../integrations/emailProvider.js';
import { ForbiddenError } from '../../observability/errors.js';
import type { PortfolioStore } from '../../repositories/portfolioStore.js';

function sanitizeWebhookData(verifiedPayload: Record<string, unknown>): Record<string, unknown> {
  const data =
    verifiedPayload.data && typeof verifiedPayload.data === 'object'
      ? (verifiedPayload.data as Record<string, unknown>)
      : {};

  const rawAttachments = Array.isArray(data.attachments) ? data.attachments : [];
  const safeAttachments = rawAttachments
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((att) => ({
      id: typeof att.id === 'string' ? att.id : '',
      filename: typeof att.filename === 'string' ? att.filename.slice(0, 180) : 'attachment',
      contentType:
        typeof att.content_type === 'string'
          ? att.content_type
          : typeof att.mimeType === 'string'
            ? att.mimeType
            : 'application/octet-stream',
      size: typeof att.size === 'number' ? att.size : 0,
    }));

  return {
    emailId:
      typeof data.email_id === 'string'
        ? data.email_id
        : typeof data.id === 'string'
          ? data.id
          : null,
    messageId: typeof data.message_id === 'string' ? data.message_id : null,
    from: typeof data.from === 'string' ? data.from.slice(0, 200) : null,
    to: Array.isArray(data.to)
      ? data.to.filter((v): v is string => typeof v === 'string').slice(0, 20)
      : [],
    subject: typeof data.subject === 'string' ? data.subject.slice(0, 200) : null,
    createdAt: typeof data.created_at === 'string' ? data.created_at : null,
    attachments: safeAttachments,
  };
}

export function createWebhookRouter(deps: {
  store: PortfolioStore;
  emailProvider: EmailProvider;
  gmailProvider?: GmailProvider;
}) {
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
      const eventData = sanitizeWebhookData(verifiedPayload);

      const deduped = await deps.store.recordWebhookEventIfNew({
        provider: 'resend',
        providerEventId: eventId,
        eventType,
        summaryJson: {
          type: eventType,
          emailId: eventData.emailId,
          subject: eventData.subject,
          attachmentCount: Array.isArray(eventData.attachments) ? eventData.attachments.length : 0,
        },
      });

      if (deduped.inserted && deduped.id) {
        await deps.store.enqueueOutboxEvent({
          eventType: 'webhook.resend.process',
          aggregateType: 'webhook_events',
          aggregateId: deduped.id,
          idempotencyKey: `webhook:resend:${eventId}`,
          payload: {
            webhookEventId: deduped.id,
            eventType,
            eventData,
          },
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

  router.post('/gmail', express.json({ limit: '128kb' }), async (req: Request, res: Response) => {
    if (!deps.gmailProvider?.isPubSubConfigured()) {
      res.status(404).json({ data: { error: 'Gmail Pub/Sub disabled' } });
      return;
    }

    const authHeader = req.header('authorization') || '';
    if (!authHeader.startsWith('Bearer ') || authHeader.length < 20) {
      throw new ForbiddenError('GMAIL_WEBHOOK_UNAUTHORIZED', 'Missing Pub/Sub bearer token');
    }

    const body = (req.body ?? {}) as {
      message?: { messageId?: string; data?: string };
    };
    const messageId = String(body.message?.messageId || '');
    const rawData = body.message?.data
      ? Buffer.from(body.message.data, 'base64').toString('utf8')
      : '{}';

    let decoded: Record<string, unknown> = {};
    try {
      decoded = JSON.parse(rawData) as Record<string, unknown>;
    } catch {
      decoded = {};
    }

    const deduped = await deps.store.recordWebhookEventIfNew({
      provider: 'gmail',
      providerEventId: messageId || `gmail-push-${Date.now()}`,
      eventType: 'gmail.push',
      summaryJson: {
        historyId: decoded.historyId ? String(decoded.historyId) : null,
      },
    });

    if (deduped.inserted && deduped.id) {
      await deps.store.enqueueOutboxEvent({
        eventType: 'webhook.gmail.process',
        aggregateType: 'webhook_events',
        aggregateId: deduped.id,
        idempotencyKey: `webhook:gmail:${messageId || deduped.id}`,
        payload: {
          webhookEventId: deduped.id,
          historyId: decoded.historyId ? String(decoded.historyId) : null,
        },
      });
    }

    res.status(200).json({ data: { received: true, duplicate: !deduped.inserted } });
  });

  router.post('/gmail', express.json({ limit: '128kb' }), async (req: Request, res: Response) => {
    if (!deps.gmailProvider?.isPubSubConfigured()) {
      res.status(404).json({ data: { error: 'Gmail Pub/Sub disabled' } });
      return;
    }

    const authHeader = req.header('authorization') || '';
    if (!authHeader.startsWith('Bearer ') || authHeader.length < 20) {
      throw new ForbiddenError('GMAIL_WEBHOOK_UNAUTHORIZED', 'Missing Pub/Sub bearer token');
    }

    const body = (req.body ?? {}) as {
      message?: { messageId?: string; data?: string };
    };
    const messageId = String(body.message?.messageId || '');
    const rawData = body.message?.data
      ? Buffer.from(body.message.data, 'base64').toString('utf8')
      : '{}';

    let decoded: Record<string, unknown> = {};
    try {
      decoded = JSON.parse(rawData) as Record<string, unknown>;
    } catch {
      decoded = {};
    }

    const deduped = await deps.store.recordWebhookEventIfNew({
      provider: 'gmail',
      providerEventId: messageId || `gmail-push-${Date.now()}`,
      eventType: 'gmail.push',
      summaryJson: {
        historyId: decoded.historyId ? String(decoded.historyId) : null,
      },
    });

    if (deduped.inserted && deduped.id) {
      await deps.store.enqueueOutboxEvent({
        eventType: 'webhook.gmail.process',
        aggregateType: 'webhook_events',
        aggregateId: deduped.id,
        idempotencyKey: `webhook:gmail:${messageId || deduped.id}`,
        payload: {
          webhookEventId: deduped.id,
          historyId: decoded.historyId ? String(decoded.historyId) : null,
        },
      });
    }

    res.status(200).json({ data: { received: true, duplicate: !deduped.inserted } });
  });

  return router;
}
