/**
 * Multi-season config for guez.io (test first).
 *
 * URL model (after S2 cutover):
 *   /          → active season (season-mn-2)
 *   /s1        → frozen Season 1 archive (season-mn-1)
 *
 * Live site is Season 2 at /. S1 is frozen on disk under seasons/season-mn-1/
 * (backend archive only, not shown in the public UI).
 *
 * RIO static (expansion_id=11, checked 2026-08-08):
 *   season-mn-2 · blizzard_season_id 18 · EU start 2026-08-19T04:00:00Z
 * WCL: zone 55 = Mythic+ Season 2 (retail), zone 56 = S2 PTR
 */

const SEASON_MN_1 = 'season-mn-1';
const SEASON_MN_2 = 'season-mn-2';

/** @type {Record<string, {
 *   id: string,
 *   urlSlug: string | null,
 *   shortLabel: { en: string, fr: string },
 *   label: { en: string, fr: string },
 *   rioSlug: string,
 *   blizzardSeasonId: number | null,
 *   wclZoneId: number | null,
 *   wclPtrZoneId: number | null,
 *   starts: { us?: string, eu?: string } | null,
 *   frozen: boolean,
 *   dataReady: boolean,
 * }>} */
const SEASONS = {
  [SEASON_MN_1]: {
    id: SEASON_MN_1,
    /** Path prefix on the site; null means site root (default URL). */
    urlSlug: 's1',
    shortLabel: { en: 'S1', fr: 'S1' },
    label: { en: 'Season 1', fr: 'Saison 1' },
    rioSlug: SEASON_MN_1,
    blizzardSeasonId: 17,
    /** https://www.warcraftlogs.com/zone/rankings/47 — M+ Season 1 */
    wclZoneId: 47,
    wclPtrZoneId: null,
    starts: {
      us: '2026-03-24T15:00:00Z',
      eu: '2026-03-25T04:00:00Z'
    },
    /** Frozen backend archive. Not shown on the public site. */
    frozen: true,
    /** Leaderboard / RIO data available. */
    dataReady: true
  },
  [SEASON_MN_2]: {
    id: SEASON_MN_2,
    urlSlug: null,
    shortLabel: { en: 'S2', fr: 'S2' },
    label: { en: 'Season 2', fr: 'Saison 2' },
    rioSlug: SEASON_MN_2,
    blizzardSeasonId: 18,
    /** Retail M+ S2 — https://www.warcraftlogs.com/zone/rankings/55 */
    wclZoneId: 55,
    /** PTR pool (pre-launch logs) — https://www.warcraftlogs.com/zone/rankings/56 */
    wclPtrZoneId: 56,
    /** From RIO /mythic-plus/static-data (expansion_id=11). */
    starts: {
      us: '2026-08-18T15:00:00Z',
      eu: '2026-08-19T04:00:00Z'
    },
    /**
     * Current raid instances shown on /player (Heroic + Mythic kills only).
     * Raider.io `raid_progression:current-tier` omits Tidebound Grotto, so list
     * both live raids here and sum bosses (8 + 1 = 9).
     */
    currentRaids: [
      { slug: 'the-venomous-abyss', name: 'The Venomous Abyss', bosses: 8 },
      { slug: 'the-tidebound-grotto', name: 'The Tidebound Grotto', bosses: 1 }
    ],
    frozen: false,
    dataReady: true
  }
};

/** WCL zone ids accepted when matching reports for a season (retail + optional PTR). */
function wclZoneIdsForSeason(seasonId) {
  const season = SEASONS[seasonId] || SEASONS[ACTIVE_SEASON_ID];
  if (!season) return [];
  const ids = [];
  if (season.wclZoneId != null) ids.push(season.wclZoneId);
  if (season.wclPtrZoneId != null && season.wclPtrZoneId !== season.wclZoneId) {
    ids.push(season.wclPtrZoneId);
  }
  return ids;
}

/**
 * Season used for live RIO pulls, default UI, and root JSON paths.
 * Live season at site root.
 */
const ACTIVE_SEASON_ID = SEASON_MN_2;

/** @deprecated use ACTIVE_SEASON_ID — kept for gradual migration */
const SEASON = ACTIVE_SEASON_ID;

function getSeason(id) {
  return SEASONS[id] || null;
}

function getActiveSeason() {
  return SEASONS[ACTIVE_SEASON_ID];
}

/** Raid instances that count toward /player current-tier progress. */
function currentRaidsForSeason(seasonId = ACTIVE_SEASON_ID) {
  const season = getSeason(seasonId) || getActiveSeason();
  return Array.isArray(season?.currentRaids) ? season.currentRaids : [];
}

/** Numeric season (season-mn-2 → 2) for labels like “MN Season 2”. */
function seasonNumber(seasonId = ACTIVE_SEASON_ID) {
  const season = getSeason(seasonId) || getActiveSeason();
  const match = String(season?.id || seasonId || '').match(/(\d+)$/);
  const n = Number(match && match[1]);
  return Number.isFinite(n) && n > 0 ? n : 2;
}

/** ALL SPECS / other-specs floor. 3000 is for a mature season; the first weeks stay at 0. */
const ALL_SPECS_MATURE_MIN_SCORE = 3000;
const ALL_SPECS_EARLY_SEASON_DAYS = 21;

function allSpecsMinScore(seasonId) {
  const season = getSeason(seasonId) || getActiveSeason();
  const start = season?.starts?.eu || season?.starts?.us;
  if (!start) return ALL_SPECS_MATURE_MIN_SCORE;
  const days = (Date.now() - Date.parse(start)) / 86400000;
  if (!Number.isFinite(days) || days < ALL_SPECS_EARLY_SEASON_DAYS) return 0;
  return ALL_SPECS_MATURE_MIN_SCORE;
}

