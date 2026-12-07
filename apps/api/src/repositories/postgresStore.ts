import { Pool } from 'pg';
import {
  LUCIDE_ICON_BASE,
  SOCIAL_PROVIDER_SLOTS,
  type AdminCertificationCreate,
  type AdminCertificationUpdate,
  type AdminExperienceCreate,
  type AdminExperienceUpdate,
  type AdminProjectCreate,
  type AdminProjectUpdate,
  type AdminSocialLinkCreate,
  type AdminSocialLinkUpdate,
  type AnalyticsEventRequest,
  type ContactSubmissionRequest,
  type MediaAssetUpdateRequest,
  type OtpPurpose,
  type ProjectMediaAttachRequest,
} from '@portfolio/shared';
import type { GmailParsedMessage } from '../integrations/gmailProvider.js';
import { ValidationError } from '../observability/errors.js';
import type {
  AdminAllowlistRecord,
  AdminChallengeRecord,
  AdminPasskeyRecord,
  AdminSessionWithAllowlist,
  AdminTotpFactorRecord,
  AdminWebAuthnChallengeRecord,
  AuditLogInput,
  EncryptedOAuthTokenRecord,
  GmailConnectionState,
  OutboxEventRecord,
  PortfolioStore,
} from './portfolioStore.js';

const DEFAULT_SOCIAL_ICON_URL_MAP = new Map<string, string>(
  SOCIAL_PROVIDER_SLOTS.map((slot) => [slot.provider, slot.iconUrl]),
);

function isUndefinedColumnError(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { code?: string }).code === '42703';
}

function isUndefinedTableError(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { code?: string }).code === '42P01';
}

function isCheckConstraintError(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { code?: string }).code === '23514';
}

function hydrateSocialIconUrl(row: Record<string, unknown>): Record<string, unknown> {
  const raw = typeof row.iconUrl === 'string' ? row.iconUrl.trim() : '';
  if (raw.length > 0) {
    const normalized = raw.replace('lucide-static@0.475.0', 'lucide-static@0.577.0');
    return normalized === raw ? row : { ...row, iconUrl: normalized };
  }
  const provider = typeof row.provider === 'string' ? row.provider : '';
  return {
    ...row,
    iconUrl: DEFAULT_SOCIAL_ICON_URL_MAP.get(provider) ?? `${LUCIDE_ICON_BASE}/globe.svg`,
  };
}

function shouldUseRemoteSsl(connectionString: string): boolean {
  if (!connectionString || connectionString.includes('sslmode=disable')) return false;
  if (connectionString.includes('sslmode=require') || connectionString.includes('supabase.')) {
    return true;
  }
  try {
    const parsed = new URL(connectionString);
    return parsed.hostname !== '127.0.0.1' && parsed.hostname !== 'localhost';
  } catch {
    return false;
  }
}

export class PostgresStore implements PortfolioStore {
  readonly pool: Pool;
  private readonly columnCache = new Map<string, { present: boolean; checkedAt: number }>();

  constructor(connectionString: string) {
    this.pool = new Pool({
      connectionString,
      ...(shouldUseRemoteSsl(connectionString) ? { ssl: { rejectUnauthorized: false } } : {}),
    });
  }

  private async hasColumn(table: string, column: string): Promise<boolean> {
    const key = `${table}.${column}`;
    const cached = this.columnCache.get(key);
    if (cached) {
      if (cached.present || Date.now() - cached.checkedAt < 60_000) {
        return cached.present;
      }
    }
    try {
      const res = await this.pool.query<{ present: boolean }>(
        `SELECT EXISTS (
           SELECT 1
             FROM information_schema.columns
            WHERE table_schema = 'public'
              AND table_name = $1
              AND column_name = $2
         ) AS present`,
        [table, column],
      );
      const present = Boolean(res.rows[0]?.present);
      this.columnCache.set(key, { present, checkedAt: Date.now() });
      return present;
    } catch {
      return false;
    }
  }

  async close(): Promise<void> {
    await this.pool.end();
  }

  async ping(): Promise<boolean> {
    try {
      await this.pool.query('SELECT 1');
      return true;
    } catch {
      return false;
    }
  }

  async consumeRateLimit(
    bucketKey: string,
    windowSeconds: number,
    maxHits: number,
  ): Promise<{ allowed: boolean; remaining: number; resetAt: Date }> {
    const res = await this.pool.query<{
      allowed: boolean;
      remaining: number;
      reset_at: Date;
    }>('SELECT * FROM app_private.consume_rate_limit($1, $2, $3)', [
      bucketKey,
      windowSeconds,
      maxHits,
    ]);
    const row = res.rows[0]!;
    return {
      allowed: row.allowed,
      remaining: row.remaining,
      resetAt: new Date(row.reset_at),
    };
  }

  async getActiveAdminAllowlist(): Promise<AdminAllowlistRecord | null> {
    const res = await this.pool.query<{
      id: string;
      auth_user_id: string;
      verified_email: string;
      display_name: string;
      is_active: boolean;
    }>(
      `SELECT id, auth_user_id, verified_email, display_name, is_active
         FROM public.admin_allowlist
        WHERE is_active = true
        LIMIT 1`,
    );
    const row = res.rows[0];
    if (!row) return null;
    return {
      id: row.id,
      authUserId: row.auth_user_id,
      verifiedEmail: row.verified_email,
      displayName: row.display_name,
      isActive: row.is_active,
    };
  }

  async createOtpChallenge(input: {
    adminId: string;
    purpose: OtpPurpose;
    otpHmac: string;
    expiresAt: Date;
    maxAttempts: number;
    requestId: string | null;
    targetEmail?: string | null;
  }): Promise<string> {
    if (await this.hasColumn('admin_login_challenges', 'target_email')) {
      const res = await this.pool.query<{ challenge_id: string }>(
        `SELECT app_private.create_admin_otp_challenge($1, $2, $3, $4, $5, $6, $7) AS challenge_id`,
        [
          input.adminId,
          input.purpose,
          input.otpHmac,
          input.expiresAt.toISOString(),
          input.maxAttempts,
          input.requestId,
          input.targetEmail ?? null,
        ],
      );
      return res.rows[0]!.challenge_id;
    }
    const res = await this.pool.query<{ challenge_id: string }>(
      `SELECT app_private.create_admin_otp_challenge($1, $2, $3, $4, $5, $6) AS challenge_id`,
      [
        input.adminId,
        input.purpose,
        input.otpHmac,
        input.expiresAt.toISOString(),
        input.maxAttempts,
        input.requestId,
      ],
    );
    return res.rows[0]!.challenge_id;
  }

  async getOtpChallengeById(challengeId: string): Promise<AdminChallengeRecord | null> {
    const hasTargetEmail = await this.hasColumn('admin_login_challenges', 'target_email');
    const res = await this.pool.query<{
      id: string;
      admin_id: string;
      purpose: OtpPurpose;
      otp_hmac: string;
      expires_at: Date;
      attempt_count: number;
      max_attempts: number;
      resend_count: number;
      last_sent_at: Date;
      consumed_at: Date | null;
      invalidated_at: Date | null;
      target_email?: string | null;
    }>(
      hasTargetEmail
        ? `SELECT id, admin_id, purpose, otp_hmac, expires_at, attempt_count, max_attempts,
                  resend_count, last_sent_at, consumed_at, invalidated_at, target_email
             FROM public.admin_login_challenges
            WHERE id = $1`
        : `SELECT id, admin_id, purpose, otp_hmac, expires_at, attempt_count, max_attempts,
                  resend_count, last_sent_at, consumed_at, invalidated_at
             FROM public.admin_login_challenges
            WHERE id = $1`,
      [challengeId],
    );
    const row = res.rows[0];
    if (!row) return null;
    return {
      id: row.id,
      adminId: row.admin_id,
      purpose: row.purpose,
      otpHmac: row.otp_hmac,
      expiresAt: new Date(row.expires_at),
      attemptCount: row.attempt_count,
      maxAttempts: row.max_attempts,
      resendCount: row.resend_count,
      lastSentAt: new Date(row.last_sent_at),
      consumedAt: row.consumed_at ? new Date(row.consumed_at) : null,
      invalidatedAt: row.invalidated_at ? new Date(row.invalidated_at) : null,
      targetEmail: row.target_email ?? null,
    };
  }

  async getAdminTotpFactor(adminId: string): Promise<AdminTotpFactorRecord | null> {
    try {
      const res = await this.pool.query<{
        admin_id: string;
        secret_enc: string;
        verified_at: Date | null;
        updated_at: Date;
      }>(
        `SELECT admin_id, secret_enc, verified_at, updated_at
           FROM public.admin_totp_factors
          WHERE admin_id = $1
          LIMIT 1`,
        [adminId],
      );
      const row = res.rows[0];
      if (!row) return null;
      return {
        adminId: row.admin_id,
        secretEnc: row.secret_enc,
        verifiedAt: row.verified_at ? new Date(row.verified_at) : null,
        updatedAt: new Date(row.updated_at),
      };
    } catch (err) {
      if (isUndefinedTableError(err)) return null;
      throw err;
    }
  }

  async upsertPendingAdminTotpFactor(adminId: string, secretEnc: string): Promise<void> {
    await this.pool.query(
      `INSERT INTO public.admin_totp_factors (admin_id, secret_enc, verified_at)
       VALUES ($1, $2, NULL)
       ON CONFLICT (admin_id) DO UPDATE
         SET secret_enc = EXCLUDED.secret_enc,
             verified_at = NULL`,
      [adminId, secretEnc],
    );
  }

  async markAdminTotpVerified(adminId: string): Promise<void> {
    await this.pool.query(
      `UPDATE public.admin_totp_factors
          SET verified_at = now()
        WHERE admin_id = $1`,
      [adminId],
    );
  }

  async deleteAdminTotpFactor(adminId: string): Promise<void> {
    try {
      await this.pool.query(`DELETE FROM public.admin_totp_factors WHERE admin_id = $1`, [adminId]);
    } catch (err) {
      if (isUndefinedTableError(err)) return;
      throw err;
    }
  }

  async listAdminPasskeys(adminId: string): Promise<AdminPasskeyRecord[]> {
    try {
      const res = await this.pool.query<{
        id: string;
        admin_id: string;
        credential_id: string;
        public_key_spki: string;
        algorithm: string;
        counter: string | number;
        transports: string[];
        label: string;
        last_used_at: Date | null;
        created_at: Date;
      }>(
        `SELECT id, admin_id, credential_id, public_key_spki, algorithm,
                counter, transports, label, last_used_at, created_at
           FROM public.admin_passkeys
          WHERE admin_id = $1
          ORDER BY created_at DESC`,
        [adminId],
      );
      return res.rows.map((r) => ({
        id: r.id,
        adminId: r.admin_id,
        credentialId: r.credential_id,
        publicKeySpki: r.public_key_spki,
        algorithm: r.algorithm,
        counter: Number(r.counter),
        transports: r.transports ?? [],
        label: r.label,
        lastUsedAt: r.last_used_at ? new Date(r.last_used_at) : null,
        createdAt: new Date(r.created_at),
      }));
    } catch (err) {
      if (isUndefinedTableError(err)) return [];
      throw err;
    }
  }

  async getAdminPasskeyByCredentialId(
    adminId: string,
    credentialId: string,
  ): Promise<AdminPasskeyRecord | null> {
    try {
      const res = await this.pool.query<{
        id: string;
        admin_id: string;
        credential_id: string;
        public_key_spki: string;
        algorithm: string;
        counter: string | number;
        transports: string[];
        label: string;
        last_used_at: Date | null;
        created_at: Date;
      }>(
        `SELECT id, admin_id, credential_id, public_key_spki, algorithm,
                counter, transports, label, last_used_at, created_at
           FROM public.admin_passkeys
          WHERE admin_id = $1 AND credential_id = $2
          LIMIT 1`,
        [adminId, credentialId],
      );
      const r = res.rows[0];
      if (!r) return null;
      return {
        id: r.id,
        adminId: r.admin_id,
        credentialId: r.credential_id,
        publicKeySpki: r.public_key_spki,
        algorithm: r.algorithm,
        counter: Number(r.counter),
        transports: r.transports ?? [],
        label: r.label,
        lastUsedAt: r.last_used_at ? new Date(r.last_used_at) : null,
        createdAt: new Date(r.created_at),
      };
    } catch (err) {
      if (isUndefinedTableError(err)) return null;
      throw err;
    }
  }

  async insertAdminPasskey(input: {
    adminId: string;
    credentialId: string;
    publicKeySpki: string;
    counter: number;
    transports: string[];
    label: string;
  }): Promise<AdminPasskeyRecord> {
    const res = await this.pool.query<{
      id: string;
      admin_id: string;
      credential_id: string;
      public_key_spki: string;
      algorithm: string;
      counter: string | number;
      transports: string[];
      label: string;
      last_used_at: Date | null;
      created_at: Date;
    }>(
      `INSERT INTO public.admin_passkeys (
         admin_id, credential_id, public_key_spki, algorithm, counter, transports, label
       )
       VALUES ($1, $2, $3, 'ES256', $4, $5, $6)
       RETURNING id, admin_id, credential_id, public_key_spki, algorithm,
                 counter, transports, label, last_used_at, created_at`,
      [
        input.adminId,
        input.credentialId,
        input.publicKeySpki,
        input.counter,
        input.transports,
        input.label,
      ],
    );
    const r = res.rows[0]!;
    return {
      id: r.id,
      adminId: r.admin_id,
      credentialId: r.credential_id,
      publicKeySpki: r.public_key_spki,
      algorithm: r.algorithm,
      counter: Number(r.counter),
      transports: r.transports ?? [],
      label: r.label,
      lastUsedAt: r.last_used_at ? new Date(r.last_used_at) : null,
      createdAt: new Date(r.created_at),
    };
  }

  async updateAdminPasskeyCounter(id: string, counter: number): Promise<void> {
    await this.pool.query(
      `UPDATE public.admin_passkeys
          SET counter = $2,
              last_used_at = now()
        WHERE id = $1`,
      [id, counter],
    );
  }

  async deleteAdminPasskey(adminId: string, passkeyId: string): Promise<boolean> {
    const res = await this.pool.query(
      `DELETE FROM public.admin_passkeys WHERE id = $1 AND admin_id = $2`,
      [passkeyId, adminId],
    );
    return (res.rowCount ?? 0) > 0;
  }

  async createWebAuthnChallenge(input: {
    adminId: string;
    challengeB64u: string;
    purpose: 'register' | 'login';
    loginChallengeId?: string | null;
    expiresAt: Date;
  }): Promise<string> {
    const res = await this.pool.query<{ id: string }>(
      `INSERT INTO public.admin_webauthn_challenges (
         admin_id, challenge_b64u, purpose, login_challenge_id, expires_at
       )
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id`,
      [
        input.adminId,
        input.challengeB64u,
        input.purpose,
        input.loginChallengeId ?? null,
        input.expiresAt,
      ],
    );
    return res.rows[0]!.id;
  }

  async consumeLatestWebAuthnChallenge(input: {
    adminId: string;
    purpose: 'register' | 'login';
    loginChallengeId?: string | null;
  }): Promise<AdminWebAuthnChallengeRecord | null> {
    const res = await this.pool.query<{
      id: string;
      admin_id: string;
      challenge_b64u: string;
      purpose: 'register' | 'login';
      login_challenge_id: string | null;
      expires_at: Date;
      consumed_at: Date | null;
    }>(
      `UPDATE public.admin_webauthn_challenges
          SET consumed_at = now()
        WHERE id = (
          SELECT id
            FROM public.admin_webauthn_challenges
           WHERE admin_id = $1
             AND purpose = $2
             AND ($3::uuid IS NULL OR login_challenge_id = $3::uuid)
             AND consumed_at IS NULL
             AND expires_at > now()
           ORDER BY created_at DESC
           LIMIT 1
        )
        RETURNING id, admin_id, challenge_b64u, purpose, login_challenge_id, expires_at, consumed_at`,
      [input.adminId, input.purpose, input.loginChallengeId ?? null],
    );
    const r = res.rows[0];
    if (!r) return null;
    return {
      id: r.id,
      adminId: r.admin_id,
      challengeB64u: r.challenge_b64u,
      purpose: r.purpose,
      loginChallengeId: r.login_challenge_id,
      expiresAt: new Date(r.expires_at),
      consumedAt: r.consumed_at ? new Date(r.consumed_at) : null,
    };
  }

  async updateAdminVerifiedEmail(adminId: string, newEmail: string): Promise<void> {
    await this.pool.query(
      `UPDATE public.admin_allowlist
          SET verified_email = $2
        WHERE id = $1`,
      [adminId, newEmail],
    );
  }

  async countRecentOtpChallenges(adminId: string, windowMinutes: number): Promise<number> {
    const res = await this.pool.query<{ total: string }>(
      `SELECT (count(*) + COALESCE(sum(resend_count), 0))::text AS total
         FROM public.admin_login_challenges
        WHERE admin_id = $1
          AND created_at >= now() - make_interval(mins => $2)`,
      [adminId, windowMinutes],
    );
    return Number(res.rows[0]?.total ?? 0);
  }

  async updateOtpChallengeForResend(input: {
    challengeId: string;
    otpHmac: string;
    expiresAt: Date;
  }): Promise<void> {
    await this.pool.query(
      `UPDATE public.admin_login_challenges
          SET otp_hmac = $2,
              expires_at = $3,
              resend_count = resend_count + 1,
              last_sent_at = now()
        WHERE id = $1
          AND consumed_at IS NULL
          AND invalidated_at IS NULL`,
      [input.challengeId, input.otpHmac, input.expiresAt.toISOString()],
    );
  }

  async consumeOtpChallenge(
    challengeId: string,
    expectedPurpose: OtpPurpose,
    providedHmac: string,
  ): Promise<{ verified: boolean; reason: string; adminId: string | null }> {
    const res = await this.pool.query<{
      verified: boolean;
      reason: string;
      admin_id: string | null;
    }>(`SELECT * FROM app_private.consume_admin_otp_challenge($1, $2, $3)`, [
      challengeId,
      expectedPurpose,
      providedHmac,
    ]);
    const row = res.rows[0]!;
    return {
      verified: row.verified,
      reason: row.reason,
      adminId: row.admin_id,
    };
  }

  private mapSessionRow(row: {
    session_id: string;
    token_hmac: string;
    csrf_hmac: string;
    admin_id: string;
    auth_user_id: string;
    verified_email: string;
    display_name: string;
    admin_is_active: boolean;
    user_agent_summary: string;
    last_reauthenticated_at: Date;
    last_seen_at: Date;
    idle_expires_at: Date;
    absolute_expires_at: Date;
    revoked_at: Date | null;
    created_at: Date;
  }): AdminSessionWithAllowlist {
    return {
      sessionId: row.session_id,
      tokenHmac: row.token_hmac,
      csrfHmac: row.csrf_hmac,
      adminId: row.admin_id,
      authUserId: row.auth_user_id,
      verifiedEmail: row.verified_email,
      displayName: row.display_name,
      adminIsActive: row.admin_is_active,
      userAgentSummary: row.user_agent_summary,
      lastReauthenticatedAt: new Date(row.last_reauthenticated_at),
      lastSeenAt: new Date(row.last_seen_at),
      idleExpiresAt: new Date(row.idle_expires_at),
      absoluteExpiresAt: new Date(row.absolute_expires_at),
      revokedAt: row.revoked_at ? new Date(row.revoked_at) : null,
      createdAt: new Date(row.created_at),
    };
  }

