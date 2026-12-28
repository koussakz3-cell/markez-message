'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

test('conserve l’identité de marque MARKEZ MESSAGE', () => {
  assert.match(html, /<title>MARKEZ MESSAGE<\/title>/);
  assert.match(html, /--head:#071B3A/);
  assert.match(html, /--green:#00c896/);
  assert.match(html, /--bg:#071b25/);
  assert.match(html, /MESSAGE • CONNECT • SHARE/);
});

test('applique les quotas de stockage annoncés', () => {
  assert.match(html, /function limitBytes\(\)\{return\(\(S\.acc&&S\.acc\.plan==="premium"\)\?700:250\)\*1048576;\}/);
  assert.match(html, /Limite : 250 Mo en gratuit, 700 Mo en Premium\./);
});

test('applique les durées de messages vocaux annoncées', () => {
  assert.match(html, /S\.acc&&S\.acc\.plan==="premium"\?300000:180000/);
  assert.match(html, /3 minutes maximum/);
  assert.match(html, /5 minutes maximum/);
});

test('n’expose plus la fonctionnalité de connexion mémorisée', () => {
  assert.doesNotMatch(html, /connexion mémorisée/i);
});

test('le backend exige une appartenance à la conversation', () => {
  const schema = fs.readFileSync(path.join(__dirname, '..', 'schema.sql'), 'utf8');
  const messages = fs.readFileSync(path.join(__dirname, '..', 'messages.js'), 'utf8');
  assert.match(schema, /CREATE TABLE IF NOT EXISTS conversation_members/);
  assert.match(messages, /FROM conversation_members/);
  assert.match(messages, /NOT_CONVERSATION_MEMBER/);
});

test('le sujet du JWT doit être un UUID', () => {
  const auth = fs.readFileSync(path.join(__dirname, '..', 'require-auth.js'), 'utf8');
  assert.match(auth, /NOT a string|typeof payload\.sub/);
  assert.match(auth, /INVALID_TOKEN/);
});

test('refuse la réutilisation d’un identifiant client avec un contenu différent', () => {
  const messages = fs.readFileSync(path.join(__dirname, '..', 'messages.js'), 'utf8');
  assert.match(messages, /WHERE messages\.conversation_id = EXCLUDED\.conversation_id/);
  assert.match(messages, /AND messages\.body = EXCLUDED\.body/);
  assert.match(messages, /CLIENT_MESSAGE_ID_CONFLICT/);
});
