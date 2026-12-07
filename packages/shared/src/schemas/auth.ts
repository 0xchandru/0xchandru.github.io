import { z } from 'zod';
import { uuidSchema } from './common.js';

export const otpPurposeSchema = z.enum([
  'login',
  'reauth',
  'password_change',
  'email_change',
  'email_change_new',
  'sensitive_action',
]);

export const authLoginRequestSchema = z.object({
  email: z.string().trim().email().max(160),
  password: z.string().min(8).max(256),
  turnstileToken: z.string().trim().max(4096).optional(),
});

export const authLoginChallengeResponseSchema = z.object({
  challengeId: uuidSchema,
  purpose: otpPurposeSchema,
  expiresAt: z.string(),
  resendAvailableAt: z.string(),
  otpDeliveryStatus: z.enum(['sent', 'queued', 'disabled']),
  message: z.string(),
});

export const passkeyAssertionSchema = z.object({
  id: z.string().trim().min(4).max(512),
  clientDataJSON: z.string().trim().min(8).max(8192),
  authenticatorData: z.string().trim().min(8).max(4096),
  signature: z.string().trim().min(8).max(2048),
});

export const authPasskeyLoginOptionsSchema = z.object({
  challengeId: uuidSchema,
});

export const authPasskeyRegisterVerifySchema = z.object({
  label: z.string().trim().min(1).max(80).default('Device Passkey'),
  id: z.string().trim().min(4).max(512),
  clientDataJSON: z.string().trim().min(8).max(8192),
  attestationObject: z.string().trim().min(8).max(16384).optional(),
  publicKeySpki: z.string().trim().min(16).max(2048).optional(),
  transports: z.array(z.string().trim().max(32)).max(8).default([]),
});

export const authVerifyOtpRequestSchema = z.object({
  challengeId: uuidSchema,
  code: z
    .string()
    .trim()
    .regex(/^\d{8}$/, 'Verification code must be 8 digits'),
  totpCode: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'Authenticator code must be 6 digits')
    .optional(),
  passkeyAssertion: passkeyAssertionSchema.optional(),
});

export const authResendOtpRequestSchema = z.object({
  challengeId: uuidSchema,
});

export const authSessionInfoSchema = z.object({
  sessionId: uuidSchema,
  adminId: uuidSchema,
  email: z.string().email(),
  displayName: z.string(),
  createdAt: z.string(),
  lastSeenAt: z.string(),
  lastReauthenticatedAt: z.string(),
  idleExpiresAt: z.string(),
  absoluteExpiresAt: z.string(),
});

export const authSessionResponseSchema = z.object({
  authenticated: z.literal(true),
  session: authSessionInfoSchema,
  csrfToken: z.string().min(16),
});

export const authCsrfResponseSchema = z.object({
  csrfToken: z.string().min(16),
});

export const authReauthenticateRequestSchema = z.object({
  password: z.string().min(8).max(256).optional(),
  challengeId: uuidSchema.optional(),
  code: z
    .string()
    .trim()
    .regex(/^\d{8}$/)
    .optional(),
});

export const authChangePasswordRequestSchema = z.object({
  currentPassword: z.string().min(8).max(256),
  newPassword: z.string().min(12).max(256),
  challengeId: uuidSchema,
  code: z
    .string()
    .trim()
    .regex(/^\d{8}$/, 'Verification code must be 8 digits'),
});

export const authTotpConfirmSchema = z.object({
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'Authenticator code must be 6 digits'),
});

export const authTotpDisableSchema = z.object({
  currentPassword: z.string().min(8).max(256),
  challengeId: uuidSchema,
  code: z
    .string()
    .trim()
    .regex(/^\d{8}$/, 'Email OTP code must be 8 digits'),
});

export const authEmailChangeChallengeSchema = z.object({
  currentPassword: z.string().min(8).max(256),
  newEmail: z.string().trim().email().max(160),
});

export const authEmailChangeInitiateSchema = z.object({
  currentPassword: z.string().min(8).max(256),
  newEmail: z.string().trim().email().max(160),
  challengeId: uuidSchema,
  code: z
    .string()
    .trim()
    .regex(/^\d{8}$/, 'Verification code must be 8 digits'),
});

export const authEmailChangeConfirmSchema = z.object({
  challengeId: uuidSchema,
  code: z
    .string()
    .trim()
    .regex(/^\d{8}$/, 'Verification code must be 8 digits'),
});

export type OtpPurpose = z.infer<typeof otpPurposeSchema>;
export type AuthLoginRequest = z.infer<typeof authLoginRequestSchema>;
export type AuthVerifyOtpRequest = z.infer<typeof authVerifyOtpRequestSchema>;
export type AuthSessionResponse = z.infer<typeof authSessionResponseSchema>;
export type AuthTotpConfirmRequest = z.infer<typeof authTotpConfirmSchema>;
export type AuthTotpDisableRequest = z.infer<typeof authTotpDisableSchema>;
export type AuthEmailChangeChallengeRequest = z.infer<typeof authEmailChangeChallengeSchema>;
export type AuthEmailChangeInitiateRequest = z.infer<typeof authEmailChangeInitiateSchema>;
export type AuthEmailChangeConfirmRequest = z.infer<typeof authEmailChangeConfirmSchema>;
export type PasskeyAssertionRequest = z.infer<typeof passkeyAssertionSchema>;
export type AuthPasskeyLoginOptionsRequest = z.infer<typeof authPasskeyLoginOptionsSchema>;
export type AuthPasskeyRegisterVerifyRequest = z.infer<typeof authPasskeyRegisterVerifySchema>;
