import { Router, type Request, type Response } from 'express';
import {
  gmailConnectRequestSchema,
  gmailDisconnectRequestSchema,
  gmailListQuerySchema,
  gmailModifyReadSchema,
  gmailSendRequestSchema,
  uuidSchema,
  type GmailConnectRequest,
  type GmailDisconnectRequest,
  type GmailListQuery,
  type GmailModifyReadRequest,
  type GmailSendRequest,
} from '@portfolio/shared';
import { z } from 'zod';
import type { ApiEnv } from '../../config/env.js';
import { GMAIL_SCOPES, type GmailProvider } from '../../integrations/gmailProvider.js';
import { getFreshGmailAccessToken, syncGmailMailbox } from '../../integrations/gmailSync.js';
import type { AuthenticatedAdminContext } from '../../middleware/auth.js';
import { validateBody, validateParams, validateQuery } from '../../middleware/validate.js';
import { AppError, ForbiddenError, NotFoundError } from '../../observability/errors.js';
import type { PortfolioStore } from '../../repositories/portfolioStore.js';
import {
  decryptSecretAesGcm,
  derivePkceChallengeS256,
  generateOpaqueToken,
  generatePkceVerifier,
  hmacSha256Hex,
} from '../../security/crypto.js';

function getCapabilities(scopes: string[]) {
  const hasModify = scopes.includes(GMAIL_SCOPES.MODIFY);
  const hasRead = hasModify || scopes.includes(GMAIL_SCOPES.READONLY);
  const hasSend = hasModify || scopes.includes(GMAIL_SCOPES.SEND);
  return {
    canRead: hasRead,
    canSend: hasSend,
    canModify: hasModify,
  };
}

function getRequestOrigin(req: Request): string {
  const proto = req.header('x-forwarded-proto') || req.protocol || 'http';
  const host = req.header('x-forwarded-host') || req.header('host') || 'localhost:4000';
  return `${proto}://${host}`;
}