  async createAdminSession(input: {
    tokenHmac: string;
    csrfHmac: string;
    adminId: string;
    userAgentSummary: string;
    ipHmac: string | null;
    idleExpiresAt: Date;
    absoluteExpiresAt: Date;
  }): Promise<AdminSessionWithAllowlist> {
    const res = await this.pool.query<{ id: string }>(
      `INSERT INTO public.admin_sessions (
         token_hmac, csrf_hmac, admin_id, user_agent_summary, ip_hmac,
         idle_expires_at, absolute_expires_at
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id`,
      [
        input.tokenHmac,
        input.csrfHmac,
        input.adminId,
        input.userAgentSummary,
        input.ipHmac,
        input.idleExpiresAt.toISOString(),
        input.absoluteExpiresAt.toISOString(),
      ],
    );
    const createdId = res.rows[0]!.id;
    const loaded = await this.getSessionById(createdId);
    if (!loaded) {
      throw new Error('Failed to load newly created admin session');
    }
    return loaded;
  }

  private async getSessionById(sessionId: string): Promise<AdminSessionWithAllowlist | null> {
    const res = await this.pool.query(
      `SELECT s.id AS session_id, s.token_hmac, s.csrf_hmac, s.admin_id,
              a.auth_user_id, a.verified_email, a.display_name, a.is_active AS admin_is_active,
              s.user_agent_summary, s.last_reauthenticated_at, s.last_seen_at,
              s.idle_expires_at, s.absolute_expires_at, s.revoked_at, s.created_at
         FROM public.admin_sessions s
         JOIN public.admin_allowlist a ON a.id = s.admin_id
        WHERE s.id = $1`,
      [sessionId],
    );
    const row = res.rows[0];
    return row ? this.mapSessionRow(row) : null;
  }

  async getSessionByTokenHmac(tokenHmac: string): Promise<AdminSessionWithAllowlist | null> {
    const res = await this.pool.query(
      `SELECT s.id AS session_id, s.token_hmac, s.csrf_hmac, s.admin_id,
              a.auth_user_id, a.verified_email, a.display_name, a.is_active AS admin_is_active,
              s.user_agent_summary, s.last_reauthenticated_at, s.last_seen_at,
              s.idle_expires_at, s.absolute_expires_at, s.revoked_at, s.created_at
         FROM public.admin_sessions s
         JOIN public.admin_allowlist a ON a.id = s.admin_id
        WHERE s.token_hmac = $1`,
      [tokenHmac],
    );
    const row = res.rows[0];
    return row ? this.mapSessionRow(row) : null;
  }

  async touchSession(sessionId: string, nextIdleExpiresAt: Date): Promise<void> {
    await this.pool.query(
      `UPDATE public.admin_sessions
          SET last_seen_at = now(),
              idle_expires_at = LEAST($2::timestamptz, absolute_expires_at)
        WHERE id = $1
          AND revoked_at IS NULL`,
      [sessionId, nextIdleExpiresAt.toISOString()],
    );
  }

  async rotateSessionToken(input: {
    sessionId: string;
    newTokenHmac: string;
    newCsrfHmac: string;
    newIdleExpiresAt: Date;
    markReauthenticated: boolean;
  }): Promise<AdminSessionWithAllowlist | null> {
    await this.pool.query(
      `UPDATE public.admin_sessions
          SET token_hmac = $2,
              csrf_hmac = $3,
              last_seen_at = now(),
              idle_expires_at = LEAST($4::timestamptz, absolute_expires_at),
              last_reauthenticated_at = CASE WHEN $5 THEN now() ELSE last_reauthenticated_at END
        WHERE id = $1
          AND revoked_at IS NULL`,
      [
        input.sessionId,
        input.newTokenHmac,
        input.newCsrfHmac,
        input.newIdleExpiresAt.toISOString(),
        input.markReauthenticated,
      ],
    );
    return this.getSessionById(input.sessionId);
  }

  async listAdminSessions(adminId: string): Promise<AdminSessionWithAllowlist[]> {
    const res = await this.pool.query(
      `SELECT s.id AS session_id, s.token_hmac, s.csrf_hmac, s.admin_id,
              a.auth_user_id, a.verified_email, a.display_name, a.is_active AS admin_is_active,
              s.user_agent_summary, s.last_reauthenticated_at, s.last_seen_at,
              s.idle_expires_at, s.absolute_expires_at, s.revoked_at, s.created_at
         FROM public.admin_sessions s
         JOIN public.admin_allowlist a ON a.id = s.admin_id
        WHERE s.admin_id = $1
        ORDER BY s.created_at DESC
        LIMIT 50`,
      [adminId],
    );
    return res.rows.map((r) => this.mapSessionRow(r));
  }

  async revokeSessionById(adminId: string, sessionId: string, reason: string): Promise<boolean> {
    const res = await this.pool.query(
      `UPDATE public.admin_sessions
          SET revoked_at = now(),
              revoke_reason = $3
        WHERE id = $1
          AND admin_id = $2
          AND revoked_at IS NULL`,
      [sessionId, adminId, reason],
    );
    return (res.rowCount ?? 0) > 0;
  }

  async revokeOtherSessions(
    adminId: string,
    keepSessionId: string,
    reason: string,
  ): Promise<number> {
    const res = await this.pool.query(
      `UPDATE public.admin_sessions
          SET revoked_at = now(),
              revoke_reason = $3
        WHERE admin_id = $1
          AND id <> $2
          AND revoked_at IS NULL`,
      [adminId, keepSessionId, reason],
    );
    return res.rowCount ?? 0;
  }

  async revokeAllSessions(adminId: string, reason: string): Promise<number> {
    const res = await this.pool.query(
      `UPDATE public.admin_sessions
          SET revoked_at = now(),
              revoke_reason = $2
        WHERE admin_id = $1
          AND revoked_at IS NULL`,
      [adminId, reason],
    );
    return res.rowCount ?? 0;
  }

