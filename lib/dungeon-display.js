/**
 * Dungeon abbreviations / icons per Mythic+ season.
 *
 * S1 = live Midnight S1 pool.
 * S2 = Midnight Season 2 pool from Raider.io static-data (2026-08-08):
 *   GET /api/v1/mythic-plus/static-data?expansion_id=11 → season-mn-2
 * WCL retail zone 55 / PTR zone 56 share the same encounter names.
 * Icons: official RIO CDN URLs (no more questionmark placeholders for S2).
 */

const { SEASON_MN_1, SEASON_MN_2, ACTIVE_SEASON_ID } = require('../config/seasons');

const FALLBACK_DUNGEON_ICON = 'https://cdn.raiderio.net/images/wow/icons/large/inv_misc_questionmark.jpg';

/**
 * @typedef {{
 *   abbr: string,
 *   icon?: string,
 *   slug?: string,
 *   rioId?: number,
 *   challengeModeId?: number,
 *   keystoneTimerSeconds?: number,
 *   backgroundImageUrl?: string,
 *   wclEncounterId?: number,
 *   wclPtrEncounterId?: number,
 * }} DungeonMeta
 */

/** @type {Record<string, DungeonMeta>} */
const SEASON_MN_1_DUNGEONS = {
  'Nexus-Point Xenas': {
    abbr: 'NPX',
    icon: 'https://cdn.raiderio.net/images/wow/icons/large/inv_achievement_dungeon_voidscararena.jpg',
    slug: 'nexuspoint-xenas',
    wclEncounterId: 12915
  },
  "Magisters' Terrace": {
    abbr: 'MT',
    icon: 'https://cdn.raiderio.net/images/wow/icons/large/inv_achievement_dungeon_magistersterrace.jpg',
    slug: 'magisters-terrace',
    wclEncounterId: 12811
  },
  'Maisara Caverns': {
    abbr: 'MC',
    icon: 'https://cdn.raiderio.net/images/wow/icons/large/inv_achievement_dungeon_maisarahills.jpg',
    slug: 'maisara-caverns',
    wclEncounterId: 12874
  },
  Skyreach: {
    abbr: 'SR',
    icon: 'https://cdn.raiderio.net/images/wow/icons/large/achievement_dungeon_arakkoaspires.jpg',
    slug: 'skyreach',
    wclEncounterId: 61209
  },
  "Algeth'ar Academy": {
    abbr: 'AA',
    icon: 'https://cdn.raiderio.net/images/wow/icons/large/achievement_dungeon_dragonacademy.jpg',
    slug: 'algethar-academy',
    wclEncounterId: 112526
  },
  'Pit of Saron': {
    abbr: 'POS',
    icon: 'https://cdn.raiderio.net/images/wow/icons/large/achievement_dungeon_icecrown_pitofsaron.jpg',
    slug: 'pit-of-saron',
    wclEncounterId: 10658
  },
  'Seat of the Triumvirate': {
    abbr: 'SEAT',
    icon: 'https://cdn.raiderio.net/images/wow/icons/large/achievement_boss_triumvirate_darknaaru.jpg',
    slug: 'seat-of-the-triumvirate',
    wclEncounterId: 361753
  },
  'Windrunner Spire': {
    abbr: 'WS',
    icon: 'https://cdn.raiderio.net/images/wow/icons/large/inv_achievement_dungeon_windrunnerspire.jpg',
    slug: 'windrunner-spire',
    wclEncounterId: 12805
  }
};

/**
 * S2 M+ pool — official RIO short_name as abbr (matches run.short_name).
 * wclEncounterId = retail zone 55; wclPtrEncounterId = PTR zone 56.
 * @type {Record<string, DungeonMeta>}
 */
