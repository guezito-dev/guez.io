function normalizeBattleTag(tag) {
  return String(tag || '').trim().toLowerCase();
}

function multiLinkBattleTags() {
  const raw = process.env.BNET_MULTI_LINK_BATTLE_TAGS || '';
  return raw.split(',').map(normalizeBattleTag).filter(Boolean);
}

function isBnetMultiLinkBattleTag(battleTag) {
  const normalized = normalizeBattleTag(battleTag);
  if (!normalized) return false;
  return multiLinkBattleTags().includes(normalized);
}

/** Allowlisted tags: each SSO login creates a fresh guez.io account (onboarding retest). */
function isBnetSsoFreshSignupBattleTag(battleTag) {
  return isBnetMultiLinkBattleTag(battleTag);
}

module.exports = {
  normalizeBattleTag,
  isBnetMultiLinkBattleTag,
  isBnetSsoFreshSignupBattleTag
};
