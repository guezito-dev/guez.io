const path = require('path');
const REGIONS = require('../config/regions');
const { canonicalRealmSlug, resolveApiRealmSlug } = require('./realm-slug');
const { mergeExceptionKeys } = require('./fr-region-exceptions');

function regionExceptions(regionId, config) {
  const staticKeys = config.exceptions || [];
  if (regionId !== 'fr') return staticKeys.slice();
  return mergeExceptionKeys(staticKeys);
}

function getLeaderboardRegionClientConfig(regionId) {
  const config = REGIONS[regionId];
  if (!config) return null;

  const code = config.code;
  const name = config.name;

  return {
    id: regionId,
    code,
    name,
    pathPrefix: '',
    realms: config.realms,
    exceptions: regionExceptions(regionId, config),
    labels: {
      subtitle: 'French Mythic+ leaderboards • Hourly updates',
      rankHeader: `${code} RANK`,
      rankShort: code,
      searchPlaceholder: `Search ${code} player`,
      nonRealmMarkerTitle: `${name} player on a non-${code} realm`,
      boardPlayers: `${code} players`,
      promoFavorites: 'Free account with Battle.net link, LFG availability, private watchlist, favorite FR players, since-last-visit summary, and player profiles.'
    }
  };
}

function getLeaderboardDataDir(rootDir, regionId) {
  if (regionId === 'fr') return rootDir;
  return path.join(rootDir, 'regions', regionId);
}

function resolveLeaderboardRegionsForRealm(realmSlugOrName, playerName) {
  const slug = resolveApiRealmSlug(realmSlugOrName);
  const canon = canonicalRealmSlug(slug);
  const nameKey = `${String(playerName || '').toLowerCase().trim()}-${canon}`;
  const matches = [];

  for (const [regionId, config] of Object.entries(REGIONS)) {
    const realmSet = new Set((config.realms || []).map((realm) => canonicalRealmSlug(realm)));
    const exceptions = new Set(regionExceptions(regionId, config));
    const nameKeyFold = `${String(playerName || '')
      .toLowerCase()
      .trim()
      .normalize('NFD')
      .replace(/\p{M}/gu, '')}-${canon}`;
    if (realmSet.has(canon) || exceptions.has(nameKey) || exceptions.has(nameKeyFold)) {
      matches.push(regionId);
    }
  }

  return matches.length ? matches : ['fr'];
}

module.exports = {
  REGIONS,
  getLeaderboardRegionClientConfig,
  getLeaderboardDataDir,
  resolveLeaderboardRegionsForRealm
};