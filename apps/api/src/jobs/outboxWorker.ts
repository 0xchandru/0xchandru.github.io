import crypto from 'node:crypto';
import type { Logger } from 'pino';
import type { ApiEnv } from '../config/env.js';
import type { EmailProvider } from '../integrations/emailProvider.js';
import type { StorageProvider } from '../integrations/r2Storage.js';
import type { OutboxEventRecord, PortfolioStore } from '../repositories/portfolioStore.js';
import { hmacSha256Hex } from '../security/crypto.js';

export function computeBackoffDelayMs(attemptCount: number): number {
  const baseMs = 1000 * Math.pow(2, Math.min(attemptCount, 8));
  const jitterMs = Math.floor(Math.random() * 500);
  return baseMs + jitterMs;
}

export class OutboxWorker {
  private readonly env: ApiEnv;
  private readonly store: PortfolioStore;
  private readonly emailProvider: EmailProvider;
  private readonly storage: StorageProvider | null;
  private readonly logger: Logger;
  private readonly workerId: string;

  constructor(deps: {
    env: ApiEnv;
    store: PortfolioStore;
    emailProvider: EmailProvider;
    storage?: StorageProvider;
    logger: Logger;
    workerId?: string;
  }) {
    this.env = deps.env;
    this.store = deps.store;
    this.emailProvider = deps.emailProvider;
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
        this.logger.info({ aggregateId: event.aggregateId }, 'Processed Resend webhook event');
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
  }

  private async handleContactSubmitted(event: OutboxEventRecord): Promise<void> {
    if (!this.emailProvider.isConfigured()) {
      this.logger.info({ outboxId: event.id }, 'Resend not configured; contact persisted in DB');
      return;
    }

    const name = String(event.payload.name ?? 'Visitor');
    const email = String(event.payload.email ?? '');
    const purpose = String(event.payload.purpose ?? 'Portfolio Enquiry');

    const notifyRes = await this.emailProvider.sendEmail({
      to: this.env.SUPABASE_AUTH_ADMIN_EMAIL,
      replyTo: email || this.env.RESEND_REPLY_TO,
      subject: `[Portfolio] New enquiry (${purpose})`,
      text: `New contact enquiry from ${name} (${email}). Open Admin Console to inspect and reply.`,
      html: `<p>New contact enquiry from <strong>${escapeBasicHtml(name)}</strong>.</p><p>Review full details inside the Admin Console.</p>`,
      idempotencyKey: `${event.idempotencyKey}:owner`,
    });

    if (notifyRes.status === 'failed') {
      throw new Error(notifyRes.errorSummary ?? 'Owner notification failed');
    }
  }
}

function escapeBasicHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
