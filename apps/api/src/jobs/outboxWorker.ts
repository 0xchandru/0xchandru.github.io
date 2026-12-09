import crypto from 'node:crypto';
import type { Logger } from 'pino';
import type { ApiEnv } from '../config/env.js';
import {
  escapeHtml,
  sanitizeEmailHtml,
  type EmailProvider,
} from '../integrations/emailProvider.js';
import type { GmailProvider } from '../integrations/gmailProvider.js';
import { syncGmailMailbox } from '../integrations/gmailSync.js';
import { submitIndexNowUrls } from '../integrations/indexNow.js';
import type { StorageProvider } from '../integrations/r2Storage.js';
import type { OutboxEventRecord, PortfolioStore } from '../repositories/portfolioStore.js';
import { hmacSha256Hex } from '../security/crypto.js';

export function computeBackoffDelayMs(attemptCount: number): number {
  const baseMs = 1000 * Math.pow(2, Math.min(attemptCount, 8));
  const jitterMs = Math.floor(Math.random() * 500);
  return baseMs + jitterMs;
}

const DELIVERY_STATUS_MAP: Record<string, string> = {
  'email.sent': 'sent',
  'email.delivered': 'delivered',
  'email.delivery_delayed': 'delivery_delayed',
  'email.bounced': 'bounced',
  'email.complained': 'complained',
  'email.opened': 'opened',
  'email.clicked': 'clicked',
};

export class OutboxWorker {
  private readonly env: ApiEnv;
  private readonly store: PortfolioStore;
  private readonly emailProvider: EmailProvider;
  private readonly gmailProvider: GmailProvider | null;
  private readonly storage: StorageProvider | null;
  private readonly logger: Logger;
  private readonly workerId: string;

  constructor(deps: {
    env: ApiEnv;
    store: PortfolioStore;
    emailProvider: EmailProvider;
    gmailProvider?: GmailProvider;
    storage?: StorageProvider;
    logger: Logger;
    workerId?: string;
  }) {
    this.env = deps.env;
    this.store = deps.store;
    this.emailProvider = deps.emailProvider;
    this.gmailProvider = deps.gmailProvider ?? null;
    this.storage = deps.storage ?? null;
    this.logger = deps.logger;
    this.workerId = deps.workerId ?? `worker-${crypto.randomUUID().slice(0, 8)}`;
  }

  async cleanupExpiredMediaIntents(limit = 20): Promise<number> {
    const expired = await this.store.listExpiredMediaIntents(limit);
    for (const intent of expired) {
      if (intent.isMultipart && intent.r2UploadId && this.storage?.isConfigured()) {
        await this.storage
          .abortMultipartUpload({
            scope: intent.bucketScope as 'public' | 'private',
            objectKey: String(intent.objectKey),
            uploadId: String(intent.r2UploadId),
          })
          .catch(() => {});
      }
      await this.store.updateMediaUploadIntentStatus(String(intent.id), 'expired');
    }
    return expired.length;
  }

  async runBatch(limit = 10): Promise<number> {
    const events = await this.store.claimOutboxEvents(this.workerId, limit, 60);
    for (const event of events) {
      await this.processEvent(event);
    }
    return events.length;
  }

  private async processEvent(event: OutboxEventRecord): Promise<void> {
    try {
      await this.dispatch(event);
      await this.store.completeOutboxEvent(event.id);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unknown worker error';
      const isDead = event.attemptCount >= event.maxAttempts;
      const nextAt = isDead
        ? null
        : new Date(Date.now() + computeBackoffDelayMs(event.attemptCount));
      this.logger.warn(
        { outboxId: event.id, eventType: event.eventType, attempt: event.attemptCount, isDead },
        'Outbox job failed',
      );
      await this.store.failOutboxEvent(event.id, message, nextAt, isDead);
    }
  }

