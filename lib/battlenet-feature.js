function betaUsernames() {
  const raw = process.env.BNET_SSO_BETA_USERS || '';
  return raw.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
}

function isBattlenetSsoPublic() {
  return true;
}

/** Battle.net link & verify · all logged-in users (was beta-limited). */
function isBattlenetSsoEnabledForUser(user) {
  return Boolean(user?.id);
}

/** Battle.net login / auto-signup (BNET_LOGIN_ENABLED=1 or BNET_SSO_PUBLIC=1). */
function isBattlenetLoginEnabled() {
  return process.env.BNET_LOGIN_ENABLED === '1' || process.env.BNET_SSO_PUBLIC === '1';
}

module.exports = {
  betaUsernames,
  isBattlenetSsoPublic,
  isBattlenetSsoEnabledForUser,
  isBattlenetLoginEnabled
};