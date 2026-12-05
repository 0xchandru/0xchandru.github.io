import { Resend } from 'resend';
import { Webhook } from 'svix';
import type { ApiEnv } from '../config/env.js';

export interface SendEmailInput {
  to: string;
  subject: string;
  text: string;
  html: string;
  replyTo?: string;
  idempotencyKey?: string;
}

export interface SendEmailResult {
  status: 'sent' | 'disabled' | 'failed';
  providerMessageId: string | null;
  errorSummary: string | null;
}

export interface EmailProvider {
  isConfigured(): boolean;
  sendEmail(input: SendEmailInput): Promise<SendEmailResult>;
  verifyWebhookSignature(rawBody: Buffer, headers: Record<string, string>): Record<string, unknown>;
}

export class ResendEmailProvider implements EmailProvider {
  private readonly env: ApiEnv;
  private readonly client: Resend | null;

  constructor(env: ApiEnv) {
    this.env = env;
    this.client = env.RESEND_API_KEY ? new Resend(env.RESEND_API_KEY) : null;
  }

  isConfigured(): boolean {
    return this.client !== null;
  }

  async sendEmail(input: SendEmailInput): Promise<SendEmailResult> {
    if (!this.client) {
      return {
        status: 'disabled',
        providerMessageId: null,
        errorSummary: 'RESEND_API_KEY is not configured',
      };
    }

    const { data, error } = await this.client.emails.send(
      {
        from: this.env.RESEND_FROM_EMAIL,
        to: input.to,
        subject: input.subject,
        text: input.text,
        html: input.html,
        replyTo: input.replyTo ?? this.env.RESEND_REPLY_TO,
      },
      input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : undefined,
    );

    if (error) {
      return {
        status: 'failed',
        providerMessageId: null,
        errorSummary: error.message || 'Resend send failed',
      };
    }

    return {
      status: 'sent',
      providerMessageId: data?.id ?? null,
      errorSummary: null,
    };
  }

  verifyWebhookSignature(
    rawBody: Buffer,
    headers: Record<string, string>,
  ): Record<string, unknown> {
    if (!this.env.RESEND_WEBHOOK_SECRET) {
      throw new Error('RESEND_WEBHOOK_SECRET is not configured');
    }

    const svixId = headers['svix-id'];
    const svixTimestamp = headers['svix-timestamp'];
    const svixSignature = headers['svix-signature'];
    if (!svixId || !svixTimestamp || !svixSignature) {
      throw new Error('Missing webhook signature headers');
    }

    const rawString = rawBody.toString('utf8');
    const webhook = new Webhook(this.env.RESEND_WEBHOOK_SECRET);
    webhook.verify(rawString, {
      'svix-id': svixId,
      'svix-timestamp': svixTimestamp,
      'svix-signature': svixSignature,
    });

    try {
      const parsed = JSON.parse(rawString) as unknown;
      return typeof parsed === 'object' && parsed !== null
        ? (parsed as Record<string, unknown>)
        : {};
    } catch {
      return {};
    }
  }
}
