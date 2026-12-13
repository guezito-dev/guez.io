const bcrypt = require('bcrypt');
const {
  createUser,
  getUserByUsername,
  getUserById,
  getUserTotp,
  isUsernameTaken,
  updateUsername,
  updateEmail,
  updatePasswordHash,
  createSession,
  getSession,
  deleteSession,
  purgeExpiredSessions,
  getUserForPasswordReset,
  getUserByLoginIdentifier,
  deleteUser,
  deleteAllSessionsForUser,
  getSessionsForUser,
  invalidatePasswordResetTokensForUser,
  createPasswordResetToken,
  getPasswordResetTokenByHash,
  markPasswordResetTokenUsed,
  purgeExpiredPasswordResetTokens
} = require('./db');
const { assertPasswordNotBreached } = require('../lib/password-breach');
const { assertUsernameAvailable } = require('../lib/username-policy');
const {
  generateResetToken,
  hashResetToken,
  resetTokenExpiresAt,
  isResetTokenExpired
} = require('../lib/password-reset-tokens');
const { sendPasswordResetEmail } = require('../lib/password-reset-email');

const SITE_URL = process.env.CONTACT_ACK_SITE_URL || 'https://guez.io';

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const REMEMBER_TTL_MS = 365 * 24 * 60 * 60 * 1000;
const USERNAME_CHANGE_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000;

purgeExpiredSessions();

function generateSessionId() {
  return require('crypto').randomBytes(32).toString('hex');
}

const SALT_ROUNDS = 12;

function validateUsername(username) {
  const u = (username || '').trim();
  if (u.length < 3 || u.length > 24) {
    throw new Error('Username must be 3 to 24 characters');
  }
  if (!/^[a-zA-Z0-9_-]+$/.test(u)) {
    throw new Error('Username may only contain letters, numbers, _ and -');
  }
  return u;
}

async function validatePassword(password) {
  if (!password || password.length < 8) {
    throw new Error('Password must be at least 8 characters');
  }
  await assertPasswordNotBreached(password);
}

function revokeSessionsExcept(userId, keepSessionId = null) {
  const now = Date.now();
  for (const sess of getSessionsForUser(userId)) {
    if (keepSessionId && sess.id === keepSessionId) continue;
    if (new Date(sess.expires_at).getTime() <= now) continue;
    deleteSession(sess.id);
  }
}

function validateEmail(email) {
  const e = (email || '').trim().toLowerCase();
  if (!e) return null;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) {
    throw new Error('Invalid email address');
  }
  return e;
}

async function register(username, password) {
  const u = validateUsername(username);
  assertUsernameAvailable(u, { isTaken: isUsernameTaken });
  await validatePassword(password);
  const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);
  return createUser(u, passwordHash);
}

function publicUser(user) {
  return {
    id: user.id,
    username: user.username,
    email: user.email || null,
    profile_image: user.profile_image || null
  };
}

function createSessionForUser(user, _rememberMe = true) {
  // Always issue a long-lived ("remember") session (365d), regardless of checkbox.
  const rememberMe = true;
  const ttl = REMEMBER_TTL_MS;
  const sessionId = generateSessionId();
  const expiresAt = new Date(Date.now() + ttl);
  createSession(sessionId, user.id, expiresAt, rememberMe);
  return {
    sessionId,
    rememberMe,
    maxAge: ttl,
    user: publicUser(user)
  };
}

async function verifyCredentials(username, password) {
  const user = getUserByUsername(username);
  if (!user) throw new Error('Invalid credentials');
  const ok = await bcrypt.compare(password, user.password_hash);
  if (!ok) throw new Error('Invalid credentials');
  return user;
}

function userNeedsTotpStep(user) {
  const totp = getUserTotp(user.id);
  return Boolean(totp?.enabled_at);
}

async function login(username, password, _rememberMe = true) {
  const user = await verifyCredentials(username, password);
  const rememberMe = true;
  if (userNeedsTotpStep(user)) {
    return {
      needsTotp: true,
      userId: user.id,
      rememberMe,
      user: publicUser(user)
    };
  }
  return createSessionForUser(user, rememberMe);
}

function getActiveSession(sessionId) {
  if (!sessionId) return null;
  const sess = getSession(sessionId);
  if (!sess) return null;
  if (new Date(sess.expires_at).getTime() <= Date.now()) {
    deleteSession(sessionId);
    return null;
  }
  return sess;
}

function destroySession(sessionId) {
  if (sessionId) deleteSession(sessionId);
}

function getUserFromSession(sessionId) {
  const sess = getActiveSession(sessionId);
  if (!sess) return null;
  const user = getUserById(sess.user_id);
  if (!user) return null;
  return {
    id: user.id,
    username: user.username,
    email: user.email || null,
    profile_image: user.profile_image || null
  };
}

