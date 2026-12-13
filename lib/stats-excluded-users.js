/** Usernames omitted from admin/stats aggregates (accounts are kept).
 * Set STATS_EXCLUDED_USERNAMES as a comma-separated list in the environment.
 */
const STATS_EXCLUDED_USERNAMES = String(process.env.STATS_EXCLUDED_USERNAMES || '')
  .split(',')
  .map((s) => s.trim().toLowerCase())
  .filter(Boolean);

function isStatsExcludedUsername(username) {
  if (!STATS_EXCLUDED_USERNAMES.length) return false;
  return STATS_EXCLUDED_USERNAMES.includes(String(username || '').toLowerCase());
}

function statsExcludedUserSql(column = 'username') {
  if (!STATS_EXCLUDED_USERNAMES.length) return '1=1';
  const placeholders = STATS_EXCLUDED_USERNAMES.map(() => '?').join(', ');
  return `lower(${column}) NOT IN (${placeholders})`;
}

function statsExcludedUserParams() {
  return [...STATS_EXCLUDED_USERNAMES];
}

module.exports = {
  STATS_EXCLUDED_USERNAMES,
  isStatsExcludedUsername,
  statsExcludedUserSql,
  statsExcludedUserParams
};
