import { createApp } from './app.js';
import { loadEnv } from './config/env.js';
import { RuntimeFlagController } from './config/runtimeFlags.js';
import { ResendEmailProvider } from './integrations/emailProvider.js';
import { GoogleGmailProvider } from './integrations/gmailProvider.js';
import { CloudflareR2StorageProvider } from './integrations/r2Storage.js';
import { OutboxWorker } from './jobs/outboxWorker.js';
import { createLogger } from './observability/logger.js';
import { PostgresStore } from './repositories/postgresStore.js';

const env = loadEnv();
const logger = createLogger(env.LOG_LEVEL);
const store = new PostgresStore(env.DATABASE_URL);
const runtimeFlags = new RuntimeFlagController(env);
const emailProvider = new ResendEmailProvider(env);
const gmailProvider = new GoogleGmailProvider(env, runtimeFlags);
const storage = new CloudflareR2StorageProvider(env);

let inlineInterval: ReturnType<typeof setInterval> | null = null;
let inlinePollCount = 0;
const inlineWorker = new OutboxWorker({
  env,
  store,
  emailProvider,
  gmailProvider,
  storage,
  logger,
});

function syncInlinePoller(enabled: boolean) {
  if (enabled && !inlineInterval) {
    const tick = async () => {
      try {
        await inlineWorker.runBatch(10);
        await inlineWorker.cleanupExpiredMediaIntents(20);
        inlinePollCount += 1;
        // Run periodic retention cleanup roughly once per hour (360 * 10s ticks).
        if (inlinePollCount % 360 === 0) {
          await store.runMaintenanceCleanup(180);
        }
      } catch (err) {
        logger.error({ err }, 'Inline outbox poll error');
      }
    };
    inlineInterval = setInterval(() => void tick(), 10_000);
    logger.info('Inline outbox poller enabled on API process');
  } else if (!enabled && inlineInterval) {
    clearInterval(inlineInterval);
    inlineInterval = null;
    logger.info('Inline outbox poller stopped via Admin runtime controls');
  }
}

runtimeFlags.setOnChange((next) => {
  syncInlinePoller(next.inlineOutboxPoller);
});

const app = createApp({ env, store, runtimeFlags, emailProvider, gmailProvider, storage });

syncInlinePoller(runtimeFlags.get().inlineOutboxPoller);

// Hydrate admin-managed runtime feature booleans from database site_settings on startup.
void store
  .getAdminSiteSettings()
  .then((settings) => {
    runtimeFlags.hydrateFromEnvAndDb(env, settings as Record<string, unknown>);
  })
  .catch((err) => {
    logger.warn({ err }, 'Unable to hydrate runtime controls from database at startup');
  });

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
