'use strict';

const fs = require('fs');
const config = require('./config');
const logger = require('./logger');
const db = require('./db/pool');
const app = require('./app');
const push = require('./services/push');
const dispatcher = require('./services/dispatcher');
const scheduler = require('./services/scheduler');

async function start() {
  fs.mkdirSync(config.uploads.dir, { recursive: true });

  const databaseOk = await db.healthCheck().catch((error) => {
    logger.error('Cannot reach MySQL', { error: error.message });
    return false;
  });
  if (!databaseOk) {
    logger.error('Refusing to start without a database connection');
    process.exit(1);
  }

  push.init();

  const server = app.listen(config.port, () => {
    logger.info(`Kartar Complaints API listening on port ${config.port}`, {
      env: config.env,
      appUrl: config.appUrl,
      push: config.push.enabled ? 'configured' : 'not configured',
      whatsapp: config.whatsapp.provider,
    });

    if (!config.push.enabled) {
      logger.warn('VAPID keys are missing, so web push is disabled. Run: npm run vapid');
    }
  });

  dispatcher.start();
  scheduler.start();

  const shutdown = (signal) => {
    logger.info(`${signal} received, shutting down`);
    dispatcher.stop();
    scheduler.stop();
    server.close(async () => {
      await db.close().catch(() => {});
      process.exit(0);
    });
    // Do not let a stuck connection hold the process open forever.
    setTimeout(() => process.exit(1), 10_000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));

  process.on('unhandledRejection', (reason) => {
    logger.error('Unhandled promise rejection', { error: reason });
  });
  process.on('uncaughtException', (error) => {
    logger.error('Uncaught exception, exiting so PM2 can restart us', { error });
    process.exit(1);
  });
}

start().catch((error) => {
  logger.error('Failed to start', { error });
  process.exit(1);
});
