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
  // Son absence ou son indisponibilité ne doit pas empêcher l'API de démarrer.
  try {
    const databaseReady = await checkDatabase();
    if (!databaseReady) {
      console.warn('MARKEZ MESSAGE: database unavailable; API starts in limited mode.');
    } else {
      console.log('MARKEZ MESSAGE: database connected.');
    }
  } catch (error) {
    console.warn('MARKEZ MESSAGE: database check failed; starting without database:', error.message);
  }

  const server = http.createServer(app);
  attachRealtime(server);

  server.listen(PORT, HOST, () => {
    console.log(`MARKEZ MESSAGE API listening on ${HOST}:${PORT}`);
  });

  const shutdown = (signal) => {
    console.log(`${signal}: shutting down`);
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