  async appendAuditLog(input: AuditLogInput): Promise<void> {
    await this.pool.query(
      `INSERT INTO public.admin_audit_logs (
         actor_admin_id, session_id, action, target_type, target_id, result, request_id, metadata
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        input.actorAdminId,
        input.sessionId,
        input.action,
        input.targetType,
        input.targetId ?? null,
        input.result,
        input.requestId ?? null,
        JSON.stringify(input.metadata ?? {}),
      ],
    );
  }

  async listAuditLogs(limit: number): Promise<Array<Record<string, unknown>>> {
    const res = await this.pool.query(
      `SELECT id, actor_admin_id AS "actorAdminId", session_id AS "sessionId",
              action, target_type AS "targetType", target_id AS "targetId",
              result, request_id AS "requestId", metadata, created_at AS "createdAt"
         FROM public.admin_audit_logs
        ORDER BY created_at DESC
        LIMIT $1`,
      [limit],
    );
    return res.rows;
  }

  async listPublicProjects(): Promise<Array<Record<string, unknown>>> {
    const res = await this.pool.query(
      `SELECT p.id, p.slug, p.title, p.subtitle, p.category, p.status, p.summary,
              p.highlights, p.tech_stack AS "techStack", p.integrations,
              p.github_url AS "githubUrl", p.live_url AS "liveUrl",
              p.cta_primary_label AS "ctaPrimaryLabel",
              p.cta_secondary_label AS "ctaSecondaryLabel",
              m.public_url AS "coverImageUrl",
              COALESCE(pm.alt_text, m.alt_text, '') AS "coverImageAlt",
              p.featured, p.sort_order AS "sortOrder", p.published_at AS "publishedAt"
         FROM public.projects p
         LEFT JOIN public.project_media pm ON pm.project_id = p.id AND pm.role = 'cover'
         LEFT JOIN public.media_assets m ON m.id = pm.media_asset_id AND m.bucket_scope = 'public' AND m.status = 'ready'
        WHERE p.editorial_state = 'published'
        ORDER BY p.featured DESC, p.sort_order ASC, p.created_at DESC`,
    );
    return res.rows;
  }

  private async hydrateProjectMediaAttachments(
    project: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    const mediaRes = await this.pool.query<{ role: string; publicUrl: string }>(
      `SELECT pm.role, m.public_url AS "publicUrl"
         FROM public.project_media pm
         JOIN public.media_assets m
           ON m.id = pm.media_asset_id
          AND m.bucket_scope = 'public'
          AND m.status = 'ready'
        WHERE pm.project_id = $1
          AND m.public_url IS NOT NULL
        ORDER BY pm.sort_order ASC, pm.created_at ASC`,
      [project.id],
    );
    const galleryUrls: string[] = [];
    let demoVideoUrl: string | null = null;
    for (const row of mediaRes.rows) {
      if (row.role === 'gallery') galleryUrls.push(row.publicUrl);
      if (row.role === 'demo_video' && !demoVideoUrl) demoVideoUrl = row.publicUrl;
    }
    return { ...project, galleryUrls, demoVideoUrl };
  }

  async getPublicProjectBySlug(slug: string): Promise<Record<string, unknown> | null> {
    const res = await this.pool.query(
      `SELECT p.id, p.slug, p.title, p.subtitle, p.category, p.status, p.summary,
              p.problem_md AS "problemMd", p.solution_md AS "solutionMd",
              p.architecture_md AS "architectureMd", p.implementation_md AS "implementationMd",
              p.security_md AS "securityMd", p.case_study_md AS "caseStudyMd",
              p.highlights, p.tech_stack AS "techStack", p.integrations,
              p.github_url AS "githubUrl", p.live_url AS "liveUrl",
              p.cta_primary_label AS "ctaPrimaryLabel",
              p.cta_secondary_label AS "ctaSecondaryLabel",
              m.public_url AS "coverImageUrl",
              COALESCE(pm.alt_text, m.alt_text, '') AS "coverImageAlt",
              p.seo_title AS "seoTitle", p.seo_description AS "seoDescription",
              p.canonical_path AS "canonicalPath",
              p.featured, p.sort_order AS "sortOrder", p.published_at AS "publishedAt"
         FROM public.projects p
         LEFT JOIN public.project_media pm ON pm.project_id = p.id AND pm.role = 'cover'
         LEFT JOIN public.media_assets m ON m.id = pm.media_asset_id AND m.bucket_scope = 'public' AND m.status = 'ready'
        WHERE p.slug = $1
          AND p.editorial_state = 'published'
        LIMIT 1`,
      [slug],
    );
    const row = res.rows[0];
    if (!row) return null;
    return this.hydrateProjectMediaAttachments(row);
  }

  async getPublishedRedirectBySlug(oldSlug: string): Promise<string | null> {
    const res = await this.pool.query<{ slug: string }>(
      `SELECT p.slug
         FROM public.project_slug_redirects r
         JOIN public.projects p ON p.id = r.project_id
        WHERE r.old_slug = $1
          AND p.editorial_state = 'published'
        LIMIT 1`,
      [oldSlug],
    );
    return res.rows[0]?.slug ?? null;
  }

  async getProjectForPreviewBySlug(slug: string): Promise<Record<string, unknown> | null> {
    const res = await this.pool.query(
      `SELECT p.id, p.slug, p.title, p.subtitle, p.category, p.status, p.summary,
              p.problem_md AS "problemMd", p.solution_md AS "solutionMd",
              p.architecture_md AS "architectureMd", p.implementation_md AS "implementationMd",
              p.security_md AS "securityMd", p.case_study_md AS "caseStudyMd",
              p.highlights, p.tech_stack AS "techStack", p.integrations,
              p.github_url AS "githubUrl", p.live_url AS "liveUrl",
              p.cta_primary_label AS "ctaPrimaryLabel",
              p.cta_secondary_label AS "ctaSecondaryLabel",
              m.public_url AS "coverImageUrl",
              COALESCE(pm.alt_text, m.alt_text, '') AS "coverImageAlt",
              p.seo_title AS "seoTitle", p.seo_description AS "seoDescription",
              p.canonical_path AS "canonicalPath",
              p.featured, p.sort_order AS "sortOrder", p.published_at AS "publishedAt"
         FROM public.projects p
         LEFT JOIN public.project_media pm ON pm.project_id = p.id AND pm.role = 'cover'
         LEFT JOIN public.media_assets m ON m.id = pm.media_asset_id AND m.bucket_scope = 'public' AND m.status = 'ready'
        WHERE p.slug = $1
          AND p.editorial_state <> 'archived'
        LIMIT 1`,
      [slug],
    );
    const row = res.rows[0];
    if (!row) return null;
    return this.hydrateProjectMediaAttachments(row);
  }

  async listPublicExperiences(): Promise<Array<Record<string, unknown>>> {
    const res = await this.pool.query(
      `SELECT id, role, employer, employment_type AS "employmentType", location,
              start_date::text AS "startDate", end_date::text AS "endDate",
              is_current AS "isCurrent", summary, highlights, external_url AS "externalUrl"
         FROM public.experiences
        WHERE editorial_state = 'published' AND visible = true
        ORDER BY sort_order ASC, start_date DESC`,
    );
    return res.rows;
  }

  async listPublicCertifications(): Promise<Array<Record<string, unknown>>> {
    if (await this.hasColumn('certifications', 'media_asset_id')) {
      try {
        const res = await this.pool.query(
          `SELECT c.id, c.title, c.issuer, c.classification,
                  c.issue_date::text AS "issueDate", c.expiry_date::text AS "expiryDate",
                  c.credential_id AS "credentialId", c.credential_url AS "credentialUrl",
                  m.public_url AS "imageUrl", c.description
             FROM public.certifications c
             LEFT JOIN public.media_assets m
               ON m.id = c.media_asset_id AND m.bucket_scope = 'public' AND m.status = 'ready'
            WHERE c.editorial_state = 'published' AND c.visible = true
            ORDER BY c.sort_order ASC, c.created_at ASC`,
        );
        return res.rows;
      } catch (err) {
        if (!isUndefinedColumnError(err)) throw err;
      }
    }
    const res = await this.pool.query(
      `SELECT id, title, issuer, classification,
              issue_date::text AS "issueDate", expiry_date::text AS "expiryDate",
              credential_id AS "credentialId", credential_url AS "credentialUrl",
              NULL::text AS "imageUrl", description
         FROM public.certifications
        WHERE editorial_state = 'published' AND visible = true
        ORDER BY sort_order ASC, created_at ASC`,
    );
    return res.rows;
  }

  async getPublicSiteSettings(): Promise<Record<string, unknown>> {
    const settingsRes = await this.pool.query<{ key: string; value_json: Record<string, unknown> }>(
      `SELECT key, value_json
         FROM public.site_settings
        WHERE key IN ('availability', 'resume', 'announcement')`,
    );
    const settingsMap = new Map(settingsRes.rows.map((r) => [r.key, r.value_json]));

    let socialRows: Array<Record<string, unknown>> | null = null;
    if (await this.hasColumn('social_links', 'icon_url')) {
      try {
        const socialRes = await this.pool.query(
          `SELECT provider, label, url, icon_key AS "iconKey", icon_url AS "iconUrl",
                  show_in_header AS "showInHeader", show_in_footer AS "showInFooter",
                  show_in_contact AS "showInContact", sort_order AS "sortOrder"
             FROM public.social_links
            WHERE enabled = true AND length(trim(url)) > 0
            ORDER BY sort_order ASC`,
        );
        socialRows = socialRes.rows;
      } catch (err) {
        if (!isUndefinedColumnError(err)) throw err;
      }
    }
    if (!socialRows) {
      const socialRes = await this.pool.query(
        `SELECT provider, label, url, icon_key AS "iconKey",
                show_in_header AS "showInHeader", show_in_footer AS "showInFooter",
                show_in_contact AS "showInContact", sort_order AS "sortOrder"
           FROM public.social_links
          WHERE enabled = true AND length(trim(url)) > 0
          ORDER BY sort_order ASC`,
      );
      socialRows = socialRes.rows;
    }

    const resumeRes = await this.pool.query<{ publicUrl: string; publishedAt: string | null }>(
      `SELECT m.public_url AS "publicUrl", rv.published_at::text AS "publishedAt"
         FROM public.resume_versions rv
         JOIN public.media_assets m ON m.id = rv.media_asset_id
        WHERE rv.is_active = true
          AND m.bucket_scope = 'public'
          AND m.status = 'ready'
        LIMIT 1`,
    );

    const activeResume = resumeRes.rows[0];
    const availability = settingsMap.get('availability') ?? {
      enabled: false,
      label: 'Open to Full-Stack Opportunities',
    };
    const announcement = settingsMap.get('announcement') ?? {
      enabled: false,
      text: '',
      href: '',
    };

    return {
      availability,
      socialLinks: socialRows.map(hydrateSocialIconUrl),
      resume: {
        url: activeResume?.publicUrl ?? null,
        updatedLabel: activeResume?.publishedAt ?? null,
      },
      announcement,
    };
  }

  async createContactEnquiryWithOutbox(input: {
    data: ContactSubmissionRequest;
    ipHmac: string | null;
    idempotencyKey: string | null;
  }): Promise<{ enquiryId: string; deduplicated: boolean }> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');

      if (input.idempotencyKey) {
        const existing = await client.query<{ id: string }>(
          `SELECT id FROM public.contact_enquiries WHERE idempotency_key = $1 LIMIT 1`,
          [input.idempotencyKey],
        );
        if (existing.rows[0]) {
          await client.query('COMMIT');
          return { enquiryId: existing.rows[0].id, deduplicated: true };
        }
      }

      const inserted = await client.query<{ id: string }>(
        `INSERT INTO public.contact_enquiries (
           name, email, purpose, subject, company, message, source_page, ip_hmac, idempotency_key
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         RETURNING id`,
        [
          input.data.name,
          input.data.email,
          input.data.purpose,
          input.data.subject ?? input.data.purpose,
          input.data.company ?? null,
          input.data.message,
          input.data.sourcePage,
          input.ipHmac,
          input.idempotencyKey,
        ],
      );
      const enquiryId = inserted.rows[0]!.id;

      await client.query(
        `INSERT INTO public.outbox_events (
           event_type, aggregate_type, aggregate_id, idempotency_key, payload
         )
         VALUES ($1, $2, $3, $4, $5)`,
        [
          'contact.submitted',
          'contact_enquiry',
          enquiryId,
          `contact.submitted:${enquiryId}`,
          JSON.stringify({
            enquiryId,
            purpose: input.data.purpose,
            name: input.data.name,
            email: input.data.email,
          }),
        ],
      );

      await client.query('COMMIT');
      return { enquiryId, deduplicated: false };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async recordAnalyticsEvent(input: AnalyticsEventRequest): Promise<void> {
    let cleanReferrer: string | null = null;
    if (input.referrerHost) {
      const raw = input.referrerHost.trim();
      if (raw.includes('://')) {
        try {
          cleanReferrer = new URL(raw).hostname.slice(0, 255) || null;
        } catch {
          cleanReferrer = raw.split('/')[0]?.slice(0, 255) || null;
        }
      } else {
        cleanReferrer = raw.split('/')[0]?.slice(0, 255) || null;
      }
    }

    const projectLookup = input.projectSlug
      ? await this.pool.query<{ id: string }>(
          `SELECT id FROM public.projects WHERE slug = $1 LIMIT 1`,
          [input.projectSlug],
        )
      : null;
    const projectId = projectLookup?.rows[0]?.id ?? null;

    await this.pool.query(
      `INSERT INTO public.analytics_events (
         event_type, path, project_id, project_slug, referrer_host, device_category, consent_state
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        input.eventType,
        input.path,
        projectId,
        input.projectSlug ?? null,
        cleanReferrer,
        input.deviceCategory,
        input.consentState,
      ],
    );

    await this.pool.query(
      `INSERT INTO public.analytics_daily_rollups (
         day, event_type, path, project_slug, referrer_host, device_category, event_count
       )
       VALUES ((now() AT TIME ZONE 'UTC')::date, $1, $2, $3, $4, $5, 1)
       ON CONFLICT (day, event_type, path, project_slug, referrer_host, device_category)
       DO UPDATE SET event_count = public.analytics_daily_rollups.event_count + 1`,
      [
        input.eventType,
        input.path,
        input.projectSlug ?? '',
        cleanReferrer ?? '',
        input.deviceCategory,
      ],
    );
  }

  async getAdminOverview(): Promise<Record<string, unknown>> {
    const countsRes = await this.pool.query<{
      publishedProjects: number;
      draftProjects: number;
      featuredProjects: number;
      publishedExperiences: number;
      publishedCertifications: number;
      unreadEnquiries: number;
      publicMediaBytes: string;
      deadLetterJobs: number;
    }>(
      `SELECT
         (SELECT count(*)::int FROM public.projects WHERE editorial_state = 'published') AS "publishedProjects",
         (SELECT count(*)::int FROM public.projects WHERE editorial_state = 'draft') AS "draftProjects",
         (SELECT count(*)::int FROM public.projects WHERE featured = true AND editorial_state = 'published') AS "featuredProjects",
         (SELECT count(*)::int FROM public.experiences WHERE editorial_state = 'published' AND visible = true) AS "publishedExperiences",
         (SELECT count(*)::int FROM public.certifications WHERE editorial_state = 'published' AND visible = true) AS "publishedCertifications",
         (SELECT count(*)::int FROM public.contact_enquiries WHERE status = 'new') AS "unreadEnquiries",
         (SELECT COALESCE(sum(size_bytes), 0)::text FROM public.media_assets WHERE bucket_scope = 'public' AND status = 'ready') AS "publicMediaBytes",
         (SELECT count(*)::int FROM public.outbox_events WHERE status = 'dead_letter') AS "deadLetterJobs"`,
    );
    const availRes = await this.pool.query<{ value_json: Record<string, unknown> }>(
      `SELECT value_json FROM public.site_settings WHERE key = 'availability'`,
    );
    const row = countsRes.rows[0]!;
    return {
      counts: {
        ...row,
        publicMediaBytes: Number(row.publicMediaBytes),
      },
      availability: availRes.rows[0]?.value_json ?? {
        enabled: false,
        label: 'Open to Full-Stack Opportunities',
      },
    };
  }

  async listAdminProjects(): Promise<Array<Record<string, unknown>>> {
    const res = await this.pool.query(
      `SELECT p.id, p.slug, p.title, p.subtitle, p.category, p.status, p.editorial_state AS "editorialState",
              p.summary, p.highlights, p.tech_stack AS "techStack", p.integrations,
              p.github_url AS "githubUrl", p.live_url AS "liveUrl",
              m.public_url AS "coverImageUrl",
              pm.media_asset_id AS "coverMediaAssetId",
              p.featured, p.sort_order AS "sortOrder", p.version, p.published_at AS "publishedAt",
              p.created_at AS "createdAt", p.updated_at AS "updatedAt"
         FROM public.projects p
         LEFT JOIN public.project_media pm ON pm.project_id = p.id AND pm.role = 'cover'
         LEFT JOIN public.media_assets m
           ON m.id = pm.media_asset_id AND m.bucket_scope = 'public' AND m.status = 'ready'
        ORDER BY p.sort_order ASC, p.created_at DESC`,
    );
    return res.rows;
  }

  async getAdminProjectById(id: string): Promise<Record<string, unknown> | null> {
    const res = await this.pool.query(
      `SELECT p.id, p.slug, p.title, p.subtitle, p.category, p.status, p.editorial_state AS "editorialState",
              p.summary, p.problem_md AS "problemMd", p.solution_md AS "solutionMd",
              p.architecture_md AS "architectureMd", p.implementation_md AS "implementationMd",
              p.security_md AS "securityMd", p.case_study_md AS "caseStudyMd",
              p.highlights, p.tech_stack AS "techStack", p.integrations,
              p.github_url AS "githubUrl", p.live_url AS "liveUrl",
              m.public_url AS "coverImageUrl",
              pm.media_asset_id AS "coverMediaAssetId",
              p.cta_primary_label AS "ctaPrimaryLabel", p.cta_secondary_label AS "ctaSecondaryLabel",
              p.seo_title AS "seoTitle", p.seo_description AS "seoDescription",
              p.canonical_path AS "canonicalPath", p.featured,
              p.sort_order AS "sortOrder", p.version, p.published_at AS "publishedAt",
              p.created_at AS "createdAt", p.updated_at AS "updatedAt"
         FROM public.projects p
         LEFT JOIN public.project_media pm ON pm.project_id = p.id AND pm.role = 'cover'
         LEFT JOIN public.media_assets m
           ON m.id = pm.media_asset_id AND m.bucket_scope = 'public' AND m.status = 'ready'
        WHERE p.id = $1
        LIMIT 1`,
      [id],
    );
    return res.rows[0] ?? null;
  }

  async listProjectRevisions(projectId: string): Promise<Array<Record<string, unknown>>> {
    const res = await this.pool.query(
      `SELECT id, entity_type AS "entityType", entity_id AS "entityId",
              version, editorial_state AS "editorialState",
              snapshot_json AS "snapshotJson", actor_admin_id AS "actorAdminId",
              change_summary AS "changeSummary", created_at AS "createdAt"
         FROM public.content_revisions
        WHERE entity_type = 'project' AND entity_id = $1
        ORDER BY version DESC, created_at DESC
        LIMIT 50`,
      [projectId],
    );
    return res.rows;
  }

  async createAdminProject(input: AdminProjectCreate): Promise<Record<string, unknown>> {
    const res = await this.pool.query(
      `INSERT INTO public.projects (
         slug, title, subtitle, category, status, editorial_state, summary,
         problem_md, solution_md, architecture_md, implementation_md, security_md,
         case_study_md, highlights, tech_stack, integrations, github_url, live_url,
         cta_primary_label, cta_secondary_label, seo_title, seo_description, featured, sort_order
       )
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24)
       RETURNING id, slug, title, subtitle, category, status, editorial_state AS "editorialState",
                 summary, featured, sort_order AS "sortOrder", version, updated_at AS "updatedAt"`,
      [
        input.slug,
        input.title,
        input.subtitle,
        input.category,
        input.status,
        input.editorialState,
        input.summary,
        input.problemMd,
        input.solutionMd,
        input.architectureMd,
        input.implementationMd,
        input.securityMd,
        input.caseStudyMd,
        JSON.stringify(input.highlights),
        input.techStack,
        input.integrations,
        input.githubUrl,
        input.liveUrl,
        input.ctaPrimaryLabel,
        input.ctaSecondaryLabel,
        input.seoTitle ?? null,
        input.seoDescription ?? null,
        input.featured,
        input.sortOrder,
      ],
    );
    return res.rows[0]!;
  }

  async duplicateAdminProject(id: string): Promise<Record<string, unknown> | null> {
    const existing = await this.getAdminProjectById(id);
    if (!existing) return null;
    const baseSlug = String(existing.slug).slice(0, 48);
    const uniqueSuffix = Math.floor(Date.now() / 1000).toString(36);
    const nextSlug = `${baseSlug}-copy-${uniqueSuffix}`;

    const res = await this.pool.query(
      `INSERT INTO public.projects (
         slug, title, subtitle, category, status, editorial_state, summary,
         problem_md, solution_md, architecture_md, implementation_md, security_md,
         case_study_md, highlights, tech_stack, integrations, github_url, live_url,
         cta_primary_label, cta_secondary_label, seo_title, seo_description, featured, sort_order
       )
       SELECT $2, title || ' (Copy)', subtitle, category, status, 'draft', summary,
              problem_md, solution_md, architecture_md, implementation_md, security_md,
              case_study_md, highlights, tech_stack, integrations, github_url, live_url,
              cta_primary_label, cta_secondary_label, seo_title, seo_description, false, sort_order + 1
         FROM public.projects
        WHERE id = $1
        RETURNING id, slug, title, subtitle, category, status, editorial_state AS "editorialState",
                  summary, featured, sort_order AS "sortOrder", version, updated_at AS "updatedAt"`,
      [id, nextSlug],
    );
    return res.rows[0] ?? null;
  }

  async updateAdminProject(
    id: string,
    input: AdminProjectUpdate,
  ): Promise<Record<string, unknown> | null> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const currentRes = await client.query<{
        slug: string;
        editorial_state: string;
        version: number;
      }>(`SELECT slug, editorial_state, version FROM public.projects WHERE id = $1 FOR UPDATE`, [
        id,
      ]);
      const current = currentRes.rows[0];
      if (!current || current.version !== input.version) {
        await client.query('ROLLBACK');
        return null;
      }

      const res = await client.query(
        `UPDATE public.projects
            SET slug = COALESCE($3, slug),
                title = COALESCE($4, title),
                subtitle = COALESCE($5, subtitle),
                category = COALESCE($6, category),
                status = COALESCE($7, status),
                editorial_state = COALESCE($8, editorial_state),
                summary = COALESCE($9, summary),
                problem_md = COALESCE($10, problem_md),
                solution_md = COALESCE($11, solution_md),
                architecture_md = COALESCE($12, architecture_md),
                implementation_md = COALESCE($13, implementation_md),
                security_md = COALESCE($14, security_md),
                case_study_md = COALESCE($15, case_study_md),
                highlights = COALESCE($16::jsonb, highlights),
                tech_stack = COALESCE($17::text[], tech_stack),
                integrations = COALESCE($18::text[], integrations),
                github_url = CASE WHEN $19::boolean THEN $20 ELSE github_url END,
                live_url = CASE WHEN $21::boolean THEN $22 ELSE live_url END,
                cta_primary_label = COALESCE($23, cta_primary_label),
                cta_secondary_label = COALESCE($24, cta_secondary_label),
                seo_title = CASE WHEN $25::boolean THEN $26 ELSE seo_title END,
                seo_description = CASE WHEN $27::boolean THEN $28 ELSE seo_description END,
                featured = COALESCE($29, featured),
                sort_order = COALESCE($30, sort_order),
                version = version + 1
          WHERE id = $1 AND version = $2
          RETURNING id, slug, title, subtitle, category, status, editorial_state AS "editorialState",
                    summary, problem_md AS "problemMd", solution_md AS "solutionMd",
                    architecture_md AS "architectureMd", implementation_md AS "implementationMd",
                    security_md AS "securityMd", case_study_md AS "caseStudyMd",
                    highlights, tech_stack AS "techStack", integrations,
                    github_url AS "githubUrl", live_url AS "liveUrl",
                    cta_primary_label AS "ctaPrimaryLabel", cta_secondary_label AS "ctaSecondaryLabel",
                    seo_title AS "seoTitle", seo_description AS "seoDescription",
                    featured, sort_order AS "sortOrder", version, published_at AS "publishedAt",
                    created_at AS "createdAt", updated_at AS "updatedAt"`,
        [
          id,
          input.version,
          input.slug ?? null,
          input.title ?? null,
          input.subtitle ?? null,
          input.category ?? null,
          input.status ?? null,
          input.editorialState ?? null,
          input.summary ?? null,
          input.problemMd ?? null,
          input.solutionMd ?? null,
          input.architectureMd ?? null,
          input.implementationMd ?? null,
          input.securityMd ?? null,
          input.caseStudyMd ?? null,
          input.highlights ? JSON.stringify(input.highlights) : null,
          input.techStack ?? null,
          input.integrations ?? null,
          input.githubUrl !== undefined,
          input.githubUrl ?? null,
          input.liveUrl !== undefined,
          input.liveUrl ?? null,
          input.ctaPrimaryLabel ?? null,
          input.ctaSecondaryLabel ?? null,
          input.seoTitle !== undefined,
          input.seoTitle ?? null,
          input.seoDescription !== undefined,
          input.seoDescription ?? null,
          input.featured ?? null,
          input.sortOrder ?? null,
        ],
      );

      if (input.slug && input.slug !== current.slug) {
        await client.query(`DELETE FROM public.project_slug_redirects WHERE old_slug = $1`, [
          input.slug,
        ]);
        if (current.editorial_state === 'published') {
          await client.query(
            `INSERT INTO public.project_slug_redirects (old_slug, project_id)
             VALUES ($1, $2)
             ON CONFLICT (old_slug) DO UPDATE SET project_id = EXCLUDED.project_id`,
            [current.slug, id],
          );
        }
      }

      await client.query('COMMIT');
      return res.rows[0] ?? null;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async reorderAdminProjects(items: Array<{ id: string; sortOrder: number }>): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      for (const item of items) {
        await client.query(`UPDATE public.projects SET sort_order = $2 WHERE id = $1`, [
          item.id,
          item.sortOrder,
        ]);
      }
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async deleteAdminProject(id: string): Promise<boolean> {
    const res = await this.pool.query(`DELETE FROM public.projects WHERE id = $1`, [id]);
    return (res.rowCount ?? 0) > 0;
  }

  async publishAdminProject(
    id: string,
    actorAdminId: string,
    changeSummary: string,
  ): Promise<{ projectId: string; newVersion: number; revisionId: string; outboxId: string }> {
    const res = await this.pool.query<{
      project_id: string;
      new_version: number;
      revision_id: string;
      outbox_id: string;
    }>(`SELECT * FROM app_private.publish_project_atomic($1, $2, $3)`, [
      id,
      actorAdminId,
      changeSummary,
    ]);
    const row = res.rows[0]!;
    return {
      projectId: row.project_id,
      newVersion: row.new_version,
      revisionId: row.revision_id,
      outboxId: row.outbox_id,
    };
  }

  async restoreProjectRevision(
    projectId: string,
    revisionId: string,
    actorAdminId: string,
  ): Promise<Record<string, unknown> | null> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const revRes = await client.query<{
        version: number;
        snapshot_json: Record<string, unknown>;
      }>(
        `SELECT version, snapshot_json
           FROM public.content_revisions
          WHERE id = $1 AND entity_type = 'project' AND entity_id = $2
          LIMIT 1`,
        [revisionId, projectId],
      );
      const rev = revRes.rows[0];
      if (!rev) {
        await client.query('ROLLBACK');
        return null;
      }

      const curRes = await client.query<{ slug: string }>(
        `SELECT slug FROM public.projects WHERE id = $1 FOR UPDATE`,
        [projectId],
      );
      const cur = curRes.rows[0];
      if (!cur) {
        await client.query('ROLLBACK');
        return null;
      }

      const snap = rev.snapshot_json;
      let nextSlug =
        typeof snap.slug === 'string' && snap.slug.trim() ? snap.slug.trim() : cur.slug;
      if (nextSlug !== cur.slug) {
        const collision = await client.query(
          `SELECT id FROM public.projects WHERE slug = $1 AND id <> $2 LIMIT 1`,
          [nextSlug, projectId],
        );
        if ((collision.rowCount ?? 0) > 0) {
          nextSlug = cur.slug;
        }
      }

      const highlights = Array.isArray(snap.highlights) ? snap.highlights : [];
      const techStack = Array.isArray(snap.tech_stack) ? snap.tech_stack : [];
      const integrations = Array.isArray(snap.integrations) ? snap.integrations : [];

      const updRes = await client.query<{
        id: string;
        version: number;
        editorial_state: string;
      }>(
        `UPDATE public.projects
            SET slug = $2,
                title = COALESCE($3, title),
                subtitle = COALESCE($4, subtitle),
                category = COALESCE($5, category),
                status = COALESCE($6, status),
                editorial_state = COALESCE($7, editorial_state),
                summary = COALESCE($8, summary),
                problem_md = COALESCE($9, problem_md),
                solution_md = COALESCE($10, solution_md),
                architecture_md = COALESCE($11, architecture_md),
                implementation_md = COALESCE($12, implementation_md),
                security_md = COALESCE($13, security_md),
                case_study_md = COALESCE($14, case_study_md),
                highlights = $15::jsonb,
                tech_stack = $16::text[],
                integrations = $17::text[],
                github_url = $18,
                live_url = $19,
                cta_primary_label = COALESCE($20, cta_primary_label),
                cta_secondary_label = COALESCE($21, cta_secondary_label),
                seo_title = $22,
                seo_description = $23,
                featured = COALESCE($24, featured),
                sort_order = COALESCE($25, sort_order),
                version = version + 1
          WHERE id = $1
          RETURNING id, version, editorial_state`,
        [
          projectId,
          nextSlug,
          typeof snap.title === 'string' ? snap.title : null,
          typeof snap.subtitle === 'string' ? snap.subtitle : null,
          typeof snap.category === 'string' ? snap.category : null,
          typeof snap.status === 'string' ? snap.status : null,
          typeof snap.editorial_state === 'string' ? snap.editorial_state : null,
          typeof snap.summary === 'string' ? snap.summary : null,
          typeof snap.problem_md === 'string' ? snap.problem_md : null,
          typeof snap.solution_md === 'string' ? snap.solution_md : null,
          typeof snap.architecture_md === 'string' ? snap.architecture_md : null,
          typeof snap.implementation_md === 'string' ? snap.implementation_md : null,
          typeof snap.security_md === 'string' ? snap.security_md : null,
          typeof snap.case_study_md === 'string' ? snap.case_study_md : null,
          JSON.stringify(highlights),
          techStack.map(String),
          integrations.map(String),
          typeof snap.github_url === 'string' ? snap.github_url : null,
          typeof snap.live_url === 'string' ? snap.live_url : null,
          typeof snap.cta_primary_label === 'string' ? snap.cta_primary_label : null,
          typeof snap.cta_secondary_label === 'string' ? snap.cta_secondary_label : null,
          typeof snap.seo_title === 'string' ? snap.seo_title : null,
          typeof snap.seo_description === 'string' ? snap.seo_description : null,
          typeof snap.featured === 'boolean' ? snap.featured : null,
          typeof snap.sort_order === 'number' ? snap.sort_order : null,
        ],
      );

      const updated = updRes.rows[0]!;
      await client.query(
        `INSERT INTO public.content_revisions (
           entity_type, entity_id, version, editorial_state, snapshot_json, actor_admin_id, change_summary
         )
         SELECT 'project', p.id, p.version, p.editorial_state, to_jsonb(p), $2, $3
           FROM public.projects p
          WHERE p.id = $1`,
        [projectId, actorAdminId, `Restored from v${rev.version}`],
      );

      if (updated.editorial_state === 'published') {
        await client.query(
          `INSERT INTO public.outbox_events (
             event_type, aggregate_type, aggregate_id, idempotency_key, payload
           )
           VALUES (
             'project.published',
             'project',
             $1,
             'project.restored:' || $1 || ':v' || $2::text,
             jsonb_build_object('projectId', $1::uuid, 'slug', $3::text, 'version', $2::int)
           )
           ON CONFLICT (idempotency_key) DO NOTHING`,
          [projectId, updated.version, nextSlug],
        );
      }

      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
    return this.getAdminProjectById(projectId);
  }

