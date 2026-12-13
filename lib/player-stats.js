/**
 * Character stats for /player equipment panel.
 * Source: Blizzard profile statistics (not Raider.io).
 * Shows the relevant primary (Int / Str / Agi) plus Crit / Haste / Mastery / Vers.
 */

const https = require('https');
const { resolveApiRealmSlug } = require('./realm-slug');
const { getBnetClientAccessToken } = require('./battlenet-oauth');
const { SEASON, currentRaidsForSeason } = require('../config/seasons'); // 2026-11-11 (lot player-bnet-fallback)
const { getDungeonMetaMap } = require('./dungeon-display'); // 2026-11-11 (lot player-bnet-fallback)

const STATS_CACHE_TTL_MS = 10 * 60 * 1000;
const STATS_TIMEOUT_MS = 5000;
const statsCache = new Map();

const PRIMARY_STATS = [
  { id: 'intellect', i18n: 'player.gear.stats.intellect', fallback: 'Intellect' },
  { id: 'strength', i18n: 'player.gear.stats.strength', fallback: 'Strength' },
  { id: 'agility', i18n: 'player.gear.stats.agility', fallback: 'Agility' }
];

const SECONDARY_STATS = [
  { id: 'crit', i18n: 'player.gear.stats.crit', fallback: 'Crit' },
  { id: 'haste', i18n: 'player.gear.stats.haste', fallback: 'Haste' },
  { id: 'mastery', i18n: 'player.gear.stats.mastery', fallback: 'Mastery' },
  { id: 'versatility', i18n: 'player.gear.stats.versatility', fallback: 'Versatility' }
];

function fetchJsonAuth(url, accessToken, timeoutMs = STATS_TIMEOUT_MS) {
  return new Promise((resolve) => {
    const req = https.get(url, {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'User-Agent': 'guez.io/player-stats'
      }
    }, (res) => {
      res.setEncoding('utf8'); // keep multi-byte chars intact across chunks
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => {
        let parsed = null;
        try { parsed = JSON.parse(data); } catch { /* ignore */ }
        resolve({ status: res.statusCode || 0, data: parsed });
      });
    });
    req.setTimeout(timeoutMs, () => {
      req.destroy();
      resolve({ status: 0, data: null, timedOut: true });
    });
    req.on('error', () => resolve({ status: 0, data: null }));
  });
}

