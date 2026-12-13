/**
 * Equipped gear from Raider.io character profile (`fields=gear`).
 * Used on /player: item level, rarity-colored icons, T36 2-Set / 4-Set.
 */

const { ACTIVE_SEASON_ID, SEASON_MN_1, SEASON_MN_2 } = require('../config/seasons');

/** Midnight S1 = T35, Midnight S2 (Venomous Abyss) = T36. */
const TIER_BY_SEASON = {
  [SEASON_MN_1]: 35,
  [SEASON_MN_2]: 36
};

const COSMETIC_SLOTS = new Set(['shirt', 'tabard']);

/** Character-sheet order, skipping shirt/tabard. */
const GEAR_SLOTS = [
  { id: 'head', i18n: 'player.gear.slot.head', fallback: 'Head' },
  { id: 'neck', i18n: 'player.gear.slot.neck', fallback: 'Neck' },
  { id: 'shoulder', i18n: 'player.gear.slot.shoulder', fallback: 'Shoulder' },
  { id: 'back', i18n: 'player.gear.slot.back', fallback: 'Back' },
  { id: 'chest', i18n: 'player.gear.slot.chest', fallback: 'Chest' },
  { id: 'wrist', i18n: 'player.gear.slot.wrist', fallback: 'Wrist' },
  { id: 'hands', i18n: 'player.gear.slot.hands', fallback: 'Hands' },
  { id: 'waist', i18n: 'player.gear.slot.waist', fallback: 'Waist' },
  { id: 'legs', i18n: 'player.gear.slot.legs', fallback: 'Legs' },
  { id: 'feet', i18n: 'player.gear.slot.feet', fallback: 'Feet' },
  { id: 'finger1', i18n: 'player.gear.slot.finger1', fallback: 'Ring 1' },
  { id: 'finger2', i18n: 'player.gear.slot.finger2', fallback: 'Ring 2' },
  { id: 'trinket1', i18n: 'player.gear.slot.trinket1', fallback: 'Trinket 1' },
  { id: 'trinket2', i18n: 'player.gear.slot.trinket2', fallback: 'Trinket 2' },
  { id: 'mainhand', i18n: 'player.gear.slot.mainhand', fallback: 'Main Hand' },
  { id: 'offhand', i18n: 'player.gear.slot.offhand', fallback: 'Off Hand' }
];

/** WoW / Raider.io item quality colors. */
const ITEM_QUALITY_COLORS = {
  0: '#9d9d9d',
  1: '#ffffff',
  2: '#1eff00',
  3: '#0070dd',
  4: '#a335ee',
  5: '#ff8000',
  6: '#e6cc80',
  7: '#00ccff'
};

function currentRaidTier(seasonId = ACTIVE_SEASON_ID) {
  return TIER_BY_SEASON[seasonId] || TIER_BY_SEASON[ACTIVE_SEASON_ID] || 36;
}

const BNET_ICON_URL_RE = /^https:\/\/render\.worldofwarcraft\.com\/eu\/icons\/56\/[a-z0-9_-]{1,120}\.jpg$/i;

function wowIconUrl(icon, size = 'large') {
  const safe = String(icon || 'inv_misc_questionmark').replace(/[^a-z0-9_-]/gi, '') || 'inv_misc_questionmark';
  const folder = size === 'medium' ? 'medium' : 'large';
  return `https://wow.zamimg.com/images/wow/icons/${folder}/${safe}.jpg`;
}

function numericIds(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const raw of list) {
    const n = Number(raw && typeof raw === 'object' ? raw.id : raw);
    if (Number.isFinite(n) && n > 0) out.push(n);
  }
  return out;
}

function wowheadItemQuery(item) {
  if (!item || typeof item !== 'object') return '';
  const parts = [];
  const bonuses = numericIds(item.bonuses);
  if (bonuses.length) parts.push(`bonus=${bonuses.join(':')}`);
  const gems = numericIds(item.gems);
  if (gems.length) parts.push(`gems=${gems.join(':')}`);
  const ench = Number(item.enchant) || numericIds(item.enchants)[0] || 0;
  if (ench) parts.push(`ench=${ench}`);
  const ilvl = Number(item.item_level);
  if (Number.isFinite(ilvl) && ilvl > 0) parts.push(`ilvl=${Math.round(ilvl)}`);
  return parts.join('&');
}

function wowheadItemUrl(itemId, query = '') {
  const id = Number(itemId);
  if (!Number.isFinite(id) || id <= 0) return null;
  const q = String(query || '').replace(/^[&?]/, '');
  return q ? `https://www.wowhead.com/item=${id}?${q}` : `https://www.wowhead.com/item=${id}`;
}

function wowheadDataAttr(itemId, query = '') {
  const id = Number(itemId);
  if (!Number.isFinite(id) || id <= 0) return '';
  const q = String(query || '').replace(/^[&?]/, '');
  return q ? `item=${id}&${q}` : `item=${id}`;
}

