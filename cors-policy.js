'use strict';

function getAllowedOrigins(value = process.env.CORS_ORIGINS || '') {
  return value.split(',').map((origin) => origin.trim()).filter(Boolean);
}

function isOriginAllowed(origin, allowedOrigins) {
  // Native mobile clients and server-to-server calls may omit Origin.
  if (!origin) return true;
  return allowedOrigins.includes(origin);
}

function createCorsOptions() {
  const allowedOrigins = getAllowedOrigins();
  return {
    origin(origin, callback) {
      if (isOriginAllowed(origin, allowedOrigins)) return callback(null, true);
      return callback(new Error('ORIGIN_NOT_ALLOWED'));
    },
    credentials: true
  };
}

module.exports = { getAllowedOrigins, isOriginAllowed, createCorsOptions };
