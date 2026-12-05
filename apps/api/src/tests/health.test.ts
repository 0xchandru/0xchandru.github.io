import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { loadEnv } from '../config/env.js';
import type { PortfolioStore } from '../repositories/portfolioStore.js';

const stubStore = {
  ping: async () => true,
} as unknown as PortfolioStore;

describe('API liveness & OpenAPI smoke checks', () => {
  const app = createApp({
    env: loadEnv({ NODE_ENV: 'test' }),
    store: stubStore,
  });

  it('returns ok on GET /v1/health without leaking x-powered-by', async () => {
    const res = await request(app).get('/v1/health');
    expect(res.status).toBe(200);
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-request-id']).toBeTruthy();
    expect(res.body.data.status).toBe('ok');
    expect(res.body.data.service).toBe('portfolio-api');
  });

  it('serves OpenAPI 3.1 JSON generated from shared Zod schemas', async () => {
    const res = await request(app).get('/v1/openapi.json');
    expect(res.status).toBe(200);
    expect(res.body.openapi).toBe('3.1.0');
    expect(res.body.paths['/auth/login']).toBeDefined();
    expect(res.body.paths['/public/contact']).toBeDefined();
  });

  it('returns RFC 9457 style 404 for unknown routes', async () => {
    const res = await request(app).get('/v1/does-not-exist');
    expect(res.status).toBe(404);
    expect(res.body.code).toBe('ROUTE_NOT_FOUND');
    expect(res.body.requestId).toBeTruthy();
  });
});