const SEASON_MN_2_DUNGEONS = {
  'Altar of Fangs': {
    abbr: 'AOF',
    slug: 'altar-of-fangs',
    rioId: 16865,
    challengeModeId: 588,
    keystoneTimerSeconds: 1800,
    icon: 'https://cdn.raiderio.net/images/wow/icons/large/inv_achievement_dungeon_altaroffangs.jpg',
    backgroundImageUrl: 'https://cdn.raiderio.net/images/dungeons/expansion11/base/altar-of-fangs.jpg',
    wclEncounterId: 12993,
    wclPtrEncounterId: 62993
  },
  'Den of Nalorakk': {
    abbr: 'DON',
    slug: 'den-of-nalorakk',
    rioId: 16368,
    challengeModeId: 586,
    keystoneTimerSeconds: 1920,
    icon: 'https://cdn.raiderio.net/images/wow/icons/large/inv_achievement_dungeon_proveyourworth.jpg',
    backgroundImageUrl: 'https://cdn.raiderio.net/images/dungeons/expansion11/base/den-of-nalorakk.jpg',
    wclEncounterId: 12825,
    wclPtrEncounterId: 62825
  },
  "Kings' Rest": {
    abbr: 'KR',
    slug: 'kings-rest',
    rioId: 9526,
    challengeModeId: 249,
    keystoneTimerSeconds: 1980,
    icon: 'https://cdn.raiderio.net/images/wow/icons/large/achievement_dungeon_kingsrest.jpg',
    backgroundImageUrl: 'https://cdn.raiderio.net/images/dungeons/expansion7/base/kings-rest.jpg',
    wclEncounterId: 61762,
    wclPtrEncounterId: 111762
  },
  'Murder Row': {
    abbr: 'MR',
    slug: 'murder-row',
    rioId: 16091,
    challengeModeId: 587,
    keystoneTimerSeconds: 2040,
    icon: 'https://cdn.raiderio.net/images/wow/icons/large/inv_achievement_dungeon_murderrow.jpg',
    backgroundImageUrl: 'https://cdn.raiderio.net/images/dungeons/expansion11/base/murder-row.jpg',
    wclEncounterId: 12813,
    wclPtrEncounterId: 62813
  },
  'Ruby Life Pools': {
    abbr: 'RLP',
    slug: 'ruby-life-pools',
    rioId: 14063,
    challengeModeId: 399,
    keystoneTimerSeconds: 1680,
    icon: 'https://cdn.raiderio.net/images/wow/icons/large/achievement_dungeon_lifepools.jpg',
    backgroundImageUrl: 'https://cdn.raiderio.net/images/dungeons/expansion9/base/ruby-life-pools.jpg',
    wclEncounterId: 112521,
    wclPtrEncounterId: 162521
  },
  'Temple of Sethraliss': {
    abbr: 'TOS',
    slug: 'temple-of-sethraliss',
    rioId: 9527,
    challengeModeId: 250,
    keystoneTimerSeconds: 1980,
    icon: 'https://cdn.raiderio.net/images/wow/icons/large/achievement_dungeon_templeofsethraliss.jpg',
    backgroundImageUrl: 'https://cdn.raiderio.net/images/dungeons/expansion7/base/temple-of-sethraliss.jpg',
    wclEncounterId: 61877,
    wclPtrEncounterId: 111877
  },
  'The Blinding Vale': {
    abbr: 'BV',
    slug: 'the-blinding-vale',
    rioId: 16359,
    challengeModeId: 584,
    keystoneTimerSeconds: 1980,
    icon: 'https://cdn.raiderio.net/images/wow/icons/large/inv_achievement_dungeon_lightbloom.jpg',
    backgroundImageUrl: 'https://cdn.raiderio.net/images/dungeons/expansion11/base/the-blinding-vale.jpg',
    wclEncounterId: 12859,
    wclPtrEncounterId: 62859
  },
  'Voidscar Arena': {
    abbr: 'VSA',
    slug: 'voidscar-arena',
    rioId: 16425,
    challengeModeId: 585,
    keystoneTimerSeconds: 1800,
    icon: 'https://cdn.raiderio.net/images/wow/icons/large/inv_achievement_dungeon_voidscararena.jpg',
    backgroundImageUrl: 'https://cdn.raiderio.net/images/dungeons/expansion11/base/voidscar-arena.jpg',
    wclEncounterId: 12923,
    wclPtrEncounterId: 62923
  }
};

const DUNGEONS_BY_SEASON = {
  [SEASON_MN_1]: SEASON_MN_1_DUNGEONS,
  [SEASON_MN_2]: SEASON_MN_2_DUNGEONS
};

/** @deprecated flat map for active season — prefer getDungeonAbbrMap(seasonId) */
const DUNGEON_ABBR = Object.fromEntries(
  Object.entries(SEASON_MN_1_DUNGEONS).map(([name, meta]) => [name, meta.abbr])
);

function getDungeonMetaMap(seasonId = ACTIVE_SEASON_ID) {
  return DUNGEONS_BY_SEASON[seasonId] || DUNGEONS_BY_SEASON[ACTIVE_SEASON_ID] || SEASON_MN_1_DUNGEONS;
}

function getDungeonAbbrMap(seasonId = ACTIVE_SEASON_ID) {
  const meta = getDungeonMetaMap(seasonId);
  return Object.fromEntries(Object.entries(meta).map(([name, m]) => [name, m.abbr]));
}

function getSeasonDungeonNames(seasonId = ACTIVE_SEASON_ID) {
  return Object.keys(getDungeonMetaMap(seasonId));
}

function dungeonAbbr(run, seasonId = ACTIVE_SEASON_ID) {
  const full = run?.dungeon || run?.dungeonName || '';
  const map = getDungeonAbbrMap(seasonId);
  return map[full] || run?.short_name || full || '…';
}

function dungeonTitle(run) {
  return run?.dungeon || run?.dungeonName || run?.short_name || '';
}

function dungeonIconUrl(run, seasonId = ACTIVE_SEASON_ID) {
  if (run?.icon_url && String(run.icon_url).startsWith('http')) return run.icon_url;
  const full = run?.dungeon || run?.dungeonName || '';
  const meta = getDungeonMetaMap(seasonId)[full];
  if (meta?.icon) return meta.icon;
  // Fallback: match by short_name / abbr across season map
  const short = String(run?.short_name || '').toUpperCase();
  if (short) {
    for (const m of Object.values(getDungeonMetaMap(seasonId))) {
      if (m.abbr === short && m.icon) return m.icon;
    }
  }
  return FALLBACK_DUNGEON_ICON;
}

/**
 * WCL encounter id for a dungeon name (retail preferred).
 * @param {string} dungeonName
 * @param {string} [seasonId]
 * @param {{ preferPtr?: boolean }} [opts]
 */
function wclEncounterIdForDungeon(dungeonName, seasonId = ACTIVE_SEASON_ID, opts = {}) {
  const meta = getDungeonMetaMap(seasonId)[dungeonName];
  if (!meta) return null;
  if (opts.preferPtr && meta.wclPtrEncounterId) return meta.wclPtrEncounterId;
  return meta.wclEncounterId || meta.wclPtrEncounterId || null;
}

module.exports = {
  DUNGEON_ABBR,
  DUNGEONS_BY_SEASON,
  SEASON_MN_1_DUNGEONS,
  SEASON_MN_2_DUNGEONS,
  FALLBACK_DUNGEON_ICON,
  getDungeonMetaMap,
  getDungeonAbbrMap,
  getSeasonDungeonNames,
  dungeonAbbr,
  dungeonTitle,
  dungeonIconUrl,
  wclEncounterIdForDungeon
};
