/**
 * Username reservation + case-insensitive uniqueness helpers.
 * ASCII-only usernames are enforced by validateUsername in auth.js.
 */

const RESERVED_USERNAMES = new Set([
  'admin',
  'administrator',
  'root',
  'guez',
  'guezio',
  'support',
  'moderator',
  'mod',
  'system',
  'official',
  'help',
  'security',
  'staff',
  'owner'
]);

function normalizeUsernameKey(username) {
  return String(username || '').trim().toLowerCase();
}

function reservedUsernamesFromEnv() {
  const raw = process.env.ADMIN_USERS || '';
  return raw
    .split(',')
    .map((s) => normalizeUsernameKey(s))
    .filter(Boolean);
}

function isReservedUsername(username) {
  const key = normalizeUsernameKey(username);
  if (!key) return true;
  if (RESERVED_USERNAMES.has(key)) return true;
  if (reservedUsernamesFromEnv().includes(key)) return true;
  return false;
}

function assertUsernameAvailable(username, opts = {}) {
  const isTaken = opts.isTaken;
  const excludeUserId = opts.excludeUserId == null ? null : opts.excludeUserId;
  const key = normalizeUsernameKey(username);
  if (!key) throw new Error('Username already taken');
  if (isReservedUsername(username)) {
    throw new Error('Username already taken');
  }
  if (typeof isTaken === 'function' && isTaken(username, excludeUserId)) {
    throw new Error('Username already taken');
  }
  return username;
}

module.exports = {
  RESERVED_USERNAMES,
  normalizeUsernameKey,
  isReservedUsername,
  assertUsernameAvailable
};
