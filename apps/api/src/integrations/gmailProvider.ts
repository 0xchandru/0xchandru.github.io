import type { ApiEnv } from '../config/env.js';
import type { RuntimeFlagController } from '../config/runtimeFlags.js';
import { sanitizeEmailHtml } from './emailProvider.js';

export const GMAIL_SCOPES = {
  EMAIL: 'https://www.googleapis.com/auth/userinfo.email',
  READONLY: 'https://www.googleapis.com/auth/gmail.readonly',
  SEND: 'https://www.googleapis.com/auth/gmail.send',
  MODIFY: 'https://www.googleapis.com/auth/gmail.modify',
} as const;

export interface GmailTokenResponse {
  accessToken: string;
  refreshToken: string | null;
  expiresIn: number;
  scope: string;
}

export interface GmailProfileInfo {
  emailAddress: string;
  historyId: string;
  messagesTotal: number;
}

export interface GmailAttachmentMeta {
  attachmentId: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
}

export interface GmailParsedMessage {
  id: string;
  threadId: string;
  labelIds: string[];
  direction: 'inbound' | 'outbound';
  isRead: boolean;
  fromEmail: string;
  toEmails: string[];
  subject: string;
  bodyText: string;
  sanitizedHtml: string;
  receivedAt: Date;
  attachments: GmailAttachmentMeta[];
}

export interface GmailProvider {
  isOAuthConfigured(): boolean;
  isPubSubConfigured(): boolean;
  getRedirectUri?(requestOrigin?: string): string;
  buildAuthorizationUrl(input: {
    state: string;
    codeChallenge: string;
    scopes: string[];
    redirectUri?: string;
  }): string;
  exchangeCode(input: {
    code: string;
    codeVerifier: string;
    redirectUri?: string;
  }): Promise<GmailTokenResponse>;
  refreshAccessToken(refreshToken: string): Promise<{ accessToken: string; expiresIn: number }>;
  revokeToken(token: string): Promise<void>;
  getProfile(accessToken: string): Promise<GmailProfileInfo>;
  listMessageIds(
    accessToken: string,
    options?: { maxResults?: number; pageToken?: string },
  ): Promise<{ ids: string[]; nextPageToken: string | null }>;
  listHistoryMessageIds(
    accessToken: string,
    startHistoryId: string,
  ): Promise<{ ids: string[]; historyId: string | null }>;
  getMessage(
    accessToken: string,
    messageId: string,
    accountEmail: string,
  ): Promise<GmailParsedMessage>;
  sendMessage(
    accessToken: string,
    input: {
      fromEmail: string;
      to: string;
      subject: string;
      text: string;
      threadId?: string | null;
      inReplyToHeader?: string | null;
    },
  ): Promise<{ id: string; threadId: string }>;
  modifyReadState(accessToken: string, messageId: string, isRead: boolean): Promise<void>;
  getAttachmentBytes(accessToken: string, messageId: string, attachmentId: string): Promise<Buffer>;
  watchMailbox(
    accessToken: string,
    topicName: string,
  ): Promise<{ historyId: string; expirationMs: number }>;
}

interface RawGmailPart {
  mimeType?: string;
  filename?: string;
  body?: { data?: string; size?: number; attachmentId?: string };
  headers?: Array<{ name?: string; value?: string }>;
  parts?: RawGmailPart[];
}

function decodeBase64Url(input: string): Buffer {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  return Buffer.from(padded, 'base64');
}

function extractParts(
  part: RawGmailPart | undefined,
  acc: { text: string[]; html: string[]; attachments: GmailAttachmentMeta[] },
) {
  if (!part) return;
  const mime = (part.mimeType || '').toLowerCase();
  if (part.filename && part.body?.attachmentId) {
    acc.attachments.push({
      attachmentId: part.body.attachmentId,
      filename: part.filename.slice(0, 180),
      mimeType: part.mimeType || 'application/octet-stream',
      sizeBytes: Number(part.body.size ?? 0),
    });
  } else if (mime === 'text/plain' && part.body?.data) {
    acc.text.push(decodeBase64Url(part.body.data).toString('utf8'));
  } else if (mime === 'text/html' && part.body?.data) {
    acc.html.push(decodeBase64Url(part.body.data).toString('utf8'));
  }

  if (Array.isArray(part.parts)) {
    for (const child of part.parts) {
      extractParts(child, acc);
    }
  }
}

