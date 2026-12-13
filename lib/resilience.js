const {
  DUNGEON_ABBR,
  getDungeonAbbrMap,
  getSeasonDungeonNames,
  dungeonIconUrl
} = require('./dungeon-display');
const { ACTIVE_SEASON_ID } = require('../config/seasons');

/** @deprecated active-season names — prefer getSeasonDungeonNames(seasonId) */
const SEASON_DUNGEON_NAMES = Object.keys(DUNGEON_ABBR);

function isTimedRun(run) {
  return Number(run?.num_keystone_upgrades) >= 1;
}

function dungeonNameFromRun(run, seasonId = ACTIVE_SEASON_ID) {
  const abbrMap = getDungeonAbbrMap(seasonId);
  const abbrToDungeon = Object.fromEntries(
    Object.entries(abbrMap).map(([name, abbr]) => [String(abbr).toUpperCase(), name])
  );
  const full = String(run?.dungeon || '').trim();
  if (full && abbrMap[full]) return full;
  const short = String(run?.short_name || '').trim().toUpperCase();
  if (short && abbrToDungeon[short]) return abbrToDungeon[short];
  return full || String(run?.short_name || '').trim();
}

/**
 * Highest key level where the player has timed every dungeon in the season pool.
 * Returns 0 when the pool is incomplete or no timed bests exist.
 */
function computeResilienceLevel(bestRuns, seasonId = ACTIVE_SEASON_ID) {
  const pool = getSeasonDungeonNames(seasonId);
  const abbrMap = getDungeonAbbrMap(seasonId);
  const bestByDungeon = new Map();
  for (const run of bestRuns || []) {
    if (!isTimedRun(run)) continue;
    const name = dungeonNameFromRun(run, seasonId);
    if (!name || !abbrMap[name]) continue;
    const level = Number(run.mythic_level) || 0;
    const prev = bestByDungeon.get(name) || 0;
    if (level > prev) bestByDungeon.set(name, level);
  }

  if (!bestByDungeon.size) return 0;

  let minLevel = null;
  for (const name of pool) {
    const level = bestByDungeon.get(name);
    if (level == null) return 0;
    minLevel = minLevel == null ? level : Math.min(minLevel, level);
  }
  return minLevel || 0;
}

/**
 * Dungeons where the player has no timed key at targetLevel (for the next resilience step).
 */
function computeMissingResilienceDungeons(bestRuns, targetLevel, seasonId = ACTIVE_SEASON_ID) {
  const target = Number(targetLevel);
  if (!Number.isInteger(target) || target < 1) return [];

  const pool = getSeasonDungeonNames(seasonId);
  const abbrMap = getDungeonAbbrMap(seasonId);
  const bestByDungeon = new Map();
  for (const run of bestRuns || []) {
    if (!isTimedRun(run)) continue;
    const name = dungeonNameFromRun(run, seasonId);
    if (!name || !abbrMap[name]) continue;
    const level = Number(run.mythic_level) || 0;
    const prev = bestByDungeon.get(name);
    if (!prev || level > prev.level) {
      bestByDungeon.set(name, { level, run });
    }
  }

  const missing = [];
  for (const name of pool) {
    const entry = bestByDungeon.get(name);
    const bestLevel = entry?.level || 0;
    if (bestLevel < target) {
      missing.push({
        dungeonName: name,
        abbr: abbrMap[name],
        iconUrl: dungeonIconUrl(entry?.run || { dungeon: name }, seasonId),
        targetLevel: target,
        bestLevel
      });
    }
  }
  return missing;
}

module.exports = {
  SEASON_DUNGEON_NAMES,
  computeResilienceLevel,
  computeMissingResilienceDungeons,
  isTimedRun,
  dungeonNameFromRun
};
