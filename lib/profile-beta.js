/** Internal preview pages (e.g. /cloche) stay limited to this account. */
const { userCanAccess } = require('./site-access');

const BETA_USERNAME = 'guezio';

/** @deprecated Limited preview list — metrics are enabled for all logged-in users. */
const METRICS_PREVIEW_USERNAMES = new Set([BETA_USERNAME]);

/** Profile tabs, cards, availability chips, sessions UI · enabled for every logged-in user. */
function isProfileBetaUser(user) {
  return Boolean(user?.id);
}

/** Internal-only previews (/roadmap, etc.). */
function isGuezioPreviewUser(user) {
  return String(user?.username || '').toLowerCase() === BETA_USERNAME;
}

/** Timed keys log panel shell · audience from /admin/access (default: logged-in). */
function isPlayerLogPanelUser(user) {
  return userCanAccess(user, 'player_wcl_panel');
}

/** Live WCL metrics on /player (DPS, Deaths, Def %) · audience from /admin/access. */
function isPlayerLogPanelMetricsUser(user) {
  return userCanAccess(user, 'player_wcl_metrics');
}

module.exports = {
  BETA_USERNAME,
  METRICS_PREVIEW_USERNAMES,
  isProfileBetaUser,
  isGuezioPreviewUser,
  isPlayerLogPanelUser,
  isPlayerLogPanelMetricsUser
};