import type { NextFunction, Request, Response } from 'express';
import type { z } from 'zod';
import { ValidationError } from '../observability/errors.js';

export function validateBody<T extends z.ZodType>(schema: T) {
  return (req: Request, res: Response, next: NextFunction) => {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      next(
        new ValidationError(
          'Invalid request body',
          issue ? `${issue.path.join('.') || 'body'}: ${issue.message}` : undefined,
        ),
      );
      return;
    }
    res.locals.validatedBody = parsed.data;
    next();
  };
}

export function validateQuery<T extends z.ZodType>(schema: T) {
  return (req: Request, res: Response, next: NextFunction) => {
    const parsed = schema.safeParse(req.query);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      next(
        new ValidationError(
          'Invalid query parameters',
          issue ? `${issue.path.join('.') || 'query'}: ${issue.message}` : undefined,
        ),
      );
      return;
    }
    res.locals.validatedQuery = parsed.data;
    next();
  };
}

export function validateParams<T extends z.ZodType>(schema: T) {
  return (req: Request, res: Response, next: NextFunction) => {
    const parsed = schema.safeParse(req.params);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      next(
        new ValidationError(
          'Invalid path parameters',
          issue ? `${issue.path.join('.') || 'params'}: ${issue.message}` : undefined,
        ),
      );
      return;
    }
    res.locals.validatedParams = parsed.data;
    next();
  };
}
