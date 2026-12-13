/**
 * Admin authorization by user id (not username case).
 * Default: id 1 (account guezio). Override with ADMIN_USER_IDS=1,2
 */

function adminUserIds() {
  const raw = process.env.ADMIN_USER_IDS;
  if (raw != null && String(raw).trim() !== '') {
    return String(raw)
      .split(',')
      .map((s) => parseInt(s.trim(), 10))
      .filter((n) => Number.isInteger(n) && n > 0);
  }
  return [1];
}

function isAdminUser(user) {
  if (!user || user.id == null) return false;
  const id = Number(user.id);
  if (!Number.isInteger(id) || id <= 0) return false;
  return adminUserIds().includes(id);
}

function guezioUserId() {
  const raw = process.env.GUEZIO_USER_ID;
  if (raw != null && String(raw).trim() !== '') {
    const n = parseInt(String(raw).trim(), 10);
    if (Number.isInteger(n) && n > 0) return n;
  }
  return adminUserIds()[0] || 1;
}

function isGuezioUser(user) {
  if (!user || user.id == null) return false;
  return Number(user.id) === guezioUserId();
}

function listAdminUsers(db) {
  if (!db || typeof db.getUserById !== 'function') return [];
  return adminUserIds()
    .map((id) => {
      try {
        return db.getUserById(id);
      } catch {
        return null;
      }
    })
    .filter(Boolean);
}

/** Legacy name list (push fallbacks). Authorization must use isAdminUser(id). */
function adminUsernames() {
  const raw = process.env.ADMIN_USERS;
  if (raw != null && String(raw).trim() !== '') {
    return String(raw)
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
  }
  return ['guezio'];
}

module.exports = {
  adminUserIds,
  isAdminUser,
  guezioUserId,
  isGuezioUser,
  listAdminUsers,
  adminUsernames
};
