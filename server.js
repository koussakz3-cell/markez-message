'use strict';

require('dotenv').config();

const http = require('http');
const app = require('./app');
const { attachRealtime } = require('./realtime');
const { checkDatabase } = require('./database');

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';

async function start() {
  // La base de données est facultative au démarrage.
  let databaseReady = false;
  try {
    databaseReady = await checkDatabase();
    if (!databaseReady) {
      console.warn('MARKEZ MESSAGE: database unavailable; API starts in limited mode.');
    } else {
      console.log('MARKEZ MESSAGE: database connected.');
    }
  } catch (error) {
    console.warn('MARKEZ MESSAGE: database check failed; starting without database:', error.message);
  }

  // Retry database checks so a temporary startup outage can recover without
  // restarting the Node process.
  let lastDatabaseReady = databaseReady;
  const databaseMonitor = setInterval(async () => {
    const ready = await checkDatabase();
    if (ready !== lastDatabaseReady) {
      console.log(ready
        ? 'MARKEZ MESSAGE: database connection restored.'
        : 'MARKEZ MESSAGE: database connection lost; API is in limited mode.');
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