export function createGmailAdminRoutes(deps: {
  env: ApiEnv;
  store: PortfolioStore;
  gmailProvider: GmailProvider;
}) {
  const router = Router();

  const requireOAuthConfigured = () => {
    if (!deps.gmailProvider.isOAuthConfigured()) {
      throw new AppError(
        409,
        'GMAIL_NOT_CONFIGURED',
        'Gmail OAuth integration is disabled or missing Google client credentials.',
      );
    }
  };

  router.get('/gmail/status', async (req: Request, res: Response) => {
    const oauthConfigured = deps.gmailProvider.isOAuthConfigured();
    const pubsubConfigured = deps.gmailProvider.isPubSubConfigured();
    const redirectUri = deps.gmailProvider.getRedirectUri
      ? deps.gmailProvider.getRedirectUri(getRequestOrigin(req))
      : deps.env.GOOGLE_REDIRECT_URI;

    if (!oauthConfigured) {
      res.status(200).json({
        data: {
          oauthConfigured: false,
          pubsubConfigured: false,
          connected: false,
          accountEmail: null,
          redirectUri,
          grantedScopes: [],
          capabilities: { canRead: false, canSend: false, canModify: false },
          syncState: {
            historyId: null,
            lastSyncedAt: null,
            watchExpiration: null,
            lastErrorSummary: null,
          },
        },
      });
      return;
    }

    const conn = await deps.store.getGmailConnectionState();
    const connected = conn.status === 'connected' && conn.hasEncryptedToken;
    const capabilities = connected
      ? getCapabilities(conn.grantedScopes)
      : { canRead: false, canSend: false, canModify: false };

    res.status(200).json({
      data: {
        oauthConfigured,
        pubsubConfigured,
        connected,
        accountEmail: connected ? conn.accountEmail : null,
        redirectUri,
        grantedScopes: connected ? conn.grantedScopes : [],
        capabilities,
        syncState: {
          historyId: conn.historyId,
          lastSyncedAt: conn.lastSyncedAt,
          watchExpiration: conn.watchExpiration,
          lastErrorSummary: conn.lastErrorSummary,
        },
      },
    });
  });

  router.post(
    '/gmail/connect',
    validateBody(gmailConnectRequestSchema),
    async (req: Request, res: Response) => {
      requireOAuthConfigured();
      const ctx = res.locals.adminContext as AuthenticatedAdminContext;
      const body = res.locals.validatedBody as GmailConnectRequest;
      const redirectUri = deps.gmailProvider.getRedirectUri
        ? deps.gmailProvider.getRedirectUri(getRequestOrigin(req))
        : deps.env.GOOGLE_REDIRECT_URI;

      const scopes: string[] = [
        GMAIL_SCOPES.EMAIL,
        body.includeModify ? GMAIL_SCOPES.MODIFY : GMAIL_SCOPES.READONLY,
      ];
      if (body.includeSend && !body.includeModify) {
        scopes.push(GMAIL_SCOPES.SEND);
      }

      const rawState = generateOpaqueToken();
      const stateHmac = hmacSha256Hex(deps.env.APP_SESSION_HMAC_KEY, `gmail-oauth:${rawState}`);
      const codeVerifier = generatePkceVerifier();
      const codeChallenge = derivePkceChallengeS256(codeVerifier);
      const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

      await deps.store.createGmailOauthPendingState({
        stateHmac,
        adminId: ctx.adminId,
        codeVerifier,
        requestedScopes: scopes,
        expiresAt,
      });

      const authorizeUrl = deps.gmailProvider.buildAuthorizationUrl({
        state: rawState,
        codeChallenge,
        scopes,
        redirectUri,
      });

      await deps.store.appendAuditLog({
        actorAdminId: ctx.adminId,
        sessionId: ctx.sessionId,
        action: 'admin.gmail.connect_initiated',
        targetType: 'integration_connections',
        targetId: 'gmail',
        result: 'success',
        requestId: (res.locals.requestId as string) ?? null,
        metadata: { requestedScopes: scopes },
      });

      res.status(200).json({
        data: {
          authorizeUrl,
          requestedScopes: scopes,
          expiresAt: expiresAt.toISOString(),
        },
      });
    },
  );

  router.post('/gmail/sync', async (_req: Request, res: Response) => {
    requireOAuthConfigured();
    const ctx = res.locals.adminContext as AuthenticatedAdminContext;

    const result = await syncGmailMailbox({
      env: deps.env,
      store: deps.store,
      gmailProvider: deps.gmailProvider,
      maxMessages: 25,
    });

    await deps.store.appendAuditLog({
      actorAdminId: ctx.adminId,
      sessionId: ctx.sessionId,
      action: 'admin.gmail.synced',
      targetType: 'email_messages',
      targetId: 'gmail',
      result: 'success',
      requestId: (res.locals.requestId as string) ?? null,
      metadata: result,
    });

    res.status(200).json({ data: result });
  });

  router.get(
    '/gmail/messages',
    validateQuery(gmailListQuerySchema),
    async (_req: Request, res: Response) => {
      requireOAuthConfigured();
      const q = res.locals.validatedQuery as GmailListQuery;
      const items = await deps.store.listGmailMessages({
        direction: q.direction,
        ...(q.search ? { search: q.search } : {}),
        limit: q.limit,
      });
      res.status(200).json({ data: { items } });
    },
  );

  router.get(
    '/gmail/messages/:id',
    validateParams(z.object({ id: uuidSchema })),
    async (_req: Request, res: Response) => {
      requireOAuthConfigured();
      const { id } = res.locals.validatedParams as { id: string };
      const message = await deps.store.getGmailMessageDetail(id);
      if (!message) {
        throw new NotFoundError('GMAIL_MESSAGE_NOT_FOUND', 'Synced Gmail message not found');
      }
      res.status(200).json({ data: { message } });
    },
  );

  router.post(
    '/gmail/send',
    validateBody(gmailSendRequestSchema),
    async (_req: Request, res: Response) => {
      requireOAuthConfigured();
      const ctx = res.locals.adminContext as AuthenticatedAdminContext;
      const body = res.locals.validatedBody as GmailSendRequest;

      const { accessToken, accountEmail, grantedScopes } = await getFreshGmailAccessToken({
        env: deps.env,
        store: deps.store,
        gmailProvider: deps.gmailProvider,
      });
      const caps = getCapabilities(grantedScopes);
      if (!caps.canSend) {
        throw new ForbiddenError(
          'GMAIL_SCOPE_INSUFFICIENT',
          'Granted Gmail OAuth scopes do not permit sending mail.',
        );
      }

      const sent = await deps.gmailProvider.sendMessage(accessToken, {
        fromEmail: accountEmail,
        to: body.to,
        subject: body.subject,
        text: body.message,
        threadId: body.threadId ?? null,
        inReplyToHeader: body.inReplyToHeader ?? null,
      });

      const parsed = await deps.gmailProvider.getMessage(accessToken, sent.id, accountEmail);
      await deps.store.upsertSyncedGmailMessages([parsed], null);

      await deps.store.appendAuditLog({
        actorAdminId: ctx.adminId,
        sessionId: ctx.sessionId,
        action: 'admin.gmail.sent',
        targetType: 'email_messages',
        targetId: sent.id,
        result: 'success',
        requestId: (res.locals.requestId as string) ?? null,
        metadata: { threadId: sent.threadId },
      });

      res.status(200).json({ data: { sent } });
    },
  );

  router.patch(
    '/gmail/messages/:id/read',
    validateParams(z.object({ id: uuidSchema })),
    validateBody(gmailModifyReadSchema),
    async (_req: Request, res: Response) => {
      requireOAuthConfigured();
      const ctx = res.locals.adminContext as AuthenticatedAdminContext;
      const { id } = res.locals.validatedParams as { id: string };
      const body = res.locals.validatedBody as GmailModifyReadRequest;

      const detail = await deps.store.getGmailMessageDetail(id);
      if (!detail || !detail.providerMessageId) {
        throw new NotFoundError('GMAIL_MESSAGE_NOT_FOUND', 'Synced Gmail message not found');
      }

      const { accessToken, grantedScopes } = await getFreshGmailAccessToken({
        env: deps.env,
        store: deps.store,
        gmailProvider: deps.gmailProvider,
      });
      const caps = getCapabilities(grantedScopes);
      if (!caps.canModify) {
        throw new ForbiddenError(
          'GMAIL_SCOPE_INSUFFICIENT',
          'Modifying read/label state requires gmail.modify scope.',
        );
      }

      await deps.gmailProvider.modifyReadState(
        accessToken,
        String(detail.providerMessageId),
        body.isRead,
      );
      const updated = await deps.store.updateGmailMessageReadLocal(id, body.isRead);

      await deps.store.appendAuditLog({
        actorAdminId: ctx.adminId,
        sessionId: ctx.sessionId,
        action: 'admin.gmail.modified',
        targetType: 'email_messages',
        targetId: id,
        result: 'success',
        requestId: (res.locals.requestId as string) ?? null,
        metadata: { isRead: body.isRead },
      });

      res.status(200).json({ data: { message: updated } });
    },
  );

  router.get(
    '/gmail/attachments/:attachmentId/download',
    validateParams(z.object({ attachmentId: uuidSchema })),
    async (_req: Request, res: Response) => {
      requireOAuthConfigured();
      const ctx = res.locals.adminContext as AuthenticatedAdminContext;
      const { attachmentId } = res.locals.validatedParams as { attachmentId: string };

      const att = await deps.store.getGmailAttachmentById(attachmentId);
      if (!att) {
        throw new NotFoundError('GMAIL_ATTACHMENT_NOT_FOUND', 'Gmail attachment not found');
      }

      const { accessToken } = await getFreshGmailAccessToken({
        env: deps.env,
        store: deps.store,
        gmailProvider: deps.gmailProvider,
      });

      const bytes = await deps.gmailProvider.getAttachmentBytes(
        accessToken,
        att.providerMessageId,
        att.providerAttachmentId,
      );

      await deps.store.appendAuditLog({
        actorAdminId: ctx.adminId,
        sessionId: ctx.sessionId,
        action: 'admin.gmail.attachment_accessed',
        targetType: 'email_attachments',
        targetId: attachmentId,
        result: 'success',
        requestId: (res.locals.requestId as string) ?? null,
        metadata: { filename: att.filename },
      });

      const safeFilename = att.filename.replace(/["\r\n]/g, '_');
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Content-Type', att.mimeType || 'application/octet-stream');
      res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}"`);
      res.status(200).send(bytes);
    },
  );

  router.post(
    '/gmail/disconnect',
    validateBody(gmailDisconnectRequestSchema),
    async (_req: Request, res: Response) => {
      const ctx = res.locals.adminContext as AuthenticatedAdminContext;
      const body = res.locals.validatedBody as GmailDisconnectRequest;

      const encrypted = await deps.store.getGmailEncryptedRefreshToken();
      if (encrypted) {
        try {
          const refreshToken = decryptSecretAesGcm(deps.env.OAUTH_TOKEN_ENCRYPTION_KEY, encrypted);
          await deps.gmailProvider.revokeToken(refreshToken);
        } catch {
          // Proceed with local token deletion even if upstream revoke fails
        }
      }

      const wipeRes = await deps.store.disconnectAndWipeGmail(body.purgeSyncedData);

      await deps.store.appendAuditLog({
        actorAdminId: ctx.adminId,
        sessionId: ctx.sessionId,
        action: 'admin.gmail.disconnected',
        targetType: 'integration_connections',
        targetId: 'gmail',
        result: 'success',
        requestId: (res.locals.requestId as string) ?? null,
        metadata: {
          purgeSyncedData: body.purgeSyncedData,
          deletedMessages: wipeRes.deletedMessages,
        },
      });

      res.status(200).json({
        data: {
          disconnected: true,
          purged: body.purgeSyncedData,
          deletedMessages: wipeRes.deletedMessages,
        },
      });
    },
  );

  return router;
}
