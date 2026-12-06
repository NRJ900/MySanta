import { loadEnv } from './config/env.js';
import { buildApp } from './app.js';

async function start() {
  const env = loadEnv();
  const app = await buildApp({ env });
  const reminderService = (app as unknown as { reminderService?: { start: () => void; stop: () => void } }).reminderService;
  reminderService?.start();

  const shutdown = async (signal: string) => {
    app.log.info(`Received ${signal}, shutting down gracefully...`);
    reminderService?.stop();
    await app.close();
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));

  try {
    await app.listen({ port: env.PORT, host: '0.0.0.0' });
    app.log.info(`MySanta API listening on port ${env.PORT}`);
  } catch (err) {
    app.log.error(err);
    process.exit(1);
  }
}

void start();
