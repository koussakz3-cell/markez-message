'use strict';

function getAllowedOrigins(value = process.env.CORS_ORIGINS || '') {
  const configured = value.split(',').map((origin) => origin.trim()).filter(Boolean);
  if (arguments.length > 0) return configured;
  const platformOrigins = [process.env.PUBLIC_APP_URL, process.env.RENDER_EXTERNAL_URL,
    'https://markez-message-ef1fd.containers.snapdeploy.app']
    .filter(Boolean).map((origin) => origin.replace(/\/$/, ''));
  return Array.from(new Set([...configured, ...platformOrigins]));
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
