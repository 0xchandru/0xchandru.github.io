import { createApp } from './app.js';
import { loadEnv } from './config/env.js';
import { createLogger } from './observability/logger.js';
import { PostgresStore } from './repositories/postgresStore.js';

const env = loadEnv();
const logger = createLogger(env.LOG_LEVEL);
const store = new PostgresStore(env.DATABASE_URL);
const app = createApp({ env, store });

const server = app.listen(env.PORT, () => {
  logger.info({ port: env.PORT, env: env.NODE_ENV }, 'API server listening');
});

function shutdown(signal: string) {
  logger.info({ signal }, 'Shutting down API server');
  server.close(async () => {
    await store.close();
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
