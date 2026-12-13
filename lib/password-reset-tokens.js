const crypto = require('crypto');

const RESET_TTL_MS = Number(process.env.PASSWORD_RESET_TTL_MINUTES || 60) * 60 * 1000;

function generateResetToken() {
  return crypto.randomBytes(32).toString('base64url');
}

function hashResetToken(token) {
  return crypto.createHash('sha256').update(String(token), 'utf8').digest('hex');
}

function resetTokenExpiresAt() {
  return new Date(Date.now() + RESET_TTL_MS).toISOString();
}

function isResetTokenExpired(expiresAt) {
  return new Date(expiresAt).getTime() <= Date.now();
}

module.exports = {
  RESET_TTL_MS,
  generateResetToken,
  hashResetToken,
  resetTokenExpiresAt,
  isResetTokenExpired
};