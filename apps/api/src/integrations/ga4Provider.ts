import crypto from 'node:crypto';
import type { Pool } from 'pg';
import type {
  CoreReportPayload,
  DatePreset,
  Ga4ReportQuery,
  Ga4StatusResponse,
  MetricSummary,
  RealtimePayload,
} from '@portfolio/shared';
import type { ApiEnv } from '../config/env.js';
import { AppError, UnauthorizedError, ValidationError } from '../observability/errors.js';
import {
  decryptSecretAesGcm,
  encryptSecretAesGcm,
  hmacSha256Hex,
  timingSafeEqualHex,
} from '../security/crypto.js';

const GA4_SCOPE = 'https://www.googleapis.com/auth/analytics.readonly';
const REPORT_CACHE_TTL_MS = 600_000; // 10 minutes
const REALTIME_CACHE_TTL_MS = 30_000; // 30 seconds
const TOKEN_REFRESH_BUFFER_MS = 120_000; // 120 seconds

interface StoredGa4Connection {
  id: string;
  propertyId: string;
  refreshTokenEnc: string;
  accessTokenEnc: string;
  accessTokenExpiresAt: Date | null;
  scope: string;
  connectedBy: string | null;
  connectedByEmail: string;
  updatedAt: Date | null;
}

interface SignedOAuthState {
  uid: string;
  email: string;
  returnOrigin: string;
  nonce: string;
  exp: number;
}

interface Ga4RawRow {
  dimensionValues?: Array<{ value?: string }>;
  metricValues?: Array<{ value?: string }>;
}

interface Ga4RawReport {
  rows?: Ga4RawRow[];
}

function sanitizePropertyId(raw: string): string {
  const cleaned = raw.trim().replace(/^properties\//i, '');
  return /^\d{5,16}$/.test(cleaned) ? cleaned : '';
}

function formatYmdInZone(date: Date, timeZone: string): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

function addDaysYmd(ymd: string, deltaDays: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const utc = new Date(Date.UTC(y!, m! - 1, d!));
  utc.setUTCDate(utc.getUTCDate() + deltaDays);
  return utc.toISOString().slice(0, 10);
}

function diffDaysInclusive(startYmd: string, endYmd: string): number {
  const s = Date.parse(`${startYmd}T00:00:00Z`);
  const e = Date.parse(`${endYmd}T00:00:00Z`);
  return Math.floor((e - s) / 86_400_000) + 1;
}

function resolveDateRange(
  preset: DatePreset,
  timeZone: string,
  compare: boolean,
  customStart?: string,
  customEnd?: string,
): {
  startDate: string;
  endDate: string;
  prevStartDate: string | null;
  prevEndDate: string | null;
} {
  const today = formatYmdInZone(new Date(), timeZone);
  let startDate = today;
  let endDate = today;

  if (preset === 'yesterday') {
    startDate = addDaysYmd(today, -1);
    endDate = startDate;
  } else if (preset === '7d') {
    startDate = addDaysYmd(today, -6);
  } else if (preset === '28d') {
    startDate = addDaysYmd(today, -27);
  } else if (preset === '30d') {
    startDate = addDaysYmd(today, -29);
  } else if (preset === '90d') {
    startDate = addDaysYmd(today, -89);
  } else if (preset === 'custom') {
    if (!customStart || !customEnd) {
      throw new ValidationError('Custom range requires startDate and endDate (YYYY-MM-DD)');
    }
    if (customStart > customEnd) {
      throw new ValidationError('startDate must not be after endDate');
    }
    const span = diffDaysInclusive(customStart, customEnd);
    if (span < 1 || span > 366) {
      throw new ValidationError('Custom range cannot exceed 366 days');
    }
    startDate = customStart;
    endDate = customEnd;
  }

  if (!compare) {
    return { startDate, endDate, prevStartDate: null, prevEndDate: null };
  }

  const lengthDays = diffDaysInclusive(startDate, endDate);
  const prevEndDate = addDaysYmd(startDate, -1);
  const prevStartDate = addDaysYmd(prevEndDate, -(lengthDays - 1));
  return { startDate, endDate, prevStartDate, prevEndDate };
}

function pctDelta(current: number, prev: number | null): number | null {
  if (prev === null) return null;
  if (prev === 0) return current > 0 ? 100 : 0;
  return Number((((current - prev) / prev) * 100).toFixed(1));
}

function makeMetric(value: number, prev: number | null): MetricSummary {
  return {
    value,
    prev,
    delta: pctDelta(value, prev),
  };
}

function numVal(row: Ga4RawRow | undefined, index: number): number {
  const raw = row?.metricValues?.[index]?.value;
  const parsed = raw !== undefined ? Number(raw) : 0;
  return Number.isFinite(parsed) ? parsed : 0;
}

function dimVal(row: Ga4RawRow | undefined, index: number): string {
  return row?.dimensionValues?.[index]?.value ?? '';
}

function encryptTokenPayload(keyMaterial: string, plaintext: string): string {
  return JSON.stringify(encryptSecretAesGcm(keyMaterial, plaintext, 1));
}

function decryptTokenPayload(keyMaterial: string, encoded: string): string {
  const parsed = JSON.parse(encoded) as {
    ciphertextB64: string;
    nonceB64: string;
    authTagB64: string;
  };
  return decryptSecretAesGcm(keyMaterial, parsed);
}

function isUndefinedTableError(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { code?: string }).code === '42P01';
}

export class Ga4AnalyticsService {
  private readonly env: ApiEnv;
  private readonly pool: Pool | null;
  private readonly encryptionKey: string;
  private readonly propertyId: string;
  private readonly allowedOrigins: Set<string>;
  private readonly reportCache = new Map<
    string,
    { expiresAt: number; payload: CoreReportPayload }
  >();
  private readonly inFlightReports = new Map<string, Promise<CoreReportPayload>>();
  private realtimeCache: { expiresAt: number; payload: RealtimePayload } | null = null;
  private inFlightRealtime: Promise<RealtimePayload> | null = null;

