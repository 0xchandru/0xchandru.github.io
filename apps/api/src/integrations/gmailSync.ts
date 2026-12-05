import type { ApiEnv } from '../config/env.js';
import type { PortfolioStore } from '../repositories/portfolioStore.js';
import { decryptSecretAesGcm } from '../security/crypto.js';
import type { GmailProvider } from './gmailProvider.js';

export async function getFreshGmailAccessToken(deps: {
  env: ApiEnv;
  store: PortfolioStore;
  gmailProvider: GmailProvider;
}): Promise<{
  accessToken: string;
  refreshToken: string;
  accountEmail: string;
  grantedScopes: string[];
}> {
  if (!deps.gmailProvider.isOAuthConfigured()) {
    throw new Error('GMAIL_NOT_CONFIGURED');
  }

  const [conn, encrypted] = await Promise.all([
    deps.store.getGmailConnectionState(),
    deps.store.getGmailEncryptedRefreshToken(),
  ]);

  if (conn.status !== 'connected' || !conn.accountEmail || !encrypted) {
    throw new Error('GMAIL_NOT_CONNECTED');
  }

  const refreshToken = decryptSecretAesGcm(deps.env.OAUTH_TOKEN_ENCRYPTION_KEY, encrypted);
  const refreshed = await deps.gmailProvider.refreshAccessToken(refreshToken);

  return {
    accessToken: refreshed.accessToken,
    refreshToken,
    accountEmail: conn.accountEmail,
    grantedScopes: conn.grantedScopes,
  };
}

export async function syncGmailMailbox(deps: {
  env: ApiEnv;
  store: PortfolioStore;
  gmailProvider: GmailProvider;
  maxMessages?: number;
}): Promise<{ syncedCount: number; historyId: string | null }> {
  const { accessToken, accountEmail } = await getFreshGmailAccessToken(deps);
  const conn = await deps.store.getGmailConnectionState();

  let ids: string[] = [];
  let nextHistoryId: string | null = conn.historyId;

  if (conn.historyId && conn.lastSyncedAt) {
    const historyRes = await deps.gmailProvider.listHistoryMessageIds(accessToken, conn.historyId);
    if (historyRes.historyId) {
      ids = historyRes.ids;
      nextHistoryId = historyRes.historyId;
    } else {
      // Fallback to recent list if historyId expired
      const listRes = await deps.gmailProvider.listMessageIds(accessToken, {
        maxResults: deps.maxMessages ?? 20,
      });
      ids = listRes.ids;
      const prof = await deps.gmailProvider.getProfile(accessToken);
      nextHistoryId = prof.historyId;
    }
  } else {
    const listRes = await deps.gmailProvider.listMessageIds(accessToken, {
      maxResults: deps.maxMessages ?? 20,
    });
    ids = listRes.ids;
    const prof = await deps.gmailProvider.getProfile(accessToken);
    nextHistoryId = prof.historyId;
  }

  const parsedMessages = [];
  for (const id of ids.slice(0, deps.maxMessages ?? 25)) {
    const msg = await deps.gmailProvider.getMessage(accessToken, id, accountEmail);
    parsedMessages.push(msg);
  }

  const inserted = await deps.store.upsertSyncedGmailMessages(parsedMessages, nextHistoryId);
  return { syncedCount: inserted, historyId: nextHistoryId };
}
