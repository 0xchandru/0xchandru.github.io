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
  headers?: Record<string, string>;
}

export interface SendEmailResult {
  status: 'sent' | 'disabled' | 'failed';
  providerMessageId: string | null;
  errorSummary: string | null;
}

export interface ReceivedAttachmentSummary {
  id: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  downloadUrl?: string | null;
}

export interface ReceivedEmailDetails {
  id: string;
  messageId: string | null;
  from: string;
  to: string[];
  replyTo: string[];
  subject: string;
  text: string;
  html: string;
  headers: Record<string, string>;
  receivedAt: string;
  attachments: ReceivedAttachmentSummary[];
}

export interface EmailProvider {
  isConfigured(): boolean;
  sendEmail(input: SendEmailInput): Promise<SendEmailResult>;
  verifyWebhookSignature(rawBody: Buffer, headers: Record<string, string>): Record<string, unknown>;
  getReceivedEmail?(emailId: string): Promise<ReceivedEmailDetails | null>;
  getReceivedAttachment?(
    emailId: string,
    attachmentId: string,
  ): Promise<{ downloadUrl: string; filename: string; mimeType: string; sizeBytes: number } | null>;
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function sanitizeEmailHtml(rawHtml: string): string {
  if (!rawHtml) return '';
  return rawHtml
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?>[\s\S]*?<\/style>/gi, '')
    .replace(/<(iframe|object|embed|form|input|button|meta|link)[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<(iframe|object|embed|input|meta|link)[^>]*\/?>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(
      /(href|src)\s*=\s*(?:"\s*(?:javascript|vbscript|data):[^"]*"|'\s*(?:javascript|vbscript|data):[^']*')/gi,
      '$1="#"',
    );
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
        ...(input.headers ? { headers: input.headers } : {}),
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

  async getReceivedEmail(emailId: string): Promise<ReceivedEmailDetails | null> {
    if (!this.client || !emailId) return null;
    try {
      const { data, error } = await this.client.emails.receiving.get(emailId);
      if (error || !data) return null;
      return {
        id: data.id,
        messageId: data.message_id ?? null,
        from: data.from,
        to: Array.isArray(data.to) ? data.to : [],
        replyTo: Array.isArray(data.reply_to) ? data.reply_to : [],
        subject: data.subject ?? '',
        text: data.text ?? '',
        html: sanitizeEmailHtml(data.html ?? ''),
        headers: data.headers ?? {},
        receivedAt: data.created_at,
        attachments: Array.isArray(data.attachments)
          ? data.attachments.map((att) => ({
              id: att.id,
              filename: att.filename || 'attachment',
              mimeType: att.content_type || 'application/octet-stream',
              sizeBytes: Number(att.size ?? 0),
            }))
          : [],
      };
    } catch {
      return null;
    }
  }

  async getReceivedAttachment(
    emailId: string,
    attachmentId: string,
  ): Promise<{
    downloadUrl: string;
    filename: string;
    mimeType: string;
    sizeBytes: number;
  } | null> {
    if (!this.client || !emailId || !attachmentId) return null;
    try {
      const { data, error } = await this.client.emails.receiving.attachments.get({
        emailId,
        id: attachmentId,
      });
      if (error || !data || !data.download_url) return null;
      return {
        downloadUrl: data.download_url,
        filename: data.filename || 'attachment',
        mimeType: data.content_type || 'application/octet-stream',
        sizeBytes: Number(data.size ?? 0),
      };
    } catch {
      return null;
    }
  }
}
