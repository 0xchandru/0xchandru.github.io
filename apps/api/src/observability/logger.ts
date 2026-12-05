import pino from 'pino';

export function createLogger(level: string = 'info') {
  return pino({
    level,
    redact: {
      paths: [
        'req.headers.authorization',
        'req.headers.cookie',
        'req.headers["x-csrf-token"]',
        '*.password',
        '*.currentPassword',
        '*.newPassword',
        '*.otp',
        '*.code',
        '*.token',
        '*.rawToken',
        '*.csrfToken',
        '*.refreshToken',
        '*.secret',
        '*.bodyText',
        '*.bodyHtml',
        '*.presignedUrl',
      ],
      censor: '[REDACTED]',
    },
  });
}
