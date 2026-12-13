/**
 * Current-tier raid progress from a Raider.io character profile.
 * Heroic + Mythic only; Normal is ignored. Multiple live raids (e.g. Venomous
 * Abyss 8 + Tidebound Grotto 1) are summed into a single 9/9H 0/9M line.
 */

const { currentRaidsForSeason } = require('../config/seasons');

function toNonNegInt(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.floor(n);
}

function raidEntry(progression, slug) {
  if (!progression || typeof progression !== 'object') return null;
  const direct = progression[slug];
  if (direct) return direct;
  const lower = String(slug).toLowerCase();
  for (const [key, value] of Object.entries(progression)) {
    if (String(key).toLowerCase() === lower) return value;
  }
  return null;
}

function summarizeRaidProgression(profile, raids = currentRaidsForSeason()) {
  const list = Array.isArray(raids) ? raids : [];
  const progression = profile?.raid_progression || {};
  const parts = [];
  let heroicKills = 0;
  let mythicKills = 0;
  let totalBosses = 0;

  for (const raid of list) {
    const slug = String(raid?.slug || '').trim();
    if (!slug) continue;
    const entry = raidEntry(progression, slug);
    const bosses = toNonNegInt(entry?.total_bosses) || toNonNegInt(raid.bosses);
    if (!bosses) continue;
    const heroic = Math.min(toNonNegInt(entry?.heroic_bosses_killed), bosses);
    const mythic = Math.min(toNonNegInt(entry?.mythic_bosses_killed), bosses);
    heroicKills += heroic;
    mythicKills += mythic;
    totalBosses += bosses;
    parts.push({
      slug,
      name: raid.name || slug,
      bosses,
      heroic,
      mythic
    });
  }

  if (!totalBosses) return null;

  return {
    heroicKills,
    mythicKills,
    totalBosses,
    heroicLabel: `${heroicKills}/${totalBosses}H`,
    mythicLabel: `${mythicKills}/${totalBosses}M`,
    display: `${heroicKills}/${totalBosses}H ${mythicKills}/${totalBosses}M`,
    parts
  };
}

function raidProgressTooltip(summary) {
  if (!summary?.parts?.length) return summary?.display || '';
  return summary.parts
    .map((part) => `${part.name} ${part.heroic}/${part.bosses}H ${part.mythic}/${part.bosses}M`)
    .join(' · ');
}

/**
 * Twitch panel / compact widgets: one difficulty only.
 * 0 mythic bosses killed → HC only; ≥1 mythic → MM only.
 */
function panelRaidProgress(summary) {
  if (!summary?.totalBosses) return null;
  const total = summary.totalBosses;
  if (summary.mythicKills >= 1) {
    return {
      label: `${summary.mythicKills}/${total} MM`,
      difficulty: 'mythic',
      kills: summary.mythicKills,
      totalBosses: total
    };
  }
  return {
    label: `${summary.heroicKills}/${total} HC`,
    difficulty: 'heroic',
    kills: summary.heroicKills,
    totalBosses: total
  };
}

module.exports = {
  summarizeRaidProgression,
  raidProgressTooltip,
  panelRaidProgress
};