  constructor(env: ApiEnv, pool: Pool | null) {
    this.env = env;
    this.pool = pool;
    this.encryptionKey = env.GA4_TOKEN_ENCRYPTION_KEY || env.OAUTH_TOKEN_ENCRYPTION_KEY;
    this.propertyId = sanitizePropertyId(env.GA4_PROPERTY_ID);
    const origins = [
      env.ADMIN_SITE_URL,
      ...env.CORS_ALLOWED_ORIGINS.split(',').map((o) => o.trim()),
    ]
      .filter(Boolean)
      .map((o) => o.replace(/\/+$/, ''));
    this.allowedOrigins = new Set(origins);
  }

  getRedirectUri(requestOrigin?: string): string {
    if (this.env.GA4_REDIRECT_URI.trim()) {
      return this.env.GA4_REDIRECT_URI.trim();
    }
    if (this.env.GOOGLE_REDIRECT_URI.trim()) {
      try {
        const u = new URL(this.env.GOOGLE_REDIRECT_URI.trim());
        return `${u.origin}/v1/integrations/ga4/callback`;
      } catch {
        // Fallback below
      }
    }
    if (requestOrigin) {
      return `${requestOrigin.replace(/\/+$/, '')}/v1/integrations/ga4/callback`;
    }
    return `http://localhost:${this.env.PORT}/v1/integrations/ga4/callback`;
  }

  private async getStoredConnection(): Promise<{
    migrationRequired: boolean;
    connection: StoredGa4Connection | null;
  }> {
    if (!this.pool) {
      return { migrationRequired: false, connection: null };
    }
    try {
      const res = await this.pool.query<{
        id: string;
        propertyId: string;
        refreshTokenEnc: string;
        accessTokenEnc: string;
        accessTokenExpiresAt: Date | null;
        scope: string;
        connectedBy: string | null;
        connectedByEmail: string;
        updatedAt: Date | null;
      }>(
        `SELECT id,
                property_id AS "propertyId",
                refresh_token_enc AS "refreshTokenEnc",
                access_token_enc AS "accessTokenEnc",
                access_token_expires_at AS "accessTokenExpiresAt",
                scope,
                connected_by AS "connectedBy",
                connected_by_email AS "connectedByEmail",
                updated_at AS "updatedAt"
           FROM public.ga4_oauth_connections
          WHERE id = 'default'
          LIMIT 1`,
      );
      return { migrationRequired: false, connection: res.rows[0] ?? null };
    } catch (err) {
      if (isUndefinedTableError(err)) {
        return { migrationRequired: true, connection: null };
      }
      throw err;
    }
  }

  async getStatus(requestOrigin?: string): Promise<Ga4StatusResponse> {
    const hasClientId = Boolean(this.env.GOOGLE_CLIENT_ID.trim());
    const hasClientSecret = Boolean(this.env.GOOGLE_CLIENT_SECRET.trim());
    const hasPropertyId = Boolean(this.propertyId);
    const secretsReady = hasClientId && hasClientSecret && hasPropertyId;
    const { migrationRequired, connection } = await this.getStoredConnection();
    const connected = Boolean(connection?.refreshTokenEnc);

    return {
      configured: secretsReady && connected && !migrationRequired,
      oauthMode: true,
      secretsReady,
      migrationRequired,
      hasClientId,
      hasClientSecret,
      hasPropertyId,
      connected,
      connectedByEmail: connection?.connectedByEmail ?? '',
      connectedAt: connection?.updatedAt ? new Date(connection.updatedAt).toISOString() : null,
      redirectUri: this.getRedirectUri(requestOrigin),
      measurementId: this.env.GA4_MEASUREMENT_ID.trim() || 'GTM-WHQ9L89G',
      timezone: this.env.GA4_TIMEZONE || 'Asia/Kolkata',
    };
  }

  startOAuth(input: {
    adminId: string;
    email: string;
    returnOrigin: string;
    requestOrigin?: string;
  }): { authorizationUrl: string } {
    if (!this.env.GOOGLE_CLIENT_ID.trim() || !this.env.GOOGLE_CLIENT_SECRET.trim()) {
      throw new AppError(
        503,
        'GA4_NOT_CONFIGURED',
        'GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are required for Google Analytics OAuth.',
      );
    }
    if (!this.propertyId) {
      throw new AppError(
        503,
        'GA4_PROPERTY_MISSING',
        'GA4_PROPERTY_ID must be set to a numeric Google Analytics 4 property ID.',
      );
    }

    const cleanOrigin = input.returnOrigin.replace(/\/+$/, '');
    const safeOrigin = this.allowedOrigins.has(cleanOrigin)
      ? cleanOrigin
      : this.env.ADMIN_SITE_URL.replace(/\/+$/, '');

    const payload: SignedOAuthState = {
      uid: input.adminId,
      email: input.email,
      returnOrigin: safeOrigin,
      nonce: crypto.randomBytes(16).toString('base64url'),
      exp: Date.now() + 10 * 60_000,
    };
    const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
    const sig = hmacSha256Hex(this.encryptionKey, `ga4-state:${encoded}`);
    const stateToken = `${encoded}.${sig}`;

    const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    authUrl.searchParams.set('client_id', this.env.GOOGLE_CLIENT_ID.trim());
    authUrl.searchParams.set('redirect_uri', this.getRedirectUri(input.requestOrigin));
    authUrl.searchParams.set('response_type', 'code');
    authUrl.searchParams.set('scope', GA4_SCOPE);
    authUrl.searchParams.set('access_type', 'offline');
    authUrl.searchParams.set('prompt', 'consent select_account');
    authUrl.searchParams.set('state', stateToken);
    if (input.email) {
      authUrl.searchParams.set('login_hint', input.email);
    }

    return { authorizationUrl: authUrl.toString() };
  }