function stripHeaderLineBreaks(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

const HTML_TEXT_ENTITIES: Record<string, string> = {
  nbsp: ' ',
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  rsquo: '’',
  lsquo: '‘',
  rdquo: '”',
  ldquo: '“',
  mdash: '—',
  ndash: '–',
  hellip: '…',
  bull: '•',
  zwnj: '',
  zwj: '',
  shy: '',
};

function normalizeExtractedBodyText(raw: string): string {
  return raw
    .replace(/<(script|style|head|title|meta)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<(br|\/p|\/div|\/li|\/tr|\/h[1-6]|\/blockquote)\b[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#(\d+);/g, (_m, dec: string) => {
      const code = Number.parseInt(dec, 10);
      if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff) return '';
      if (code === 160) return ' ';
      if (code === 8203 || code === 8204 || code === 8205 || code === 65279 || code === 847) {
        return '';
      }
      return String.fromCodePoint(code);
    })
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex: string) => {
      const code = Number.parseInt(hex, 16);
      if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff) return '';
      if (code === 0xa0) return ' ';
      if (
        code === 0x200b ||
        code === 0x200c ||
        code === 0x200d ||
        code === 0xfeff ||
        code === 0x034f
      ) {
        return '';
      }
      return String.fromCodePoint(code);
    })
    .replace(/&([a-z]+);/gi, (match, name: string) => {
      const lower = name.toLowerCase();
      return lower in HTML_TEXT_ENTITIES ? HTML_TEXT_ENTITIES[lower]! : match;
    })
    .replace(/(?:\u00A0|\u200B|\u200C|\u200D|\uFEFF|\u034F|\u00AD|\u2060)+/g, ' ')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t]{2,}/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export class GoogleGmailProvider implements GmailProvider {
  private readonly env: ApiEnv;
  private readonly runtimeFlags?: RuntimeFlagController | undefined;

  constructor(env: ApiEnv, runtimeFlags?: RuntimeFlagController) {
    this.env = env;
    this.runtimeFlags = runtimeFlags;
  }

  isOAuthConfigured(): boolean {
    const enabled = this.runtimeFlags
      ? this.runtimeFlags.get().gmailIntegrationEnabled
      : this.env.GMAIL_INTEGRATION_ENABLED === 'true';
    return (
      enabled &&
      Boolean(
        this.env.GOOGLE_CLIENT_ID &&
        this.env.GOOGLE_CLIENT_SECRET &&
        this.env.OAUTH_TOKEN_ENCRYPTION_KEY,
      )
    );
  }

  isPubSubConfigured(): boolean {
    return (
      this.isOAuthConfigured() &&
      Boolean(this.env.GMAIL_PUBSUB_TOPIC && this.env.GOOGLE_PUBSUB_AUDIENCE)
    );
  }

  getRedirectUri(requestOrigin?: string): string {
    const configured = (this.env.GOOGLE_REDIRECT_URI || '').trim();
    if (requestOrigin) {
      try {
        const cleanOrigin = new URL(requestOrigin).origin;
        if (!configured) {
          return `${cleanOrigin}/v1/integrations/gmail/callback`;
        }
        const configuredHost = new URL(configured).hostname.toLowerCase();
        const requestHost = new URL(cleanOrigin).hostname.toLowerCase();
        // If deployed on onrender.com/staging while env still holds unmapped api.chandraprakash.me, use live request host
        if (configuredHost === 'api.chandraprakash.me' && requestHost !== configuredHost) {
          return `${cleanOrigin}/v1/integrations/gmail/callback`;
        }
      } catch {
        // fallback below
      }
    }
    return configured || `http://localhost:${this.env.PORT}/v1/integrations/gmail/callback`;
  }

  buildAuthorizationUrl(input: {
    state: string;
    codeChallenge: string;
    scopes: string[];
    redirectUri?: string;
  }): string {
    const params = new URLSearchParams({
      client_id: this.env.GOOGLE_CLIENT_ID,
      redirect_uri: input.redirectUri || this.getRedirectUri(),
      response_type: 'code',
      scope: input.scopes.join(' '),
      access_type: 'offline',
      prompt: 'consent',
      include_granted_scopes: 'true',
      state: input.state,
      code_challenge: input.codeChallenge,
      code_challenge_method: 'S256',
    });
    return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
  }

  async exchangeCode(input: {
    code: string;
    codeVerifier: string;
    redirectUri?: string;
  }): Promise<GmailTokenResponse> {
    const body = new URLSearchParams({
      code: input.code,
      client_id: this.env.GOOGLE_CLIENT_ID,
      client_secret: this.env.GOOGLE_CLIENT_SECRET,
      redirect_uri: input.redirectUri || this.getRedirectUri(),
      grant_type: 'authorization_code',
      code_verifier: input.codeVerifier,
    });
    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });
    if (!res.ok) {
      throw new Error(`Google OAuth token exchange failed (${res.status})`);
    }
    const json = (await res.json()) as {
      access_token: string;
      refresh_token?: string;
      expires_in?: number;
      scope?: string;
    };
    return {
      accessToken: json.access_token,
      refreshToken: json.refresh_token ?? null,
      expiresIn: Number(json.expires_in ?? 3600),
      scope: json.scope ?? '',
    };
  }

  async refreshAccessToken(
    refreshToken: string,
  ): Promise<{ accessToken: string; expiresIn: number }> {
    const body = new URLSearchParams({
      client_id: this.env.GOOGLE_CLIENT_ID,
      client_secret: this.env.GOOGLE_CLIENT_SECRET,
      refresh_token: refreshToken,
      grant_type: 'refresh_token',
    });
    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });
    if (!res.ok) {
      throw new Error(`Google token refresh failed (${res.status})`);
    }
    const json = (await res.json()) as { access_token: string; expires_in?: number };
    return {
      accessToken: json.access_token,
      expiresIn: Number(json.expires_in ?? 3600),
    };
  }

  async revokeToken(token: string): Promise<void> {
    const body = new URLSearchParams({ token });
    await fetch('https://oauth2.googleapis.com/revoke', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    }).catch(() => {});
  }

  async getProfile(accessToken: string): Promise<GmailProfileInfo> {
    const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/profile', {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!res.ok) {
      throw new Error(`Gmail profile fetch failed (${res.status})`);
    }
    const json = (await res.json()) as {
      emailAddress: string;
      historyId: string;
      messagesTotal?: number;
    };
    return {
      emailAddress: json.emailAddress,
      historyId: String(json.historyId),
      messagesTotal: Number(json.messagesTotal ?? 0),
    };
  }

  async listMessageIds(
    accessToken: string,
    options: { maxResults?: number; pageToken?: string } = {},
  ): Promise<{ ids: string[]; nextPageToken: string | null }> {
    const qs = new URLSearchParams({
      maxResults: String(options.maxResults ?? 20),
    });
    if (options.pageToken) qs.set('pageToken', options.pageToken);
    const res = await fetch(
      `https://gmail.googleapis.com/gmail/v1/users/me/messages?${qs.toString()}`,
      { headers: { Authorization: `Bearer ${accessToken}` } },
    );
    if (!res.ok) {
      throw new Error(`Gmail list messages failed (${res.status})`);
    }
    const json = (await res.json()) as {
      messages?: Array<{ id: string }>;
      nextPageToken?: string;
    };
    return {
      ids: (json.messages ?? []).map((m) => m.id),
      nextPageToken: json.nextPageToken ?? null,
    };
  }

  async listHistoryMessageIds(
    accessToken: string,
    startHistoryId: string,
  ): Promise<{ ids: string[]; historyId: string | null }> {
    const qs = new URLSearchParams({
      startHistoryId,
      historyTypes: 'messageAdded',
    });
    const res = await fetch(
      `https://gmail.googleapis.com/gmail/v1/users/me/history?${qs.toString()}`,
      { headers: { Authorization: `Bearer ${accessToken}` } },
    );
    if (!res.ok) {
      return { ids: [], historyId: null };
    }
    const json = (await res.json()) as {
      history?: Array<{ messagesAdded?: Array<{ message?: { id?: string } }> }>;
      historyId?: string;
    };
    const idSet = new Set<string>();
    for (const h of json.history ?? []) {
      for (const added of h.messagesAdded ?? []) {
        if (added.message?.id) idSet.add(added.message.id);
      }
    }
    return {
      ids: Array.from(idSet),
      historyId: json.historyId ? String(json.historyId) : null,
    };
  }

  async getMessage(
    accessToken: string,
    messageId: string,
    accountEmail: string,
  ): Promise<GmailParsedMessage> {
    const res = await fetch(
      `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(messageId)}?format=full`,
      { headers: { Authorization: `Bearer ${accessToken}` } },
    );
    if (!res.ok) {
      throw new Error(`Gmail get message failed (${res.status})`);
    }
    const json = (await res.json()) as {
      id: string;
      threadId: string;
      labelIds?: string[];
      internalDate?: string;
      snippet?: string;
      payload?: RawGmailPart;
    };

    const headers = json.payload?.headers ?? [];
    const headerVal = (name: string) =>
      headers.find((h) => h.name?.toLowerCase() === name.toLowerCase())?.value ?? '';

    const fromEmail = headerVal('From') || 'unknown@gmail.invalid';
    const toRaw = headerVal('To');
    const toEmails = toRaw
      ? toRaw
          .split(',')
          .map((v) => v.trim())
          .filter(Boolean)
      : [];
    const subject = headerVal('Subject') || '(No subject)';
    const labels = json.labelIds ?? [];
    const direction: 'inbound' | 'outbound' =
      labels.includes('SENT') || fromEmail.toLowerCase().includes(accountEmail.toLowerCase())
        ? 'outbound'
        : 'inbound';

    const extracted = {
      text: [] as string[],
      html: [] as string[],
      attachments: [] as GmailAttachmentMeta[],
    };
    extractParts(json.payload, extracted);
    const sanitizedHtml = sanitizeEmailHtml(extracted.html.join('\n'));
    const plainTextRaw = extracted.text.join('\n').trim();
    const bodyText = normalizeExtractedBodyText(
      plainTextRaw || sanitizedHtml || json.snippet || '',
    );

    const internalMs = Number(json.internalDate || 0);
    const receivedAt = internalMs > 0 ? new Date(internalMs) : new Date();

    return {
      id: json.id,
      threadId: json.threadId,
      labelIds: labels,
      direction,
      isRead: !labels.includes('UNREAD'),
      fromEmail,
      toEmails,
      subject,
      bodyText,
      sanitizedHtml,
      receivedAt,
      attachments: extracted.attachments,
    };
  }

  async sendMessage(
    accessToken: string,
    input: {
      fromEmail: string;
      to: string;
      subject: string;
      text: string;
      threadId?: string | null;
      inReplyToHeader?: string | null;
    },
  ): Promise<{ id: string; threadId: string }> {
    const safeTo = stripHeaderLineBreaks(input.to);
    const safeSubject = stripHeaderLineBreaks(input.subject);
    const mimeLines = [
      `From: ${stripHeaderLineBreaks(input.fromEmail)}`,
      `To: ${safeTo}`,
      `Subject: =?UTF-8?B?${Buffer.from(safeSubject, 'utf8').toString('base64')}?=`,
      'MIME-Version: 1.0',
      'Content-Type: text/plain; charset="UTF-8"',
    ];
    if (input.inReplyToHeader) {
      const cleanRef = stripHeaderLineBreaks(input.inReplyToHeader);
      mimeLines.push(`In-Reply-To: ${cleanRef}`);
      mimeLines.push(`References: ${cleanRef}`);
    }
    mimeLines.push('', input.text);

    const raw = Buffer.from(mimeLines.join('\r\n'), 'utf8').toString('base64url');
    const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        raw,
        ...(input.threadId ? { threadId: input.threadId } : {}),
      }),
    });
    if (!res.ok) {
      throw new Error(`Gmail send failed (${res.status})`);
    }
    const json = (await res.json()) as { id: string; threadId: string };
    return { id: json.id, threadId: json.threadId };
  }

  async modifyReadState(accessToken: string, messageId: string, isRead: boolean): Promise<void> {
    const res = await fetch(
      `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(messageId)}/modify`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(isRead ? { removeLabelIds: ['UNREAD'] } : { addLabelIds: ['UNREAD'] }),
      },
    );
    if (!res.ok) {
      throw new Error(`Gmail modify read state failed (${res.status})`);
    }
  }

  async getAttachmentBytes(
    accessToken: string,
    messageId: string,
    attachmentId: string,
  ): Promise<Buffer> {
    const res = await fetch(
      `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(messageId)}/attachments/${encodeURIComponent(attachmentId)}`,
      { headers: { Authorization: `Bearer ${accessToken}` } },
    );
    if (!res.ok) {
      throw new Error(`Gmail attachment fetch failed (${res.status})`);
    }
    const json = (await res.json()) as { data?: string };
    if (!json.data) {
      throw new Error('Gmail attachment body empty');
    }
    return decodeBase64Url(json.data);
  }

  async watchMailbox(
    accessToken: string,
    topicName: string,
  ): Promise<{ historyId: string; expirationMs: number }> {
    const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/watch', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        topicName,
        labelIds: ['INBOX'],
      }),
    });
    if (!res.ok) {
      throw new Error(`Gmail watch setup failed (${res.status})`);
    }
    const json = (await res.json()) as { historyId: string; expiration: string };
    return {
      historyId: String(json.historyId),
      expirationMs: Number(json.expiration),
    };
  }
}
