'use strict';
const { Server } = require('socket.io');
const { createCorsOptions } = require('./cors-policy');

function attachRealtime(httpServer) {
  const io = new Server(httpServer, {
    cors: createCorsOptions(),
    maxHttpBufferSize: 1e6,
    pingInterval: 25000,
    pingTimeout: 20000
  });

  // TODO: verify access tokens in io.use() before enabling private events.
  // Never broadcast messages to rooms until membership is checked server-side.
  io.on('connection', (socket) => {
    socket.emit('server:ready', { service: 'MARKEZ MESSAGE' });
  });
  return io;
}
module.exports = { attachRealtime };
