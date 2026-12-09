import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  PUBLIC_SITE_URL: z.string().default('http://localhost:3000'),
  ADMIN_SITE_URL: z.string().default('http://localhost:5173'),
  CORS_ALLOWED_ORIGINS: z.string().default('http://localhost:3000,http://localhost:5173'),
  TRUSTED_PROXY_HOPS: z.coerce.number().int().min(0).max(10).default(0),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),

  DATABASE_URL: z.string().optional().default(''),
  SUPABASE_URL: z.string().optional().default(''),
  SUPABASE_PUBLISHABLE_KEY: z.string().optional().default(''),
  SUPABASE_SECRET_KEY: z.string().optional().default(''),
  SUPABASE_AUTH_ADMIN_USER_ID: z.string().optional().default(''),
  SUPABASE_AUTH_ADMIN_EMAIL: z.string().default('chandraprakash.codes@gmail.com'),

  APP_SESSION_HMAC_KEY: z
    .string()
    .default('dev-only-session-hmac-key-replace-in-production-32bytes'),
  OTP_HMAC_KEY: z.string().default('dev-only-otp-hmac-key-replace-in-production-32bytes'),

  RESEND_API_KEY: z.string().optional().default(''),
  RESEND_FROM_EMAIL: z.string().default('Chandraprakash C <noreply@chandraprakash.me>'),
  RESEND_REPLY_TO: z.string().default('chandraprakash.codes@gmail.com'),
  RESEND_WEBHOOK_SECRET: z.string().optional().default(''),
  RESEND_INBOUND_ENABLED: z.enum(['true', 'false']).optional(),

  REVALIDATE_ENDPOINT: z.string().default('http://localhost:3000/api/revalidate'),
  REVALIDATE_HMAC_SECRET: z.string().optional().default(''),
  INDEXNOW_KEY: z.string().optional().default(''),
  INDEXNOW_KEY_LOCATION: z.string().optional().default(''),
  TURNSTILE_SECRET_KEY: z.string().optional().default(''),
  SENTRY_DSN: z.string().optional().default(''),

  R2_ACCOUNT_ID: z.string().optional().default(''),
  R2_ACCESS_KEY_ID: z.string().optional().default(''),
  R2_SECRET_ACCESS_KEY: z.string().optional().default(''),
  R2_PUBLIC_BUCKET: z.string().default('portfolio-public'),
  R2_PRIVATE_BUCKET: z.string().default('portfolio-private'),
  R2_PUBLIC_BASE_URL: z.string().default('https://media.chandraprakash.me'),
  R2_PRESIGN_TTL_SECONDS: z.coerce.number().int().min(60).max(300).default(180),

  OTP_TTL_SECONDS: z.coerce.number().int().min(60).max(900).default(300),
  OTP_MAX_ATTEMPTS: z.coerce.number().int().min(3).max(10).default(5),
  OTP_RESEND_COOLDOWN_SECONDS: z.coerce.number().int().min(15).max(300).default(45),
  OTP_RESEND_BUDGET_15M: z.coerce.number().int().min(1).max(10).default(3),

  SESSION_IDLE_MINUTES: z.coerce.number().int().min(5).max(1440).default(240),
  SESSION_ABSOLUTE_HOURS: z.coerce.number().int().min(1).max(720).default(168),
  REAUTH_FRESH_MINUTES: z.coerce.number().int().min(1).max(60).default(15),

  // Runtime booleans are controlled dynamically in Admin -> Site Controls (optional env override kept for test suites).
  OUTBOX_INLINE_POLLER: z.enum(['true', 'false']).optional(),
  CORS_CROSS_SITE_COOKIE: z.enum(['true', 'false']).optional(),

  // Phase 9: Optional Gmail OAuth Connector (strictly separated from Resend Portfolio Mail)
  OAUTH_TOKEN_ENCRYPTION_KEY: z
    .string()
    .default('dev-only-oauth-encryption-key-replace-in-prod-32b'),
  GMAIL_INTEGRATION_ENABLED: z.enum(['true', 'false']).optional(),
  GOOGLE_CLIENT_ID: z.string().optional().default(''),
  GOOGLE_CLIENT_SECRET: z.string().optional().default(''),
  GOOGLE_REDIRECT_URI: z.string().optional().default(''),
  GOOGLE_PUBSUB_AUDIENCE: z.string().optional().default(''),
  GOOGLE_PUBSUB_SERVICE_ACCOUNT_EMAIL: z.string().optional().default(''),
  GMAIL_PUBSUB_TOPIC: z.string().optional().default(''),

  // Google Analytics 4 (GA4) OAuth Data & Realtime Proxy
  GA4_PROPERTY_ID: z.string().optional().default(''),
  GA4_MEASUREMENT_ID: z.string().optional().default(''),
  GA4_REDIRECT_URI: z.string().optional().default(''),
  GA4_TIMEZONE: z.string().default('Asia/Kolkata'),
  GA4_TOKEN_ENCRYPTION_KEY: z.string().optional().default(''),
});

export type ApiEnv = z.infer<typeof envSchema>;

export function loadEnv(raw: NodeJS.ProcessEnv = process.env): ApiEnv {
  const parsed = envSchema.parse(raw);
  if (parsed.NODE_ENV === 'production') {
    if (
      parsed.APP_SESSION_HMAC_KEY.startsWith('dev-only-') ||
      parsed.APP_SESSION_HMAC_KEY.length < 32
    ) {
      throw new Error('APP_SESSION_HMAC_KEY must be a >=32-char CSPRNG secret in production');
    }
    if (parsed.OTP_HMAC_KEY.startsWith('dev-only-') || parsed.OTP_HMAC_KEY.length < 32) {
      throw new Error('OTP_HMAC_KEY must be a >=32-char CSPRNG secret in production');
    }
    if (!parsed.DATABASE_URL) {
      throw new Error('DATABASE_URL is required in production');
    }
    if (!parsed.SUPABASE_AUTH_ADMIN_USER_ID) {
      throw new Error('SUPABASE_AUTH_ADMIN_USER_ID is required in production');
    }
    if (
      (parsed.GMAIL_INTEGRATION_ENABLED === 'true' || Boolean(parsed.GOOGLE_CLIENT_ID)) &&
      (parsed.OAUTH_TOKEN_ENCRYPTION_KEY.startsWith('dev-only-') ||
        parsed.OAUTH_TOKEN_ENCRYPTION_KEY.length < 32)
    ) {
      throw new Error(
        'OAUTH_TOKEN_ENCRYPTION_KEY must be a >=32-char CSPRNG secret when Gmail integration is enabled',
      );
    }
  }
  return parsed;
}
