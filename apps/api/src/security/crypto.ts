import crypto from 'node:crypto';

export function generateOtpCode(): string {
  return crypto.randomInt(0, 100_000_000).toString().padStart(8, '0');
}

export function generateOpaqueToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

export function hmacSha256Hex(secretKey: string, payload: string): string {
  return crypto.createHmac('sha256', secretKey).update(payload, 'utf8').digest('hex');
}

export function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length || a.length === 0) {
    return false;
  }
  const bufA = Buffer.from(a, 'hex');
  const bufB = Buffer.from(b, 'hex');
  if (bufA.length !== bufB.length) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

export function deriveSessionCsrfToken(
  sessionHmacKey: string,
  sessionId: string,
  csrfNonceHmac: string,
): string {
  return hmacSha256Hex(sessionHmacKey, `csrf:${sessionId}:${csrfNonceHmac}`);
}

export function summarizeUserAgent(rawUa: string | undefined): string {
  if (!rawUa) return 'unknown';
  return (
    rawUa
      .replace(/[\r\n\t]/g, ' ')
      .trim()
      .slice(0, 160) || 'unknown'
  );
}

export function hashClientIp(hmacKey: string, ip: string | undefined): string | null {
  if (!ip) return null;
  return hmacSha256Hex(hmacKey, `ip:${ip}`);
}

export function generatePkceVerifier(): string {
  return crypto.randomBytes(32).toString('base64url');
}

export function derivePkceChallengeS256(verifier: string): string {
  return crypto.createHash('sha256').update(verifier, 'ascii').digest('base64url');
}

function deriveAes256Key(keyMaterial: string): Buffer {
  if (/^[0-9a-f]{64}$/i.test(keyMaterial)) {
    return Buffer.from(keyMaterial, 'hex');
  }
  return crypto.createHash('sha256').update(`oauth-token-key:${keyMaterial}`, 'utf8').digest();
}

export function encryptSecretAesGcm(
  keyMaterial: string,
  plaintext: string,
  keyVersion = 1,
): {
  ciphertextB64: string;
  nonceB64: string;
  authTagB64: string;
  keyVersion: number;
} {
  const key = deriveAes256Key(keyMaterial);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return {
    ciphertextB64: ciphertext.toString('base64'),
    nonceB64: iv.toString('base64'),
    authTagB64: authTag.toString('base64'),
    keyVersion,
  };
}

export function decryptSecretAesGcm(
  keyMaterial: string,
  encrypted: {
    ciphertextB64: string;
    nonceB64: string;
    authTagB64: string;
  },
): string {
  const key = deriveAes256Key(keyMaterial);
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    key,
    Buffer.from(encrypted.nonceB64, 'base64'),
  );
  decipher.setAuthTag(Buffer.from(encrypted.authTagB64, 'base64'));
  const plaintext = Buffer.concat([
    decipher.update(Buffer.from(encrypted.ciphertextB64, 'base64')),
    decipher.final(),
  ]);
  return plaintext.toString('utf8');
}
