'use strict';
require('dotenv').config();
const http = require('http');
const app = require('./app');
const { attachRealtime } = require('./realtime');
const { checkDatabase } = require('./database');
const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';

function start() {
  // Bind the HTTP port before touching PostgreSQL. Platform health probes must
  // be able to reach /health even while migrations or DB recovery are running.
  const server = http.createServer(app);
  const realtime = attachRealtime(server);
  app.set('realtime', realtime);

  let lastDatabaseReady = false;
  let checkingDatabase = false;
  const refreshDatabaseStatus = async () => {
    if (checkingDatabase) return;
    checkingDatabase = true;
    try {
      const ready = await checkDatabase();
      if (ready !== lastDatabaseReady) {
        console.log(ready
          ? 'MARKEZ MESSAGE: database connection restored; PostgreSQL connected and required schema verified.'
          : 'MARKEZ MESSAGE: database connection lost or schema not ready; DB-backed features remain unavailable.');
        lastDatabaseReady = ready;
      }
    } catch (error) {
      console.error('MARKEZ MESSAGE: database readiness check failed:', error.message);
      lastDatabaseReady = false;
    } finally {
      checkingDatabase = false;
    }
  };

  const databaseMonitor = setInterval(refreshDatabaseStatus, 30000);
  databaseMonitor.unref();

  server.listen(PORT, HOST, () => {
    console.log(`MARKEZ MESSAGE API listening on ${HOST}:${PORT}`);
    void refreshDatabaseStatus();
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

start();
