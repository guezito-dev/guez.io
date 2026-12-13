const bcrypt = require('bcrypt');
const db = require('../server/db');
const { decryptMfaSecret } = require('./mfa-crypto');
const { verifyTotpCode, verifyBackupCode } = require('./totp');
async function verifyUserPassword(userId, password) {
  const user = db.getUserById(userId);
  if (!user) throw new Error('User not found');
  const ok = await bcrypt.compare(String(password || ''), user.password_hash);
  if (!ok) throw new Error('Current password is incorrect');
  return user;
}

function isTotpEnabledForUser(user) {
  if (!user) return false;
  const row = db.getUserTotp(user.id);
  return Boolean(row?.enabled_at);
}

function getTotpSecretForUser(userId) {
  const row = db.getUserTotp(userId);
  if (!row?.secret_encrypted) return null;
  return decryptMfaSecret(row.secret_encrypted);
}

async function verifyUserTotpOrBackup(userId, code) {
  const row = db.getUserTotp(userId);
  if (!row?.enabled_at) throw new Error('Two-factor authentication is not enabled.');
  const secret = decryptMfaSecret(row.secret_encrypted);
  if (verifyTotpCode(secret, code)) {
    return { method: 'totp' };
  }

  const hashes = row.backup_codes_json ? JSON.parse(row.backup_codes_json) : [];
  const backup = await verifyBackupCode(hashes, code);
  if (backup.ok) {
    hashes.splice(backup.index, 1);
    db.updateTotpBackupCodes(userId, hashes);
    return { method: 'backup' };
  }

  throw new Error('Invalid authentication code.');
}

async function assertReauth(user, { password, totpCode } = {}) {
  await verifyUserPassword(user.id, password);
  if (isTotpEnabledForUser(user)) {
    if (!totpCode) throw new Error('Authentication code required.');
    await verifyUserTotpOrBackup(user.id, totpCode);
  }
}

module.exports = {
  verifyUserPassword,
  isTotpEnabledForUser,
  getTotpSecretForUser,
  verifyUserTotpOrBackup,
  assertReauth
};