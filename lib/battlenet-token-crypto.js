const crypto = require('crypto');

const ALGO = 'aes-256-gcm';
const IV_BYTES = 12;

function encryptionKey() {
  // 2026-10-30 cookie-secret-20261030 : clé dédiée prioritaire (épinglée sur l'ancien COOKIE_SECRET lors de la rotation,
  // pour que les jetons Battle.net déjà chiffrés restent lisibles) ; sans elle, comportement d'avant (COOKIE_SECRET).
  const secret = process.env.BNET_TOKEN_ENCRYPTION_KEY || process.env.COOKIE_SECRET;
  if (!secret) throw new Error('COOKIE_SECRET required for Battle.net token encryption');
  return crypto.createHash('sha256').update(`bnet-tokens:${secret}`).digest();
}

function encryptSecret(plain) {
  if (!plain) return null;
  const iv = crypto.randomBytes(IV_BYTES);
  const cipher = crypto.createCipheriv(ALGO, encryptionKey(), iv);
  const enc = Buffer.concat([cipher.update(String(plain), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64url')}.${tag.toString('base64url')}.${enc.toString('base64url')}`;
}

function decryptSecret(payload) {
  if (!payload) return null;
  const [ivB64, tagB64, dataB64] = String(payload).split('.');
  if (!ivB64 || !tagB64 || !dataB64) throw new Error('Invalid encrypted token payload');
  const iv = Buffer.from(ivB64, 'base64url');
  const tag = Buffer.from(tagB64, 'base64url');
  const data = Buffer.from(dataB64, 'base64url');
  const decipher = crypto.createDecipheriv(ALGO, encryptionKey(), iv);
  decipher.setAuthTag(tag);
  const plain = Buffer.concat([decipher.update(data), decipher.final()]);
  return plain.toString('utf8');
}

module.exports = {
  encryptSecret,
  decryptSecret
};