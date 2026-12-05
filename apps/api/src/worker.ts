import { loadEnv } from './config/env.js';
import { ResendEmailProvider } from './integrations/emailProvider.js';
import { OutboxWorker } from './jobs/outboxWorker.js';
import { createLogger } from './observability/logger.js';
import { PostgresStore } from './repositories/postgresStore.js';

const env = loadEnv();
const logger = createLogger(env.LOG_LEVEL);

if (!env.DATABASE_URL) {
  logger.error('DATABASE_URL is required to run outbox worker');
  process.exit(1);
}

const store = new PostgresStore(env.DATABASE_URL);
const emailProvider = new ResendEmailProvider(env);
const worker = new OutboxWorker({ env, store, emailProvider, logger });

let running = true;

async function poll() {
  if (!running) return;
  try {
    const processed = await worker.runBatch(10);
    if (processed > 0) {
      logger.info({ processed }, 'Processed outbox batch');
    }
  } catch (err) {
    logger.error({ err }, 'Outbox poll error');
  }
}

logger.info({ env: env.NODE_ENV }, 'Outbox worker process started');
void poll();
const interval = setInterval(() => void poll(), 5_000);

async function shutdown(signal: string) {
  logger.info({ signal }, 'Shutting down outbox worker');
  running = false;
  clearInterval(interval);
  await store.close();
  process.exit(0);
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