async function verifyPassword(userId, password) {
  const user = getUserById(userId);
  if (!user) throw new Error('User not found');
  const ok = await bcrypt.compare(password, user.password_hash);
  if (!ok) throw new Error('Current password is incorrect');
  return user;
}

function assertUsernameChangeAllowed(user) {
  if (!user.username_changed_at) return;
  const last = new Date(user.username_changed_at).getTime();
  const remaining = USERNAME_CHANGE_COOLDOWN_MS - (Date.now() - last);
  if (remaining > 0) {
    const daysLeft = Math.ceil(remaining / (24 * 60 * 60 * 1000));
    throw new Error(`You can change your username again in ${daysLeft} day(s).`);
  }
}

async function changeUsername(userId, newUsername) {
  const user = getUserById(userId);
  if (!user) throw new Error('User not found');
  const u = validateUsername(newUsername);
  if (u.toLowerCase() === String(user.username || '').toLowerCase()) {
    if (u === user.username) throw new Error('That is already your username');
    // same key, different spelling — still treat as taken/noop
    throw new Error('That is already your username');
  }
  assertUsernameChangeAllowed(user);
  assertUsernameAvailable(u, { isTaken: isUsernameTaken, excludeUserId: userId });
  updateUsername(userId, u);
  return u;
}

async function changePassword(userId, currentPassword, newPassword, { keepSessionId } = {}) {
  await verifyPassword(userId, currentPassword);
  await validatePassword(newPassword);
  const hash = await bcrypt.hash(newPassword, SALT_ROUNDS);
  updatePasswordHash(userId, hash);
  revokeSessionsExcept(userId, keepSessionId);
}

async function setInitialPassword(userId, newPassword, { keepSessionId } = {}) {
  await validatePassword(newPassword);
  const hash = await bcrypt.hash(newPassword, SALT_ROUNDS);
  updatePasswordHash(userId, hash);
  revokeSessionsExcept(userId, keepSessionId);
}

async function setEmail(userId, email) {
  const e = validateEmail(email);
  updateEmail(userId, e);
  return e;
}

async function deleteAccount(userId, password) {
  await verifyPassword(userId, password);
  deleteUser(userId);
}

async function adminSetPassword(userId, newPassword) {
  await validatePassword(newPassword);
  const user = getUserById(userId);
  if (!user) throw new Error('User not found');
  const hash = await bcrypt.hash(newPassword, SALT_ROUNDS);
  updatePasswordHash(userId, hash);
  deleteAllSessionsForUser(userId);
}

async function requestPasswordReset(identifier) {
  purgeExpiredPasswordResetTokens();
  const user = getUserByLoginIdentifier(identifier);
  if (!user?.email) {
    return { requested: true, emailed: false };
  }
  invalidatePasswordResetTokensForUser(user.id);
  const token = generateResetToken();
  const tokenHash = hashResetToken(token);
  createPasswordResetToken(user.id, tokenHash, resetTokenExpiresAt());
  const resetUrl = `${SITE_URL}/reset-password?token=${encodeURIComponent(token)}`;
  await sendPasswordResetEmail(user, resetUrl);
  return { requested: true, emailed: true, userId: user.id, username: user.username };
}

function lookupValidPasswordResetToken(rawToken) {
  if (!rawToken) return null;
  purgeExpiredPasswordResetTokens();
  const row = getPasswordResetTokenByHash(hashResetToken(rawToken));
  if (!row || row.used_at || isResetTokenExpired(row.expires_at)) return null;
  const user = getUserById(row.user_id);
  if (!user) return null;
  return { row, user };
}

async function completePasswordResetWithToken(rawToken, newPassword) {
  const match = lookupValidPasswordResetToken(rawToken);
  if (!match) {
    throw new Error('This reset link is invalid or has expired. Request a new one from the forgot-password page.');
  }
  await validatePassword(newPassword);
  const hash = await bcrypt.hash(newPassword, SALT_ROUNDS);
  updatePasswordHash(match.user.id, hash);
  markPasswordResetTokenUsed(match.row.id);
  invalidatePasswordResetTokensForUser(match.user.id);
  deleteAllSessionsForUser(match.user.id);
  return match.user;
}

module.exports = {
  register,
  login,
  verifyCredentials,
  createSessionForUser,
  userNeedsTotpStep,
  getSession: getActiveSession,
  destroySession,
  getUserFromSession,
  changeUsername,
  changePassword,
  setInitialPassword,
  setEmail,
  deleteAccount,
  adminSetPassword,
  requestPasswordReset,
  lookupValidPasswordResetToken,
  completePasswordResetWithToken,
  SESSION_TTL_MS,
  REMEMBER_TTL_MS
};