  async listAdminSocialLinks(): Promise<Array<Record<string, unknown>>> {
    if (await this.hasColumn('social_links', 'icon_url')) {
      try {
        const res = await this.pool.query(
          `SELECT id, provider, label, url, enabled, show_in_header AS "showInHeader",
                  show_in_footer AS "showInFooter", show_in_contact AS "showInContact",
                  icon_key AS "iconKey", icon_url AS "iconUrl", sort_order AS "sortOrder"
             FROM public.social_links
            ORDER BY sort_order ASC, provider ASC`,
        );
        return res.rows.map(hydrateSocialIconUrl);
      } catch (err) {
        if (!isUndefinedColumnError(err)) throw err;
      }
    }
    const res = await this.pool.query(
      `SELECT id, provider, label, url, enabled, show_in_header AS "showInHeader",
              show_in_footer AS "showInFooter", show_in_contact AS "showInContact",
              icon_key AS "iconKey", sort_order AS "sortOrder"
         FROM public.social_links
        ORDER BY sort_order ASC, provider ASC`,
    );
    return res.rows.map(hydrateSocialIconUrl);
  }

  async createAdminSocialLink(input: AdminSocialLinkCreate): Promise<Record<string, unknown>> {
    if (await this.hasColumn('social_links', 'icon_url')) {
      try {
        const res = await this.pool.query(
          `INSERT INTO public.social_links (
             provider, label, url, enabled, show_in_header, show_in_footer, show_in_contact, icon_key, icon_url, sort_order
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7, $1, $8, $9)
           ON CONFLICT (provider) DO UPDATE
              SET label = EXCLUDED.label,
                  url = EXCLUDED.url,
                  enabled = EXCLUDED.enabled,
                  show_in_header = EXCLUDED.show_in_header,
                  show_in_footer = EXCLUDED.show_in_footer,
                  show_in_contact = EXCLUDED.show_in_contact,
                  icon_url = EXCLUDED.icon_url,
                  sort_order = EXCLUDED.sort_order
           RETURNING id, provider, label, url, enabled, show_in_header AS "showInHeader",
                     show_in_footer AS "showInFooter", show_in_contact AS "showInContact",
                     icon_key AS "iconKey", icon_url AS "iconUrl", sort_order AS "sortOrder"`,
          [
            input.provider,
            input.label,
            input.url,
            input.enabled,
            input.showInHeader,
            input.showInFooter,
            input.showInContact,
            input.iconUrl ?? '',
            input.sortOrder,
          ],
        );
        return hydrateSocialIconUrl(res.rows[0]!);
      } catch (err) {
        if (isCheckConstraintError(err)) {
          throw new ValidationError(
            'Run Supabase migration 202612060003 before creating custom social platforms.',
          );
        }
        if (!isUndefinedColumnError(err)) throw err;
      }
    }
    try {
      const res = await this.pool.query(
        `INSERT INTO public.social_links (
           provider, label, url, enabled, show_in_header, show_in_footer, show_in_contact, icon_key, sort_order
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $1, $8)
         ON CONFLICT (provider) DO UPDATE
            SET label = EXCLUDED.label,
                url = EXCLUDED.url,
                enabled = EXCLUDED.enabled,
                show_in_header = EXCLUDED.show_in_header,
                show_in_footer = EXCLUDED.show_in_footer,
                show_in_contact = EXCLUDED.show_in_contact,
                sort_order = EXCLUDED.sort_order
         RETURNING id, provider, label, url, enabled, show_in_header AS "showInHeader",
                   show_in_footer AS "showInFooter", show_in_contact AS "showInContact",
                   icon_key AS "iconKey", sort_order AS "sortOrder"`,
        [
          input.provider,
          input.label,
          input.url,
          input.enabled,
          input.showInHeader,
          input.showInFooter,
          input.showInContact,
          input.sortOrder,
        ],
      );
      return hydrateSocialIconUrl(res.rows[0]!);
    } catch (legacyErr) {
      if (isCheckConstraintError(legacyErr)) {
        throw new ValidationError(
          'Run Supabase migration 202612060003 before creating custom social platforms.',
        );
      }
      throw legacyErr;
    }
  }

  async updateAdminSocialLink(input: AdminSocialLinkUpdate): Promise<Record<string, unknown>> {
    if (await this.hasColumn('social_links', 'icon_url')) {
      try {
        const res = await this.pool.query(
          `UPDATE public.social_links
              SET label = $2,
                  url = $3,
                  enabled = $4,
                  show_in_header = $5,
                  show_in_footer = $6,
                  show_in_contact = $7,
                  icon_url = COALESCE($8, icon_url),
                  sort_order = $9
            WHERE provider = $1
            RETURNING id, provider, label, url, enabled, show_in_header AS "showInHeader",
                      show_in_footer AS "showInFooter", show_in_contact AS "showInContact",
                      icon_key AS "iconKey", icon_url AS "iconUrl", sort_order AS "sortOrder"`,
          [
            input.provider,
            input.label,
            input.url,
            input.enabled,
            input.showInHeader,
            input.showInFooter,
            input.showInContact,
            input.iconUrl ?? '',
            input.sortOrder,
          ],
        );
        return hydrateSocialIconUrl(res.rows[0]!);
      } catch (err) {
        if (!isUndefinedColumnError(err)) throw err;
      }
    }
    const res = await this.pool.query(
      `UPDATE public.social_links
          SET label = $2,
              url = $3,
              enabled = $4,
              show_in_header = $5,
              show_in_footer = $6,
              show_in_contact = $7,
              sort_order = $8
        WHERE provider = $1
        RETURNING id, provider, label, url, enabled, show_in_header AS "showInHeader",
                  show_in_footer AS "showInFooter", show_in_contact AS "showInContact",
                  icon_key AS "iconKey", sort_order AS "sortOrder"`,
      [
        input.provider,
        input.label,
        input.url,
        input.enabled,
        input.showInHeader,
        input.showInFooter,
        input.showInContact,
        input.sortOrder,
      ],
    );
    return hydrateSocialIconUrl(res.rows[0]!);
  }

  async deleteAdminSocialLink(provider: string): Promise<boolean> {
    const res = await this.pool.query(`DELETE FROM public.social_links WHERE provider = $1`, [
      provider,
    ]);
    return (res.rowCount ?? 0) > 0;
  }

  async reorderAdminSocialLinks(
    items: Array<{ provider: string; sortOrder: number }>,
  ): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      for (const item of items) {
        await client.query(`UPDATE public.social_links SET sort_order = $2 WHERE provider = $1`, [
          item.provider,
          item.sortOrder,
        ]);
      }
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async listAdminExperiences(): Promise<Array<Record<string, unknown>>> {
    const res = await this.pool.query(
      `SELECT id, role, employer, employment_type AS "employmentType", location,
              start_date::text AS "startDate", end_date::text AS "endDate",
              is_current AS "isCurrent", summary, highlights,
              external_url AS "externalUrl", editorial_state AS "editorialState",
              visible, sort_order AS "sortOrder", version,
              created_at AS "createdAt", updated_at AS "updatedAt"
         FROM public.experiences
        ORDER BY sort_order ASC, start_date DESC`,
    );
    return res.rows;
  }

  async createAdminExperience(input: AdminExperienceCreate): Promise<Record<string, unknown>> {
    const res = await this.pool.query(
      `INSERT INTO public.experiences (
         role, employer, employment_type, location, start_date, end_date,
         is_current, summary, highlights, external_url, editorial_state, visible, sort_order
       )
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
       RETURNING id, role, employer, employment_type AS "employmentType", location,
                 start_date::text AS "startDate", end_date::text AS "endDate",
                 is_current AS "isCurrent", summary, highlights,
                 external_url AS "externalUrl", editorial_state AS "editorialState",
                 visible, sort_order AS "sortOrder", version,
                 created_at AS "createdAt", updated_at AS "updatedAt"`,
      [
        input.role,
        input.employer,
        input.employmentType,
        input.location,
        input.startDate,
        input.isCurrent ? null : (input.endDate ?? null),
        input.isCurrent,
        input.summary,
        JSON.stringify(input.highlights),
        input.externalUrl ?? null,
        input.editorialState,
        input.visible,
        input.sortOrder,
      ],
    );
    return res.rows[0]!;
  }

  async updateAdminExperience(
    id: string,
    input: AdminExperienceUpdate,
  ): Promise<Record<string, unknown> | null> {
    const res = await this.pool.query(
      `UPDATE public.experiences
          SET role = COALESCE($3, role),
              employer = COALESCE($4, employer),
              employment_type = COALESCE($5, employment_type),
              location = COALESCE($6, location),
              start_date = COALESCE($7::date, start_date),
              end_date = CASE
                WHEN COALESCE($9, is_current) = true THEN NULL
                WHEN $8::boolean THEN $10::date
                ELSE end_date
              END,
              is_current = COALESCE($9, is_current),
              summary = COALESCE($11, summary),
              highlights = COALESCE($12::jsonb, highlights),
              external_url = CASE WHEN $13::boolean THEN $14 ELSE external_url END,
              editorial_state = COALESCE($15, editorial_state),
              visible = COALESCE($16, visible),
              sort_order = COALESCE($17, sort_order),
              version = version + 1
        WHERE id = $1 AND version = $2
        RETURNING id, role, employer, employment_type AS "employmentType", location,
                  start_date::text AS "startDate", end_date::text AS "endDate",
                  is_current AS "isCurrent", summary, highlights,
                  external_url AS "externalUrl", editorial_state AS "editorialState",
                  visible, sort_order AS "sortOrder", version,
                  created_at AS "createdAt", updated_at AS "updatedAt"`,
      [
        id,
        input.version,
        input.role ?? null,
        input.employer ?? null,
        input.employmentType ?? null,
        input.location ?? null,
        input.startDate ?? null,
        input.endDate !== undefined,
        input.isCurrent ?? null,
        input.endDate ?? null,
        input.summary ?? null,
        input.highlights ? JSON.stringify(input.highlights) : null,
        input.externalUrl !== undefined,
        input.externalUrl ?? null,
        input.editorialState ?? null,
        input.visible ?? null,
        input.sortOrder ?? null,
      ],
    );
    return res.rows[0] ?? null;
  }

  async reorderAdminExperiences(items: Array<{ id: string; sortOrder: number }>): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      for (const item of items) {
        await client.query(`UPDATE public.experiences SET sort_order = $2 WHERE id = $1`, [
          item.id,
          item.sortOrder,
        ]);
      }
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async deleteAdminExperience(id: string): Promise<boolean> {
    const res = await this.pool.query(`DELETE FROM public.experiences WHERE id = $1`, [id]);
    return (res.rowCount ?? 0) > 0;
  }

  async listAdminCertifications(): Promise<Array<Record<string, unknown>>> {
    if (await this.hasColumn('certifications', 'media_asset_id')) {
      try {
        const res = await this.pool.query(
          `SELECT c.id, c.title, c.issuer, c.classification,
                  c.issue_date::text AS "issueDate", c.expiry_date::text AS "expiryDate",
                  c.credential_id AS "credentialId", c.credential_url AS "credentialUrl",
                  c.media_asset_id AS "mediaAssetId",
                  m.public_url AS "imageUrl",
                  c.description, c.editorial_state AS "editorialState",
                  c.visible, c.sort_order AS "sortOrder", c.version,
                  c.created_at AS "createdAt", c.updated_at AS "updatedAt"
             FROM public.certifications c
             LEFT JOIN public.media_assets m ON m.id = c.media_asset_id AND m.status = 'ready'
            ORDER BY c.sort_order ASC, c.created_at ASC`,
        );
        return res.rows;
      } catch (err) {
        if (!isUndefinedColumnError(err)) throw err;
      }
    }
    const res = await this.pool.query(
      `SELECT id, title, issuer, classification,
              issue_date::text AS "issueDate", expiry_date::text AS "expiryDate",
              credential_id AS "credentialId", credential_url AS "credentialUrl",
              NULL::uuid AS "mediaAssetId",
              NULL::text AS "imageUrl",
              description, editorial_state AS "editorialState",
              visible, sort_order AS "sortOrder", version,
              created_at AS "createdAt", updated_at AS "updatedAt"
         FROM public.certifications
        ORDER BY sort_order ASC, created_at ASC`,
    );
    return res.rows;
  }

  async createAdminCertification(
    input: AdminCertificationCreate,
  ): Promise<Record<string, unknown>> {
    let createdId: string | undefined;
    if (await this.hasColumn('certifications', 'media_asset_id')) {
      try {
        const res = await this.pool.query<{ id: string }>(
          `INSERT INTO public.certifications (
             title, issuer, classification, issue_date, expiry_date,
             credential_id, credential_url, media_asset_id, description, editorial_state, visible, sort_order
           )
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
           RETURNING id`,
          [
            input.title,
            input.issuer,
            input.classification,
            input.issueDate ?? null,
            input.expiryDate ?? null,
            input.credentialId ?? null,
            input.credentialUrl ?? null,
            input.mediaAssetId ?? null,
            input.description,
            input.editorialState,
            input.visible,
            input.sortOrder,
          ],
        );
        createdId = res.rows[0]!.id;
      } catch (err) {
        if (!isUndefinedColumnError(err)) throw err;
      }
    }
    if (!createdId) {
      const res = await this.pool.query<{ id: string }>(
        `INSERT INTO public.certifications (
           title, issuer, classification, issue_date, expiry_date,
           credential_id, credential_url, description, editorial_state, visible, sort_order
         )
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
         RETURNING id`,
        [
          input.title,
          input.issuer,
          input.classification,
          input.issueDate ?? null,
          input.expiryDate ?? null,
          input.credentialId ?? null,
          input.credentialUrl ?? null,
          input.description,
          input.editorialState,
          input.visible,
          input.sortOrder,
        ],
      );
      createdId = res.rows[0]!.id;
    }
    const rows = await this.listAdminCertifications();
    return rows.find((r) => r.id === createdId)!;
  }

  async updateAdminCertification(
    id: string,
    input: AdminCertificationUpdate,
  ): Promise<Record<string, unknown> | null> {
    let updatedId: string | undefined;
    if (await this.hasColumn('certifications', 'media_asset_id')) {
      try {
        const res = await this.pool.query<{ id: string }>(
          `UPDATE public.certifications
              SET title = COALESCE($3, title),
                  issuer = COALESCE($4, issuer),
                  classification = COALESCE($5, classification),
                  issue_date = CASE WHEN $6::boolean THEN $7::date ELSE issue_date END,
                  expiry_date = CASE WHEN $8::boolean THEN $9::date ELSE expiry_date END,
                  credential_id = CASE WHEN $10::boolean THEN $11 ELSE credential_id END,
                  credential_url = CASE WHEN $12::boolean THEN $13 ELSE credential_url END,
                  media_asset_id = CASE WHEN $14::boolean THEN $15::uuid ELSE media_asset_id END,
                  description = COALESCE($16, description),
                  editorial_state = COALESCE($17, editorial_state),
                  visible = COALESCE($18, visible),
                  sort_order = COALESCE($19, sort_order),
                  version = version + 1
            WHERE id = $1 AND version = $2
            RETURNING id`,
          [
            id,
            input.version,
            input.title ?? null,
            input.issuer ?? null,
            input.classification ?? null,
            input.issueDate !== undefined,
            input.issueDate ?? null,
            input.expiryDate !== undefined,
            input.expiryDate ?? null,
            input.credentialId !== undefined,
            input.credentialId ?? null,
            input.credentialUrl !== undefined,
            input.credentialUrl ?? null,
            input.mediaAssetId !== undefined,
            input.mediaAssetId ?? null,
            input.description ?? null,
            input.editorialState ?? null,
            input.visible ?? null,
            input.sortOrder ?? null,
          ],
        );
        updatedId = res.rows[0]?.id;
        if (!updatedId) return null;
      } catch (err) {
        if (!isUndefinedColumnError(err)) throw err;
      }
    }
    if (!updatedId) {
      const res = await this.pool.query<{ id: string }>(
        `UPDATE public.certifications
            SET title = COALESCE($3, title),
                issuer = COALESCE($4, issuer),
                classification = COALESCE($5, classification),
                issue_date = CASE WHEN $6::boolean THEN $7::date ELSE issue_date END,
                expiry_date = CASE WHEN $8::boolean THEN $9::date ELSE expiry_date END,
                credential_id = CASE WHEN $10::boolean THEN $11 ELSE credential_id END,
                credential_url = CASE WHEN $12::boolean THEN $13 ELSE credential_url END,
                description = COALESCE($14, description),
                editorial_state = COALESCE($15, editorial_state),
                visible = COALESCE($16, visible),
                sort_order = COALESCE($17, sort_order),
                version = version + 1
          WHERE id = $1 AND version = $2
          RETURNING id`,
        [
          id,
          input.version,
          input.title ?? null,
          input.issuer ?? null,
          input.classification ?? null,
          input.issueDate !== undefined,
          input.issueDate ?? null,
          input.expiryDate !== undefined,
          input.expiryDate ?? null,
          input.credentialId !== undefined,
          input.credentialId ?? null,
          input.credentialUrl !== undefined,
          input.credentialUrl ?? null,
          input.description ?? null,
          input.editorialState ?? null,
          input.visible ?? null,
          input.sortOrder ?? null,
        ],
      );
      updatedId = res.rows[0]?.id;
    }
    if (!updatedId) return null;
    const rows = await this.listAdminCertifications();
    return rows.find((r) => r.id === id) ?? null;
  }

  async reorderAdminCertifications(items: Array<{ id: string; sortOrder: number }>): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      for (const item of items) {
        await client.query(`UPDATE public.certifications SET sort_order = $2 WHERE id = $1`, [
          item.id,
          item.sortOrder,
        ]);
      }
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async deleteAdminCertification(id: string): Promise<boolean> {
    const res = await this.pool.query(`DELETE FROM public.certifications WHERE id = $1`, [id]);
    return (res.rowCount ?? 0) > 0;
  }

  async getAdminSiteSettings(): Promise<Record<string, unknown>> {
    const res = await this.pool.query<{ key: string; value_json: Record<string, unknown> }>(
      `SELECT key, value_json
         FROM public.site_settings
        WHERE key IN ('availability', 'email_ack', 'announcement', 'resume', 'runtime_controls', 'analytics_config', 'admin_preferences')`,
    );
    const map: Record<string, unknown> = {
      availability: { enabled: false, label: 'Open to Full-Stack Opportunities' },
      emailAck: { enabled: true },
      announcement: { enabled: false, text: '', href: '' },
      resume: { activeMediaId: null, url: null, updatedAt: null },
      runtimeControls: {
        resendInboundEnabled: false,
        gmailIntegrationEnabled: false,
        crossSiteCookieMode: false,
        inlineOutboxPoller: false,
      },
      analyticsConfig: {
        enabled: true,
        respectDnt: true,
      },
      adminPreferences: {
        displayTimezone: 'Asia/Kolkata',
        reducedMotionOverride: 'system',
        notifyOnEnquiry: true,
        notifyOnSecurityAlert: true,
        compactDensity: false,
      },
    };
    for (const row of res.rows) {
      if (row.key === 'email_ack') {
        map.emailAck = row.value_json;
      } else if (row.key === 'runtime_controls') {
        map.runtimeControls = {
          ...(map.runtimeControls as Record<string, unknown>),
          ...row.value_json,
        };
      } else if (row.key === 'analytics_config') {
        map.analyticsConfig = {
          ...(map.analyticsConfig as Record<string, unknown>),
          ...row.value_json,
        };
      } else if (row.key === 'admin_preferences') {
        map.adminPreferences = {
          ...(map.adminPreferences as Record<string, unknown>),
          ...row.value_json,
        };
      } else {
        map[row.key] = row.value_json;
      }
    }
    return map;
  }

