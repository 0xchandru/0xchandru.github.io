import crypto from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import {
  adminEnquiryListQuerySchema,
  adminEnquiryReplySchema,
  adminEnquiryUpdateSchema,
  adminMailListQuerySchema,
  adminMailReadUpdateSchema,
  adminMailSendSchema,
  uuidSchema,
  type AdminEnquiryListQuery,
  type AdminEnquiryReplyRequest,
  type AdminEnquiryUpdateRequest,
  type AdminMailListQuery,
  type AdminMailReadUpdateRequest,
  type AdminMailSendRequest,
} from '@portfolio/shared';
import { z } from 'zod';
import type { ApiEnv } from '../../config/env.js';
import type { RuntimeFlagController } from '../../config/runtimeFlags.js';
import { escapeHtml, type EmailProvider } from '../../integrations/emailProvider.js';
import type { StorageProvider } from '../../integrations/r2Storage.js';
import type { AuthenticatedAdminContext } from '../../middleware/auth.js';
import { validateBody, validateParams, validateQuery } from '../../middleware/validate.js';
import { AppError, NotFoundError } from '../../observability/errors.js';
import type { PortfolioStore } from '../../repositories/portfolioStore.js';

export function createMailAdminRoutes(deps: {
  env: ApiEnv;
  store: PortfolioStore;
  emailProvider: EmailProvider;
  storage: StorageProvider;
  runtimeFlags?: RuntimeFlagController | undefined;
}) {
  const router = Router();

  // Contact Enquiries Inbox
  router.get(
    '/enquiries',
    validateQuery(adminEnquiryListQuerySchema),
    async (_req: Request, res: Response) => {
      const query = res.locals.validatedQuery as AdminEnquiryListQuery;
      const items = await deps.store.listAdminEnquiries({
        status: query.status,
        ...(query.search ? { search: query.search } : {}),
        limit: query.limit,
      });
      res.status(200).json({ data: { items } });
    },
  );

  router.get(
    '/enquiries/:id',
    validateParams(z.object({ id: uuidSchema })),
    async (_req: Request, res: Response) => {
      const { id } = res.locals.validatedParams as { id: string };
      const enquiry = await deps.store.getAdminEnquiryDetail(id);
      if (!enquiry) {
        throw new NotFoundError('ENQUIRY_NOT_FOUND', 'Enquiry not found');
      }
      res.status(200).json({ data: { enquiry } });
    },
  );

  router.patch(
    '/enquiries/:id',
    validateParams(z.object({ id: uuidSchema })),
    validateBody(adminEnquiryUpdateSchema),
    async (_req: Request, res: Response) => {
      const ctx = res.locals.adminContext as AuthenticatedAdminContext;
      const { id } = res.locals.validatedParams as { id: string };
      const body = res.locals.validatedBody as AdminEnquiryUpdateRequest;

      const updated = await deps.store.updateAdminEnquiry(id, {
        ...(body.status !== undefined ? { status: body.status } : {}),
        ...(body.adminNotes !== undefined ? { adminNotes: body.adminNotes } : {}),
      });
      if (!updated) {
        throw new NotFoundError('ENQUIRY_NOT_FOUND', 'Enquiry not found');
      }

      await deps.store.appendAuditLog({
        actorAdminId: ctx.adminId,
        sessionId: ctx.sessionId,
        action: 'admin.enquiry.updated',
        targetType: 'contact_enquiries',
        targetId: id,
        result: 'success',
        requestId: (res.locals.requestId as string) ?? null,
        metadata: {
          statusChangedTo: body.status ?? null,
          notesUpdated: body.adminNotes !== undefined,
        },
      });

      res.status(200).json({ data: { enquiry: updated } });
    },
  );

  router.post(
    '/enquiries/:id/reply',
    validateParams(z.object({ id: uuidSchema })),
    validateBody(adminEnquiryReplySchema),
    async (_req: Request, res: Response) => {
      const ctx = res.locals.adminContext as AuthenticatedAdminContext;
      const { id } = res.locals.validatedParams as { id: string };
      const body = res.locals.validatedBody as AdminEnquiryReplyRequest;

      const enquiry = await deps.store.getAdminEnquiryDetail(id);
      if (!enquiry) {
        throw new NotFoundError('ENQUIRY_NOT_FOUND', 'Enquiry not found');
      }

      const recipient = String(enquiry.email ?? '');
      if (!recipient) {
        throw new AppError(
          400,
          'ENQUIRY_NO_EMAIL',
          'Enquiry does not have a valid recipient email',
        );
      }

      const safeHtml = `<div style="font-family:system-ui,-apple-system,sans-serif;line-height:1.6;white-space:pre-wrap;">${escapeHtml(body.message)}</div>`;
      const replyTo = body.replyTo ?? deps.env.RESEND_REPLY_TO;
      const sendRes = await deps.emailProvider.sendEmail({
        to: recipient,
        replyTo,
        subject: body.subject,
        text: body.message,
        html: safeHtml,
        idempotencyKey: `enquiry-reply:${id}:${crypto.randomUUID()}`,
      });

      const recorded = await deps.store.recordEmailMessage({
        provider: 'resend',
        providerMessageId: sendRes.providerMessageId,
        direction: 'outbound',
        fromEmail: deps.env.RESEND_FROM_EMAIL,
        toEmails: [recipient],
        replyTo,
        subject: body.subject,
        bodyText: body.message,
        sanitizedHtml: safeHtml,
        deliveryStatus: sendRes.status === 'sent' ? 'sent' : 'failed',
        isRead: true,
        enquiryId: id,
        sentAt: sendRes.status === 'sent' ? new Date() : null,
      });

      if (sendRes.status === 'sent') {
        await deps.store.updateAdminEnquiry(id, { status: 'replied' });
      }

      await deps.store.appendAuditLog({
        actorAdminId: ctx.adminId,
        sessionId: ctx.sessionId,
        action: 'admin.enquiry.replied',
        targetType: 'contact_enquiries',
        targetId: id,
        result: sendRes.status === 'sent' ? 'success' : 'failure',
        requestId: (res.locals.requestId as string) ?? null,
        metadata: {
          sendStatus: sendRes.status,
          emailMessageId: recorded.id,
        },
      });

      res.status(200).json({
        data: {
          emailMessage: recorded,
          sendStatus: sendRes.status,
          errorSummary: sendRes.errorSummary,
        },
      });
    },
  );

  router.post('/enquiries/export', async (_req: Request, res: Response) => {
    const ctx = res.locals.adminContext as AuthenticatedAdminContext;
    const items = await deps.store.exportAdminEnquiries({ includeSpam: false });

    await deps.store.appendAuditLog({
      actorAdminId: ctx.adminId,
      sessionId: ctx.sessionId,
      action: 'admin.enquiries.exported',
      targetType: 'contact_enquiries',
      result: 'success',
      requestId: (res.locals.requestId as string) ?? null,
      metadata: { count: items.length },
    });

    res.status(200).json({
      data: {
        exportedAt: new Date().toISOString(),
        count: items.length,
        items,
      },
    });
  });

  // Portfolio Mail (Resend) — strictly separate from Gmail OAuth connector
  router.get(
    '/mail/messages',
    validateQuery(adminMailListQuerySchema),
    async (_req: Request, res: Response) => {
      const query = res.locals.validatedQuery as AdminMailListQuery;
      const items = await deps.store.listPortfolioMailMessages({
        direction: query.direction,
        ...(query.search ? { search: query.search } : {}),
        limit: query.limit,
      });
      res.status(200).json({
        data: {
          items,
          config: {
            resendConfigured: deps.emailProvider.isConfigured(),
            inboundEnabled:
              deps.runtimeFlags?.get().resendInboundEnabled ??
              deps.env.RESEND_INBOUND_ENABLED === 'true',
            fromEmail: deps.env.RESEND_FROM_EMAIL,
            replyTo: deps.env.RESEND_REPLY_TO,
            webhookConfigured: Boolean(deps.env.RESEND_WEBHOOK_SECRET),
          },
        },
      });
    },
  );

  router.get(
    '/mail/messages/:id',
    validateParams(z.object({ id: uuidSchema })),
    async (_req: Request, res: Response) => {
      const { id } = res.locals.validatedParams as { id: string };
      const message = await deps.store.getPortfolioMailMessage(id);
      if (!message) {
        throw new NotFoundError('MAIL_MESSAGE_NOT_FOUND', 'Portfolio mail message not found');
      }
      res.status(200).json({ data: { message } });
    },
  );

  router.patch(
    '/mail/messages/:id',
    validateParams(z.object({ id: uuidSchema })),
    validateBody(adminMailReadUpdateSchema),
    async (_req: Request, res: Response) => {
      const ctx = res.locals.adminContext as AuthenticatedAdminContext;
      const { id } = res.locals.validatedParams as { id: string };
      const body = res.locals.validatedBody as AdminMailReadUpdateRequest;

      const updated = await deps.store.markPortfolioMailRead(id, body.isRead);
      if (!updated) {
        throw new NotFoundError('MAIL_MESSAGE_NOT_FOUND', 'Portfolio mail message not found');
      }

      await deps.store.appendAuditLog({
        actorAdminId: ctx.adminId,
        sessionId: ctx.sessionId,
        action: 'admin.mail.read_toggled',
        targetType: 'email_messages',
        targetId: id,
        result: 'success',
        requestId: (res.locals.requestId as string) ?? null,
        metadata: { isRead: body.isRead },
      });

      res.status(200).json({ data: { message: updated } });
    },
  );

  router.post(
    '/mail/send',
    validateBody(adminMailSendSchema),
    async (_req: Request, res: Response) => {
      const ctx = res.locals.adminContext as AuthenticatedAdminContext;
      const body = res.locals.validatedBody as AdminMailSendRequest;

      let replyHeaders: Record<string, string> | undefined;
      if (body.threadId) {
        const refMsgs = await deps.store.listPortfolioMailMessages({ direction: 'all', limit: 20 });
        const parent = refMsgs.find(
          (m) => m.threadId === body.threadId && typeof m.providerMessageId === 'string',
        );
        if (parent?.providerMessageId) {
          const mid = String(parent.providerMessageId);
          replyHeaders = { 'In-Reply-To': `<${mid}>`, References: `<${mid}>` };
        }
      }

      const safeHtml = `<div style="font-family:system-ui,-apple-system,sans-serif;line-height:1.6;white-space:pre-wrap;">${escapeHtml(body.message)}</div>`;
      const replyTo = body.replyTo ?? deps.env.RESEND_REPLY_TO;
      const sendRes = await deps.emailProvider.sendEmail({
        to: body.to,
        replyTo,
        subject: body.subject,
        text: body.message,
        html: safeHtml,
        idempotencyKey: `mail-compose:${crypto.randomUUID()}`,
        ...(replyHeaders ? { headers: replyHeaders } : {}),
      });

      const recorded = await deps.store.recordEmailMessage({
        threadId: body.threadId ?? null,
        provider: 'resend',
        providerMessageId: sendRes.providerMessageId,
        direction: 'outbound',
        fromEmail: deps.env.RESEND_FROM_EMAIL,
        toEmails: [body.to],
        replyTo,
        subject: body.subject,
        bodyText: body.message,
        sanitizedHtml: safeHtml,
        deliveryStatus: sendRes.status === 'sent' ? 'sent' : 'failed',
        isRead: true,
        enquiryId: body.enquiryId ?? null,
        sentAt: sendRes.status === 'sent' ? new Date() : null,
      });

      if (sendRes.status === 'sent' && body.enquiryId) {
        await deps.store.updateAdminEnquiry(body.enquiryId, { status: 'replied' });
      }

      await deps.store.appendAuditLog({
        actorAdminId: ctx.adminId,
        sessionId: ctx.sessionId,
        action: 'admin.mail.sent',
        targetType: 'email_messages',
        targetId: String(recorded.id),
        result: sendRes.status === 'sent' ? 'success' : 'failure',
        requestId: (res.locals.requestId as string) ?? null,
        metadata: { sendStatus: sendRes.status, threadId: body.threadId ?? null },
      });

      res.status(200).json({
        data: {
          emailMessage: recorded,
          sendStatus: sendRes.status,
          errorSummary: sendRes.errorSummary,
        },
      });
    },
  );

  router.get(
    '/mail/attachments/:attachmentId/download',
    validateParams(z.object({ attachmentId: uuidSchema })),
    async (_req: Request, res: Response) => {
      const ctx = res.locals.adminContext as AuthenticatedAdminContext;
      const { attachmentId } = res.locals.validatedParams as { attachmentId: string };

      const attachment = await deps.store.getPortfolioMailAttachmentById(attachmentId);
      if (!attachment) {
        throw new NotFoundError('ATTACHMENT_NOT_FOUND', 'Email attachment not found');
      }

      if (
        attachment.bucketScope === 'private' &&
        attachment.objectKey &&
        deps.storage.isConfigured()
      ) {
        const ttlSeconds = Math.min(deps.env.R2_PRESIGN_TTL_SECONDS, 120);
        const downloadUrl = await deps.storage.createSignedDownloadUrl({
          scope: 'private',
          objectKey: attachment.objectKey,
          ttlSeconds,
          downloadFilename: attachment.filename,
        });

        await deps.store.appendAuditLog({
          actorAdminId: ctx.adminId,
          sessionId: ctx.sessionId,
          action: 'admin.mail.attachment_accessed',
          targetType: 'email_attachments',
          targetId: attachmentId,
          result: 'success',
          requestId: (res.locals.requestId as string) ?? null,
          metadata: { source: 'r2', filename: attachment.filename },
        });

        res.status(200).json({
          data: {
            downloadUrl,
            expiresAt: new Date(Date.now() + ttlSeconds * 1000).toISOString(),
            source: 'r2',
          },
        });
        return;
      }

      if (
        attachment.providerMessageId &&
        attachment.providerAttachmentId &&
        deps.emailProvider.getReceivedAttachment
      ) {
        const providerAtt = await deps.emailProvider.getReceivedAttachment(
          attachment.providerMessageId,
          attachment.providerAttachmentId,
        );
        if (providerAtt?.downloadUrl) {
          await deps.store.appendAuditLog({
            actorAdminId: ctx.adminId,
            sessionId: ctx.sessionId,
            action: 'admin.mail.attachment_accessed',
            targetType: 'email_attachments',
            targetId: attachmentId,
            result: 'success',
            requestId: (res.locals.requestId as string) ?? null,
            metadata: { source: 'resend', filename: attachment.filename },
          });

          res.status(200).json({
            data: {
              downloadUrl: providerAtt.downloadUrl,
              expiresAt: null,
              source: 'resend',
            },
          });
          return;
        }
      }

      throw new AppError(
        409,
        'ATTACHMENT_UNAVAILABLE',
        'Attachment download URL is unavailable (no private R2 object or Resend receiving full-access download URL)',
      );
    },
  );

  router.get('/mail/webhooks', async (_req: Request, res: Response) => {
    const [webhooks, jobs] = await Promise.all([
      deps.store.listResendWebhookEvents(50),
      deps.store.listMailOutboxJobs(50),
    ]);
    res.status(200).json({
      data: {
        webhooks,
        jobs,
      },
    });
  });

  router.post(
    '/mail/outbox/:id/retry',
    validateParams(z.object({ id: uuidSchema })),
    async (_req: Request, res: Response) => {
      const ctx = res.locals.adminContext as AuthenticatedAdminContext;
      const { id } = res.locals.validatedParams as { id: string };
      const retried = await deps.store.retryOutboxEvent(id);
      if (!retried) {
        throw new NotFoundError('OUTBOX_JOB_NOT_FOUND', 'Retryable outbox job not found');
      }

      await deps.store.appendAuditLog({
        actorAdminId: ctx.adminId,
        sessionId: ctx.sessionId,
        action: 'admin.outbox.retried',
        targetType: 'outbox_events',
        targetId: id,
        result: 'success',
        requestId: (res.locals.requestId as string) ?? null,
      });

      res.status(200).json({ data: { retried: true } });
    },
  );

  return router;
}