  private async dispatch(event: OutboxEventRecord): Promise<void> {
    switch (event.eventType) {
      case 'project.published':
      case 'site_settings.updated':
      case 'cms.revalidated': {
        await this.triggerWebRevalidation(event);
        return;
      }
      case 'contact.submitted': {
        await this.handleContactSubmitted(event);
        return;
      }
      case 'webhook.resend.process': {
        await this.handleResendWebhookProcess(event);
        return;
      }
      case 'webhook.gmail.process': {
        await this.handleGmailWebhookProcess(event);
        return;
      }
      case 'media.object.delete': {
        if (!this.storage?.isConfigured()) {
          this.logger.info(
            { outboxId: event.id },
            'Storage not configured; skipping R2 object delete',
          );
          return;
        }
        const scope = event.payload.bucketScope === 'private' ? 'private' : 'public';
        const objectKey = String(event.payload.objectKey || '');
        if (objectKey) {
          await this.storage.deleteObject({ scope, objectKey });
        }
        return;
      }
      default: {
        this.logger.info({ eventType: event.eventType }, 'No-op outbox event handler');
      }
    }
  }

  private async triggerWebRevalidation(event: OutboxEventRecord): Promise<void> {
    if (!this.env.REVALIDATE_HMAC_SECRET || !this.env.REVALIDATE_ENDPOINT) {
      this.logger.debug({ outboxId: event.id }, 'Revalidation secret/endpoint not configured');
      return;
    }

    const timestamp = Math.floor(Date.now() / 1000).toString();
    const body = JSON.stringify({
      eventId: event.id,
      eventType: event.eventType,
      payload: event.payload,
    });
    const signature = hmacSha256Hex(this.env.REVALIDATE_HMAC_SECRET, `${timestamp}.${body}`);

    const response = await fetch(this.env.REVALIDATE_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Revalidate-Timestamp': timestamp,
        'X-Revalidate-Signature': signature,
      },
      body,
    });

    if (!response.ok) {
      throw new Error(`Revalidation endpoint returned HTTP ${response.status}`);
    }

    const baseSiteUrl = this.env.PUBLIC_SITE_URL.replace(/\/+$/, '');
    const urls = [
      `${baseSiteUrl}/`,
      `${baseSiteUrl}/projects`,
      `${baseSiteUrl}/sitemap.xml`,
      `${baseSiteUrl}/feed.xml`,
    ];
    if (typeof event.payload.slug === 'string' && event.payload.slug) {
      urls.push(`${baseSiteUrl}/projects/${event.payload.slug}`);
    }
    await submitIndexNowUrls({
      env: this.env,
      urls,
      logger: this.logger,
    });
  }

  private async handleContactSubmitted(event: OutboxEventRecord): Promise<void> {
    const enquiryId = String(event.payload.enquiryId ?? event.aggregateId ?? '');
    if (!this.emailProvider.isConfigured()) {
      this.logger.info({ outboxId: event.id }, 'Resend not configured; contact persisted in DB');
      return;
    }

    const detail = enquiryId ? await this.store.getAdminEnquiryDetail(enquiryId) : null;
    const name = String(detail?.name ?? event.payload.name ?? 'Visitor');
    const email = String(detail?.email ?? event.payload.email ?? '');
    const purpose = String(detail?.purpose ?? event.payload.purpose ?? 'Portfolio Enquiry');
    const messageBody = String(detail?.message ?? '');

    const ownerSubject = `[Portfolio] New enquiry (${purpose})`;
    const ownerText = [
      `New contact enquiry from ${name} (${email})`,
      `Purpose: ${purpose}`,
      messageBody ? `\nMessage:\n${messageBody}` : '',
      '\nOpen Admin Console to inspect, add notes, and reply.',
    ]
      .filter(Boolean)
      .join('\n');
    const ownerHtml = [
      `<p>New contact enquiry from <strong>${escapeHtml(name)}</strong> (${escapeHtml(email)}).</p>`,
      `<p><strong>Purpose:</strong> ${escapeHtml(purpose)}</p>`,
      messageBody
        ? `<blockquote style="border-left:3px solid #6366f1;padding-left:12px;white-space:pre-wrap;">${escapeHtml(messageBody)}</blockquote>`
        : '',
      `<p>Review full details and reply inside the Admin Console.</p>`,
    ].join('');

    const notifyRes = await this.emailProvider.sendEmail({
      to: this.env.SUPABASE_AUTH_ADMIN_EMAIL,
      replyTo: email || this.env.RESEND_REPLY_TO,
      subject: ownerSubject,
      text: ownerText,
      html: ownerHtml,
      idempotencyKey: `${event.idempotencyKey}:owner`,
    });

    await this.store.recordEmailMessage({
      provider: 'resend',
      providerMessageId: notifyRes.providerMessageId,
      direction: 'outbound',
      fromEmail: this.env.RESEND_FROM_EMAIL,
      toEmails: [this.env.SUPABASE_AUTH_ADMIN_EMAIL],
      replyTo: email || this.env.RESEND_REPLY_TO,
      subject: ownerSubject,
      bodyText: ownerText,
      sanitizedHtml: ownerHtml,
      deliveryStatus: notifyRes.status === 'sent' ? 'sent' : 'failed',
      isRead: true,
      enquiryId: enquiryId || null,
      sentAt: notifyRes.status === 'sent' ? new Date() : null,
    });

    if (notifyRes.status === 'failed') {
      throw new Error(notifyRes.errorSummary ?? 'Owner notification failed');
    }

    // Check site settings for automatic visitor acknowledgement
    const settings = (await this.store.getAdminSiteSettings().catch(() => null)) as {
      emailAck?: { enabled?: boolean };
    } | null;
    const ackEnabled = settings?.emailAck?.enabled ?? true;

    if (ackEnabled && email) {
      const ackSubject = `Thanks for reaching out, ${name}`;
      const ackText = [
        `Hi ${name},`,
        '',
        `Thanks for contacting me regarding "${purpose}". I received your message and will review it soon.`,
        '',
        'Best regards,',
        'Chandraprakash C (0xchandru)',
      ].join('\n');
      const ackHtml = [
        `<p>Hi ${escapeHtml(name)},</p>`,
        `<p>Thanks for contacting me regarding <strong>${escapeHtml(purpose)}</strong>. I received your message and will get back to you soon.</p>`,
        `<p>Best regards,<br/>Chandraprakash C (0xchandru)</p>`,
      ].join('');

      const ackRes = await this.emailProvider.sendEmail({
        to: email,
        replyTo: this.env.RESEND_REPLY_TO,
        subject: ackSubject,
        text: ackText,
        html: ackHtml,
        idempotencyKey: `${event.idempotencyKey}:ack`,
      });

      await this.store.recordEmailMessage({
        provider: 'resend',
        providerMessageId: ackRes.providerMessageId,
        direction: 'outbound',
        fromEmail: this.env.RESEND_FROM_EMAIL,
        toEmails: [email],
        replyTo: this.env.RESEND_REPLY_TO,
        subject: ackSubject,
        bodyText: ackText,
        sanitizedHtml: ackHtml,
        deliveryStatus: ackRes.status === 'sent' ? 'sent' : 'failed',
        isRead: true,
        enquiryId: enquiryId || null,
        sentAt: ackRes.status === 'sent' ? new Date() : null,
      });
    }
  }

  private async handleResendWebhookProcess(event: OutboxEventRecord): Promise<void> {
    const webhookEventId = String(event.payload.webhookEventId ?? event.aggregateId ?? '');
    const eventType = String(event.payload.eventType ?? '');
    const eventData =
      event.payload.eventData && typeof event.payload.eventData === 'object'
        ? (event.payload.eventData as Record<string, unknown>)
        : {};

    try {
      const mappedStatus = DELIVERY_STATUS_MAP[eventType];
      if (mappedStatus) {
        const providerMessageId = typeof eventData.emailId === 'string' ? eventData.emailId : '';
        if (providerMessageId) {
          await this.store.updateEmailDeliveryStatusByProviderId(
            'resend',
            providerMessageId,
            mappedStatus,
          );
        }
        if (webhookEventId) {
          await this.store.updateWebhookEventStatus(webhookEventId, 'processed');
        }
        return;
      }

      if (eventType === 'email.received') {
        const emailId = typeof eventData.emailId === 'string' ? eventData.emailId : '';
        const fetched = emailId
          ? await this.emailProvider.getReceivedEmail?.(emailId).catch(() => null)
          : null;

        const providerMessageId =
          fetched?.id ||
          emailId ||
          null ||
          fetched?.messageId ||
          (typeof eventData.messageId === 'string' ? eventData.messageId : null) ||
          `resend-in-${webhookEventId}`;

        const rawAttachments = fetched?.attachments
          ? fetched.attachments
          : Array.isArray(eventData.attachments)
            ? (eventData.attachments as Array<Record<string, unknown>>).map((a) => ({
                id: typeof a.id === 'string' ? a.id : '',
                filename: typeof a.filename === 'string' ? a.filename : 'attachment',
                mimeType:
                  typeof a.contentType === 'string' ? a.contentType : 'application/octet-stream',
                sizeBytes: typeof a.size === 'number' ? a.size : 0,
              }))
            : [];

        const rawInReplyTo =
          fetched?.headers?.['in-reply-to'] ||
          fetched?.headers?.['In-Reply-To'] ||
          fetched?.headers?.references ||
          fetched?.headers?.References ||
          null;

        const fromEmail =
          fetched?.from ||
          (typeof eventData.from === 'string' ? eventData.from : 'unknown@sender.invalid');
        const toEmails =
          fetched?.to && fetched.to.length > 0
            ? fetched.to
            : Array.isArray(eventData.to)
              ? eventData.to.filter((v): v is string => typeof v === 'string')
              : [];
        const subject =
          fetched?.subject ??
          (typeof eventData.subject === 'string' ? eventData.subject : '(No subject)');
        const bodyText =
          fetched?.text ||
          (fetched?.html ? fetched.html.replace(/<[^>]+>/g, ' ').trim() : '') ||
          'Inbound email metadata received via Resend webhook.';
        const sanitizedHtml = sanitizeEmailHtml(fetched?.html || '');
        const receivedAtRaw =
          fetched?.receivedAt ??
          (typeof eventData.createdAt === 'string' ? eventData.createdAt : null);
        const receivedAt = receivedAtRaw ? new Date(receivedAtRaw) : new Date();

        await this.store.recordInboundResendEmail({
          providerMessageId,
          inReplyToHeader: rawInReplyTo,
          fromEmail,
          toEmails,
          replyTo: fetched?.replyTo?.[0] ?? null,
          subject,
          bodyText,
          sanitizedHtml,
          receivedAt: Number.isNaN(receivedAt.getTime()) ? new Date() : receivedAt,
          attachments: rawAttachments.map((att) => ({
            providerAttachmentId: att.id,
            filename: att.filename,
            mimeType: att.mimeType,
            sizeBytes: att.sizeBytes,
          })),
        });

        if (webhookEventId) {
          await this.store.updateWebhookEventStatus(webhookEventId, 'processed');
        }
        return;
      }

      if (webhookEventId) {
        await this.store.updateWebhookEventStatus(webhookEventId, 'ignored');
      }
      this.logger.info({ webhookEventId, eventType }, 'Ignored unhandled Resend webhook type');
    } catch (err) {
      if (webhookEventId) {
        const message = err instanceof Error ? err.message : 'Webhook processing failed';
        await this.store.updateWebhookEventStatus(webhookEventId, 'failed', message);
      }
      throw err;
    }
  }

  private async handleGmailWebhookProcess(event: OutboxEventRecord): Promise<void> {
    const webhookEventId = String(event.payload.webhookEventId ?? event.aggregateId ?? '');
    if (!this.gmailProvider?.isOAuthConfigured()) {
      if (webhookEventId) {
        await this.store.updateWebhookEventStatus(webhookEventId, 'ignored');
      }
      return;
    }
    try {
      await syncGmailMailbox({
        env: this.env,
        store: this.store,
        gmailProvider: this.gmailProvider,
        maxMessages: 25,
      });
      if (webhookEventId) {
        await this.store.updateWebhookEventStatus(webhookEventId, 'processed');
      }
    } catch (err) {
      if (webhookEventId) {
        const message = err instanceof Error ? err.message : 'Gmail sync webhook failed';
        await this.store.updateWebhookEventStatus(webhookEventId, 'failed', message);
      }
      throw err;
    }
  }
}
