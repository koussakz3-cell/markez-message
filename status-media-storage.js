'use strict';

const crypto = require('node:crypto');
const {
  S3Client, PutObjectCommand, HeadObjectCommand,
  GetObjectCommand, DeleteObjectCommand
} = require('@aws-sdk/client-s3');
const { getSignedUrl } = require('@aws-sdk/s3-request-presigner');

const MAX_STATUS_MEDIA_BYTES = 100 * 1024 * 1024;
const MIME_BY_KIND = {
  image: new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']),
  video: new Set(['video/mp4', 'video/webm', 'video/quicktime'])
};

let client;
function config() {
  const { STATUS_MEDIA_S3_BUCKET: bucket, STATUS_MEDIA_S3_ENDPOINT: endpoint,
    STATUS_MEDIA_S3_REGION: region, STATUS_MEDIA_S3_ACCESS_KEY_ID: accessKeyId,
    STATUS_MEDIA_S3_SECRET_ACCESS_KEY: secretAccessKey } = process.env;
  if (!bucket || !endpoint || !region || !accessKeyId || !secretAccessKey) return null;
  return { bucket, endpoint, region, credentials: { accessKeyId, secretAccessKey } };
}
function getClient() {
  const cfg = config();
  if (!cfg) return null;
  if (!client) client = new S3Client({
    region: cfg.region, endpoint: cfg.endpoint, forcePathStyle: process.env.STATUS_MEDIA_S3_FORCE_PATH_STYLE !== 'false',
    credentials: cfg.credentials
  });
  return client;
}
function isConfigured() { return Boolean(config()); }
function validateMedia(kind, mime, sizeBytes) {
  return Boolean(MIME_BY_KIND[kind] && MIME_BY_KIND[kind].has(mime)
    && Number.isSafeInteger(sizeBytes) && sizeBytes > 0 && sizeBytes <= MAX_STATUS_MEDIA_BYTES);
}
function makeObjectKey(userId, profileId) {
  return 'status-media/' + userId + '/' + profileId + '/' + crypto.randomUUID();
}
async function createUploadUrl(key, mime) {
  const cfg = config(), s3 = getClient();
  if (!cfg || !s3) throw new Error('STATUS_MEDIA_STORAGE_NOT_CONFIGURED');
  const command = new PutObjectCommand({ Bucket: cfg.bucket, Key: key, ContentType: mime });
  return getSignedUrl(s3, command, { expiresIn: 300 });
}
async function inspectObject(key) {
  const cfg = config(), s3 = getClient();
  if (!cfg || !s3) throw new Error('STATUS_MEDIA_STORAGE_NOT_CONFIGURED');
  return s3.send(new HeadObjectCommand({ Bucket: cfg.bucket, Key: key }));
}
async function createReadUrl(key) {
  const cfg = config(), s3 = getClient();
  if (!cfg || !s3) throw new Error('STATUS_MEDIA_STORAGE_NOT_CONFIGURED');
  return getSignedUrl(s3, new GetObjectCommand({ Bucket: cfg.bucket, Key: key }), { expiresIn: 120 });
}
async function deleteObject(key) {
  const cfg = config(), s3 = getClient();
  if (!cfg || !s3) throw new Error('STATUS_MEDIA_STORAGE_NOT_CONFIGURED');
  await s3.send(new DeleteObjectCommand({ Bucket: cfg.bucket, Key: key }));
}
module.exports = {
  MAX_STATUS_MEDIA_BYTES, MIME_BY_KIND, isConfigured, validateMedia,
  makeObjectKey, createUploadUrl, inspectObject, createReadUrl, deleteObject
};
