const { resolveWclRealmSlug } = require('./wcl-realm-slug');

/** Warcraft Logs class slugs (query param `class=`). */
const WCL_CLASS_BY_WOW_NAME = {
  'Death Knight': 'DeathKnight',
  'Demon Hunter': 'DemonHunter',
  Monk: 'Monk',
  Druid: 'Druid',
  Evoker: 'Evoker',
  Warlock: 'Warlock',
  Warrior: 'Warrior',
  Paladin: 'Paladin',
  Hunter: 'Hunter',
  Rogue: 'Rogue',
  Priest: 'Priest',
  Shaman: 'Shaman',
  Mage: 'Mage'
};

const WCL_CLASS_BY_ID = {
  1: 'Warrior',
  2: 'Paladin',
  3: 'Hunter',
  4: 'Rogue',
  5: 'Priest',
  6: 'DeathKnight',
  7: 'Shaman',
  8: 'Mage',
  9: 'Warlock',
  10: 'DemonHunter',
  11: 'Druid',
  12: 'Monk',
  13: 'Evoker'
};

/** guez.io board id → WCL spec/class for leaderboard links. */
const WCL_BY_BOARD = {
  'monk-tank': { wclClass: 'Monk', wclSpec: 'Brewmaster' },
  'monk-heal': { wclClass: 'Monk', wclSpec: 'Mistweaver' },
  'druid-tank': { wclClass: 'Druid', wclSpec: 'Guardian' },
  'dh-devourer': { wclClass: 'DemonHunter', wclSpec: 'Devourer' },
  'dh-vengeance': { wclClass: 'DemonHunter', wclSpec: 'Vengeance' },
  'dk-unholy': { wclClass: 'DeathKnight', wclSpec: 'Unholy' },
  'dk-frost': { wclClass: 'DeathKnight', wclSpec: 'Frost' },
  'evoker-dev': { wclClass: 'Evoker', wclSpec: 'Devastation' },
  'rogue-outlaw': { wclClass: 'Rogue', wclSpec: 'Outlaw' },
  'evoker-aug': { wclClass: 'Evoker', wclSpec: 'Augmentation' },
  'warlock-demonology': { wclClass: 'Warlock', wclSpec: 'Demonology' },
  'priest-discipline': { wclClass: 'Priest', wclSpec: 'Discipline' },
  'priest-shadow': { wclClass: 'Priest', wclSpec: 'Shadow' }
};

/** Character page metric: Mythic+ points + damage (not raw DPS). */
const WCL_METRIC = 'points_and_damage';

/** Retail M+ zone for character/report links. S1 = 47, S2 = 55. */
function wclZoneIdForSeason(seasonId) {
  try {
    const { getSeason, ACTIVE_SEASON_ID } = require('../config/seasons');
    const season = getSeason(seasonId) || getSeason(ACTIVE_SEASON_ID);
    if (season?.wclZoneId != null) return season.wclZoneId;
  } catch {
    /* config optional at load time */
  }
  return 47;
}

function wclClassFromWowName(className) {
  if (!className) return null;
  return WCL_CLASS_BY_WOW_NAME[className] || null;
}

function wclClassFromId(classId) {
  if (!classId) return null;
  return WCL_CLASS_BY_ID[Number(classId)] || null;
}

/** WCL query tokens are PascalCase with spaces removed (Beast Mastery → BeastMastery). */
function wclQueryToken(value) {
  const token = String(value || '').replace(/[\s_'-]+/g, '');
  return token || null;
}

function buildWclUrl({
  name,
  realm,
  realmSlug,
  wclClass,
  wclSpec,
  boardId,
  seasonId
} = {}) {
  const board = boardId ? WCL_BY_BOARD[boardId] : null;
  const resolvedClass = wclQueryToken(wclClass || board?.wclClass || null);
  const resolvedSpec = wclQueryToken(wclSpec || board?.wclSpec || null);

  const slug = resolveWclRealmSlug(realmSlug || realm);
  const encodedName = encodeURIComponent(name || '');
  const zone = wclZoneIdForSeason(seasonId);
  let url = `https://www.warcraftlogs.com/character/eu/${slug}/${encodedName}?zone=${zone}&metric=${WCL_METRIC}&bybracket=1`;
  if (resolvedSpec && resolvedClass) {
    url += `&spec=${encodeURIComponent(resolvedSpec)}&class=${encodeURIComponent(resolvedClass)}`;
  }
  return url;
}

function buildWclUrlFromRunPlayer(player, run, boardId) {
  const spec = run?.spec;
  return buildWclUrl({
    name: player?.name,
    realm: player?.realm,
    realmSlug: player?.realmSlug || player?.realm,
    wclClass: wclClassFromId(spec?.class_id),
    wclSpec: spec?.name,
    boardId,
    seasonId: run?.season
  });
}

function buildWclUrlFromProfile(name, realmSlug, profile, boardId, seasonId) {
  return buildWclUrl({
    name,
    realmSlug,
    wclClass: wclClassFromWowName(profile?.class) || wclClassFromId(profile?.class_id),
    wclSpec: profile?.active_spec_name || profile?.spec,
    boardId,
    seasonId
  });
}

module.exports = {
  WCL_BY_BOARD,
  WCL_METRIC,
  wclZoneIdForSeason,
  wclClassFromWowName,
  wclClassFromId,
  buildWclUrl,
  buildWclUrlFromRunPlayer,
  buildWclUrlFromProfile
};