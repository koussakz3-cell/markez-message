'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');

const root = path.join(__dirname, '..');

test('server entry points and route modules pass Node syntax validation', () => {
  const files = [
    'server.js',
    'app.js',
    'auth.js',
    'creator.js',
    'health.js'
  ];

  for (const file of files) {
    const result = spawnSync(process.execPath, ['--check', path.join(root, file)], {
      encoding: 'utf8'
    });
    assert.equal(
      result.status,
      0,
      `Syntax validation failed for ${file}:\n${result.stderr || result.stdout}`
    );
  }
});