function num(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function ratingValue(entry) {
  if (entry == null) return 0;
  if (typeof entry === 'number') return num(entry);
  return num(entry.value);
}

function ratingFlat(entry) {
  if (entry == null) return 0;
  if (typeof entry === 'number') return Math.round(num(entry));
  const flat = num(entry.rating_normalized || entry.rating);
  return Math.round(flat);
}

function bestRatingEntry(...entries) {
  let best = null;
  let bestVal = -1;
  for (const entry of entries) {
    const value = ratingValue(entry);
    if (value > bestVal) {
      bestVal = value;
      best = entry;
    }
  }
  return best;
}

function formatInt(value) {
  return String(Math.round(num(value))).replace(/\B(?=(\d{3})+(?!\d))/g, '\u202f');
}

function formatPercent(value) {
  const n = num(value);
  return `${n.toFixed(1)}%`;
}

function secondaryRow(spec, entry, flatOverride = null) {
  const percent = ratingValue(entry);
  const flat = flatOverride != null ? Math.round(num(flatOverride)) : ratingFlat(entry);
  return {
    ...spec,
    display: formatPercent(percent),
    flatDisplay: flat > 0 ? formatInt(flat) : null
  };
}

function pickPrimary(raw) {
  let best = null;
  for (const spec of PRIMARY_STATS) {
    const value = num(raw?.[spec.id]?.effective);
    if (!best || value > best.value) best = { ...spec, value };
  }
  if (!best || best.value <= 0) return null;
  return {
    id: best.id,
    i18n: best.i18n,
    fallback: best.fallback,
    display: formatInt(best.value)
  };
}

function summarizePlayerStats(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const primary = pickPrimary(raw);
  const secondaries = [
    secondaryRow(SECONDARY_STATS[0], bestRatingEntry(raw.spell_crit, raw.ranged_crit, raw.melee_crit)),
    secondaryRow(SECONDARY_STATS[1], bestRatingEntry(raw.spell_haste, raw.ranged_haste, raw.melee_haste)),
    secondaryRow(SECONDARY_STATS[2], raw.mastery),
    secondaryRow(SECONDARY_STATS[3], { value: num(raw.versatility_damage_done_bonus) }, raw.versatility)
  ];
  const rows = [...(primary ? [primary] : []), ...secondaries];
  if (!rows.length) return null;
  return { primary, secondaries, rows };
}

/**
 * @param {string} name
 * @param {string} realmSlug
 * @returns {Promise<object|null>}
 */
// 2026-10-30 (lot player-swr) : stale-while-revalidate. Stats expirées (> 10 min) mais âgées de moins de
// STATS_STALE_MAX_MS → servies tout de suite, Blizzard relu en arrière-plan ; une seule requête en vol par clé.
// Un échec (jeton, timeout, 5xx, réponse vide) ne remplace jamais des stats valides et est loggé.
const STATS_STALE_MAX_MS = 60 * 60 * 1000;
const statsRefreshes = new Map();

async function requestCharacterStats(charName, apiRealm, cacheKey) {
  let token = null;
  try {
    token = await getBnetClientAccessToken();
  } catch {
    return { ok: false, why: 'jeton Battle.net en erreur' };
  }
  if (!token) return { ok: false, why: 'jeton Battle.net absent' };

  const url = `https://eu.api.blizzard.com/profile/wow/character/${encodeURIComponent(apiRealm)}/${encodeURIComponent(charName)}/statistics?namespace=profile-eu&locale=en_US`;
  const { status, data } = await fetchJsonAuth(url, token);
  if (status !== 200 || !data) {
    if (status === 404) {
      statsCache.set(cacheKey, { data: null, cachedAt: Date.now() });
      return { ok: true, data: null };
    }
    return { ok: false, why: `HTTP ${status || 0}` };
  }
  const summary = summarizePlayerStats(data);
  if (!summary && statsCache.get(cacheKey)?.data) return { ok: false, why: 'réponse sans stats exploitables' };
  statsCache.set(cacheKey, { data: summary, cachedAt: Date.now() });
  return { ok: true, data: summary };
}

// Durée max d'une relecture partagée : le jeton Battle.net (postForm) n'a pas de timeout ; sans borne, une requête pendue
// bloquerait la clé pour toujours (toutes les visites attendraient la même promesse).
const STATS_REFRESH_MAX_MS = 3 * STATS_TIMEOUT_MS;

function refreshCharacterStats(charName, apiRealm, cacheKey) {
  const pending = statsRefreshes.get(cacheKey);
  if (pending) return pending;
  let timer = null;
  const capped = new Promise((resolve) => {
    timer = setTimeout(() => resolve({ ok: false, why: `délai dépassé (${STATS_REFRESH_MAX_MS} ms)` }), STATS_REFRESH_MAX_MS);
  });
  const p = Promise.race([requestCharacterStats(charName, apiRealm, cacheKey), capped])
    .finally(() => { clearTimeout(timer); statsRefreshes.delete(cacheKey); });
  statsRefreshes.set(cacheKey, p);
  return p;
}

async function fetchCharacterStats(name, realmSlug) {
  const charName = String(name || '').trim().toLowerCase();
  const apiRealm = resolveApiRealmSlug(realmSlug);
  if (!charName || !apiRealm) return null;
  const cacheKey = `${charName}|${apiRealm}`;
  const cached = statsCache.get(cacheKey);
  if (cached && Date.now() - cached.cachedAt < STATS_CACHE_TTL_MS) return cached.data;

  if (cached && Date.now() - cached.cachedAt < STATS_STALE_MAX_MS) {
    const ageMin = Math.round((Date.now() - cached.cachedAt) / 60000);
    refreshCharacterStats(charName, apiRealm, cacheKey)
      .then((r) => {
        if (!r.ok) console.warn(`[player-stats] SWR ${cacheKey} : rafraîchissement Blizzard en échec (${r.why}) — stats gardées (âge ${ageMin} min)`);
      })
      .catch((err) => console.warn(`[player-stats] SWR ${cacheKey} : rafraîchissement Blizzard en erreur — stats gardées (âge ${ageMin} min) :`, err && err.message ? err.message : err));
    return cached.data;
  }

  // 1re visite (ou stats > 1 h) : on attend Blizzard (timeout STATS_TIMEOUT_MS), requête partagée.
  const r = await refreshCharacterStats(charName, apiRealm, cacheKey);
  return r.ok ? r.data : null;
}

// ---------------------------------------------------------------------------------------------------------------------------
// 2026-11-11 (lot player-bnet-fallback) : secours Blizzard pour la page /player quand Raider.io ne répond pas.
// Construit, depuis l'API Profile/Game Data de Blizzard (même jeton d'application et même client fetchJsonAuth que les stats),
// un objet au format Raider.io (clés lues par le rendu de /player), marqué source = 'bnet' (non énumérable).
// Absent de Blizzard : runs récentes, rang Raider.io, liens de run Raider.io, sets de tier → laissés vides (masqués par la page).
// Caches mémoire uniquement (aucune écriture disque) : fiche 10 min (500 max), saison courante 24 h, temps des donjons 24 h,
// icônes d'objets permanentes. fetchCharacterProfileFromBnet ne rejette jamais : { profile } | { notFound: true } | { error }.
// Section placée ici (et non dans un nouveau fichier) : le gate du site n'accepte que des cibles présentes dans orig/.
const BNET_API = 'https://eu.api.blizzard.com';
const BNET_CALL_TIMEOUT_MS = 5000;
const BNET_TOTAL_MAX_MS = 8000; // borne globale (le jeton Battle.net n'a pas de timeout propre)
const BNET_PROFILE_TTL_MS = 10 * 60 * 1000;
const BNET_STATIC_TTL_MS = 24 * 60 * 60 * 1000;
const BNET_PROFILE_CACHE_MAX = 500;

const bnetProfileCache = new Map(); // nom|royaume -> { profile, cachedAt }
const bnetInflight = new Map();
const bnetDungeonCache = new Map(); // id -> { upgrades: [ms niveau 1, 2, 3], cachedAt }
const bnetItemIconCache = new Map(); // item id -> URL d'icône render.worldofwarcraft.com (permanent)
let bnetSeasonCache = null; // { id, cachedAt }

const BNET_QUALITY = { POOR: 0, COMMON: 1, UNCOMMON: 2, RARE: 3, EPIC: 4, LEGENDARY: 5, ARTIFACT: 6, HEIRLOOM: 7 };
const BNET_SLOT = {
  HEAD: 'head', NECK: 'neck', SHOULDER: 'shoulder', BACK: 'back', CHEST: 'chest', SHIRT: 'shirt', TABARD: 'tabard',
  WRIST: 'wrist', HANDS: 'hands', WAIST: 'waist', LEGS: 'legs', FEET: 'feet', FINGER_1: 'finger1', FINGER_2: 'finger2',
  TRINKET_1: 'trinket1', TRINKET_2: 'trinket2', MAIN_HAND: 'mainhand', OFF_HAND: 'offhand'
};
const BNET_ICON_URL_RE = /^https:\/\/render\.worldofwarcraft\.com\/eu\/icons\/56\/[a-z0-9_-]{1,120}\.jpg$/i;

function bnetKeyOf(name, realmSlug) {
  return `${String(name || '').trim().toLowerCase()}|${resolveApiRealmSlug(realmSlug)}`;
}

function getCachedBnetProfile(name, realmSlug) {
  const hit = bnetProfileCache.get(bnetKeyOf(name, realmSlug));
  if (hit && Date.now() - hit.cachedAt < BNET_PROFILE_TTL_MS) return hit.profile;
  return null;
}

function dropBnetProfile(name, realmSlug) {
  bnetProfileCache.delete(bnetKeyOf(name, realmSlug));
}

function bnetGet(path, token) {
  return fetchJsonAuth(`${BNET_API}${path}`, token, BNET_CALL_TIMEOUT_MS);
}

function bnetNormName(value) {
  return String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

async function bnetCurrentSeasonId(token) {
  if (bnetSeasonCache && Date.now() - bnetSeasonCache.cachedAt < BNET_STATIC_TTL_MS) return bnetSeasonCache.id;
  const r = await bnetGet('/data/wow/mythic-keystone/season/index?namespace=dynamic-eu&locale=en_US', token);
  const id = Number(r.data?.current_season?.id);
  if (r.status === 200 && id > 0) {
    bnetSeasonCache = { id, cachedAt: Date.now() };
    return id;
  }
  return bnetSeasonCache ? bnetSeasonCache.id : null; // dernière valeur connue si Blizzard hésite
}

async function bnetDungeonUpgrades(ids, token) {
  const missing = ids.filter((id) => {
    const c = bnetDungeonCache.get(id);
    return !c || Date.now() - c.cachedAt >= BNET_STATIC_TTL_MS;
  });
  await Promise.all(missing.map(async (id) => {
    const r = await bnetGet(`/data/wow/mythic-keystone/dungeon/${id}?namespace=dynamic-eu&locale=en_US`, token);
    const ups = Array.isArray(r.data?.keystone_upgrades) ? r.data.keystone_upgrades : [];
    const byLevel = [1, 2, 3].map((lvl) => Number(ups.find((u) => Number(u.upgrade_level) === lvl)?.qualifying_duration) || 0);
    if (r.status === 200 && byLevel[0] > 0) bnetDungeonCache.set(id, { upgrades: byLevel, cachedAt: Date.now() });
  }));
}

async function bnetItemIcons(itemIds, token) {
  const missing = [...new Set(itemIds)].filter((id) => id > 0 && !bnetItemIconCache.has(id));
  await Promise.all(missing.map(async (id) => {
    const r = await bnetGet(`/data/wow/media/item/${id}?namespace=static-eu&locale=en_US`, token);
    const url = (Array.isArray(r.data?.assets) ? r.data.assets : []).find((a) => a?.key === 'icon')?.value;
    if (r.status === 200 && BNET_ICON_URL_RE.test(String(url || ''))) bnetItemIconCache.set(id, url);
  }));
}

function bnetMapRun(run) {
  const dungeonName = String(run?.dungeon?.name || '');
  const id = Number(run?.dungeon?.id) || 0;
  const meta = getDungeonMetaMap()[dungeonName] || {};
  const ups = bnetDungeonCache.get(id)?.upgrades;
  // Temps limite : Blizzard (keystone_upgrades) ; à défaut, la table locale du site.
  const par = ups ? ups[0] : (Number(meta.keystoneTimerSeconds) || 0) * 1000;
  const dur = Number(run?.duration) || 0;
  let upgrades = 0;
  if (run?.is_completed_within_time) {
    upgrades = 1;
    if (ups && ups[1] && dur <= ups[1]) upgrades = 2;
    if (ups && ups[2] && dur <= ups[2]) upgrades = 3;
  }
  const ts = Number(run?.completed_timestamp);
  return {
    dungeon: dungeonName,
    short_name: meta.abbr || '',
    mythic_level: Number(run?.keystone_level) || 0,
    completed_at: Number.isFinite(ts) && ts > 0 ? new Date(ts).toISOString() : null,
    clear_time_ms: dur,
    par_time_ms: par,
    num_keystone_upgrades: upgrades,
    map_challenge_mode_id: id || undefined,
    score: Number(run?.mythic_rating?.rating) || 0,
    affixes: (Array.isArray(run?.keystone_affixes) ? run.keystone_affixes : []).map((a) => ({ id: a?.id, name: a?.name }))
  };
}

/** Meilleure run (score Blizzard) par donjon, comme mythic_plus_best_runs de Raider.io. */
function bnetBestRunPerDungeon(runs) {
  const best = new Map();
  for (const r of runs) {
    if (!r.dungeon) continue;
    const prev = best.get(r.dungeon);
    if (!prev || r.score > prev.score || (r.score === prev.score && r.mythic_level > prev.mythic_level)) best.set(r.dungeon, r);
  }
  return [...best.values()].sort((a, b) => b.score - a.score);
}

function bnetMapGear(equipment, equippedIlvl) {
  const items = {};
  for (const it of (Array.isArray(equipment?.equipped_items) ? equipment.equipped_items : [])) {
    const slot = BNET_SLOT[it?.slot?.type];
    if (!slot) continue;
    const id = Number(it?.item?.id) || 0;
    const qualityType = String(it?.quality?.type || '');
    const permanent = (Array.isArray(it?.enchantments) ? it.enchantments : [])
      .find((e) => e?.enchantment_slot?.type === 'PERMANENT');
    items[slot] = {
      item_id: id,
      item_level: Number(it?.level?.value) || 0,
      name: String(it?.name || ''),
      item_quality: BNET_QUALITY[qualityType] ?? 1,
      is_legendary: qualityType === 'LEGENDARY',
      icon_url: bnetItemIconCache.get(id) || null,
      bonuses: Array.isArray(it?.bonus_list) ? it.bonus_list : [],
      gems: (Array.isArray(it?.sockets) ? it.sockets : []).map((s) => Number(s?.item?.id) || 0).filter(Boolean),
      enchant: Number(permanent?.enchantment_id) || 0
    };
  }
  return { item_level_equipped: equippedIlvl || 0, items, source: 'bnet' };
}

function bnetMapRaids(raidsData) {
  const instances = [];
  for (const ex of (Array.isArray(raidsData?.expansions) ? raidsData.expansions : [])) {
    for (const inst of (Array.isArray(ex?.instances) ? ex.instances : [])) instances.push(inst);
  }
  const out = {};
  for (const raid of currentRaidsForSeason()) {
    const inst = instances.find((i) => bnetNormName(i?.instance?.name) === bnetNormName(raid.name));
    if (!inst) continue;
    const mode = (type) => (Array.isArray(inst.modes) ? inst.modes : []).find((m) => m?.difficulty?.type === type)?.progress;
    const total = Number(mode('MYTHIC')?.total_count || mode('HEROIC')?.total_count || mode('NORMAL')?.total_count) || Number(raid.bosses) || 0;
    out[raid.slug] = {
      total_bosses: total,
      normal_bosses_killed: Number(mode('NORMAL')?.completed_count) || 0,
      heroic_bosses_killed: Number(mode('HEROIC')?.completed_count) || 0,
      mythic_bosses_killed: Number(mode('MYTHIC')?.completed_count) || 0
    };
  }
  return out;
}

async function buildBnetProfile(name, realmSlug) {
  const who = `${JSON.stringify(String(name))}|${resolveApiRealmSlug(realmSlug)}`;
  let token = null;
  try {
    token = await getBnetClientAccessToken();
  } catch (err) {
    return { error: `jeton Battle.net en erreur (${err && err.message ? err.message : err})` };
  }
  if (!token) return { error: 'jeton Battle.net absent' };

  const base = `/profile/wow/character/${encodeURIComponent(resolveApiRealmSlug(realmSlug))}/${encodeURIComponent(String(name).trim().toLowerCase())}`;
  const q = '?namespace=profile-eu&locale=en_US';
  const [prof, equip, media, raids, seasonId] = await Promise.all([
    bnetGet(`${base}${q}`, token),
    bnetGet(`${base}/equipment${q}`, token),
    bnetGet(`${base}/character-media${q}`, token),
    bnetGet(`${base}/encounters/raids${q}`, token),
    bnetCurrentSeasonId(token)
  ]);
  if (prof.status === 404) return { notFound: true };
  if (prof.status !== 200 || !prof.data?.name) return { error: `profil HTTP ${prof.status || 0}${prof.timedOut ? ', timeout' : ''}` };
  if (!seasonId) return { error: 'saison M+ courante inconnue' };

  const itemIds = (Array.isArray(equip.data?.equipped_items) ? equip.data.equipped_items : []).map((it) => Number(it?.item?.id) || 0);
  const [season] = await Promise.all([
    bnetGet(`${base}/mythic-keystone-profile/season/${seasonId}${q}`, token),
    bnetItemIcons(itemIds, token)
  ]);
  // 404 sur la saison = aucune clé jouée cette saison (score 0, aucune run) ; toute autre erreur = échec du secours.
  if (season.status !== 200 && season.status !== 404) return { error: `saison M+ HTTP ${season.status || 0}${season.timedOut ? ', timeout' : ''}` };
  const rawRuns = season.status === 200 && Array.isArray(season.data?.best_runs) ? season.data.best_runs : [];
  await bnetDungeonUpgrades([...new Set(rawRuns.map((r) => Number(r?.dungeon?.id) || 0).filter(Boolean))], token);

  const p = prof.data;
  const avatar = (Array.isArray(media.data?.assets) ? media.data.assets : []).find((a) => a?.key === 'avatar')?.value || null;
  const profile = {
    name: p.name,
    realm: p.realm?.name || realmSlug,
    region: 'eu',
    class: p.character_class?.name || '',
    active_spec_name: p.active_spec?.name || '',
    thumbnail_url: avatar,
    mythic_plus_scores_by_season: [{ season: SEASON, scores: { all: Math.round((Number(season.data?.mythic_rating?.rating) || 0) * 10) / 10 } }],
    mythic_plus_best_runs: bnetBestRunPerDungeon(rawRuns.map(bnetMapRun)),
    mythic_plus_recent_runs: [],
    gear: equip.status === 200 ? bnetMapGear(equip.data, Number(p.equipped_item_level) || 0) : null,
    raid_progression: raids.status === 200 ? bnetMapRaids(raids.data) : {}
  };
  Object.defineProperty(profile, 'source', { value: 'bnet', enumerable: false });
  if (equip.status !== 200 || raids.status !== 200) {
    console.warn(`[player-bnet] ${who} : fiche Blizzard partielle (équipement HTTP ${equip.status || 0}, raids HTTP ${raids.status || 0})`);
  }
  return { profile };
}

/**
 * @returns {Promise<{ profile?: object, notFound?: boolean, error?: string }>} ne rejette jamais
 */
function fetchCharacterProfileFromBnet(name, realmSlug) {
  const k = bnetKeyOf(name, realmSlug);
  const cached = getCachedBnetProfile(name, realmSlug);
  if (cached) return Promise.resolve({ profile: cached });
  if (bnetInflight.has(k)) return bnetInflight.get(k);
  let timer = null;
  const cap = new Promise((resolve) => {
    timer = setTimeout(() => resolve({ error: `délai dépassé (${BNET_TOTAL_MAX_MS} ms)` }), BNET_TOTAL_MAX_MS);
  });
  const p = Promise.race([
    buildBnetProfile(name, realmSlug).catch((err) => ({ error: `erreur ${err && err.message ? err.message : err}` })),
    cap
  ]).then((r) => {
    if (r.profile) {
      if (bnetProfileCache.size >= BNET_PROFILE_CACHE_MAX) { // purge des copies expirées (mémoire bornée pendant une longue panne Raider.io)
        for (const [ck, v] of bnetProfileCache) if (Date.now() - v.cachedAt >= BNET_PROFILE_TTL_MS) bnetProfileCache.delete(ck);
        if (bnetProfileCache.size >= BNET_PROFILE_CACHE_MAX) bnetProfileCache.delete(bnetProfileCache.keys().next().value);
      }
      bnetProfileCache.set(k, { profile: r.profile, cachedAt: Date.now() });
    }
    return r;
  }).finally(() => { clearTimeout(timer); bnetInflight.delete(k); });
  bnetInflight.set(k, p);
  return p;
}

module.exports = {
  fetchCharacterStats,
  summarizePlayerStats,
  // 2026-11-11 (lot player-bnet-fallback) : secours Blizzard de /player
  fetchCharacterProfileFromBnet,
  getCachedBnetProfile,
  dropBnetProfile
};