  verifySignedState(stateToken: string): SignedOAuthState | null {
    const parts = stateToken.split('.');
    if (parts.length !== 2) return null;
    const [encoded, sig] = parts;
    if (!encoded || !sig) return null;

    const expected = hmacSha256Hex(this.encryptionKey, `ga4-state:${encoded}`);
    if (!timingSafeEqualHex(expected, sig)) return null;

    try {
      const decoded = JSON.parse(
        Buffer.from(encoded, 'base64url').toString('utf8'),
      ) as SignedOAuthState;
      if (!decoded.uid || !decoded.returnOrigin || typeof decoded.exp !== 'number') {
        return null;
      }
      if (Date.now() > decoded.exp) return null;
      const cleanOrigin = decoded.returnOrigin.replace(/\/+$/, '');
      if (!this.allowedOrigins.has(cleanOrigin)) return null;
      return { ...decoded, returnOrigin: cleanOrigin };
    } catch {
      return null;
    }
  }

  async handleCallback(input: {
    code: string;
    state: SignedOAuthState;
    requestOrigin?: string;
  }): Promise<void> {
    if (!this.pool) {
      throw new AppError(503, 'DB_UNAVAILABLE', 'Database pool unavailable');
    }
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code: input.code,
        client_id: this.env.GOOGLE_CLIENT_ID.trim(),
        client_secret: this.env.GOOGLE_CLIENT_SECRET.trim(),
        redirect_uri: this.getRedirectUri(input.requestOrigin),
        grant_type: 'authorization_code',
      }),
    });

    if (!tokenRes.ok) {
      const txt = await tokenRes.text();
      throw new AppError(502, 'GA4_OAUTH_EXCHANGE_FAILED', 'Google token exchange failed', txt);
    }

    const tokens = (await tokenRes.json()) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
      scope?: string;
    };
    const { connection: existing } = await this.getStoredConnection();
    const refreshEnc = tokens.refresh_token
      ? encryptTokenPayload(this.encryptionKey, tokens.refresh_token)
      : existing?.refreshTokenEnc;

    if (!refreshEnc || !tokens.access_token) {
      throw new AppError(
        400,
        'GA4_MISSING_REFRESH_TOKEN',
        'Google did not issue a refresh token. Disconnect app access in Google Account and reconnect.',
      );
    }

    const accessEnc = encryptTokenPayload(this.encryptionKey, tokens.access_token);
    const expiresAt = new Date(Date.now() + Math.max(60, tokens.expires_in ?? 3600) * 1000);

    await this.pool.query(
      `INSERT INTO public.ga4_oauth_connections (
         id, property_id, refresh_token_enc, access_token_enc, access_token_expires_at,
         scope, connected_by, connected_by_email, updated_at
       )
       VALUES ('default', $1, $2, $3, $4, $5, $6, $7, NOW())
       ON CONFLICT (id) DO UPDATE
          SET property_id = EXCLUDED.property_id,
              refresh_token_enc = EXCLUDED.refresh_token_enc,
              access_token_enc = EXCLUDED.access_token_enc,
              access_token_expires_at = EXCLUDED.access_token_expires_at,
              scope = EXCLUDED.scope,
              connected_by = EXCLUDED.connected_by,
              connected_by_email = EXCLUDED.connected_by_email,
              updated_at = NOW()`,
      [
        this.propertyId || existing?.propertyId || '',
        refreshEnc,
        accessEnc,
        expiresAt.toISOString(),
        tokens.scope || GA4_SCOPE,
        input.state.uid,
        input.state.email,
      ],
    );

    this.clearCache();
  }

  async disconnect(): Promise<void> {
    const { connection } = await this.getStoredConnection();
    if (connection?.refreshTokenEnc) {
      try {
        const refreshToken = decryptTokenPayload(this.encryptionKey, connection.refreshTokenEnc);
        await fetch(
          `https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(refreshToken)}`,
          { method: 'POST' },
        );
      } catch {
        // Best-effort revocation
      }
    }
    if (this.pool) {
      await this.pool
        .query(`DELETE FROM public.ga4_oauth_connections WHERE id = 'default'`)
        .catch(() => {});
    }
    this.clearCache();
  }

  clearCache(): void {
    this.reportCache.clear();
    this.realtimeCache = null;
  }

  private async getValidGoogleAccessToken(): Promise<{ accessToken: string; propertyId: string }> {
    const { migrationRequired, connection } = await this.getStoredConnection();
    if (migrationRequired) {
      throw new AppError(
        503,
        'GA4_MIGRATION_REQUIRED',
        'Run Supabase migration 202612060005_ga4_oauth_connections.sql first.',
      );
    }
    if (!connection || !connection.refreshTokenEnc) {
      throw new UnauthorizedError(
        'GA4_NOT_CONNECTED',
        'Google Analytics 4 is not connected via Google OAuth yet.',
      );
    }

    const activePropertyId = sanitizePropertyId(this.propertyId || connection.propertyId);
    if (!activePropertyId) {
      throw new AppError(503, 'GA4_PROPERTY_MISSING', 'GA4_PROPERTY_ID is missing or invalid.');
    }

    if (
      connection.accessTokenEnc &&
      connection.accessTokenExpiresAt &&
      new Date(connection.accessTokenExpiresAt).getTime() - TOKEN_REFRESH_BUFFER_MS > Date.now()
    ) {
      try {
        return {
          accessToken: decryptTokenPayload(this.encryptionKey, connection.accessTokenEnc),
          propertyId: activePropertyId,
        };
      } catch {
        // Refresh cleanly below
      }
    }

    const refreshToken = decryptTokenPayload(this.encryptionKey, connection.refreshTokenEnc);
    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: this.env.GOOGLE_CLIENT_ID.trim(),
        client_secret: this.env.GOOGLE_CLIENT_SECRET.trim(),
        refresh_token: refreshToken,
        grant_type: 'refresh_token',
      }),
    });

    if (!res.ok) {
      const bodyText = await res.text();
      if (bodyText.includes('invalid_grant')) {
        if (this.pool) {
          await this.pool
            .query(`DELETE FROM public.ga4_oauth_connections WHERE id = 'default'`)
            .catch(() => {});
        }
        this.clearCache();
        throw new UnauthorizedError(
          'GA4_REAUTH_REQUIRED',
          'Google Analytics authorization expired or was revoked. Please reconnect.',
        );
      }
      throw new AppError(502, 'GA4_TOKEN_REFRESH_FAILED', 'Failed to refresh Google OAuth token');
    }

    const refreshed = (await res.json()) as {
      access_token: string;
      refresh_token?: string;
      expires_in?: number;
    };
    const nextAccessEnc = encryptTokenPayload(this.encryptionKey, refreshed.access_token);
    const nextRefreshEnc = refreshed.refresh_token
      ? encryptTokenPayload(this.encryptionKey, refreshed.refresh_token)
      : connection.refreshTokenEnc;
    const expiresAt = new Date(Date.now() + Math.max(60, refreshed.expires_in ?? 3600) * 1000);

    if (this.pool) {
      await this.pool.query(
        `UPDATE public.ga4_oauth_connections
            SET access_token_enc = $1,
                refresh_token_enc = $2,
                access_token_expires_at = $3,
                updated_at = NOW()
          WHERE id = 'default'`,
        [nextAccessEnc, nextRefreshEnc, expiresAt.toISOString()],
      );
    }

    return { accessToken: refreshed.access_token, propertyId: activePropertyId };
  }

  private async postGa4WithQuotaRetry<T>(
    url: string,
    accessToken: string,
    body: Record<string, unknown>,
  ): Promise<T> {
    const attempt = async () =>
      fetch(url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
      });

    let res = await attempt();
    if (res.status === 429) {
      await new Promise((resolve) => setTimeout(resolve, 1200));
      res = await attempt();
    }
    if (res.status === 429) {
      throw new AppError(
        429,
        'GA4_QUOTA_EXCEEDED',
        'Google Analytics Data API quota temporarily exhausted. Try again shortly.',
      );
    }
    if (res.status === 401 || res.status === 403) {
      throw new UnauthorizedError(
        'GA4_REAUTH_REQUIRED',
        'Google Analytics permissions are invalid or expired. Please reconnect.',
      );
    }
    if (!res.ok) {
      const txt = await res.text();
      throw new AppError(502, 'GA4_API_ERROR', 'Google Analytics Data API request failed', txt);
    }
    return (await res.json()) as T;
  }

  private buildDimensionFilter(query: Ga4ReportQuery) {
    const expressions: Array<Record<string, unknown>> = [];
    const pairs: Array<[string, string | undefined]> = [
      ['country', query.country],
      ['deviceCategory', query.device],
      ['sessionSource', query.source],
      ['landingPagePlusQueryString', query.landingPage],
    ];
    for (const [fieldName, value] of pairs) {
      if (value && value.trim()) {
        expressions.push({
          filter: {
            fieldName,
            stringFilter: { matchType: 'EXACT', value: value.trim() },
          },
        });
      }
    }
    if (expressions.length === 0) return undefined;
    if (expressions.length === 1) return expressions[0];
    return { andGroup: { expressions } };
  }

  async getCoreReports(query: Ga4ReportQuery): Promise<CoreReportPayload> {
    const timeZone = this.env.GA4_TIMEZONE || 'Asia/Kolkata';
    const range = resolveDateRange(
      query.preset,
      timeZone,
      query.compare,
      query.startDate,
      query.endDate,
    );

    const cacheKey = JSON.stringify({
      preset: query.preset,
      startDate: range.startDate,
      endDate: range.endDate,
      compare: query.compare,
      country: query.country || '',
      device: query.device || '',
      source: query.source || '',
      landingPage: query.landingPage || '',
    });

    if (!query.refresh) {
      const cached = this.reportCache.get(cacheKey);
      if (cached && cached.expiresAt > Date.now()) {
        return cached.payload;
      }
    }

    const existingFlight = this.inFlightReports.get(cacheKey);
    if (existingFlight && !query.refresh) {
      return existingFlight;
    }

    const promise = (async (): Promise<CoreReportPayload> => {
      const { accessToken, propertyId } = await this.getValidGoogleAccessToken();
      const dateRanges = [
        { startDate: range.startDate, endDate: range.endDate, name: 'cur' },
        ...(range.prevStartDate && range.prevEndDate
          ? [{ startDate: range.prevStartDate, endDate: range.prevEndDate, name: 'prev' }]
          : []),
      ];
      const dimensionFilter = this.buildDimensionFilter(query);
      const endpoint = `https://analyticsdata.googleapis.com/v1beta/properties/${propertyId}:batchRunReports`;

      const makeReq = (
        metrics: string[],
        dimensions: string[],
        limit = 50,
        orderBys?: Array<Record<string, unknown>>,
        withCompare = false,
      ) => ({
        dateRanges: withCompare ? dateRanges : [dateRanges[0]],
        metrics: metrics.map((name) => ({ name })),
        ...(dimensions.length ? { dimensions: dimensions.map((name) => ({ name })) } : {}),
        ...(dimensionFilter ? { dimensionFilter } : {}),
        limit: String(limit),
        keepEmptyRows: false,
        ...(orderBys ? { orderBys } : {}),
      });

      // GA4 Data API limits each sub-request to <= 10 metrics; fetch screenPageViewsPerSession in batch3
      const overviewMetrics = [
        'totalUsers',
        'activeUsers',
        'newUsers',
        'sessions',
        'screenPageViews',
        'userEngagementDuration',
        'engagementRate',
        'bounceRate',
        'eventCount',
        'keyEvents',
      ];

      // Sequential batches (max 5 reports/batch) to avoid GA4 concurrency exhaustion
      const batch1 = await this.postGa4WithQuotaRetry<{ reports?: Ga4RawReport[] }>(
        endpoint,
        accessToken,
        {
          requests: [
            makeReq(overviewMetrics, [], 10, undefined, true),
            makeReq(['activeUsers'], ['newVsReturning'], 10),
            makeReq(
              [
                'activeUsers',
                'newUsers',
                'sessions',
                'screenPageViews',
                'userEngagementDuration',
                'engagementRate',
                'bounceRate',
                'eventCount',
                'keyEvents',
              ],
              ['date'],
              400,
              [{ dimension: { dimensionName: 'date' } }],
              true,
            ),
            makeReq(
              ['activeUsers', 'totalUsers', 'sessions', 'engagementRate'],
              ['country', 'countryId', 'city'],
              250,
              [{ metric: { metricName: 'activeUsers' }, desc: true }],
            ),
            makeReq(['activeUsers', 'totalUsers', 'sessions'], ['language'], 30, [
              { metric: { metricName: 'activeUsers' }, desc: true },
            ]),
          ],
        },
      );

      const batch2 = await this.postGa4WithQuotaRetry<{ reports?: Ga4RawReport[] }>(
        endpoint,
        accessToken,
        {
          requests: [
            makeReq(
              ['sessions', 'activeUsers', 'newUsers', 'engagementRate', 'bounceRate', 'keyEvents'],
              [
                'sessionDefaultChannelGroup',
                'sessionSource',
                'sessionMedium',
                'sessionCampaignName',
              ],
              100,
              [{ metric: { metricName: 'sessions' }, desc: true }],
            ),
            makeReq(
              [
                'screenPageViews',
                'activeUsers',
                'userEngagementDuration',
                'engagementRate',
                'bounceRate',
              ],
              ['pagePath', 'pageTitle'],
              100,
              [{ metric: { metricName: 'screenPageViews' }, desc: true }],
            ),
            makeReq(
              ['sessions', 'activeUsers', 'engagementRate', 'bounceRate', 'keyEvents'],
              ['landingPagePlusQueryString'],
              100,
              [{ metric: { metricName: 'sessions' }, desc: true }],
            ),
            makeReq(['eventCount', 'totalUsers', 'keyEvents'], ['eventName'], 100, [
              { metric: { metricName: 'eventCount' }, desc: true },
            ]),
            makeReq(
              [
                'activeUsers',
                'sessions',
                'screenPageViews',
                'engagementRate',
                'bounceRate',
                'keyEvents',
              ],
              ['deviceCategory', 'operatingSystem', 'browser'],
              100,
              [{ metric: { metricName: 'activeUsers' }, desc: true }],
            ),
          ],
        },
      );

      const batch3 = await this.postGa4WithQuotaRetry<{ reports?: Ga4RawReport[] }>(
        endpoint,
        accessToken,
        {
          requests: [
            makeReq(['activeUsers', 'sessions'], ['screenResolution'], 50, [
              { metric: { metricName: 'activeUsers' }, desc: true },
            ]),
            makeReq(['screenPageViewsPerSession'], [], 10, undefined, true),
          ],
        },
      );

      const [overviewRep, newRetRep, trendRep, geoRep, langRep] = batch1.reports ?? [];
      const [trafficRep, pagesRep, landingRep, eventsRep, deviceRep] = batch2.reports ?? [];
      const [resRep, overviewExtraRep] = batch3.reports ?? [];

      // Match both named ('cur'/'prev') and GA4 default ('date_range_0'/'date_range_1') tags
      const extractRangeRow = (rows: Ga4RawRow[] | undefined, rangeIdx: 0 | 1) => {
        if (!rows?.length) return undefined;
        if (!query.compare) return rangeIdx === 0 ? rows[0] : undefined;
        const targets = rangeIdx === 0 ? ['cur', 'date_range_0'] : ['prev', 'date_range_1'];
        return rows.find((r) =>
          r.dimensionValues?.some((d) => d.value !== undefined && targets.includes(d.value)),
        );
      };

      const curRow = extractRangeRow(overviewRep?.rows, 0);
      const prevRow = extractRangeRow(overviewRep?.rows, 1);
      const curExtraRow = extractRangeRow(overviewExtraRep?.rows, 0);
      const prevExtraRow = extractRangeRow(overviewExtraRep?.rows, 1);

      const curActive = numVal(curRow, 1);
      const curNew = numVal(curRow, 2);
      const curSessions = numVal(curRow, 3);
      const curEngSec = curActive > 0 ? numVal(curRow, 5) / curActive : 0;

      const prevActive = prevRow ? numVal(prevRow, 1) : null;
      const prevNew = prevRow ? numVal(prevRow, 2) : null;
      const prevSessions = prevRow ? numVal(prevRow, 3) : null;
      const prevEngSec =
        prevRow && prevActive ? numVal(prevRow, 5) / prevActive : prevRow ? 0 : null;

      let nvrNew = 0;
      let nvrRet = 0;
      for (const r of newRetRep?.rows ?? []) {
        const tag = dimVal(r, 0).toLowerCase();
        const cnt = numVal(r, 0);
        if (tag === 'returning') nvrRet += cnt;
        else nvrNew += cnt;
      }

      const curReturning = nvrRet || Math.max(0, curActive - curNew);
      const prevReturning =
        prevActive !== null && prevNew !== null ? Math.max(0, prevActive - prevNew) : null;

      const curViewsPerSession = curExtraRow
        ? numVal(curExtraRow, 0)
        : curSessions > 0
          ? numVal(curRow, 4) / curSessions
          : 0;
      const prevViewsPerSession = prevExtraRow
        ? numVal(prevExtraRow, 0)
        : prevRow && prevSessions
          ? numVal(prevRow, 4) / prevSessions
          : prevRow
            ? 0
            : null;

      const overview: CoreReportPayload['overview'] = {
        totalUsers: makeMetric(numVal(curRow, 0), prevRow ? numVal(prevRow, 0) : null),
        activeUsers: makeMetric(curActive, prevActive),
        newUsers: makeMetric(curNew, prevNew),
        returningUsers: makeMetric(curReturning, prevReturning),
        sessions: makeMetric(curSessions, prevSessions),
        pageViews: makeMetric(numVal(curRow, 4), prevRow ? numVal(prevRow, 4) : null),
        viewsPerSession: makeMetric(
          Number((curSessions > 0 ? curViewsPerSession : 0).toFixed(2)),
          prevViewsPerSession !== null ? Number(prevViewsPerSession.toFixed(2)) : null,
        ),
        avgEngagementSeconds: makeMetric(
          Math.round(curEngSec),
          prevEngSec !== null ? Math.round(prevEngSec) : null,
        ),
        engagementRate: makeMetric(
          Number((numVal(curRow, 6) * 100).toFixed(1)),
          prevRow ? Number((numVal(prevRow, 6) * 100).toFixed(1)) : null,
        ),
        bounceRate: makeMetric(
          Number((numVal(curRow, 7) * 100).toFixed(1)),
          prevRow ? Number((numVal(prevRow, 7) * 100).toFixed(1)) : null,
        ),
        eventCount: makeMetric(numVal(curRow, 8), prevRow ? numVal(prevRow, 8) : null),
        conversions: makeMetric(numVal(curRow, 9), prevRow ? numVal(prevRow, 9) : null),
      };

      // Build daily trend map with optional previous period alignment
      const curTrendMap = new Map<string, Ga4RawRow>();
      const prevTrendMap = new Map<string, Ga4RawRow>();
      for (const r of trendRep?.rows ?? []) {
        const rawDate = dimVal(r, 0);
        const ymd =
          rawDate.length === 8
            ? `${rawDate.slice(0, 4)}-${rawDate.slice(4, 6)}-${rawDate.slice(6, 8)}`
            : rawDate;
        const rangeTag = dimVal(r, 1);
        if (rangeTag === 'prev' || rangeTag === 'date_range_1') {
          prevTrendMap.set(ymd, r);
        } else {
          curTrendMap.set(ymd, r);
        }
      }

      const spanDays = diffDaysInclusive(range.startDate, range.endDate);
      const trends: CoreReportPayload['trends'] = [];
      for (let i = 0; i < spanDays; i++) {
        const date = addDaysYmd(range.startDate, i);
        const prevDate = range.prevStartDate ? addDaysYmd(range.prevStartDate, i) : null;
        const cr = curTrendMap.get(date);
        const pr = prevDate ? prevTrendMap.get(prevDate) : undefined;
        const activeUsers = numVal(cr, 0);
        trends.push({
          date,
          prevDate,
          activeUsers,
          newUsers: numVal(cr, 1),
          sessions: numVal(cr, 2),
          pageViews: numVal(cr, 3),
          engagementSeconds: activeUsers > 0 ? Math.round(numVal(cr, 4) / activeUsers) : 0,
          engagementRate: Number((numVal(cr, 5) * 100).toFixed(1)),
          bounceRate: Number((numVal(cr, 6) * 100).toFixed(1)),
          eventCount: numVal(cr, 7),
          conversions: numVal(cr, 8),
          prevActiveUsers: query.compare ? numVal(pr, 0) : null,
          prevSessions: query.compare ? numVal(pr, 2) : null,
          prevPageViews: query.compare ? numVal(pr, 3) : null,
          prevConversions: query.compare ? numVal(pr, 8) : null,
        });
      }

      // Geography aggregation (Country + City)
      const countryMap = new Map<
        string,
        {
          country: string;
          countryCode: string;
          activeUsers: number;
          totalUsers: number;
          sessions: number;
          engWeighted: number;
        }
      >();
      const cities: CoreReportPayload['geography']['cities'] = [];

      for (const r of geoRep?.rows ?? []) {
        const country = dimVal(r, 0) || '(not set)';
        const countryCode = dimVal(r, 1) || '';
        const city = dimVal(r, 2) || '(not set)';
        const activeUsers = numVal(r, 0);
        const totalUsers = numVal(r, 1);
        const sessions = numVal(r, 2);
        const engagementRate = Number((numVal(r, 3) * 100).toFixed(1));

        const existingCountry = countryMap.get(country) ?? {
          country,
          countryCode,
          activeUsers: 0,
          totalUsers: 0,
          sessions: 0,
          engWeighted: 0,
        };
        existingCountry.activeUsers += activeUsers;
        existingCountry.totalUsers += totalUsers;
        existingCountry.sessions += sessions;
        existingCountry.engWeighted += engagementRate * sessions;
        countryMap.set(country, existingCountry);

        if (city !== '(not set)' || country !== '(not set)') {
          cities.push({
            city,
            country,
            countryCode,
            activeUsers,
            totalUsers,
            sessions,
            engagementRate,
          });
        }
      }

      const countries = Array.from(countryMap.values())
        .map((c) => ({
          country: c.country,
          countryCode: c.countryCode,
          activeUsers: c.activeUsers,
          totalUsers: c.totalUsers,
          sessions: c.sessions,
          engagementRate: c.sessions > 0 ? Number((c.engWeighted / c.sessions).toFixed(1)) : 0,
        }))
        .sort((a, b) => b.activeUsers - a.activeUsers);

      // Languages
      const languages = (langRep?.rows ?? []).map((r) => ({
        language: dimVal(r, 0) || '(not set)',
        activeUsers: numVal(r, 0),
        totalUsers: numVal(r, 1),
        sessions: numVal(r, 2),
      }));

      // Traffic channels & sources
      const channelMap = new Map<
        string,
        { channel: string; sessions: number; activeUsers: number; conversions: number }
      >();
      const sources: CoreReportPayload['traffic']['sources'] = [];
      const sourceSet = new Set<string>();

      for (const r of trafficRep?.rows ?? []) {
        const channel = dimVal(r, 0) || 'Unassigned';
        const source = dimVal(r, 1) || '(direct)';
        const medium = dimVal(r, 2) || '(none)';
        const campaign = dimVal(r, 3) || '(not set)';
        const sessions = numVal(r, 0);
        const activeUsers = numVal(r, 1);
        const newUsers = numVal(r, 2);
        const engagementRate = Number((numVal(r, 3) * 100).toFixed(1));
        const bounceRate = Number((numVal(r, 4) * 100).toFixed(1));
        const conversions = numVal(r, 5);

        sourceSet.add(source);
        const ch = channelMap.get(channel) ?? {
          channel,
          sessions: 0,
          activeUsers: 0,
          conversions: 0,
        };
        ch.sessions += sessions;
        ch.activeUsers += activeUsers;
        ch.conversions += conversions;
        channelMap.set(channel, ch);

        sources.push({
          channel,
          source,
          medium,
          campaign,
          sessions,
          activeUsers,
          newUsers,
          engagementRate,
          bounceRate,
          conversions,
        });
      }

      const channels = Array.from(channelMap.values()).sort((a, b) => b.sessions - a.sessions);

      // Pages & Landing Pages
      const topPages = (pagesRep?.rows ?? []).map((r) => {
        const views = numVal(r, 0);
        const uniqueVisitors = numVal(r, 1);
        return {
          path: dimVal(r, 0) || '/',
          title: dimVal(r, 1) || '',
          views,
          uniqueVisitors,
          avgEngagementSeconds: uniqueVisitors > 0 ? Math.round(numVal(r, 2) / uniqueVisitors) : 0,
          engagementRate: Number((numVal(r, 3) * 100).toFixed(1)),
          bounceRate: Number((numVal(r, 4) * 100).toFixed(1)),
        };
      });

      const landingPages = (landingRep?.rows ?? []).map((r) => ({
        landingPage: dimVal(r, 0) || '/',
        sessions: numVal(r, 0),
        activeUsers: numVal(r, 1),
        engagementRate: Number((numVal(r, 2) * 100).toFixed(1)),
        bounceRate: Number((numVal(r, 3) * 100).toFixed(1)),
        conversions: numVal(r, 4),
      }));

      // Events & Conversions
      const events = (eventsRep?.rows ?? []).map((r) => ({
        eventName: dimVal(r, 0) || 'unknown',
        eventCount: numVal(r, 0),
        users: numVal(r, 1),
        conversions: numVal(r, 2),
      }));
      const keyEvents = events.filter((e) => e.conversions > 0);
      const totalConversions = overview.conversions.value;

      // Devices, OS, Browsers
      const catMap = new Map<
        string,
        {
          device: string;
          activeUsers: number;
          sessions: number;
          pageViews: number;
          engWeighted: number;
          bounceWeighted: number;
          conversions: number;
        }
      >();
      const osMap = new Map<string, { os: string; activeUsers: number; sessions: number }>();
      const browserMap = new Map<
        string,
        { browser: string; activeUsers: number; sessions: number }
      >();

      for (const r of deviceRep?.rows ?? []) {
        const device = dimVal(r, 0) || 'other';
        const os = dimVal(r, 1) || '(not set)';
        const browser = dimVal(r, 2) || '(not set)';
        const activeUsers = numVal(r, 0);
        const sessions = numVal(r, 1);
        const pageViews = numVal(r, 2);
        const engagementRate = Number((numVal(r, 3) * 100).toFixed(1));
        const bounceRate = Number((numVal(r, 4) * 100).toFixed(1));
        const conversions = numVal(r, 5);

        const c = catMap.get(device) ?? {
          device,
          activeUsers: 0,
          sessions: 0,
          pageViews: 0,
          engWeighted: 0,
          bounceWeighted: 0,
          conversions: 0,
        };
        c.activeUsers += activeUsers;
        c.sessions += sessions;
        c.pageViews += pageViews;
        c.engWeighted += engagementRate * sessions;
        c.bounceWeighted += bounceRate * sessions;
        c.conversions += conversions;
        catMap.set(device, c);

        const o = osMap.get(os) ?? { os, activeUsers: 0, sessions: 0 };
        o.activeUsers += activeUsers;
        o.sessions += sessions;
        osMap.set(os, o);

        const b = browserMap.get(browser) ?? { browser, activeUsers: 0, sessions: 0 };
        b.activeUsers += activeUsers;
        b.sessions += sessions;
        browserMap.set(browser, b);
      }

      const categories = Array.from(catMap.values())
        .map((c) => ({
          device: c.device,
          activeUsers: c.activeUsers,
          sessions: c.sessions,
          pageViews: c.pageViews,
          engagementRate: c.sessions > 0 ? Number((c.engWeighted / c.sessions).toFixed(1)) : 0,
          bounceRate: c.sessions > 0 ? Number((c.bounceWeighted / c.sessions).toFixed(1)) : 0,
          conversions: c.conversions,
        }))
        .sort((a, b) => b.activeUsers - a.activeUsers);

      const screenResolutions = (resRep?.rows ?? []).map((r) => ({
        resolution: dimVal(r, 0) || '(not set)',
        activeUsers: numVal(r, 0),
        sessions: numVal(r, 1),
      }));

      const payload: CoreReportPayload = {
        configured: true,
        measurementId: this.env.GA4_MEASUREMENT_ID.trim() || 'G-5G9Q5PLYVN',
        timezone: timeZone,
        lastUpdatedAt: new Date().toISOString(),
        range: {
          preset: query.preset,
          startDate: range.startDate,
          endDate: range.endDate,
          prevStartDate: range.prevStartDate,
          prevEndDate: range.prevEndDate,
          compare: query.compare,
        },
        overview,
        trends,
        audience: {
          newUsers: nvrNew || curNew,
          returningUsers: nvrRet || curReturning,
          languages,
        },
        traffic: {
          channels,
          sources,
        },
        pages: {
          topPages,
          landingPages,
        },
        devices: {
          categories,
          operatingSystems: Array.from(osMap.values()).sort(
            (a, b) => b.activeUsers - a.activeUsers,
          ),
          browsers: Array.from(browserMap.values()).sort((a, b) => b.activeUsers - a.activeUsers),
          screenResolutions,
        },
        engagement: {
          events,
        },
        conversions: {
          totalConversions,
          keyEvents,
        },
        geography: {
          countries,
          cities: cities.sort((a, b) => b.activeUsers - a.activeUsers),
        },
        filterOptions: {
          countries: countries.map((c) => c.country).filter((v) => v && v !== '(not set)'),
          devices: categories.map((c) => c.device).filter(Boolean),
          sources: Array.from(sourceSet).slice(0, 60),
          landingPages: landingPages.map((l) => l.landingPage).slice(0, 60),
        },
      };

      this.reportCache.set(cacheKey, {
        expiresAt: Date.now() + REPORT_CACHE_TTL_MS,
        payload,
      });

      return payload;
    })();

    this.inFlightReports.set(cacheKey, promise);
    try {
      return await promise;
    } finally {
      this.inFlightReports.delete(cacheKey);
    }
  }

  async getRealtimeReport(forceRefresh = false): Promise<RealtimePayload> {
    if (!forceRefresh && this.realtimeCache && this.realtimeCache.expiresAt > Date.now()) {
      return this.realtimeCache.payload;
    }
    if (!forceRefresh && this.inFlightRealtime) {
      return this.inFlightRealtime;
    }

    const promise = (async (): Promise<RealtimePayload> => {
      const { accessToken, propertyId } = await this.getValidGoogleAccessToken();
      const endpoint = `https://analyticsdata.googleapis.com/v1beta/properties/${propertyId}:runRealtimeReport`;

      const runRt = (metrics: string[], dimensions: string[], limit = 30) =>
        this.postGa4WithQuotaRetry<Ga4RawReport>(endpoint, accessToken, {
          metrics: metrics.map((name) => ({ name })),
          dimensions: dimensions.map((name) => ({ name })),
          limit: String(limit),
        });

      const [minRep, locRep] = await Promise.all([
        runRt(['activeUsers', 'screenPageViews', 'eventCount', 'keyEvents'], ['minutesAgo'], 35),
        runRt(['activeUsers'], ['country', 'city'], 50),
      ]);
      const [pageDevRep, evRep] = await Promise.all([
        runRt(['activeUsers', 'screenPageViews'], ['unifiedScreenName', 'deviceCategory'], 50),
        runRt(['eventCount'], ['eventName'], 40),
      ]);

      const minuteMap = new Map<
        number,
        { activeUsers: number; pageViews: number; eventCount: number; keyEvents: number }
      >();
      let totalActive = 0;
      let totalViews = 0;
      let totalEvents = 0;
      let totalConversions = 0;

      for (const r of minRep.rows ?? []) {
        const minsAgo = Number(dimVal(r, 0));
        const activeUsers = numVal(r, 0);
        const pageViews = numVal(r, 1);
        const eventCount = numVal(r, 2);
        const keyEvents = numVal(r, 3);
        totalActive += activeUsers;
        totalViews += pageViews;
        totalEvents += eventCount;
        totalConversions += keyEvents;
        if (Number.isInteger(minsAgo) && minsAgo >= 0 && minsAgo <= 29) {
          minuteMap.set(minsAgo, { activeUsers, pageViews, eventCount, keyEvents });
        }
      }

      const perMinute = Array.from({ length: 30 }, (_, idx) => {
        const minutesAgo = 29 - idx;
        const m = minuteMap.get(minutesAgo);
        return {
          minutesAgo,
          activeUsers: m?.activeUsers ?? 0,
          pageViews: m?.pageViews ?? 0,
          eventCount: m?.eventCount ?? 0,
        };
      });

      const locations = (locRep.rows ?? [])
        .map((r) => ({
          country: dimVal(r, 0) || '(not set)',
          city: dimVal(r, 1) || '(not set)',
          activeUsers: numVal(r, 0),
        }))
        .sort((a, b) => b.activeUsers - a.activeUsers);

      const pageMap = new Map<string, { page: string; activeUsers: number; pageViews: number }>();
      const deviceMap = new Map<string, number>();

      for (const r of pageDevRep.rows ?? []) {
        const page = dimVal(r, 0) || '/';
        const device = dimVal(r, 1) || 'other';
        const activeUsers = numVal(r, 0);
        const pageViews = numVal(r, 1);

        const p = pageMap.get(page) ?? { page, activeUsers: 0, pageViews: 0 };
        p.activeUsers += activeUsers;
        p.pageViews += pageViews;
        pageMap.set(page, p);

        deviceMap.set(device, (deviceMap.get(device) ?? 0) + activeUsers);
      }

      const events = (evRep.rows ?? [])
        .map((r) => ({
          eventName: dimVal(r, 0) || 'event',
          eventCount: numVal(r, 0),
        }))
        .sort((a, b) => b.eventCount - a.eventCount);

      const payload: RealtimePayload = {
        configured: true,
        lastUpdatedAt: new Date().toISOString(),
        summary: {
          activeUsersLast30Min: totalActive,
          pageViewsLast30Min: totalViews,
          eventsLast30Min: totalEvents,
          conversionsLast30Min: totalConversions,
        },
        perMinute,
        locations,
        activePages: Array.from(pageMap.values()).sort((a, b) => b.pageViews - a.pageViews),
        devices: Array.from(deviceMap.entries())
          .map(([device, activeUsers]) => ({ device, activeUsers }))
          .sort((a, b) => b.activeUsers - a.activeUsers),
        events,
      };

      this.realtimeCache = {
        expiresAt: Date.now() + REALTIME_CACHE_TTL_MS,
        payload,
      };

      return payload;
    })();

    this.inFlightRealtime = promise;
    try {
      return await promise;
    } finally {
      this.inFlightRealtime = null;
    }
  }
}
