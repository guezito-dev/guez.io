const crypto = require('crypto');
const { isReservedUsername } = require('./username-policy');

function sanitizeBattletagBase(battleTag) {
  let base = String(battleTag || '').split('#')[0].trim();
  base = base.replace(/[^a-zA-Z0-9_-]/g, '');
  if (base.length < 3) {
    base = `bnet${crypto.randomBytes(3).toString('hex')}`;
  }
  if (base.length > 20) base = base.slice(0, 20);
  return base;
}

function deriveUsernameFromBattletag(battleTag, isUsernameTaken) {
  const base = sanitizeBattletagBase(battleTag);
  let candidate = base;
  let n = 0;
  while (isReservedUsername(candidate) || isUsernameTaken(candidate)) {
    n += 1;
    const suffix = String(n);
    candidate = `${base.slice(0, Math.max(3, 24 - suffix.length))}${suffix}`;
    if (n > 10000) {
      candidate = `bnet${crypto.randomBytes(4).toString('hex')}`;
      if (!isReservedUsername(candidate) && !isUsernameTaken(candidate)) break;
    }
  }
  return candidate;
}

module.exports = {
  deriveUsernameFromBattletag
};