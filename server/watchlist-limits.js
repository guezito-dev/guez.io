const WATCHLIST_MAX_DEFAULT = 5;
const WATCHLIST_UNLIMITED_USERS = new Set(['guezio']);
const WATCHLIST_MAX_ADMIN_CEILING = 100;

function watchlistMaxForUser(user) {
  if (user?.watchlist_max != null) {
    if (user.watchlist_max === 0) return Infinity;
    return user.watchlist_max;
  }
  if (user?.username && WATCHLIST_UNLIMITED_USERS.has(user.username.toLowerCase())) {
    return Infinity;
  }
  return WATCHLIST_MAX_DEFAULT;
}

function watchlistMaxLabel(max) {
  return Number.isFinite(max) ? String(max) : '∞';
}

function isAtWatchlistLimit(count, max) {
  return Number.isFinite(max) && count >= max;
}

function watchlistMaxDescription(user) {
  const max = watchlistMaxForUser(user);
  if (!Number.isFinite(max)) {
    if (user?.watchlist_max === 0) return 'Unlimited (custom)';
    return 'Unlimited';
  }
  if (user?.watchlist_max != null) return `${max} (custom)`;
  return `${max} (default)`;
}

function hasInstantWatchlistRefresh(user) {
  return Boolean(user?.username && WATCHLIST_UNLIMITED_USERS.has(user.username.toLowerCase()));
}

function hasWatchlistGroups(user) {
  return Boolean(user?.username && WATCHLIST_UNLIMITED_USERS.has(user.username.toLowerCase()));
}

function parseAdminWatchlistMaxInput(raw, reset) {
  if (reset === '1' || raw === '' || raw == null) return null;
  const n = parseInt(String(raw).trim(), 10);
  if (!Number.isFinite(n) || n < 0 || n > WATCHLIST_MAX_ADMIN_CEILING) {
    throw new Error(`Invalid limit (0 to ${WATCHLIST_MAX_ADMIN_CEILING}, 0 = unlimited, empty = default)`);
  }
  return n;
}

module.exports = {
  WATCHLIST_MAX_DEFAULT,
  WATCHLIST_UNLIMITED_USERS,
  WATCHLIST_MAX_ADMIN_CEILING,
  watchlistMaxForUser,
  watchlistMaxLabel,
  isAtWatchlistLimit,
  watchlistMaxDescription,
  hasInstantWatchlistRefresh,
  hasWatchlistGroups,
  parseAdminWatchlistMaxInput
};