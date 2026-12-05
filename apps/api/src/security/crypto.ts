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