function qualityColor(quality, isLegendary = false) {
  if (isLegendary) return ITEM_QUALITY_COLORS[5];
  const q = Number(quality);
  return ITEM_QUALITY_COLORS[q] || ITEM_QUALITY_COLORS[1];
}

function formatItemLevel(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return null;
  return String(Math.round(n));
}

/**
 * Midnight upgrade-track bonus IDs (Adventurer → Myth).
 * Source: ItemBonus upgrade levels (validated via Wowhead tooltips).
 * Rank is N/6 as shown in-game.
 */
const TRACK_TIER = {
  adventurer: 1,
  veteran: 2,
  champion: 3,
  hero: 4,
  myth: 5
};

const UPGRADE_TRACK_BY_BONUS = new Map([
  // Adventurer 1/6 → 6/6
  [12817, { id: 'adventurer', label: 'Adventurer', rank: 1, max: 6 }],
  [12818, { id: 'adventurer', label: 'Adventurer', rank: 2, max: 6 }],
  [12819, { id: 'adventurer', label: 'Adventurer', rank: 3, max: 6 }],
  [12820, { id: 'adventurer', label: 'Adventurer', rank: 4, max: 6 }],
  [12821, { id: 'adventurer', label: 'Adventurer', rank: 5, max: 6 }],
  [12822, { id: 'adventurer', label: 'Adventurer', rank: 6, max: 6 }],
  // Veteran 1/6 → 6/6
  [12825, { id: 'veteran', label: 'Veteran', rank: 1, max: 6 }],
  [12826, { id: 'veteran', label: 'Veteran', rank: 2, max: 6 }],
  [12827, { id: 'veteran', label: 'Veteran', rank: 3, max: 6 }],
  [12828, { id: 'veteran', label: 'Veteran', rank: 4, max: 6 }],
  [12829, { id: 'veteran', label: 'Veteran', rank: 5, max: 6 }],
  [12830, { id: 'veteran', label: 'Veteran', rank: 6, max: 6 }],
  // Champion 1/6 → 6/6
  [12833, { id: 'champion', label: 'Champion', rank: 1, max: 6 }],
  [12834, { id: 'champion', label: 'Champion', rank: 2, max: 6 }],
  [12835, { id: 'champion', label: 'Champion', rank: 3, max: 6 }],
  [12836, { id: 'champion', label: 'Champion', rank: 4, max: 6 }],
  [12837, { id: 'champion', label: 'Champion', rank: 5, max: 6 }],
  [12838, { id: 'champion', label: 'Champion', rank: 6, max: 6 }],
  // Hero 1/6 → 6/6
  [12841, { id: 'hero', label: 'Hero', rank: 1, max: 6 }],
  [12842, { id: 'hero', label: 'Hero', rank: 2, max: 6 }],
  [12843, { id: 'hero', label: 'Hero', rank: 3, max: 6 }],
  [12844, { id: 'hero', label: 'Hero', rank: 4, max: 6 }],
  [12845, { id: 'hero', label: 'Hero', rank: 5, max: 6 }],
  [12846, { id: 'hero', label: 'Hero', rank: 6, max: 6 }],
  // Myth 1/6 → 6/6
  [12849, { id: 'myth', label: 'Myth', rank: 1, max: 6 }],
  [12850, { id: 'myth', label: 'Myth', rank: 2, max: 6 }],
  [12851, { id: 'myth', label: 'Myth', rank: 3, max: 6 }],
  [12852, { id: 'myth', label: 'Myth', rank: 4, max: 6 }],
  [12853, { id: 'myth', label: 'Myth', rank: 5, max: 6 }],
  [12854, { id: 'myth', label: 'Myth', rank: 6, max: 6 }]
]);

/**
 * Item name-description bonuses that mark profession-crafted gear
 * (tooltip line like "Tidal Crafted" / "Radiance Crafted").
 * Validated via Wowhead; display label is always "Crafted".
 */
const CRAFTED_NAME_BONUSES = new Set([
  10222, // Omen Crafted
  10249, // Awakened Crafted
  10300, // Vanity Crafted
  10302, // Vanity Crafted
  10349, // Vanity Crafted
  12040, // Fortune Crafted
  12050, // Starlight Crafted
  12066, // Radiance Crafted (Midnight S1)
  13751 // Tidal Crafted (Midnight S2)
]);

