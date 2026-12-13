/** MFA (TOTP + passkeys) is available to all registered users. */
function isMfaBetaUser(user) {
  return Boolean(user?.id);
}

function betaUsernames() {
  return [];
}

module.exports = {
  betaUsernames,
  isMfaBetaUser
};