  async updateAdminSiteSettings(input: {
    availability?: { enabled: boolean; label: string } | undefined;
    emailAck?: { enabled: boolean } | undefined;
    announcement?: { enabled: boolean; text: string; href: string } | undefined;
    runtimeControls?:
      | {
          resendInboundEnabled: boolean;
          gmailIntegrationEnabled: boolean;
          crossSiteCookieMode: boolean;
          inlineOutboxPoller: boolean;
        }
      | undefined;
    analyticsConfig?: { enabled: boolean; respectDnt: boolean } | undefined;
    adminPreferences?:
      | {
          displayTimezone: string;
          reducedMotionOverride: 'system' | 'reduce' | 'no-preference';
          notifyOnEnquiry: boolean;
          notifyOnSecurityAlert: boolean;
          compactDensity: boolean;
        }
      | undefined;
  }): Promise<Record<string, unknown>> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      if (input.availability !== undefined) {
        await client.query(
          `INSERT INTO public.site_settings (key, value_json)
           VALUES ('availability', $1::jsonb)
           ON CONFLICT (key) DO UPDATE SET value_json = EXCLUDED.value_json, version = public.site_settings.version + 1`,
          [JSON.stringify(input.availability)],
        );
      }
      if (input.emailAck !== undefined) {
        await client.query(
          `INSERT INTO public.site_settings (key, value_json)
           VALUES ('email_ack', $1::jsonb)
           ON CONFLICT (key) DO UPDATE SET value_json = EXCLUDED.value_json, version = public.site_settings.version + 1`,
          [JSON.stringify(input.emailAck)],
        );
      }
      if (input.announcement !== undefined) {
        await client.query(
          `INSERT INTO public.site_settings (key, value_json)
           VALUES ('announcement', $1::jsonb)
           ON CONFLICT (key) DO UPDATE SET value_json = EXCLUDED.value_json, version = public.site_settings.version + 1`,
          [JSON.stringify(input.announcement)],
        );
      }
      if (input.runtimeControls !== undefined) {
        await client.query(
          `INSERT INTO public.site_settings (key, value_json)
           VALUES ('runtime_controls', $1::jsonb)
           ON CONFLICT (key) DO UPDATE SET value_json = EXCLUDED.value_json, version = public.site_settings.version + 1`,
          [JSON.stringify(input.runtimeControls)],
        );
      }
      if (input.analyticsConfig !== undefined) {
        await client.query(
          `INSERT INTO public.site_settings (key, value_json)
           VALUES ('analytics_config', $1::jsonb)
           ON CONFLICT (key) DO UPDATE SET value_json = EXCLUDED.value_json, version = public.site_settings.version + 1`,
          [JSON.stringify(input.analyticsConfig)],
        );
      }
      if (input.adminPreferences !== undefined) {
        await client.query(
          `INSERT INTO public.site_settings (key, value_json)
           VALUES ('admin_preferences', $1::jsonb)
           ON CONFLICT (key) DO UPDATE SET value_json = EXCLUDED.value_json, version = public.site_settings.version + 1`,
          [JSON.stringify(input.adminPreferences)],
        );
      }
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
    return this.getAdminSiteSettings();
  }

  async recordWebhookEventIfNew(input: {
    provider: 'resend' | 'gmail';
    providerEventId: string;
    eventType: string;
    summaryJson: Record<string, unknown>;
  }): Promise<{ inserted: boolean; id: string | null }> {
    const res = await this.pool.query<{ id: string }>(
      `INSERT INTO public.webhook_events (provider, provider_event_id, event_type, summary_json)
       VALUES ($1, $2, $3, $4::jsonb)
       ON CONFLICT (provider, provider_event_id) DO NOTHING
       RETURNING id`,
      [input.provider, input.providerEventId, input.eventType, JSON.stringify(input.summaryJson)],
    );
    const row = res.rows[0];
    return {
      inserted: Boolean(row),
      id: row?.id ?? null,
    };
  }

  async claimOutboxEvents(
    workerId: string,
    limit: number,
    leaseSeconds: number,
  ): Promise<OutboxEventRecord[]> {
    const res = await this.pool.query<{
      id: string;
      event_type: string;
      aggregate_type: string;
      aggregate_id: string;
      idempotency_key: string;
      payload: Record<string, unknown>;
      status: string;
      attempt_count: number;
      max_attempts: number;
    }>(`SELECT * FROM app_private.claim_outbox_events($1, $2, $3)`, [
      workerId,
      limit,
      leaseSeconds,
    ]);
    return res.rows.map((r) => ({
      id: r.id,
      eventType: r.event_type,
      aggregateType: r.aggregate_type,
      aggregateId: r.aggregate_id,
      idempotencyKey: r.idempotency_key,
      payload: r.payload,
      status: r.status,
      attemptCount: r.attempt_count,
      maxAttempts: r.max_attempts,
    }));
  }

  async completeOutboxEvent(outboxId: string): Promise<void> {
    await this.pool.query(
      `UPDATE public.outbox_events
          SET status = 'completed',
              processed_at = now(),
              leased_until = NULL,
              leased_by = NULL
        WHERE id = $1`,
      [outboxId],
    );
  }

  async failOutboxEvent(
    outboxId: string,
    errorSummary: string,
    nextAvailableAt: Date | null,
    deadLetter: boolean,
  ): Promise<void> {
    await this.pool.query(
      `UPDATE public.outbox_events
          SET status = $2,
              last_error = $3,
              available_at = COALESCE($4::timestamptz, available_at),
              leased_until = NULL,
              leased_by = NULL
        WHERE id = $1`,
      [
        outboxId,
        deadLetter ? 'dead_letter' : 'pending',
        errorSummary.slice(0, 500),
        nextAvailableAt?.toISOString() ?? null,
      ],
    );
  }

  async enqueueOutboxEvent(input: {
    eventType: string;
    aggregateType: string;
    aggregateId: string;
    idempotencyKey: string;
    payload: Record<string, unknown>;
  }): Promise<void> {
    await this.pool.query(
      `INSERT INTO public.outbox_events (
         event_type, aggregate_type, aggregate_id, idempotency_key, payload
       )
       VALUES ($1, $2, $3, $4, $5::jsonb)
       ON CONFLICT (idempotency_key) DO NOTHING`,
      [
        input.eventType,
        input.aggregateType,
        input.aggregateId,
        input.idempotencyKey,
        JSON.stringify(input.payload),
      ],
    );
  }

  // Phase 6: R2 Media Library & Resume Versioning
  async getMediaUsageSummary(): Promise<{
    totalReadyBytes: number;
    publicBytes: number;
    privateBytes: number;
    totalAssets: number;
    abandonedIntents: number;
  }> {
    const res = await this.pool.query<{
      totalReadyBytes: string;
      publicBytes: string;
      privateBytes: string;
      totalAssets: number;
      abandonedIntents: number;
    }>(
      `SELECT
         COALESCE(sum(size_bytes) FILTER (WHERE status = 'ready'), 0)::text AS "totalReadyBytes",
         COALESCE(sum(size_bytes) FILTER (WHERE status = 'ready' AND bucket_scope = 'public'), 0)::text AS "publicBytes",
         COALESCE(sum(size_bytes) FILTER (WHERE status = 'ready' AND bucket_scope = 'private'), 0)::text AS "privateBytes",
         count(*) FILTER (WHERE status IN ('ready', 'trashed'))::int AS "totalAssets",
         (SELECT count(*)::int FROM public.media_upload_intents WHERE status IN ('initiated', 'uploading') AND expires_at < now()) AS "abandonedIntents"
       FROM public.media_assets`,
    );
    const row = res.rows[0]!;
    return {
      totalReadyBytes: Number(row.totalReadyBytes),
      publicBytes: Number(row.publicBytes),
      privateBytes: Number(row.privateBytes),
      totalAssets: row.totalAssets,
      abandonedIntents: row.abandonedIntents,
    };
  }

  async listMediaAssets(filters: {
    bucketScope?: 'public' | 'private';
    kind?: string;
    status?: string;
    search?: string;
    limit?: number;
  }): Promise<Array<Record<string, unknown>>> {
    const conditions: string[] = [];
    const params: unknown[] = [];

    if (filters.bucketScope) {
      params.push(filters.bucketScope);
      conditions.push(`bucket_scope = $${params.length}`);
    }
    if (filters.kind) {
      params.push(filters.kind);
      conditions.push(`kind = $${params.length}`);
    }
    if (filters.status) {
      params.push(filters.status);
      conditions.push(`status = $${params.length}`);
    } else {
      conditions.push(`status IN ('ready', 'trashed')`);
    }
    if (filters.search) {
      params.push(`%${filters.search}%`);
      conditions.push(
        `(display_filename ILIKE $${params.length} OR alt_text ILIKE $${params.length})`,
      );
    }

    params.push(filters.limit ?? 100);
    const whereSql = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const res = await this.pool.query(
      `SELECT id, bucket_scope AS "bucketScope", bucket_name AS "bucketName",
              object_key AS "objectKey", public_url AS "publicUrl",
              original_filename AS "originalFilename", display_filename AS "displayFilename",
              declared_mime AS "declaredMime", detected_mime AS "detectedMime",
              kind, size_bytes::bigint AS "sizeBytes", original_bytes::bigint AS "originalBytes",
              checksum_sha256 AS "checksumSha256", width, height,
              duration_seconds::float8 AS "durationSeconds",
              alt_text AS "altText", compression_preset AS "compressionPreset",
              status, trashed_at AS "trashedAt", purge_after AS "purgeAfter",
              created_at AS "createdAt", updated_at AS "updatedAt"
         FROM public.media_assets
         ${whereSql}
        ORDER BY created_at DESC
        LIMIT $${params.length}`,
      params,
    );
    return res.rows.map((r) => ({
      ...r,
      sizeBytes: Number(r.sizeBytes),
      originalBytes: r.originalBytes !== null ? Number(r.originalBytes) : null,
    }));
  }

  async getMediaAssetById(id: string): Promise<Record<string, unknown> | null> {
    const res = await this.pool.query(
      `SELECT id, bucket_scope AS "bucketScope", bucket_name AS "bucketName",
              object_key AS "objectKey", public_url AS "publicUrl",
              original_filename AS "originalFilename", display_filename AS "displayFilename",
              declared_mime AS "declaredMime", detected_mime AS "detectedMime",
              kind, size_bytes::bigint AS "sizeBytes", original_bytes::bigint AS "originalBytes",
              checksum_sha256 AS "checksumSha256", width, height,
              duration_seconds::float8 AS "durationSeconds",
              alt_text AS "altText", compression_preset AS "compressionPreset",
              status, trashed_at AS "trashedAt", purge_after AS "purgeAfter",
              created_at AS "createdAt", updated_at AS "updatedAt"
         FROM public.media_assets
        WHERE id = $1
        LIMIT 1`,
      [id],
    );
    const row = res.rows[0];
    if (!row) return null;
    return {
      ...row,
      sizeBytes: Number(row.sizeBytes),
      originalBytes: row.originalBytes !== null ? Number(row.originalBytes) : null,
    };
  }

  async getMediaAssetReferences(id: string): Promise<{
    projectLinks: number;
    profileAvatars: number;
    experienceLogos: number;
    certifications: number;
    resumeVersions: number;
    total: number;
  }> {
    let row: {
      projectLinks: number;
      profileAvatars: number;
      experienceLogos: number;
      certifications: number;
      resumeVersions: number;
    } | null = null;
    if (await this.hasColumn('certifications', 'media_asset_id')) {
      try {
        const res = await this.pool.query<{
          projectLinks: number;
          profileAvatars: number;
          experienceLogos: number;
          certifications: number;
          resumeVersions: number;
        }>(
          `SELECT
             (SELECT count(*)::int FROM public.project_media WHERE media_asset_id = $1) AS "projectLinks",
             0::int AS "profileAvatars",
             (SELECT count(*)::int FROM public.experiences WHERE logo_media_id = $1) AS "experienceLogos",
             (SELECT count(*)::int FROM public.certifications WHERE media_asset_id = $1) AS "certifications",
             (SELECT count(*)::int FROM public.resume_versions WHERE media_asset_id = $1) AS "resumeVersions"`,
          [id],
        );
        row = res.rows[0]!;
      } catch (err) {
        if (!isUndefinedColumnError(err)) throw err;
      }
    }
    if (!row) {
      const res = await this.pool.query<{
        projectLinks: number;
        profileAvatars: number;
        experienceLogos: number;
        certifications: number;
        resumeVersions: number;
      }>(
        `SELECT
           (SELECT count(*)::int FROM public.project_media WHERE media_asset_id = $1) AS "projectLinks",
           0::int AS "profileAvatars",
           (SELECT count(*)::int FROM public.experiences WHERE logo_media_id = $1) AS "experienceLogos",
           0::int AS "certifications",
           (SELECT count(*)::int FROM public.resume_versions WHERE media_asset_id = $1) AS "resumeVersions"`,
        [id],
      );
      row = res.rows[0]!;
    }
    return {
      ...row,
      total:
        row.projectLinks +
        row.profileAvatars +
        row.experienceLogos +
        row.certifications +
        row.resumeVersions,
    };
  }

  async createMediaUploadIntent(input: {
    bucketScope: 'public' | 'private';
    objectKey: string;
    category: string;
    expectedMime: string;
    maxSizeBytes: number;
    checksumSha256: string;
    compressionPreset: string | null;
    isMultipart: boolean;
    r2UploadId: string | null;
    expiresAt: Date;
    createdBySessionId: string;
  }): Promise<Record<string, unknown>> {
    const res = await this.pool.query(
      `INSERT INTO public.media_upload_intents (
         bucket_scope, object_key, category, expected_mime, max_size_bytes,
         checksum_sha256, compression_preset, is_multipart, r2_upload_id,
         status, expires_at, created_by_session_id
       )
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'initiated',$10,$11)
       RETURNING id, bucket_scope AS "bucketScope", object_key AS "objectKey",
                 category, expected_mime AS "expectedMime", max_size_bytes::bigint AS "maxSizeBytes",
                 checksum_sha256 AS "checksumSha256", compression_preset AS "compressionPreset",
                 is_multipart AS "isMultipart", r2_upload_id AS "r2UploadId",
                 status, expires_at AS "expiresAt", created_at AS "createdAt"`,
      [
        input.bucketScope,
        input.objectKey,
        input.category,
        input.expectedMime,
        input.maxSizeBytes,
        input.checksumSha256,
        input.compressionPreset,
        input.isMultipart,
        input.r2UploadId,
        input.expiresAt.toISOString(),
        input.createdBySessionId,
      ],
    );
    const row = res.rows[0]!;
    return { ...row, maxSizeBytes: Number(row.maxSizeBytes) };
  }

  async getMediaUploadIntentById(id: string): Promise<Record<string, unknown> | null> {
    const res = await this.pool.query(
      `SELECT id, bucket_scope AS "bucketScope", object_key AS "objectKey",
              category, expected_mime AS "expectedMime", max_size_bytes::bigint AS "maxSizeBytes",
              actual_size_bytes::bigint AS "actualSizeBytes", checksum_sha256 AS "checksumSha256",
              compression_preset AS "compressionPreset", is_multipart AS "isMultipart",
              r2_upload_id AS "r2UploadId", status, expires_at AS "expiresAt",
              completed_asset_id AS "completedAssetId", created_at AS "createdAt"
         FROM public.media_upload_intents
        WHERE id = $1
        LIMIT 1`,
      [id],
    );
    const row = res.rows[0];
    if (!row) return null;
    return {
      ...row,
      maxSizeBytes: Number(row.maxSizeBytes),
      actualSizeBytes: row.actualSizeBytes !== null ? Number(row.actualSizeBytes) : null,
    };
  }

  async updateMediaUploadIntentStatus(
    id: string,
    status: 'expired' | 'aborted' | 'failed',
  ): Promise<void> {
    await this.pool.query(`UPDATE public.media_upload_intents SET status = $2 WHERE id = $1`, [
      id,
      status,
    ]);
  }

  async completeMediaUploadIntentAtomic(input: {
    intentId: string;
    bucketScope: 'public' | 'private';
    bucketName: string;
    objectKey: string;
    publicUrl: string | null;
    originalFilename: string;
    displayFilename: string;
    declaredMime: string;
    detectedMime: string;
    kind: string;
    sizeBytes: number;
    originalBytes: number | null;
    checksumSha256: string;
    width: number | null;
    height: number | null;
    durationSeconds: number | null;
    altText: string;
    compressionPreset: string | null;
    uploadedBy: string;
  }): Promise<Record<string, unknown>> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const assetRes = await client.query(
        `INSERT INTO public.media_assets (
           bucket_scope, bucket_name, object_key, public_url,
           original_filename, display_filename, declared_mime, detected_mime,
           kind, size_bytes, original_bytes, checksum_sha256,
           width, height, duration_seconds, alt_text, compression_preset,
           status, uploaded_by
         )
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,'ready',$18)
         RETURNING id, bucket_scope AS "bucketScope", bucket_name AS "bucketName",
                   object_key AS "objectKey", public_url AS "publicUrl",
                   original_filename AS "originalFilename", display_filename AS "displayFilename",
                   declared_mime AS "declaredMime", detected_mime AS "detectedMime",
                   kind, size_bytes::bigint AS "sizeBytes", original_bytes::bigint AS "originalBytes",
                   checksum_sha256 AS "checksumSha256", width, height,
                   duration_seconds::float8 AS "durationSeconds",
                   alt_text AS "altText", compression_preset AS "compressionPreset",
                   status, created_at AS "createdAt", updated_at AS "updatedAt"`,
        [
          input.bucketScope,
          input.bucketName,
          input.objectKey,
          input.bucketScope === 'public' ? input.publicUrl : null,
          input.originalFilename,
          input.displayFilename,
          input.declaredMime,
          input.detectedMime,
          input.kind,
          input.sizeBytes,
          input.originalBytes,
          input.checksumSha256,
          input.width,
          input.height,
          input.durationSeconds,
          input.altText,
          input.compressionPreset,
          input.uploadedBy,
        ],
      );
      const asset = assetRes.rows[0]!;
      await client.query(
        `UPDATE public.media_upload_intents
            SET status = 'completed',
                actual_size_bytes = $2,
                completed_asset_id = $3
          WHERE id = $1`,
        [input.intentId, input.sizeBytes, asset.id],
      );
      await client.query('COMMIT');
      return {
        ...asset,
        sizeBytes: Number(asset.sizeBytes),
        originalBytes: asset.originalBytes !== null ? Number(asset.originalBytes) : null,
      };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async updateMediaAssetMetadata(
    id: string,
    input: MediaAssetUpdateRequest,
  ): Promise<Record<string, unknown> | null> {
    const res = await this.pool.query(
      `UPDATE public.media_assets
          SET alt_text = COALESCE($2, alt_text),
              display_filename = COALESCE($3, display_filename)
        WHERE id = $1
        RETURNING id, bucket_scope AS "bucketScope", bucket_name AS "bucketName",
                  object_key AS "objectKey", public_url AS "publicUrl",
                  display_filename AS "displayFilename", kind,
                  size_bytes::bigint AS "sizeBytes", alt_text AS "altText", status`,
      [id, input.altText ?? null, input.displayFilename ?? null],
    );
    const row = res.rows[0];
    if (!row) return null;
    return { ...row, sizeBytes: Number(row.sizeBytes) };
  }

  async trashMediaAsset(id: string): Promise<Record<string, unknown> | null> {
    const res = await this.pool.query(
      `UPDATE public.media_assets
          SET status = 'trashed',
              trashed_at = now(),
              purge_after = now() + interval '14 days'
        WHERE id = $1 AND status = 'ready'
        RETURNING id, status, trashed_at AS "trashedAt", purge_after AS "purgeAfter"`,
      [id],
    );
    return res.rows[0] ?? null;
  }

  async restoreMediaAsset(id: string): Promise<Record<string, unknown> | null> {
    const res = await this.pool.query(
      `UPDATE public.media_assets
          SET status = 'ready',
              trashed_at = NULL,
              purge_after = NULL
        WHERE id = $1 AND status = 'trashed'
        RETURNING id, status`,
      [id],
    );
    return res.rows[0] ?? null;
  }

  async purgeMediaAsset(id: string): Promise<boolean> {
    const res = await this.pool.query(`DELETE FROM public.media_assets WHERE id = $1`, [id]);
    return (res.rowCount ?? 0) > 0;
  }

  async listProjectMedia(projectId: string): Promise<Array<Record<string, unknown>>> {
    const res = await this.pool.query(
      `SELECT pm.id, pm.project_id AS "projectId", pm.media_asset_id AS "mediaAssetId",
              pm.role, pm.caption, pm.alt_text AS "altText", pm.sort_order AS "sortOrder",
              m.public_url AS "publicUrl", m.display_filename AS "displayFilename",
              m.kind, m.status
         FROM public.project_media pm
         JOIN public.media_assets m ON m.id = pm.media_asset_id
        WHERE pm.project_id = $1
        ORDER BY pm.sort_order ASC, pm.created_at ASC`,
      [projectId],
    );
    return res.rows;
  }

  async attachProjectMedia(
    projectId: string,
    input: ProjectMediaAttachRequest,
  ): Promise<Record<string, unknown>> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      if (input.role === 'cover') {
        await client.query(
          `DELETE FROM public.project_media WHERE project_id = $1 AND role = 'cover'`,
          [projectId],
        );
      }
      const res = await client.query(
        `INSERT INTO public.project_media (
           project_id, media_asset_id, role, caption, alt_text, sort_order
         )
         VALUES ($1,$2,$3,$4,$5,$6)
         ON CONFLICT (project_id, media_asset_id, role) DO UPDATE
           SET caption = EXCLUDED.caption,
               alt_text = EXCLUDED.alt_text,
               sort_order = EXCLUDED.sort_order
         RETURNING id, project_id AS "projectId", media_asset_id AS "mediaAssetId",
                   role, caption, alt_text AS "altText", sort_order AS "sortOrder"`,
        [projectId, input.mediaAssetId, input.role, input.caption, input.altText, input.sortOrder],
      );
      await client.query('COMMIT');
      return res.rows[0]!;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async detachProjectMedia(
    projectId: string,
    mediaAssetId: string,
    role: string,
  ): Promise<boolean> {
    const res = await this.pool.query(
      `DELETE FROM public.project_media
        WHERE project_id = $1 AND media_asset_id = $2 AND role = $3`,
      [projectId, mediaAssetId, role],
    );
    return (res.rowCount ?? 0) > 0;
  }

  async listResumeVersions(): Promise<Array<Record<string, unknown>>> {
    const res = await this.pool.query(
      `SELECT rv.id, rv.media_asset_id AS "mediaAssetId", rv.version_label AS "versionLabel",
              rv.is_active AS "isActive", rv.published_at AS "publishedAt", rv.created_at AS "createdAt",
              m.display_filename AS "displayFilename", m.public_url AS "publicUrl",
              m.size_bytes::bigint AS "sizeBytes"
         FROM public.resume_versions rv
         JOIN public.media_assets m ON m.id = rv.media_asset_id
        ORDER BY rv.created_at DESC`,
    );
    return res.rows.map((r) => ({ ...r, sizeBytes: Number(r.sizeBytes) }));
  }

  async activateResumeVersion(input: {
    mediaAssetId: string;
    versionLabel: string;
    actorAdminId: string;
  }): Promise<Record<string, unknown>> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const assetRes = await client.query<{
        id: string;
        bucket_scope: string;
        kind: string;
        status: string;
        public_url: string | null;
      }>(
        `SELECT id, bucket_scope, kind, status, public_url
           FROM public.media_assets
          WHERE id = $1
          LIMIT 1`,
        [input.mediaAssetId],
      );
      const asset = assetRes.rows[0];
      if (
        !asset ||
        asset.bucket_scope !== 'public' ||
        asset.kind !== 'pdf' ||
        asset.status !== 'ready'
      ) {
        throw new Error('RESUME_ASSET_INVALID');
      }

      await client.query(
        `UPDATE public.resume_versions SET is_active = false WHERE is_active = true`,
      );

      const rvRes = await client.query(
        `INSERT INTO public.resume_versions (
           media_asset_id, version_label, is_active, uploaded_by, published_at
         )
         VALUES ($1,$2,true,$3,now())
         RETURNING id, media_asset_id AS "mediaAssetId", version_label AS "versionLabel",
                   is_active AS "isActive", published_at AS "publishedAt", created_at AS "createdAt"`,
        [input.mediaAssetId, input.versionLabel, input.actorAdminId],
      );
      const rv = rvRes.rows[0]!;

      const resumeSetting = {
        activeMediaId: asset.id,
        url: asset.public_url,
        versionLabel: input.versionLabel,
        updatedAt: rv.publishedAt,
      };
      await client.query(
        `INSERT INTO public.site_settings (key, value_json)
         VALUES ('resume', $1::jsonb)
         ON CONFLICT (key) DO UPDATE SET value_json = EXCLUDED.value_json, version = public.site_settings.version + 1`,
        [JSON.stringify(resumeSetting)],
      );

      await client.query(
        `INSERT INTO public.outbox_events (
           event_type, aggregate_type, aggregate_id, idempotency_key, payload
         )
         VALUES ('cms.revalidated', 'resume', $1, $2, $3::jsonb)`,
        [
          rv.id,
          `cms.revalidated:resume:${rv.id}`,
          JSON.stringify({ scope: 'resume', versionLabel: input.versionLabel }),
        ],
      );

      await client.query('COMMIT');
      return { ...rv, url: asset.public_url };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async listExpiredMediaIntents(limit: number): Promise<Array<Record<string, unknown>>> {
    const res = await this.pool.query(
      `SELECT id, bucket_scope AS "bucketScope", object_key AS "objectKey",
              is_multipart AS "isMultipart", r2_upload_id AS "r2UploadId",
              expires_at AS "expiresAt"
         FROM public.media_upload_intents
        WHERE status IN ('initiated', 'uploading')
          AND expires_at < now()
        ORDER BY expires_at ASC
        LIMIT $1`,
      [limit],
    );
    return res.rows;
  }

  async listTrackedMediaObjectKeys(): Promise<{
    publicKeys: Set<string>;
    privateKeys: Set<string>;
    readyAssets: Array<{
      id: string;
      bucketScope: 'public' | 'private';
      objectKey: string;
      displayFilename: string;
    }>;
  }> {
    const publicKeys = new Set<string>();
    const privateKeys = new Set<string>();
    const readyAssets: Array<{
      id: string;
      bucketScope: 'public' | 'private';
      objectKey: string;
      displayFilename: string;
    }> = [];

    const assetsRes = await this.pool.query<{
      id: string;
      bucket_scope: 'public' | 'private';
      object_key: string;
      display_filename: string;
      status: string;
    }>(
      `SELECT id, bucket_scope, object_key, display_filename, status
         FROM public.media_assets
        WHERE status IN ('ready', 'trashed')`,
    );
    for (const row of assetsRes.rows) {
      if (row.bucket_scope === 'private') privateKeys.add(row.object_key);
      else publicKeys.add(row.object_key);
      if (row.status === 'ready') {
        readyAssets.push({
          id: row.id,
          bucketScope: row.bucket_scope,
          objectKey: row.object_key,
          displayFilename: row.display_filename,
        });
      }
    }

    const intentsRes = await this.pool.query<{
      bucket_scope: 'public' | 'private';
      object_key: string;
    }>(
      `SELECT bucket_scope, object_key
         FROM public.media_upload_intents
        WHERE status IN ('initiated', 'uploading')
          AND expires_at > now()`,
    );
    for (const row of intentsRes.rows) {
      if (row.bucket_scope === 'private') privateKeys.add(row.object_key);
      else publicKeys.add(row.object_key);
    }

    return { publicKeys, privateKeys, readyAssets };
  }

  // Phase 7: Contact Enquiries & Resend Portfolio Mail
  async listAdminEnquiries(filters: {
    status?: string;
    search?: string;
    limit?: number;
  }): Promise<Array<Record<string, unknown>>> {
    const clauses: string[] = [];
    const params: unknown[] = [];

    if (filters.status && filters.status !== 'all') {
      params.push(filters.status);
      clauses.push(`e.status = $${params.length}`);
    }
    if (filters.search) {
      params.push(`%${filters.search}%`);
      const p = `$${params.length}`;
      clauses.push(
        `(e.name ILIKE ${p} OR e.email ILIKE ${p} OR e.subject ILIKE ${p} OR e.purpose ILIKE ${p} OR e.message ILIKE ${p})`,
      );
    }

    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const limit = Math.min(Math.max(filters.limit ?? 50, 1), 100);
    params.push(limit);

    const res = await this.pool.query(
      `SELECT e.id, e.name, e.email, e.purpose, e.subject, e.company, e.message,
              e.status, e.source_page AS "sourcePage", e.referrer_host AS "referrerHost",
              e.admin_notes AS "adminNotes", e.read_at AS "readAt", e.replied_at AS "repliedAt",
              e.created_at AS "createdAt", e.updated_at AS "updatedAt",
              o.id AS "notificationJobId", o.status AS "notificationStatus",
              o.last_error AS "notificationError",
              (SELECT count(*)::int FROM public.email_messages m WHERE m.enquiry_id = e.id AND m.direction = 'outbound') AS "outboundCount"
         FROM public.contact_enquiries e
         LEFT JOIN public.outbox_events o
           ON o.aggregate_type = 'contact_enquiry' AND o.aggregate_id = e.id::text AND o.event_type = 'contact.submitted'
         ${where}
        ORDER BY e.created_at DESC
        LIMIT $${params.length}`,
      params,
    );
    return res.rows;
  }

  async getAdminEnquiryDetail(id: string): Promise<Record<string, unknown> | null> {
    const res = await this.pool.query(
      `SELECT e.id, e.name, e.email, e.purpose, e.subject, e.company, e.message,
              e.status, e.source_page AS "sourcePage", e.referrer_host AS "referrerHost",
              e.admin_notes AS "adminNotes", e.read_at AS "readAt", e.replied_at AS "repliedAt",
              e.created_at AS "createdAt", e.updated_at AS "updatedAt",
              o.id AS "notificationJobId", o.status AS "notificationStatus",
              o.attempt_count AS "notificationAttempts", o.last_error AS "notificationError"
         FROM public.contact_enquiries e
         LEFT JOIN public.outbox_events o
           ON o.aggregate_type = 'contact_enquiry' AND o.aggregate_id = e.id::text AND o.event_type = 'contact.submitted'
        WHERE e.id = $1
        LIMIT 1`,
      [id],
    );
    const enquiry = res.rows[0];
    if (!enquiry) return null;

    const [messagesRes, auditRes] = await Promise.all([
      this.pool.query(
        `SELECT id, thread_id AS "threadId", provider, provider_message_id AS "providerMessageId",
                direction, from_email AS "fromEmail", to_emails AS "toEmails", reply_to AS "replyTo",
                subject, body_text AS "bodyText", delivery_status AS "deliveryStatus",
                is_read AS "isRead", sent_at AS "sentAt", received_at AS "receivedAt",
                created_at AS "createdAt"
           FROM public.email_messages
          WHERE enquiry_id = $1
          ORDER BY created_at DESC`,
        [id],
      ),
      this.pool.query(
        `SELECT id, action, result, created_at AS "createdAt", metadata AS "metadataJson"
           FROM public.admin_audit_logs
          WHERE target_type = 'contact_enquiries' AND target_id = $1
          ORDER BY created_at DESC
          LIMIT 25`,
        [id],
      ),
    ]);

    return {
      ...enquiry,
      messages: messagesRes.rows,
      auditTrail: auditRes.rows,
    };
  }

  async updateAdminEnquiry(
    id: string,
    updates: { status?: string; adminNotes?: string },
  ): Promise<Record<string, unknown> | null> {
    const sets: string[] = [];
    const params: unknown[] = [id];

    if (updates.status !== undefined) {
      params.push(updates.status);
      sets.push(`status = $${params.length}`);
      if (updates.status === 'read') {
        sets.push(`read_at = COALESCE(read_at, now())`);
      } else if (updates.status === 'replied') {
        sets.push(`read_at = COALESCE(read_at, now())`);
        sets.push(`replied_at = COALESCE(replied_at, now())`);
      }
    }
    if (updates.adminNotes !== undefined) {
      params.push(updates.adminNotes);
      sets.push(`admin_notes = $${params.length}`);
    }
    if (sets.length === 0) {
      return this.getAdminEnquiryDetail(id);
    }

    const res = await this.pool.query(
      `UPDATE public.contact_enquiries
          SET ${sets.join(', ')}
        WHERE id = $1
      RETURNING id, status, admin_notes AS "adminNotes", read_at AS "readAt",
                replied_at AS "repliedAt", updated_at AS "updatedAt"`,
      params,
    );
    return res.rows[0] ?? null;
  }

  async exportAdminEnquiries(options: {
    includeSpam?: boolean;
  }): Promise<Array<Record<string, unknown>>> {
    const where = options.includeSpam ? '' : `WHERE status <> 'spam'`;
    const res = await this.pool.query(
      `SELECT id, name, email, purpose, subject, company, message, status,
              source_page AS "sourcePage", admin_notes AS "adminNotes",
              read_at AS "readAt", replied_at AS "repliedAt", created_at AS "createdAt"
         FROM public.contact_enquiries
         ${where}
        ORDER BY created_at DESC
        LIMIT 1000`,
    );
    return res.rows;
  }

  async recordEmailMessage(input: {
    threadId?: string | null;
    provider: 'resend' | 'gmail';
    providerMessageId?: string | null;
    direction: 'inbound' | 'outbound';
    fromEmail: string;
    toEmails: string[];
    replyTo?: string | null;
    subject: string;
    bodyText: string;
    sanitizedHtml: string;
    deliveryStatus: string;
    isRead?: boolean;
    enquiryId?: string | null;
    sentAt?: Date | null;
    receivedAt?: Date | null;
  }): Promise<Record<string, unknown>> {
    const res = await this.pool.query(
      `INSERT INTO public.email_messages (
         thread_id, provider, provider_message_id, direction, from_email, to_emails,
         reply_to, subject, body_text, sanitized_html, delivery_status, is_read,
         enquiry_id, sent_at, received_at
       )
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
       ON CONFLICT (provider, provider_message_id) WHERE provider_message_id IS NOT NULL DO UPDATE
         SET delivery_status = EXCLUDED.delivery_status
       RETURNING id, thread_id AS "threadId", provider, provider_message_id AS "providerMessageId",
                 direction, from_email AS "fromEmail", to_emails AS "toEmails",
                 reply_to AS "replyTo", subject, body_text AS "bodyText",
                 delivery_status AS "deliveryStatus", is_read AS "isRead",
                 enquiry_id AS "enquiryId", sent_at AS "sentAt", received_at AS "receivedAt",
                 created_at AS "createdAt"`,
      [
        input.threadId ?? null,
        input.provider,
        input.providerMessageId ?? null,
        input.direction,
        input.fromEmail,
        input.toEmails,
        input.replyTo ?? null,
        input.subject,
        input.bodyText,
        input.sanitizedHtml,
        input.deliveryStatus,
        input.isRead ?? input.direction === 'outbound',
        input.enquiryId ?? null,
        input.sentAt ?? null,
        input.receivedAt ?? null,
      ],
    );
    return res.rows[0]!;
  }

  async updateEmailDeliveryStatusByProviderId(
    provider: 'resend' | 'gmail',
    providerMessageId: string,
    deliveryStatus: string,
  ): Promise<boolean> {
    if (!providerMessageId) return false;
    const res = await this.pool.query(
      `UPDATE public.email_messages
          SET delivery_status = $3
        WHERE provider = $1 AND provider_message_id = $2`,
      [provider, providerMessageId, deliveryStatus],
    );
    return (res.rowCount ?? 0) > 0;
  }

  async recordInboundResendEmail(input: {
    providerMessageId: string;
    inReplyToHeader?: string | null;
    fromEmail: string;
    toEmails: string[];
    replyTo?: string | null;
    subject: string;
    bodyText: string;
    sanitizedHtml: string;
    receivedAt: Date;
    attachments: Array<{
      providerAttachmentId: string;
      filename: string;
      mimeType: string;
      sizeBytes: number;
      mediaAssetId?: string | null;
    }>;
  }): Promise<Record<string, unknown>> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');

      const cleanMsgId = input.providerMessageId.replace(/^<|>$/g, '').trim();

      // Deduplicate immediately if message already persisted
      const existing = await client.query(
        `SELECT id, thread_id AS "threadId", provider, provider_message_id AS "providerMessageId",
                direction, from_email AS "fromEmail", to_emails AS "toEmails", subject
           FROM public.email_messages
          WHERE provider = 'resend' AND provider_message_id = $1
          LIMIT 1`,
        [cleanMsgId],
      );
      if (existing.rows[0]) {
        await client.query('COMMIT');
        return existing.rows[0];
      }

      // Link to an existing thread ONLY if provider In-Reply-To / parent reference matches a real stored message
      let threadId: string | null = null;
      let enquiryId: string | null = null;
      const refCandidate = input.inReplyToHeader?.replace(/^<|>$/g, '').split(/\s+/)[0]?.trim();
      if (refCandidate) {
        const parentRes = await client.query<{
          thread_id: string | null;
          enquiry_id: string | null;
        }>(
          `SELECT thread_id, enquiry_id
             FROM public.email_messages
            WHERE provider = 'resend'
              AND (provider_message_id = $1 OR provider_message_id = $2)
            LIMIT 1`,
          [refCandidate, refCandidate.split('@')[0] ?? refCandidate],
        );
        if (parentRes.rows[0]) {
          threadId = parentRes.rows[0].thread_id;
          enquiryId = parentRes.rows[0].enquiry_id;
        }
      }

      if (!threadId) {
        const tRes = await client.query<{ id: string }>(
          `INSERT INTO public.email_threads (
             provider, provider_thread_id, subject, enquiry_id, last_message_at
           )
           VALUES ('resend', $1, $2, $3, $4)
           ON CONFLICT (provider, provider_thread_id) WHERE provider_thread_id IS NOT NULL
           DO UPDATE SET last_message_at = GREATEST(public.email_threads.last_message_at, EXCLUDED.last_message_at)
           RETURNING id`,
          [cleanMsgId, input.subject, enquiryId, input.receivedAt],
        );
        threadId = tRes.rows[0]!.id;
      } else {
        await client.query(
          `UPDATE public.email_threads SET last_message_at = GREATEST(last_message_at, $2) WHERE id = $1`,
          [threadId, input.receivedAt],
        );
      }

      const msgRes = await client.query(
        `INSERT INTO public.email_messages (
           thread_id, provider, provider_message_id, direction, from_email, to_emails,
           reply_to, subject, body_text, sanitized_html, delivery_status, is_read,
           enquiry_id, received_at
         )
         VALUES ($1,'resend',$2,'inbound',$3,$4,$5,$6,$7,$8,'received',false,$9,$10)
         RETURNING id, thread_id AS "threadId", provider, provider_message_id AS "providerMessageId",
                   direction, from_email AS "fromEmail", to_emails AS "toEmails",
                   reply_to AS "replyTo", subject, body_text AS "bodyText",
                   sanitized_html AS "sanitizedHtml", delivery_status AS "deliveryStatus",
                   is_read AS "isRead", enquiry_id AS "enquiryId", received_at AS "receivedAt",
                   created_at AS "createdAt"`,
        [
          threadId,
          cleanMsgId,
          input.fromEmail,
          input.toEmails,
          input.replyTo ?? null,
          input.subject,
          input.bodyText,
          input.sanitizedHtml,
          enquiryId,
          input.receivedAt,
        ],
      );
      const insertedMsg = msgRes.rows[0]!;

      for (const att of input.attachments) {
        await client.query(
          `INSERT INTO public.email_attachments (
             message_id, provider_attachment_id, media_asset_id, filename, mime_type, size_bytes, scan_status
           )
           VALUES ($1,$2,$3,$4,$5,$6,$7)`,
          [
            insertedMsg.id,
            att.providerAttachmentId || null,
            att.mediaAssetId ?? null,
            att.filename,
            att.mimeType,
            Math.max(0, Math.floor(att.sizeBytes)),
            'clean',
          ],
        );
      }

      await client.query('COMMIT');
      return insertedMsg;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async updateWebhookEventStatus(
    webhookEventId: string,
    status: 'processed' | 'failed' | 'ignored',
    errorSummary?: string | null,
  ): Promise<void> {
    await this.pool.query(
      `UPDATE public.webhook_events
          SET status = $2,
              error_summary = $3,
              processed_at = CASE WHEN $2 IN ('processed', 'ignored') THEN now() ELSE processed_at END
        WHERE id = $1`,
      [webhookEventId, status, errorSummary ? errorSummary.slice(0, 500) : null],
    );
  }

  async listPortfolioMailMessages(filters: {
    direction?: 'all' | 'inbound' | 'outbound';
    search?: string;
    limit?: number;
  }): Promise<Array<Record<string, unknown>>> {
    const clauses: string[] = [`m.provider = 'resend'`];
    const params: unknown[] = [];

    if (filters.direction && filters.direction !== 'all') {
      params.push(filters.direction);
      clauses.push(`m.direction = $${params.length}`);
    }
    if (filters.search) {
      params.push(`%${filters.search}%`);
      const p = `$${params.length}`;
      clauses.push(
        `(m.subject ILIKE ${p} OR m.from_email ILIKE ${p} OR m.body_text ILIKE ${p} OR EXISTS (SELECT 1 FROM unnest(m.to_emails) t WHERE t ILIKE ${p}))`,
      );
    }

    const where = `WHERE ${clauses.join(' AND ')}`;
    const limit = Math.min(Math.max(filters.limit ?? 50, 1), 100);
    params.push(limit);

    const res = await this.pool.query(
      `SELECT m.id, m.thread_id AS "threadId", m.provider, m.provider_message_id AS "providerMessageId",
              m.direction, m.from_email AS "fromEmail", m.to_emails AS "toEmails", m.reply_to AS "replyTo",
              m.subject, left(m.body_text, 240) AS "previewText", m.delivery_status AS "deliveryStatus",
              m.is_read AS "isRead", m.enquiry_id AS "enquiryId",
              m.sent_at AS "sentAt", m.received_at AS "receivedAt", m.created_at AS "createdAt",
              (SELECT count(*)::int FROM public.email_attachments a WHERE a.message_id = m.id) AS "attachmentCount"
         FROM public.email_messages m
         ${where}
        ORDER BY COALESCE(m.received_at, m.sent_at, m.created_at) DESC
        LIMIT $${params.length}`,
      params,
    );
    return res.rows;
  }

  async getPortfolioMailMessage(id: string): Promise<Record<string, unknown> | null> {
    const res = await this.pool.query(
      `SELECT id, thread_id AS "threadId", provider, provider_message_id AS "providerMessageId",
              direction, from_email AS "fromEmail", to_emails AS "toEmails", reply_to AS "replyTo",
              subject, body_text AS "bodyText", sanitized_html AS "sanitizedHtml",
              delivery_status AS "deliveryStatus", is_read AS "isRead", enquiry_id AS "enquiryId",
              sent_at AS "sentAt", received_at AS "receivedAt", created_at AS "createdAt"
         FROM public.email_messages
        WHERE id = $1 AND provider = 'resend'
        LIMIT 1`,
      [id],
    );
    const msg = res.rows[0];
    if (!msg) return null;

    const attRes = await this.pool.query(
      `SELECT a.id, a.message_id AS "messageId", a.provider_attachment_id AS "providerAttachmentId",
              a.media_asset_id AS "mediaAssetId", a.filename, a.mime_type AS "mimeType",
              a.size_bytes AS "sizeBytes", a.scan_status AS "scanStatus", a.created_at AS "createdAt"
         FROM public.email_attachments a
        WHERE a.message_id = $1
        ORDER BY a.created_at ASC`,
      [id],
    );

    const threadMessagesRes = msg.threadId
      ? await this.pool.query(
          `SELECT id, direction, from_email AS "fromEmail", to_emails AS "toEmails",
                  subject, delivery_status AS "deliveryStatus",
                  COALESCE(received_at, sent_at, created_at) AS "timestamp"
             FROM public.email_messages
            WHERE thread_id = $1
            ORDER BY COALESCE(received_at, sent_at, created_at) ASC`,
          [msg.threadId],
        )
      : { rows: [] };

    return {
      ...msg,
      attachments: attRes.rows,
      threadMessages: threadMessagesRes.rows,
    };
  }

  async markPortfolioMailRead(
    id: string,
    isRead: boolean,
  ): Promise<Record<string, unknown> | null> {
    const res = await this.pool.query(
      `UPDATE public.email_messages
          SET is_read = $2
        WHERE id = $1 AND provider = 'resend'
      RETURNING id, is_read AS "isRead"`,
      [id, isRead],
    );
    return res.rows[0] ?? null;
  }

  async getPortfolioMailAttachmentById(attachmentId: string): Promise<{
    id: string;
    messageId: string;
    providerMessageId: string | null;
    providerAttachmentId: string | null;
    filename: string;
    mimeType: string;
    sizeBytes: number;
    mediaAssetId: string | null;
    bucketScope: string | null;
    objectKey: string | null;
  } | null> {
    const res = await this.pool.query<{
      id: string;
      messageId: string;
      providerMessageId: string | null;
      providerAttachmentId: string | null;
      filename: string;
      mimeType: string;
      sizeBytes: string;
      mediaAssetId: string | null;
      bucketScope: string | null;
      objectKey: string | null;
    }>(
      `SELECT a.id, a.message_id AS "messageId", m.provider_message_id AS "providerMessageId",
              a.provider_attachment_id AS "providerAttachmentId", a.filename,
              a.mime_type AS "mimeType", a.size_bytes::text AS "sizeBytes",
              a.media_asset_id AS "mediaAssetId", ma.bucket_scope AS "bucketScope",
              ma.object_key AS "objectKey"
         FROM public.email_attachments a
         JOIN public.email_messages m ON m.id = a.message_id
         LEFT JOIN public.media_assets ma ON ma.id = a.media_asset_id
        WHERE a.id = $1 AND m.provider = 'resend'
        LIMIT 1`,
      [attachmentId],
    );
    const row = res.rows[0];
    if (!row) return null;
    return { ...row, sizeBytes: Number(row.sizeBytes) };
  }

  async listResendWebhookEvents(limit = 50): Promise<Array<Record<string, unknown>>> {
    const res = await this.pool.query(
      `SELECT id, provider, provider_event_id AS "providerEventId", event_type AS "eventType",
              status, summary_json AS "summaryJson", error_summary AS "errorSummary",
              received_at AS "receivedAt", processed_at AS "processedAt"
         FROM public.webhook_events
        WHERE provider = 'resend'
        ORDER BY received_at DESC
        LIMIT $1`,
      [limit],
    );
    return res.rows;
  }

  async listMailOutboxJobs(limit = 50): Promise<Array<Record<string, unknown>>> {
    const res = await this.pool.query(
      `SELECT id, event_type AS "eventType", aggregate_type AS "aggregateType",
              aggregate_id AS "aggregateId", status, attempt_count AS "attemptCount",
              max_attempts AS "maxAttempts", last_error AS "lastError",
              available_at AS "availableAt", processed_at AS "processedAt",
              created_at AS "createdAt"
         FROM public.outbox_events
        WHERE event_type IN ('contact.submitted', 'webhook.resend.process')
        ORDER BY created_at DESC
        LIMIT $1`,
      [limit],
    );
    return res.rows;
  }

  async retryOutboxEvent(id: string): Promise<boolean> {
    const res = await this.pool.query(
      `UPDATE public.outbox_events
          SET status = 'pending',
              attempt_count = 0,
              available_at = now(),
              leased_until = NULL,
              leased_by = NULL,
              last_error = NULL
        WHERE id = $1
          AND status IN ('dead_letter', 'pending')`,
      [id],
    );
    return (res.rowCount ?? 0) > 0;
  }

  // Phase 8: Analytics, Audit Filtering, Integration Health & Retention Operations
  async listAuditLogsFiltered(filters: {
    action?: string;
    targetType?: string;
    result?: 'all' | 'success' | 'denied' | 'failure';
    search?: string;
    limit?: number;
  }): Promise<Array<Record<string, unknown>>> {
    const clauses: string[] = [];
    const params: unknown[] = [];

    if (filters.action) {
      params.push(`%${filters.action}%`);
      clauses.push(`action ILIKE $${params.length}`);
    }
    if (filters.targetType) {
      params.push(filters.targetType);
      clauses.push(`target_type = $${params.length}`);
    }
    if (filters.result && filters.result !== 'all') {
      params.push(filters.result);
      clauses.push(`result = $${params.length}`);
    }
    if (filters.search) {
      params.push(`%${filters.search}%`);
      const p = `$${params.length}`;
      clauses.push(
        `(action ILIKE ${p} OR target_type ILIKE ${p} OR COALESCE(target_id, '') ILIKE ${p})`,
      );
    }

    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const limit = Math.min(Math.max(filters.limit ?? 100, 1), 200);
    params.push(limit);

    const res = await this.pool.query(
      `SELECT id, action, target_type AS "targetType", target_id AS "targetId",
              result, request_id AS "requestId", metadata, created_at AS "createdAt"
         FROM public.admin_audit_logs
         ${where}
        ORDER BY created_at DESC
        LIMIT $${params.length}`,
      params,
    );
    return res.rows;
  }

  async getAdminAnalyticsSummary(days: 1 | 7 | 30 | 90): Promise<Record<string, unknown>> {
    const bucketFormat = days === 1 ? 'YYYY-MM-DD HH24:00' : 'YYYY-MM-DD';
    const [totalsRes, dailyRes, pathsRes, projectsRes, referrersRes, devicesRes, recentRes] =
      await Promise.all([
        this.pool.query<{
          totalEvents: number;
          pageViews: number;
          projectViews: number;
          githubClicks: number;
          liveClicks: number;
          resumeDownloads: number;
          contactSubmits: number;
          socialClicks: number;
        }>(
          `SELECT
             count(*)::int AS "totalEvents",
             count(*) FILTER (WHERE event_type = 'page_view')::int AS "pageViews",
             count(*) FILTER (WHERE event_type IN ('project_view', 'project_open'))::int AS "projectViews",
             count(*) FILTER (WHERE event_type = 'github_click')::int AS "githubClicks",
             count(*) FILTER (WHERE event_type = 'live_click')::int AS "liveClicks",
             count(*) FILTER (WHERE event_type = 'resume_download')::int AS "resumeDownloads",
             count(*) FILTER (WHERE event_type = 'contact_submit')::int AS "contactSubmits",
             count(*) FILTER (WHERE event_type = 'social_click')::int AS "socialClicks"
           FROM public.analytics_events
          WHERE created_at >= now() - make_interval(days => $1)`,
          [days],
        ),
        this.pool.query<{
          day: string;
          pageViews: number;
          interactions: number;
        }>(
          `SELECT to_char(created_at AT TIME ZONE 'Asia/Kolkata', $2) AS day,
                  count(*) FILTER (WHERE event_type = 'page_view')::int AS "pageViews",
                  count(*) FILTER (WHERE event_type <> 'page_view')::int AS "interactions"
             FROM public.analytics_events
            WHERE created_at >= now() - make_interval(days => $1)
            GROUP BY 1
            ORDER BY 1 ASC`,
          [days, bucketFormat],
        ),
        this.pool.query<{ path: string; count: number }>(
          `SELECT path, count(*)::int AS count
             FROM public.analytics_events
            WHERE created_at >= now() - make_interval(days => $1)
            GROUP BY path
            ORDER BY count DESC, path ASC
            LIMIT 10`,
          [days],
        ),
        this.pool.query<{
          projectSlug: string;
          views: number;
          githubClicks: number;
          liveClicks: number;
        }>(
          `SELECT project_slug AS "projectSlug",
                  count(*) FILTER (WHERE event_type IN ('project_view', 'project_open'))::int AS views,
                  count(*) FILTER (WHERE event_type = 'github_click')::int AS "githubClicks",
                  count(*) FILTER (WHERE event_type = 'live_click')::int AS "liveClicks"
             FROM public.analytics_events
            WHERE created_at >= now() - make_interval(days => $1)
              AND project_slug IS NOT NULL
              AND project_slug <> ''
            GROUP BY project_slug
            ORDER BY count(*) DESC, project_slug ASC
            LIMIT 10`,
          [days],
        ),
        this.pool.query<{ referrerHost: string; count: number }>(
          `SELECT referrer_host AS "referrerHost", count(*)::int AS count
             FROM public.analytics_events
            WHERE created_at >= now() - make_interval(days => $1)
              AND referrer_host IS NOT NULL
              AND referrer_host <> ''
            GROUP BY referrer_host
            ORDER BY count DESC, referrer_host ASC
            LIMIT 10`,
          [days],
        ),
        this.pool.query<{ deviceCategory: string; count: number }>(
          `SELECT device_category AS "deviceCategory", count(*)::int AS count
             FROM public.analytics_events
            WHERE created_at >= now() - make_interval(days => $1)
            GROUP BY device_category
            ORDER BY count DESC`,
          [days],
        ),
        this.pool.query<{
          id: string;
          eventType: string;
          path: string;
          projectSlug: string | null;
          referrerHost: string | null;
          deviceCategory: string;
          createdAt: string;
        }>(
          `SELECT id, event_type AS "eventType", path, project_slug AS "projectSlug",
                  referrer_host AS "referrerHost", device_category AS "deviceCategory",
                  created_at AS "createdAt"
             FROM public.analytics_events
            WHERE created_at >= now() - make_interval(days => $1)
            ORDER BY created_at DESC
            LIMIT 20`,
          [days],
        ),
      ]);

    const toDate = new Date();
    const fromDate = new Date(toDate.getTime() - days * 86_400_000);

    return {
      windowDays: days,
      fromDate: fromDate.toISOString(),
      toDate: toDate.toISOString(),
      dataSource: 'postgresql:analytics_events',
      privacyMode: 'IP-free · DNT & visitor opt-out honored',
      totals: totalsRes.rows[0] ?? {
        totalEvents: 0,
        pageViews: 0,
        projectViews: 0,
        githubClicks: 0,
        liveClicks: 0,
        resumeDownloads: 0,
        contactSubmits: 0,
        socialClicks: 0,
      },
      dailySeries: dailyRes.rows,
      popularPaths: pathsRes.rows,
      topProjects: projectsRes.rows,
      topReferrers: referrersRes.rows,
      deviceBreakdown: devicesRes.rows,
      recentEvents: recentRes.rows,
    };
  }

  async getSystemOperationsSummary(): Promise<Record<string, unknown>> {
    const startMs = Date.now();
    const dbOk = await this.ping();
    const dbLatencyMs = Date.now() - startMs;

    const [integrationsRes, outboxStatsRes, retentionStatsRes, sessionStatsRes] = await Promise.all(
      [
        this.pool.query(
          `SELECT provider, status, last_checked_at AS "lastCheckedAt",
                  last_success_at AS "lastSuccessAt", last_error_summary AS "lastErrorSummary",
                  metadata_json AS "metadataJson", updated_at AS "updatedAt"
             FROM public.integration_connections
            ORDER BY provider ASC`,
        ),
        this.pool.query<{
          pending: number;
          processing: number;
          completed: number;
          deadLetter: number;
        }>(
          `SELECT
             count(*) FILTER (WHERE status = 'pending')::int AS pending,
             count(*) FILTER (WHERE status = 'processing')::int AS processing,
             count(*) FILTER (WHERE status = 'completed')::int AS completed,
             count(*) FILTER (WHERE status = 'dead_letter')::int AS "deadLetter"
           FROM public.outbox_events`,
        ),
        this.pool.query<{
          analyticsEventsCount: number;
          analyticsRollupsCount: number;
          expiredChallengesCount: number;
          revokedOrExpiredSessionsCount: number;
        }>(
          `SELECT
             (SELECT count(*)::int FROM public.analytics_events) AS "analyticsEventsCount",
             (SELECT count(*)::int FROM public.analytics_daily_rollups) AS "analyticsRollupsCount",
             (SELECT count(*)::int FROM public.admin_login_challenges WHERE expires_at < now()) AS "expiredChallengesCount",
             (SELECT count(*)::int FROM public.admin_sessions WHERE revoked_at IS NOT NULL OR absolute_expires_at < now()) AS "revokedOrExpiredSessionsCount"`,
        ),
        this.pool.query<{ activeSessions: number }>(
          `SELECT count(*)::int AS "activeSessions"
             FROM public.admin_sessions
            WHERE revoked_at IS NULL AND idle_expires_at > now() AND absolute_expires_at > now()`,
        ),
      ],
    );

    return {
      database: {
        connected: dbOk,
        latencyMs: dbLatencyMs,
      },
      outbox: outboxStatsRes.rows[0],
      retention: retentionStatsRes.rows[0],
      activeAdminSessions: sessionStatsRes.rows[0]?.activeSessions ?? 0,
      savedConnections: integrationsRes.rows,
    };
  }

  async upsertIntegrationHealth(input: {
    provider: 'supabase' | 'r2' | 'resend' | 'gmail' | 'turnstile';
    status: 'disabled' | 'configured' | 'connected' | 'error' | 'revoked';
    lastSuccessAt?: Date | null;
    lastErrorSummary?: string | null;
    metadata?: Record<string, unknown>;
  }): Promise<Record<string, unknown>> {
    const res = await this.pool.query(
      `INSERT INTO public.integration_connections (
         provider, status, last_checked_at, last_success_at, last_error_summary, metadata_json
       )
       VALUES ($1, $2, now(), $3, $4, $5::jsonb)
       ON CONFLICT (provider) DO UPDATE
         SET status = EXCLUDED.status,
             last_checked_at = now(),
             last_success_at = COALESCE(EXCLUDED.last_success_at, public.integration_connections.last_success_at),
             last_error_summary = EXCLUDED.last_error_summary,
             metadata_json = EXCLUDED.metadata_json
       RETURNING provider, status, last_checked_at AS "lastCheckedAt",
                 last_success_at AS "lastSuccessAt", last_error_summary AS "lastErrorSummary",
                 metadata_json AS "metadataJson"`,
      [
        input.provider,
        input.status,
        input.lastSuccessAt?.toISOString() ?? null,
        input.lastErrorSummary ? input.lastErrorSummary.slice(0, 500) : null,
        JSON.stringify(input.metadata ?? {}),
      ],
    );
    return res.rows[0]!;
  }

  async runMaintenanceCleanup(analyticsRetentionDays: number): Promise<{
    deletedChallenges: number;
    deletedSessions: number;
    deletedRateLimits: number;
    expiredUploadIntents: number;
    rolledUpEvents: number;
    prunedAnalyticsEvents: number;
  }> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');

      const chRes = await client.query(
        `DELETE FROM public.admin_login_challenges
          WHERE expires_at < now() - interval '7 days'`,
      );
      const sessRes = await client.query(
        `DELETE FROM public.admin_sessions
          WHERE (revoked_at IS NOT NULL AND revoked_at < now() - interval '30 days')
             OR absolute_expires_at < now() - interval '30 days'`,
      );
      const rlRes = await client.query(
        `DELETE FROM public.rate_limit_buckets
          WHERE window_started_at < now() - interval '2 days'
            AND (blocked_until IS NULL OR blocked_until < now())`,
      );
      const expIntentsRes = await client.query(
        `UPDATE public.media_upload_intents
            SET status = 'expired'
          WHERE status IN ('initiated', 'uploading')
            AND expires_at < now()`,
      );

      // Recompute missing rollups safely for any unpruned historical events before pruning
      const rollupRes = await client.query(
        `INSERT INTO public.analytics_daily_rollups (
           day, event_type, path, project_slug, referrer_host, device_category, event_count
         )
         SELECT (created_at AT TIME ZONE 'UTC')::date AS day,
                event_type,
                path,
                COALESCE(project_slug, '') AS project_slug,
                COALESCE(referrer_host, '') AS referrer_host,
                device_category,
                count(*)::int AS event_count
           FROM public.analytics_events
          GROUP BY 1, 2, 3, 4, 5, 6
         ON CONFLICT (day, event_type, path, project_slug, referrer_host, device_category)
         DO UPDATE SET event_count = GREATEST(public.analytics_daily_rollups.event_count, EXCLUDED.event_count)`,
      );

      const pruneRes = await client.query(
        `DELETE FROM public.analytics_events
          WHERE created_at < now() - make_interval(days => $1)`,
        [analyticsRetentionDays],
      );

      await client.query('COMMIT');
      return {
        deletedChallenges: chRes.rowCount ?? 0,
        deletedSessions: sessRes.rowCount ?? 0,
        deletedRateLimits: rlRes.rowCount ?? 0,
        expiredUploadIntents: expIntentsRes.rowCount ?? 0,
        rolledUpEvents: rollupRes.rowCount ?? 0,
        prunedAnalyticsEvents: pruneRes.rowCount ?? 0,
      };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async exportCmsContentBackup(): Promise<Record<string, unknown>> {
    const [projects, experiences, certifications, socialLinks, siteSettings] = await Promise.all([
      this.listAdminProjects(),
      this.listAdminExperiences(),
      this.listAdminCertifications(),
      this.listAdminSocialLinks(),
      this.getAdminSiteSettings(),
    ]);

    return {
      format: 'portfolio-cms-export-v1',
      exportedAt: new Date().toISOString(),
      note: 'Structured CMS snapshot of dynamic portfolio records. Static about, education, and skills live in frontend code.',
      projects,
      experiences,
      certifications,
      socialLinks,
      siteSettings,
    };
  }

  // Phase 9: Optional Gmail OAuth Connector
  async createGmailOauthPendingState(input: {
    stateHmac: string;
    adminId: string;
    codeVerifier: string;
    requestedScopes: string[];
    expiresAt: Date;
  }): Promise<void> {
    await this.pool.query(
      `INSERT INTO app_private.oauth_pending_states (
         state_hmac, provider, admin_id, code_verifier, requested_scopes, expires_at
       )
       VALUES ($1, 'gmail', $2, $3, $4, $5)`,
      [input.stateHmac, input.adminId, input.codeVerifier, input.requestedScopes, input.expiresAt],
    );
  }

  async consumeGmailOauthPendingState(stateHmac: string): Promise<{
    adminId: string;
    codeVerifier: string;
    requestedScopes: string[];
  } | null> {
    const res = await this.pool.query<{
      admin_id: string;
      code_verifier: string;
      requested_scopes: string[];
    }>(
      `UPDATE app_private.oauth_pending_states
          SET consumed_at = now()
        WHERE state_hmac = $1
          AND provider = 'gmail'
          AND consumed_at IS NULL
          AND expires_at > now()
      RETURNING admin_id, code_verifier, requested_scopes`,
      [stateHmac],
    );
    const row = res.rows[0];
    if (!row) return null;
    return {
      adminId: row.admin_id,
      codeVerifier: row.code_verifier,
      requestedScopes: row.requested_scopes ?? [],
    };
  }

  async saveGmailConnectionAndToken(input: {
    accountEmail: string;
    grantedScopes: string[];
    historyId: string;
    encryptedToken: EncryptedOAuthTokenRecord | null;
  }): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');

      if (input.encryptedToken) {
        await client.query(
          `INSERT INTO app_private.oauth_tokens (
             provider, ciphertext_b64, nonce_b64, auth_tag_b64, key_version
           )
           VALUES ('gmail', $1, $2, $3, $4)
           ON CONFLICT (provider) DO UPDATE
             SET ciphertext_b64 = EXCLUDED.ciphertext_b64,
                 nonce_b64 = EXCLUDED.nonce_b64,
                 auth_tag_b64 = EXCLUDED.auth_tag_b64,
                 key_version = EXCLUDED.key_version`,
          [
            input.encryptedToken.ciphertextB64,
            input.encryptedToken.nonceB64,
            input.encryptedToken.authTagB64,
            input.encryptedToken.keyVersion,
          ],
        );
      }

      const meta = {
        historyId: input.historyId,
        connectedAt: new Date().toISOString(),
        lastSyncedAt: null,
        watchExpiration: null,
      };
      await client.query(
        `INSERT INTO public.integration_connections (
           provider, status, account_email, granted_scopes, last_checked_at, last_success_at, last_error_summary, metadata_json
         )
         VALUES ('gmail', 'connected', $1, $2, now(), now(), NULL, $3::jsonb)
         ON CONFLICT (provider) DO UPDATE
           SET status = 'connected',
               account_email = EXCLUDED.account_email,
               granted_scopes = EXCLUDED.granted_scopes,
               last_checked_at = now(),
               last_success_at = now(),
               last_error_summary = NULL,
               metadata_json = EXCLUDED.metadata_json`,
        [input.accountEmail, input.grantedScopes, JSON.stringify(meta)],
      );

      await client.query(
        `INSERT INTO public.email_accounts (provider, account_email, display_name, status)
         VALUES ('gmail', $1, $1, 'connected')
         ON CONFLICT (provider, account_email) DO UPDATE SET status = 'connected'`,
        [input.accountEmail],
      );

      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async getGmailConnectionState(): Promise<GmailConnectionState> {
    const [connRes, tokRes] = await Promise.all([
      this.pool.query<{
        status: string;
        account_email: string | null;
        granted_scopes: string[];
        last_error_summary: string | null;
        metadata_json: Record<string, unknown>;
      }>(
        `SELECT status, account_email, granted_scopes, last_error_summary, metadata_json
           FROM public.integration_connections
          WHERE provider = 'gmail'
          LIMIT 1`,
      ),
      this.pool.query<{ exists: boolean }>(
        `SELECT EXISTS(SELECT 1 FROM app_private.oauth_tokens WHERE provider = 'gmail') AS exists`,
      ),
    ]);

    const row = connRes.rows[0];
    const meta = row?.metadata_json ?? {};
    return {
      status: row?.status ?? 'disabled',
      accountEmail: row?.account_email ?? null,
      grantedScopes: row?.granted_scopes ?? [],
      hasEncryptedToken: Boolean(tokRes.rows[0]?.exists),
      historyId: typeof meta.historyId === 'string' ? meta.historyId : null,
      lastSyncedAt: typeof meta.lastSyncedAt === 'string' ? meta.lastSyncedAt : null,
      watchExpiration: typeof meta.watchExpiration === 'string' ? meta.watchExpiration : null,
      lastErrorSummary: row?.last_error_summary ?? null,
    };
  }

  async getGmailEncryptedRefreshToken(): Promise<EncryptedOAuthTokenRecord | null> {
    const res = await this.pool.query<{
      ciphertext_b64: string;
      nonce_b64: string;
      auth_tag_b64: string;
      key_version: number;
    }>(
      `SELECT ciphertext_b64, nonce_b64, auth_tag_b64, key_version
         FROM app_private.oauth_tokens
        WHERE provider = 'gmail'
        LIMIT 1`,
    );
    const r = res.rows[0];
    if (!r) return null;
    return {
      ciphertextB64: r.ciphertext_b64,
      nonceB64: r.nonce_b64,
      authTagB64: r.auth_tag_b64,
      keyVersion: r.key_version,
    };
  }

  async updateGmailSyncCursor(input: {
    historyId: string | null;
    lastSyncedAt?: Date;
    watchExpiration?: string | null;
    lastErrorSummary?: string | null;
  }): Promise<void> {
    const patch: Record<string, unknown> = {};
    if (input.historyId) patch.historyId = input.historyId;
    if (input.lastSyncedAt) patch.lastSyncedAt = input.lastSyncedAt.toISOString();
    if (input.watchExpiration !== undefined) patch.watchExpiration = input.watchExpiration;

    await this.pool.query(
      `UPDATE public.integration_connections
          SET last_checked_at = now(),
              last_success_at = CASE WHEN $2::text IS NULL THEN now() ELSE last_success_at END,
              last_error_summary = $2,
              metadata_json = metadata_json || $1::jsonb
        WHERE provider = 'gmail'`,
      [JSON.stringify(patch), input.lastErrorSummary ?? null],
    );
  }

  async upsertSyncedGmailMessages(
    messages: GmailParsedMessage[],
    nextHistoryId: string | null,
  ): Promise<number> {
    if (messages.length === 0) {
      await this.updateGmailSyncCursor({ historyId: nextHistoryId, lastSyncedAt: new Date() });
      return 0;
    }

    const client = await this.pool.connect();
    let count = 0;
    try {
      await client.query('BEGIN');

      for (const msg of messages) {
        const tRes = await client.query<{ id: string }>(
          `INSERT INTO public.email_threads (
             provider, provider_thread_id, subject, last_message_at
           )
           VALUES ('gmail', $1, $2, $3)
           ON CONFLICT (provider, provider_thread_id) WHERE provider_thread_id IS NOT NULL
           DO UPDATE SET last_message_at = GREATEST(public.email_threads.last_message_at, EXCLUDED.last_message_at)
           RETURNING id`,
          [msg.threadId, msg.subject, msg.receivedAt],
        );
        const threadId = tRes.rows[0]!.id;

        const mRes = await client.query<{ id: string; inserted: boolean }>(
          `INSERT INTO public.email_messages (
             thread_id, provider, provider_message_id, direction, from_email, to_emails,
             subject, body_text, sanitized_html, delivery_status, is_read, sent_at, received_at
           )
           VALUES ($1,'gmail',$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
           ON CONFLICT (provider, provider_message_id) WHERE provider_message_id IS NOT NULL
           DO UPDATE SET is_read = EXCLUDED.is_read
           RETURNING id, (xmax = 0) AS inserted`,
          [
            threadId,
            msg.id,
            msg.direction,
            msg.fromEmail,
            msg.toEmails,
            msg.subject,
            msg.bodyText,
            msg.sanitizedHtml,
            msg.direction === 'outbound' ? 'sent' : 'received',
            msg.isRead,
            msg.direction === 'outbound' ? msg.receivedAt : null,
            msg.direction === 'inbound' ? msg.receivedAt : null,
          ],
        );
        const messageRowId = mRes.rows[0]!.id;
        if (mRes.rows[0]!.inserted) count += 1;

        for (const att of msg.attachments) {
          const existsAtt = await client.query(
            `SELECT 1 FROM public.email_attachments WHERE message_id = $1 AND provider_attachment_id = $2 LIMIT 1`,
            [messageRowId, att.attachmentId],
          );
          if (!existsAtt.rows[0]) {
            await client.query(
              `INSERT INTO public.email_attachments (
                 message_id, provider_attachment_id, filename, mime_type, size_bytes, scan_status
               )
               VALUES ($1,$2,$3,$4,$5,'clean')`,
              [
                messageRowId,
                att.attachmentId,
                att.filename,
                att.mimeType,
                Math.max(0, Math.floor(att.sizeBytes)),
              ],
            );
          }
        }
      }

      const patch: Record<string, unknown> = { lastSyncedAt: new Date().toISOString() };
      if (nextHistoryId) patch.historyId = nextHistoryId;
      await client.query(
        `UPDATE public.integration_connections
            SET last_checked_at = now(),
                last_success_at = now(),
                last_error_summary = NULL,
                metadata_json = metadata_json || $1::jsonb
          WHERE provider = 'gmail'`,
        [JSON.stringify(patch)],
      );

      await client.query('COMMIT');
      return count;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async listGmailMessages(filters: {
    direction?: 'all' | 'inbound' | 'outbound';
    search?: string;
    limit?: number;
  }): Promise<Array<Record<string, unknown>>> {
    const clauses: string[] = [`m.provider = 'gmail'`];
    const params: unknown[] = [];

    if (filters.direction && filters.direction !== 'all') {
      params.push(filters.direction);
      clauses.push(`m.direction = $${params.length}`);
    }
    if (filters.search) {
      params.push(`%${filters.search}%`);
      const p = `$${params.length}`;
      clauses.push(`(m.subject ILIKE ${p} OR m.from_email ILIKE ${p} OR m.body_text ILIKE ${p})`);
    }
    const where = `WHERE ${clauses.join(' AND ')}`;
    const limit = Math.min(Math.max(filters.limit ?? 50, 1), 100);
    params.push(limit);

    const res = await this.pool.query(
      `SELECT m.id, m.thread_id AS "threadId", t.provider_thread_id AS "gmailThreadId",
              m.provider, m.provider_message_id AS "providerMessageId",
              m.direction, m.from_email AS "fromEmail", m.to_emails AS "toEmails",
              m.subject, left(m.body_text, 240) AS "previewText",
              m.delivery_status AS "deliveryStatus", m.is_read AS "isRead",
              m.sent_at AS "sentAt", m.received_at AS "receivedAt", m.created_at AS "createdAt",
              (SELECT count(*)::int FROM public.email_attachments a WHERE a.message_id = m.id) AS "attachmentCount"
         FROM public.email_messages m
         LEFT JOIN public.email_threads t ON t.id = m.thread_id
         ${where}
        ORDER BY COALESCE(m.received_at, m.sent_at, m.created_at) DESC
        LIMIT $${params.length}`,
      params,
    );
    return res.rows;
  }

  async getGmailMessageDetail(id: string): Promise<Record<string, unknown> | null> {
    const res = await this.pool.query(
      `SELECT m.id, m.thread_id AS "threadId", t.provider_thread_id AS "gmailThreadId",
              m.provider, m.provider_message_id AS "providerMessageId",
              m.direction, m.from_email AS "fromEmail", m.to_emails AS "toEmails",
              m.subject, m.body_text AS "bodyText", m.sanitized_html AS "sanitizedHtml",
              m.delivery_status AS "deliveryStatus", m.is_read AS "isRead",
              m.sent_at AS "sentAt", m.received_at AS "receivedAt", m.created_at AS "createdAt"
         FROM public.email_messages m
         LEFT JOIN public.email_threads t ON t.id = m.thread_id
        WHERE m.id = $1 AND m.provider = 'gmail'
        LIMIT 1`,
      [id],
    );
    const msg = res.rows[0];
    if (!msg) return null;

    const [attRes, threadRes] = await Promise.all([
      this.pool.query(
        `SELECT id, provider_attachment_id AS "providerAttachmentId", filename,
                mime_type AS "mimeType", size_bytes AS "sizeBytes"
           FROM public.email_attachments
          WHERE message_id = $1
          ORDER BY created_at ASC`,
        [id],
      ),
      msg.threadId
        ? this.pool.query(
            `SELECT id, direction, from_email AS "fromEmail", subject, is_read AS "isRead",
                    COALESCE(received_at, sent_at, created_at) AS "timestamp"
               FROM public.email_messages
              WHERE thread_id = $1 AND provider = 'gmail'
              ORDER BY COALESCE(received_at, sent_at, created_at) ASC`,
            [msg.threadId],
          )
        : Promise.resolve({ rows: [] }),
    ]);

    return {
      ...msg,
      attachments: attRes.rows,
      threadMessages: threadRes.rows,
    };
  }

  async updateGmailMessageReadLocal(
    id: string,
    isRead: boolean,
  ): Promise<Record<string, unknown> | null> {
    const res = await this.pool.query(
      `UPDATE public.email_messages
          SET is_read = $2
        WHERE id = $1 AND provider = 'gmail'
      RETURNING id, is_read AS "isRead"`,
      [id, isRead],
    );
    return res.rows[0] ?? null;
  }

  async getGmailAttachmentById(attachmentId: string): Promise<{
    id: string;
    providerMessageId: string;
    providerAttachmentId: string;
    filename: string;
    mimeType: string;
    sizeBytes: number;
  } | null> {
    const res = await this.pool.query<{
      id: string;
      providerMessageId: string | null;
      providerAttachmentId: string | null;
      filename: string;
      mimeType: string;
      sizeBytes: string;
    }>(
      `SELECT a.id, m.provider_message_id AS "providerMessageId",
              a.provider_attachment_id AS "providerAttachmentId",
              a.filename, a.mime_type AS "mimeType", a.size_bytes::text AS "sizeBytes"
         FROM public.email_attachments a
         JOIN public.email_messages m ON m.id = a.message_id
        WHERE a.id = $1 AND m.provider = 'gmail'
        LIMIT 1`,
      [attachmentId],
    );
    const r = res.rows[0];
    if (!r || !r.providerMessageId || !r.providerAttachmentId) return null;
    return {
      id: r.id,
      providerMessageId: r.providerMessageId,
      providerAttachmentId: r.providerAttachmentId,
      filename: r.filename,
      mimeType: r.mimeType,
      sizeBytes: Number(r.sizeBytes),
    };
  }

  async disconnectAndWipeGmail(purgeSyncedData: boolean): Promise<{ deletedMessages: number }> {
    const client = await this.pool.connect();
    let deletedMessages = 0;
    try {
      await client.query('BEGIN');

      await client.query(`DELETE FROM app_private.oauth_tokens WHERE provider = 'gmail'`);
      await client.query(`DELETE FROM app_private.oauth_pending_states WHERE provider = 'gmail'`);

      await client.query(
        `UPDATE public.integration_connections
            SET status = 'revoked',
                granted_scopes = '{}',
                account_email = NULL,
                last_checked_at = now(),
                last_error_summary = NULL,
                metadata_json = '{}'::jsonb
          WHERE provider = 'gmail'`,
      );
      await client.query(
        `UPDATE public.email_accounts SET status = 'disconnected' WHERE provider = 'gmail'`,
      );

      if (purgeSyncedData) {
        const delMsg = await client.query(
          `DELETE FROM public.email_messages WHERE provider = 'gmail'`,
        );
        deletedMessages = delMsg.rowCount ?? 0;
        await client.query(`DELETE FROM public.email_threads WHERE provider = 'gmail'`);
        await client.query(`DELETE FROM public.email_accounts WHERE provider = 'gmail'`);
      }

      await client.query('COMMIT');
      return { deletedMessages };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }
}