function parseUpgradeTrack(item) {
  const bonuses = numericIds(item && item.bonuses);
  let best = null;
  let isCrafted = false;
  for (const bonusId of bonuses) {
    if (CRAFTED_NAME_BONUSES.has(bonusId)) isCrafted = true;
    const track = UPGRADE_TRACK_BY_BONUS.get(bonusId);
    if (!track) continue;
    const tier = TRACK_TIER[track.id] || 0;
    const bestTier = best ? (TRACK_TIER[best.id] || 0) : 0;
    if (!best || tier > bestTier || (tier === bestTier && track.rank > best.rank)) {
      best = track;
    }
  }
  if (best) {
    return {
      id: best.id,
      label: best.label,
      rank: best.rank,
      max: best.max,
      display: `${best.label} (${best.rank}/${best.max})`
    };
  }
  if (isCrafted) {
    return {
      id: 'crafted',
      label: 'Crafted',
      rank: null,
      max: null,
      display: 'Crafted'
    };
  }
  return null;
}

function parseTier(raw) {
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return null;
  return n;
}

function setBonusFromCount(count) {
  if (count >= 4) return 4;
  if (count >= 2) return 2;
  return 0;
}

function setBadge(tier, count, { isCurrent = false } = {}) {
  const bonus = setBonusFromCount(count);
  const label = `T${tier}`;
  if (bonus === 4) {
    return {
      tier,
      count,
      bonus,
      isCurrent,
      i18n: isCurrent ? 'player.gear.set4' : 'player.gear.set4Named',
      vars: isCurrent ? {} : { tier: label },
      fallback: isCurrent ? '4P' : `${label} 4P`
    };
  }
  if (bonus === 2) {
    return {
      tier,
      count,
      bonus,
      isCurrent,
      i18n: isCurrent ? 'player.gear.set2' : 'player.gear.set2Named',
      vars: isCurrent ? {} : { tier: label },
      fallback: isCurrent ? '2P' : `${label} 2P`
    };
  }
  return {
    tier,
    count,
    bonus: 0,
    isCurrent,
    i18n: 'player.gear.setCount',
    vars: { tier: label, count },
    fallback: `${label} ${count}pc`
  };
}

/**
 * @param {object|null} gear Raider.io `profile.gear`
 * @param {{ seasonId?: string }} [options]
 */
function summarizeGear(gear, options = {}) {
  const seasonId = options.seasonId || ACTIVE_SEASON_ID;
  const currentTier = currentRaidTier(seasonId);
  const items = gear && typeof gear === 'object' ? (gear.items || {}) : {};
  const slots = [];
  const tierCounts = new Map();

  for (const slot of GEAR_SLOTS) {
    const item = items[slot.id];
    if (!item || typeof item !== 'object') continue;
    if (COSMETIC_SLOTS.has(slot.id) && Number(item.item_level) <= 5) continue;
    const itemId = Number(item.item_id) || 0;
    const name = String(item.name || '').trim();
    if (!itemId && !name) continue;
    const tier = parseTier(item.tier);
    if (tier) tierCounts.set(tier, (tierCounts.get(tier) || 0) + 1);
    const quality = Number(item.item_quality);
    const wowheadQuery = wowheadItemQuery(item);
    const upgradeTrack = parseUpgradeTrack(item);
    slots.push({
      slotId: slot.id,
      slotI18n: slot.i18n,
      slotFallback: slot.fallback,
      itemId,
      name: name || slot.fallback,
      itemLevel: formatItemLevel(item.item_level),
      upgradeTrack,
      // 2026-11-11 (lot player-bnet-fallback) : icône Blizzard (URL render.worldofwarcraft.com, déjà validée) pour le secours Blizzard.
      icon: BNET_ICON_URL_RE.test(String(item.icon_url || '')) ? item.icon_url : wowIconUrl(item.icon, 'large'),
      quality: Number.isFinite(quality) ? quality : 1,
      qualityColor: qualityColor(quality, item.is_legendary),
      wowheadQuery,
      wowheadUrl: wowheadItemUrl(itemId, wowheadQuery),
      wowheadData: wowheadDataAttr(itemId, wowheadQuery),
      tier
    });
  }

  const sets = [];
  const currentCount = tierCounts.get(currentTier) || 0;
  if (currentCount >= 2) {
    sets.push(setBadge(currentTier, currentCount, { isCurrent: true }));
  }
  const otherTiers = [...tierCounts.keys()]
    .filter((t) => t !== currentTier)
    .sort((a, b) => b - a);
  for (const t of otherTiers) {
    const count = tierCounts.get(t) || 0;
    if (count < 2) continue;
    sets.push(setBadge(t, count, { isCurrent: false }));
  }

  return {
    itemLevel: formatItemLevel(gear && gear.item_level_equipped),
    currentTier,
    slots,
    sets
  };
}

module.exports = {
  GEAR_SLOTS,
  ITEM_QUALITY_COLORS,
  TIER_BY_SEASON,
  UPGRADE_TRACK_BY_BONUS,
  CRAFTED_NAME_BONUSES,
  currentRaidTier,
  formatItemLevel,
  parseUpgradeTrack,
  qualityColor,
  summarizeGear,
  wowIconUrl,
  wowheadItemUrl,
  wowheadItemQuery,
  wowheadDataAttr
};
