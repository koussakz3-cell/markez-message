'use strict';

require('dotenv').config();

const http = require('http');
const app = require('./app');
const { attachRealtime } = require('./realtime');
const { checkDatabase } = require('./database');

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';

async function start() {
  let databaseReady = false;
  try {
    databaseReady = await checkDatabase();
  } catch (error) {
    console.error('MARKEZ MESSAGE: database readiness check failed:', error.message);
  }

  if (!databaseReady && process.env.NODE_ENV === 'production') {
    throw new Error('PostgreSQL is not ready (connection or required schema missing); refusing limited-mode production startup.');
  }
  if (!databaseReady) {
    console.warn('MARKEZ MESSAGE: database unavailable; API starts in limited development mode.');
  } else {
    console.log('MARKEZ MESSAGE: PostgreSQL connected and required schema verified.');
  }

  // In development only, retry checks to recover after a temporary local outage.
  let lastDatabaseReady = databaseReady;
  const databaseMonitor = setInterval(async () => {
    const ready = await checkDatabase();
    if (ready !== lastDatabaseReady) {
      console.log(ready
        ? 'MARKEZ MESSAGE: database connection restored; schema verified.'
        : 'MARKEZ MESSAGE: database connection lost or schema unavailable.');
      lastDatabaseReady = ready;
    }
  }, 30000);
  databaseMonitor.unref();

  const server = http.createServer(app);
  const realtime = attachRealtime(server);
  app.set('realtime', realtime);

  server.listen(PORT, HOST, () => {
    console.log(`MARKEZ MESSAGE API listening on ${HOST}:${PORT}`);
  });

  const shutdown = (signal) => {
    console.log(`${signal}: shutting down`);
    clearInterval(databaseMonitor);
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(1), 10000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

start().catch((error) => {
  console.error('Startup failed:', error.message);
  process.exit(1);
});
