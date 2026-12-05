import type { NextFunction, Request, Response } from 'express';
import { RateLimitError } from '../observability/errors.js';
import type { PortfolioStore } from '../repositories/portfolioStore.js';
import { hashClientIp } from '../security/crypto.js';

export function createRateLimiter(options: {
  store: PortfolioStore;
  hmacKey: string;
  prefix: string;
  windowSeconds: number;
  maxHits: number;
}) {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const ipSignal = hashClientIp(options.hmacKey, req.ip) ?? 'unknown';
      const bucketKey = `${options.prefix}:${ipSignal}`;
      const result = await options.store.consumeRateLimit(
        bucketKey,
        options.windowSeconds,
        options.maxHits,
      );
      res.setHeader('X-RateLimit-Remaining', String(result.remaining));
      res.setHeader('X-RateLimit-Reset', result.resetAt.toISOString());
      if (!result.allowed) {
        const retryAfter = Math.max(1, Math.ceil((result.resetAt.getTime() - Date.now()) / 1000));
        res.setHeader('Retry-After', String(retryAfter));
        next(new RateLimitError(retryAfter));
        return;
      }
      next();
    } catch (err) {
      next(err);
    }
  };
}
