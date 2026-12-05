import type { ApiEnv } from '../config/env.js';

export interface TurnstileVerifier {
  isConfigured(): boolean;
  verify(token: string | undefined, remoteIp?: string): Promise<boolean>;
}

export class CloudflareTurnstileVerifier implements TurnstileVerifier {
  private readonly secretKey: string;

  constructor(env: ApiEnv) {
    this.secretKey = env.TURNSTILE_SECRET_KEY;
  }

  isConfigured(): boolean {
    return Boolean(this.secretKey);
  }

  async verify(token: string | undefined, remoteIp?: string): Promise<boolean> {
    if (!this.secretKey) {
      return true;
    }
    if (!token) {
      return false;
    }

    const body = new URLSearchParams({
      secret: this.secretKey,
      response: token,
    });
    if (remoteIp) {
      body.set('remoteip', remoteIp);
    }

    const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });
    if (!response.ok) {
      return false;
    }
    const payload = (await response.json()) as { success?: boolean };
    return payload.success === true;
  }
}
