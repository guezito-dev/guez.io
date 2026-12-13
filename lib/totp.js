const crypto = require('crypto');
const bcrypt = require('bcrypt');
const { generateSecret, generateURI, verifySync } = require('otplib');

const BACKUP_CODE_COUNT = 10;
const BACKUP_SALT_ROUNDS = 10;

function generateTotpSecret() {
  return generateSecret();
}

function totpKeyUri(username, secret) {
  const label = String(username || 'user');
  return generateURI({
    issuer: 'guez.io',
    label,
    secret
  });
}

function verifyTotpCode(secret, token) {
  const code = String(token || '').replace(/\s+/g, '');
  if (!/^\d{6}$/.test(code)) return false;
  const result = verifySync({ secret, token: code });
  return Boolean(result?.valid);
}

function formatBackupCode(raw) {
  const hex = String(raw || '').replace(/[^a-fA-F0-9]/g, '').toUpperCase();
  if (hex.length !== 8) return null;
  return `${hex.slice(0, 4)}-${hex.slice(4)}`;
}

function generateBackupCodes(count = BACKUP_CODE_COUNT) {
  const codes = [];
  const seen = new Set();
  while (codes.length < count) {
    const code = formatBackupCode(crypto.randomBytes(4).toString('hex'));
    if (!code || seen.has(code)) continue;
    seen.add(code);
    codes.push(code);
  }
  return codes;
}

function normalizeBackupCodeInput(value) {
  const compact = String(value || '').replace(/[^a-fA-F0-9]/gi, '').toUpperCase();
  if (compact.length !== 8) return null;
  return formatBackupCode(compact);
}

async function hashBackupCodes(codes) {
  const hashes = [];
  for (const code of codes) {
    hashes.push(await bcrypt.hash(code.replace(/-/g, ''), BACKUP_SALT_ROUNDS));
  }
  return hashes;
}

async function verifyBackupCode(hashes, input) {
  const normalized = normalizeBackupCodeInput(input);
  if (!normalized || !Array.isArray(hashes) || !hashes.length) return { ok: false, index: -1 };
  const compact = normalized.replace(/-/g, '');
  for (let i = 0; i < hashes.length; i += 1) {
    if (await bcrypt.compare(compact, hashes[i])) {
      return { ok: true, index: i };
    }
  }
  return { ok: false, index: -1 };
}

module.exports = {
  BACKUP_CODE_COUNT,
  generateTotpSecret,
  totpKeyUri,
  verifyTotpCode,
  generateBackupCodes,
  normalizeBackupCodeInput,
  hashBackupCodes,
  verifyBackupCode
};