/**
 * Resolve season from Express request path (/s1, /s1/..., or default active).
 * Visiting /s1 always uses the archive tree under seasons/season-mn-1/, even while
 * S1 is still the active (live) season at site root.
 * @param {import('express').Request} req
 * @returns {{ season: object, fromArchivePath: boolean }}
 */
function resolveSeasonFromRequest(req) {
  // Prefer originalUrl so internal rewrites (/s1/watchlist → /watchlist) keep archive context.
  const raw = String(req?.originalUrl || req?.path || req?.url || '/').split('?')[0];
  if (raw === '/s1' || raw.startsWith('/s1/')) {
    return { season: SEASONS[SEASON_MN_1], fromArchivePath: true, fromPreviewPath: false };
  }
  if (raw === '/s2' || raw.startsWith('/s2/')) {
    return {
      season: SEASONS[SEASON_MN_2],
      fromArchivePath: false,
      fromPreviewPath: ACTIVE_SEASON_ID !== SEASON_MN_2
    };
  }
  return { season: getActiveSeason(), fromArchivePath: false, fromPreviewPath: false };
}

/**
 * Public URL path for a season page (leaderboard home, watchlist, player…).
 * - Active season → site root
 * - Archive S1 → always /s1/... (even while S1 is still active, for dual URLs)
 * @param {string} seasonId
 * @param {string} [subPath] e.g. '' | 'watchlist' | 'player/hyjal/Name'
 * @param {{ preferArchive?: boolean }} [opts]
 */
function seasonPath(seasonId, subPath = '', opts = {}) {
  const season = getSeason(seasonId) || getActiveSeason();
  const clean = String(subPath || '').replace(/^\//, '');
  const preferArchive = Boolean(opts.preferArchive);
  // Explicit archive URL for S1 when requested or when S1 is no longer active
  if (season.id === SEASON_MN_1 && (preferArchive || season.id !== ACTIVE_SEASON_ID)) {
    return clean ? `/s1/${clean}` : '/s1';
  }
  // Active (or future default root) season
  if (season.id === ACTIVE_SEASON_ID || !season.urlSlug) {
    return clean ? `/${clean}` : '/';
  }
  return clean ? `/${season.urlSlug}/${clean}` : `/${season.urlSlug}`;
}

/**
 * HTTP path prefix for static leaderboard JSON for a season.
 * Live active at root → ''; archive path or non-active → `/seasons/{id}`.
 */
function seasonDataUrlPrefix(seasonId, { fromArchivePath = false } = {}) {
  const season = getSeason(seasonId) || getActiveSeason();
  if (fromArchivePath || season.frozen || season.id !== ACTIVE_SEASON_ID) {
    return `/seasons/${season.id}`;
  }
  return '';
}

/**
 * Filesystem directory for season-scoped artifacts (relative to project root).
 * Active live writes stay at project root; archives under seasons/{id}/.
 */
function seasonDataDir(projectRoot, seasonId, { archive = false } = {}) {
  const path = require('path');
  const season = getSeason(seasonId) || getActiveSeason();
  if (archive || season.frozen || season.id !== ACTIVE_SEASON_ID) {
    return path.join(projectRoot, 'seasons', season.id);
  }
  return projectRoot;
}

/** Client payload injected into HTML (leaderboard, player, watchlist). */
function seasonClientPayload(seasonId, { fromArchivePath = false, fromPreviewPath = false, s2PreviewUnlocked = false } = {}) {
  const season = getSeason(seasonId) || getActiveSeason();
  const active = getActiveSeason();
  const dataUrlPrefix = seasonDataUrlPrefix(season.id, { fromArchivePath });
  const pathPrefix = fromArchivePath
    ? '/s1'
    : (fromPreviewPath
      ? '/s2'
      : (season.id === active.id || !season.urlSlug ? '' : `/${season.urlSlug}`));

  /**
   * Public site shows the active season only. S1 stays on disk
   * (seasons/season-mn-1/) and is not offered in the header switcher.
   */
  const switcher = [];

  return {
    id: season.id,
    rioSlug: season.rioSlug,
    urlSlug: season.urlSlug,
    shortLabel: season.shortLabel,
    label: season.label,
    frozen: Boolean(season.frozen) || fromArchivePath,
    dataReady: Boolean(season.dataReady) || Boolean(fromPreviewPath),
    isActive: season.id === active.id && !fromArchivePath && !fromPreviewPath,
    fromArchivePath: Boolean(fromArchivePath),
    fromPreviewPath: Boolean(fromPreviewPath),
    s2Preview: Boolean(fromPreviewPath && s2PreviewUnlocked),
    dataUrlPrefix,
    pathPrefix,
    activeSeasonId: active.id,
    allSpecsMinScore: allSpecsMinScore(season.id),
    /** @deprecated use switcher — kept for older client snippets */
    seasons: switcher,
    switcher
  };
}

module.exports = {
  SEASON_MN_1,
  SEASON_MN_2,
  SEASONS,
  ACTIVE_SEASON_ID,
  SEASON,
  getSeason,
  getActiveSeason,
  currentRaidsForSeason,
  seasonNumber,
  allSpecsMinScore,
  ALL_SPECS_MATURE_MIN_SCORE,
  wclZoneIdsForSeason,
  resolveSeasonFromRequest,
  seasonPath,
  seasonDataUrlPrefix,
  seasonDataDir,
  seasonClientPayload
};
