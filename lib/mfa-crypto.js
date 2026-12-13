const crypto = require('crypto');

const ALGO = 'aes-256-gcm';
const IV_BYTES = 12;

/**
 * Secrets used to derive the AES key for TOTP ciphertext.
 * Prefer MFA_ENCRYPTION_KEY when set (shared prod↔test so users.db mirrors keep 2FA working).
 * Always include COOKIE_SECRET as fallback so older rows still decrypt.
 */
function secretMaterials() {
  const list = [];
  if (process.env.MFA_ENCRYPTION_KEY) list.push(String(process.env.MFA_ENCRYPTION_KEY));
  if (process.env.COOKIE_SECRET) list.push(String(process.env.COOKIE_SECRET));
  // Deduplicate while preserving order
  return [...new Set(list.filter(Boolean))];
}

function keyFromMaterial(secret) {
  return crypto.createHash('sha256').update(`mfa-secrets:${secret}`).digest();
}

function encryptionKey() {
  const materials = secretMaterials();
  if (!materials.length) throw new Error('COOKIE_SECRET or MFA_ENCRYPTION_KEY required for MFA secret encryption');
  return keyFromMaterial(materials[0]);
}

function encryptMfaSecret(plain) {
  if (!plain) return null;
  const iv = crypto.randomBytes(IV_BYTES);
  const cipher = crypto.createCipheriv(ALGO, encryptionKey(), iv);
  const enc = Buffer.concat([cipher.update(String(plain), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64url')}.${tag.toString('base64url')}.${enc.toString('base64url')}`;
}

function decryptMfaSecret(payload) {
  if (!payload) return null;
  const [ivB64, tagB64, dataB64] = String(payload).split('.');
  if (!ivB64 || !tagB64 || !dataB64) throw new Error('Invalid encrypted MFA payload');
  const iv = Buffer.from(ivB64, 'base64url');
  const tag = Buffer.from(tagB64, 'base64url');
  const data = Buffer.from(dataB64, 'base64url');

  const materials = secretMaterials();
  if (!materials.length) throw new Error('COOKIE_SECRET or MFA_ENCRYPTION_KEY required for MFA secret encryption');

  let lastErr = null;
  for (const material of materials) {
    try {
      const decipher = crypto.createDecipheriv(ALGO, keyFromMaterial(material), iv);
      decipher.setAuthTag(tag);
      const plain = Buffer.concat([decipher.update(data), decipher.final()]);
      return plain.toString('utf8');
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr || new Error('Unable to decrypt MFA secret');
}

module.exports = {
  encryptMfaSecret,
  decryptMfaSecret
};
