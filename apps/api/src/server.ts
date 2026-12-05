import { createApp } from './app.js';
import { loadEnv } from './config/env.js';
import { ResendEmailProvider } from './integrations/emailProvider.js';
import { GoogleGmailProvider } from './integrations/gmailProvider.js';
import { CloudflareR2StorageProvider } from './integrations/r2Storage.js';
import { OutboxWorker } from './jobs/outboxWorker.js';
import { createLogger } from './observability/logger.js';
import { PostgresStore } from './repositories/postgresStore.js';

const env = loadEnv();
const logger = createLogger(env.LOG_LEVEL);
const store = new PostgresStore(env.DATABASE_URL);
const emailProvider = new ResendEmailProvider(env);
const gmailProvider = new GoogleGmailProvider(env);
const storage = new CloudflareR2StorageProvider(env);
const app = createApp({ env, store, emailProvider, gmailProvider, storage });

let inlineInterval: ReturnType<typeof setInterval> | null = null;
if (env.OUTBOX_INLINE_POLLER === 'true') {
  const inlineWorker = new OutboxWorker({
    env,
    store,
    emailProvider,
    gmailProvider,
    storage,
    logger,
  });
  const tick = async () => {
    try {
      await inlineWorker.runBatch(10);
    } catch (err) {
      logger.error({ err }, 'Inline outbox poll error');
    }
  };
  inlineInterval = setInterval(() => void tick(), 10_000);
  logger.info('Inline outbox poller enabled on API process (single-instance PaaS mode)');
}

const server = app.listen(env.PORT, () => {
  logger.info({ port: env.PORT, env: env.NODE_ENV }, 'API server listening');
});

function shutdown(signal: string) {
  logger.info({ signal }, 'Shutting down API server');
  if (inlineInterval) {
    clearInterval(inlineInterval);
  }
  server.close(async () => {
    await store.close();
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
