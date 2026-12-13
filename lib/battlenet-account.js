const db = require('../server/db');
const { decryptSecret, encryptSecret } = require('./battlenet-token-crypto');
const { refreshAccessToken, tokenExpiresAt } = require('./battlenet-oauth');
const { fetchCharacterRoster } = require('./battlenet-wow-profile');

function isExpired(expiresAt) {
  if (!expiresAt) return true;
  return new Date(expiresAt).getTime() <= Date.now();
}

async function getValidAccessToken(userId) {
  const link = db.getBattlenetLinkByUserId(userId);
  if (!link) return null;

  let accessToken = decryptSecret(link.access_token_enc);
  const refreshToken = link.refresh_token_enc ? decryptSecret(link.refresh_token_enc) : null;

  if (!isExpired(link.expires_at) && accessToken) {
    return { accessToken, link };
  }

  if (!refreshToken) {
    throw new Error('Battle.net session expired. Please link your account again.');
  }

  const refreshed = await refreshAccessToken(refreshToken);
  accessToken = refreshed.access_token;
  db.upsertBattlenetLink({
    userId,
    bnetSub: link.bnet_sub,
    battleTag: link.battle_tag,
    region: link.region,
    accessTokenEnc: encryptSecret(accessToken),
    refreshTokenEnc: encryptSecret(refreshed.refresh_token || refreshToken),
    expiresAt: tokenExpiresAt(refreshed.expires_in)
  });
  const updated = db.getBattlenetLinkByUserId(userId);
  return { accessToken, link: updated };
}

async function getRosterForUser(userId, { bypassCache = false } = {}) {
  try {
    const { isPreviewSandboxUserId, previewRoster } = require('./preview-sandbox');
    if (isPreviewSandboxUserId(userId)) {
      const link = db.getBattlenetLinkByUserId(userId);
      return { link, roster: previewRoster() };
    }
  } catch {
    /* preview helper optional */
  }
  const session = await getValidAccessToken(userId);
  if (!session) return { link: null, roster: [] };
  const roster = await fetchCharacterRoster(session.accessToken, {
    bypassCache,
    cacheKey: `user:${userId}`
  });
  db.touchBattlenetSync(userId);
  return { link: session.link, roster };
}

module.exports = {
  getValidAccessToken,
  getRosterForUser
};