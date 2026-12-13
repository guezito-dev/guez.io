/**
 * Admin-configurable filters for Discord watchlist webhooks.
 * Store: data/discord-watchlist-filters.json (chmod 600).
 * Empty lists / null numbers = no restriction.
 */

const fs = require('fs');
const path = require('path');
const { getSeasonDungeonNames, dungeonAbbr, dungeonTitle } = require('./dungeon-display');
const { CLASS_NAMES, SPEC_META } = require('./spec-meta');

const SETTINGS_PATH = path.join(__dirname, '../data/discord-watchlist-filters.json');
const PENDING_PATH = path.join(__dirname, '../data/discord-watchlist-pending.json');
const PENDING_MAX_AGE_MS = 48 * 60 * 60 * 1000;
const PARIS_TZ = 'Europe/Paris';

const WCL_MODES = ['wait_optional', 'wait_required', 'immediate'];

const KNOWN_AFFIXES = [
  { id: 9, name: 'Tyrannical' },
  { id: 10, name: 'Fortified' },
  { id: 147, name: "Xal'atath's Guile" },
  { id: 162, name: "Xal'atath's Bargain: Pulsar" }
];

const DEFAULTS = {
  enabled: true,
  username: '',
  groupId: null,
  minLevel: 0,
  maxLevel: null,
  wclMode: 'wait_optional',
  wclDeferMinutes: 90,
  includeDeaths: true,
  maxDeaths: null,
  chests: [],
  minScore: null,
  maxScore: null,
  minTimeRemainingMinutes: null,
  maxTimeRemainingMinutes: null,
  dungeons: [],
  dungeonsExclude: [],
  affixesInclude: [],
  affixesRequire: [],
  affixesExclude: [],
  roles: [],
  classes: [],
  specs: [],
  playersInclude: [],
  playersExclude: [],
  minWatchlistPlayers: null,
  maxWatchlistPlayers: null,
  sendHoursParis: [],
  sendWeekdays: []
};

function asArray(value) {
  if (value == null || value === '') return [];
  if (Array.isArray(value)) return value;
  return [value];
}

function cleanStringList(value, { max = 80, itemMax = 80 } = {}) {
  const out = [];
  const seen = new Set();
  for (const raw of asArray(value)) {
    const s = String(raw || '').trim().slice(0, itemMax);
    if (!s) continue;
    const key = s.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(s);
    if (out.length >= max) break;
  }
  return out;
}

function toIntOrNull(value, { min = 0, max = 9999, allowZero = true } = {}) {
  if (value == null || value === '') return null;
  const n = Number.parseInt(String(value).trim(), 10);
  if (!Number.isFinite(n)) return null;
  if (!allowZero && n === 0) return null;
  if (n < min || n > max) return null;
  return n;
}

function toIntOrZero(value, { min = 0, max = 40 } = {}) {
  const n = toIntOrNull(value, { min, max, allowZero: true });
  return n == null ? 0 : n;
}

function intList(value, { min = 0, max = 23 } = {}) {
  const out = [];
  const seen = new Set();
  for (const raw of asArray(value)) {
    const n = toIntOrNull(raw, { min, max, allowZero: true });
    if (n == null || seen.has(n)) continue;
    seen.add(n);
    out.push(n);
  }
  out.sort((a, b) => a - b);
  return out;
}

function normalizeSettings(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const wclMode = WCL_MODES.includes(String(src.wclMode || ''))
    ? String(src.wclMode)
    : DEFAULTS.wclMode;
  const minLevel = toIntOrZero(src.minLevel, { min: 0, max: 40 });
  let maxLevel = toIntOrNull(src.maxLevel, { min: 0, max: 40, allowZero: true });
  if (maxLevel != null && maxLevel < minLevel) maxLevel = minLevel;

  const groupId = toIntOrNull(src.groupId, { min: 1, max: 1e9, allowZero: false });
  const chests = intList(src.chests, { min: 1, max: 3 });

  return {
    enabled: src.enabled !== false && src.enabled !== 0 && src.enabled !== '0',
    username: String(src.username || '').trim().slice(0, 32).toLowerCase(),
    groupId,
    minLevel,
    maxLevel,
    wclMode,
    wclDeferMinutes: toIntOrNull(src.wclDeferMinutes, { min: 5, max: 720, allowZero: false })
      ?? DEFAULTS.wclDeferMinutes,
    includeDeaths: src.includeDeaths !== false && src.includeDeaths !== 0 && src.includeDeaths !== '0',
    maxDeaths: toIntOrNull(src.maxDeaths, { min: 0, max: 80, allowZero: true }),
    chests,
    minScore: toIntOrNull(src.minScore, { min: 0, max: 5000, allowZero: true }),
    maxScore: toIntOrNull(src.maxScore, { min: 0, max: 5000, allowZero: true }),
    minTimeRemainingMinutes: toIntOrNull(src.minTimeRemainingMinutes, {
      min: 0, max: 60, allowZero: true
    }),
    maxTimeRemainingMinutes: toIntOrNull(src.maxTimeRemainingMinutes, {
      min: 0, max: 60, allowZero: true
    }),
    dungeons: cleanStringList(src.dungeons, { max: 24 }),
    dungeonsExclude: cleanStringList(src.dungeonsExclude, { max: 24 }),
    affixesInclude: cleanStringList(src.affixesInclude, { max: 24 }),
    affixesRequire: cleanStringList(src.affixesRequire, { max: 24 }),
    affixesExclude: cleanStringList(src.affixesExclude, { max: 24 }),
    roles: cleanStringList(src.roles, { max: 4, itemMax: 16 })
      .map((r) => r.toLowerCase())
      .filter((r) => r === 'tank' || r === 'healer' || r === 'dps'),
    classes: cleanStringList(src.classes, { max: 16 }),
    specs: cleanStringList(src.specs, { max: 40 }),
    playersInclude: cleanStringList(src.playersInclude, { max: 80, itemMax: 96 }),
    playersExclude: cleanStringList(src.playersExclude, { max: 80, itemMax: 96 }),
    minWatchlistPlayers: toIntOrNull(src.minWatchlistPlayers, {
      min: 1, max: 20, allowZero: false
    }),
    maxWatchlistPlayers: toIntOrNull(src.maxWatchlistPlayers, {
      min: 1, max: 20, allowZero: false
    }),
    sendHoursParis: intList(src.sendHoursParis, { min: 0, max: 23 }),
    sendWeekdays: intList(src.sendWeekdays, { min: 0, max: 6 })
  };
}

function emptyStore() {
  return { updatedAt: null, settings: { ...DEFAULTS } };
}

function loadStore() {
  try {
    if (!fs.existsSync(SETTINGS_PATH)) return emptyStore();
    const raw = JSON.parse(fs.readFileSync(SETTINGS_PATH, 'utf8'));
    return {
      updatedAt: raw.updatedAt || null,
      settings: normalizeSettings(raw.settings || raw)
    };
  } catch {
    return emptyStore();
  }
}

function saveDiscordWatchlistFilterSettings(input) {
  const dir = path.dirname(SETTINGS_PATH);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const settings = normalizeSettings(input);
  const payload = {
    updatedAt: new Date().toISOString(),
    settings
  };
  const tmp = `${SETTINGS_PATH}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(payload, null, 2), { mode: 0o660 });
  fs.renameSync(tmp, SETTINGS_PATH);
  try {
    fs.chmodSync(SETTINGS_PATH, 0o660);
  } catch { /* ignore */ }
  return payload;
}

function loadDiscordWatchlistFilterSettings() {
  return loadStore().settings;
}

function loadDiscordWatchlistFilterStore() {
  return loadStore();
}

function resetDiscordWatchlistFilterSettings() {
  return saveDiscordWatchlistFilterSettings({ ...DEFAULTS });
}

function parseDiscordWatchlistFilterForm(body) {
  const b = body || {};
  return normalizeSettings({
    enabled: b.enabled === '1' || b.enabled === 'on',
    username: b.username,
    groupId: b.groupId,
    minLevel: b.minLevel,
    maxLevel: b.maxLevel,
    wclMode: b.wclMode,
    wclDeferMinutes: b.wclDeferMinutes,
    includeDeaths: b.includeDeaths === '1' || b.includeDeaths === 'on',
    maxDeaths: b.maxDeaths,
    chests: b.chests,
    minScore: b.minScore,
    maxScore: b.maxScore,
    minTimeRemainingMinutes: b.minTimeRemainingMinutes,
    maxTimeRemainingMinutes: b.maxTimeRemainingMinutes,
    dungeons: b.dungeons,
    dungeonsExclude: b.dungeonsExclude,
    affixesInclude: b.affixesInclude,
    affixesRequire: b.affixesRequire,
    affixesExclude: b.affixesExclude,
    roles: b.roles,
    classes: b.classes,
    specs: b.specs,
    playersInclude: b.playersInclude,
    playersExclude: b.playersExclude,
    minWatchlistPlayers: b.minWatchlistPlayers,
    maxWatchlistPlayers: b.maxWatchlistPlayers,
    sendHoursParis: b.sendHoursParis,
    sendWeekdays: b.sendWeekdays
  });
}

function playerKey(name, realmOrSlug) {
  const realm = String(realmOrSlug || '').toLowerCase().trim().replace(/[^a-z0-9]/g, '');
  return `${String(name || '').toLowerCase().trim()}-${realm}`;
}

function parsePlayerToken(token) {
  const s = String(token || '').trim();
  if (!s) return null;
  const sep = s.includes('|') ? '|' : (s.includes('/') ? '/' : null);
  if (!sep) return { name: s, realm: '', key: playerKey(s, '') };
  const [name, realm] = s.split(sep);
  return { name, realm, key: playerKey(name, realm) };
}

function groupedPlayers(group) {
  if (Array.isArray(group?.players) && group.players.length) return group.players;
  if (Array.isArray(group?.watchlistPlayers) && group.watchlistPlayers.length) {
    return group.watchlistPlayers;
  }
  if (group?.player?.name) return [group.player];
  return [];
}

function filterPlayersByIncludeExclude(players, settings) {
  const excludeKeys = new Set(
    (settings.playersExclude || []).map((t) => parsePlayerToken(t)?.key).filter(Boolean)
  );
  const includeKeys = new Set(
    (settings.playersInclude || []).map((t) => parsePlayerToken(t)?.key).filter(Boolean)
  );
  let list = players.filter((p) => {
    const key = playerKey(p.name, p.realmSlug || p.realm);
    if (excludeKeys.size && excludeKeys.has(key)) return false;
    return true;
  });
  if (includeKeys.size) {
    list = list.filter((p) => includeKeys.has(playerKey(p.name, p.realmSlug || p.realm)));
  }
  return list;
}

function dungeonTokens(run) {
  const title = dungeonTitle(run) || '';
  const abbr = dungeonAbbr(run) || '';
  const extra = [run?.dungeon, run?.dungeonName, run?.short_name];
  return [title, abbr, ...extra]
    .map((s) => String(s || '').trim().toLowerCase())
    .filter(Boolean);
}

function listHasDungeon(selected, run) {
  if (!selected?.length) return true;
  const want = new Set(selected.map((s) => String(s).trim().toLowerCase()).filter(Boolean));
  return dungeonTokens(run).some((t) => want.has(t));
}

function runAffixTokens(run) {
  const out = [];
  for (const a of run?.affixes || []) {
    if (a?.id != null) out.push(String(a.id));
    if (a?.name) out.push(String(a.name).trim().toLowerCase());
  }
  return out;
}

function affixWanted(token) {
  return String(token || '').trim().toLowerCase();
}

function runHasAnyAffix(run, list) {
  if (!list?.length) return true;
  const have = new Set(runAffixTokens(run));
  return list.some((t) => have.has(affixWanted(t)));
}

function runHasAllAffixes(run, list) {
  if (!list?.length) return true;
  const have = new Set(runAffixTokens(run));
  return list.every((t) => have.has(affixWanted(t)));
}

function runHasNoneAffix(run, list) {
  if (!list?.length) return true;
  const have = new Set(runAffixTokens(run));
  return !list.some((t) => have.has(affixWanted(t)));
}

function remainingMinutes(run) {
  const ms = Number(run?.time_remaining_ms);
  if (!Number.isFinite(ms)) return null;
  return ms / 60000;
}

function runLevel(run) {
  const n = Number(run?.mythic_level);
  return Number.isFinite(n) ? n : 0;
}

function runChests(run) {
  const n = Number(run?.chests ?? run?.num_keystone_upgrades);
  return Number.isFinite(n) ? n : 0;
}

function runScore(run) {
  const n = Number(run?.score);
  return Number.isFinite(n) ? n : null;
}

function playerMatchesRole(player, roles) {
  if (!roles?.length) return true;
  const role = String(player?.role || '').toLowerCase();
  return roles.includes(role);
}

function playerMatchesClass(player, classes) {
  if (!classes?.length) return true;
  const have = String(player?.class || '').trim().toLowerCase();
  return classes.some((c) => have === String(c).trim().toLowerCase());
}

function playerMatchesSpec(player, specs) {
  if (!specs?.length) return true;
  const have = String(player?.spec_name || player?.spec?.name || '').trim().toLowerCase();
  return specs.some((s) => have === String(s).trim().toLowerCase());
}

const FILTER_REASON_FR = {
  disabled: 'Webhooks désactivés',
  min_level: 'Niveau trop bas',
  max_level: 'Niveau trop haut',
  chests: 'Nombre de coffres hors filtre',
  min_score: 'Score Raider.io trop bas',
  max_score: 'Score Raider.io trop haut',
  min_remain: 'Trop peu de temps restant',
  max_remain: 'Trop de temps restant',
  dungeon: 'Donjon hors liste',
  dungeon_exclude: 'Donjon exclu',
  affix_include: 'Aucun affixe requis',
  affix_require: 'Il manque un affixe obligatoire',
  affix_exclude: 'Affixe exclu présent',
  players: 'Aucun perso watchlist après filtres noms',
  min_players: 'Pas assez de persos watchlist',
  max_players: 'Trop de persos watchlist',
  role: 'Aucun perso avec le rôle demandé',
  class: 'Aucune classe demandée',
  spec: 'Aucune spec demandée',
  max_deaths: 'Trop de morts WCL',
  wcl_required: 'Pas de log Warcraft Logs',
  quiet_hours: 'Hors horaires d’envoi',
  quiet_weekday: 'Jour non autorisé'
};

function fail(reason) {
  return { ok: false, reason, label: FILTER_REASON_FR[reason] || reason };
}

function okResult() {
  return { ok: true, reason: null, label: null };
}

/**
 * Static run filters (no WCL wait, no send-hours).
 * @param {{run?: object, players?: object[], watchlistPlayers?: object[], player?: object}} group
 */
function runMatchesStaticFilters(group, settingsInput) {
  const settings = normalizeSettings(settingsInput);
  if (!settings.enabled) return fail('disabled');
  const run = group?.run || {};
  const allPlayers = groupedPlayers(group);
  const players = filterPlayersByIncludeExclude(allPlayers, settings);
  if ((settings.playersInclude.length || settings.playersExclude.length) && !players.length) {
    return fail('players');
  }
  const roster = players.length ? players : allPlayers;

  const level = runLevel(run);
  if (settings.minLevel > 0 && level < settings.minLevel) return fail('min_level');
  if (settings.maxLevel != null && level > settings.maxLevel) return fail('max_level');

  if (settings.chests.length && !settings.chests.includes(runChests(run))) {
    return fail('chests');
  }

  const score = runScore(run);
  if (settings.minScore != null && (score == null || score < settings.minScore)) {
    return fail('min_score');
  }
  if (settings.maxScore != null && score != null && score > settings.maxScore) {
    return fail('max_score');
  }

  const remain = remainingMinutes(run);
  if (settings.minTimeRemainingMinutes != null) {
    if (remain == null || remain < settings.minTimeRemainingMinutes) return fail('min_remain');
  }
  if (settings.maxTimeRemainingMinutes != null) {
    if (remain == null || remain > settings.maxTimeRemainingMinutes) return fail('max_remain');
  }

  if (settings.dungeons.length && !listHasDungeon(settings.dungeons, run)) {
    return fail('dungeon');
  }
  if (settings.dungeonsExclude.length && listHasDungeon(settings.dungeonsExclude, run)) {
    return fail('dungeon_exclude');
  }

  if (!runHasAnyAffix(run, settings.affixesInclude)) return fail('affix_include');
  if (!runHasAllAffixes(run, settings.affixesRequire)) return fail('affix_require');
  if (!runHasNoneAffix(run, settings.affixesExclude)) return fail('affix_exclude');

  const count = roster.length || 1;
  if (settings.minWatchlistPlayers != null && count < settings.minWatchlistPlayers) {
    return fail('min_players');
  }
  if (settings.maxWatchlistPlayers != null && count > settings.maxWatchlistPlayers) {
    return fail('max_players');
  }

  const needIdentity = settings.roles.length || settings.classes.length || settings.specs.length;
  if (needIdentity) {
    const hit = roster.some((p) => {
      if (settings.roles.length && !playerMatchesRole(p, settings.roles)) return false;
      if (settings.classes.length && !playerMatchesClass(p, settings.classes)) return false;
      if (settings.specs.length && !playerMatchesSpec(p, settings.specs)) return false;
      return true;
    });
    if (!hit) {
      if (settings.specs.length) return fail('spec');
      if (settings.classes.length) return fail('class');
      return fail('role');
    }
  }

  return okResult();
}

function runMatchesDeathsFilter(group, settingsInput) {
  const settings = normalizeSettings(settingsInput);
  if (settings.maxDeaths == null) return okResult();
  const deaths = group?.run?.wcl_fight_deaths;
  if (deaths == null) return okResult();
  if (Number(deaths) > settings.maxDeaths) return fail('max_deaths');
  return okResult();
}

function parisNowParts(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: PARIS_TZ,
    hour: '2-digit',
    weekday: 'short',
    hourCycle: 'h23'
  }).formatToParts(date);
  const hour = Number(parts.find((p) => p.type === 'hour')?.value);
  const wdRaw = String(parts.find((p) => p.type === 'weekday')?.value || '');
  const map = {
    Sun: 0, Sunday: 0, dim: 0,
    Mon: 1, Monday: 1, lun: 1,
    Tue: 2, Tuesday: 2, mar: 2,
    Wed: 3, Wednesday: 3, mer: 3,
    Thu: 4, Thursday: 4, jeu: 4,
    Fri: 5, Friday: 5, ven: 5,
    Sat: 6, Saturday: 6, sam: 6
  };
  const weekday = map[wdRaw] ?? map[wdRaw.slice(0, 3)];
  return {
    hour: Number.isFinite(hour) ? hour : 0,
    weekday: weekday == null ? new Date(date).getDay() : weekday
  };
}

function sendWindowAllowsNow(settingsInput, date = new Date()) {
  const settings = normalizeSettings(settingsInput);
  const { hour, weekday } = parisNowParts(date);
  if (settings.sendWeekdays.length && !settings.sendWeekdays.includes(weekday)) {
    return fail('quiet_weekday');
  }
  if (settings.sendHoursParis.length && !settings.sendHoursParis.includes(hour)) {
    return fail('quiet_hours');
  }
  return okResult();
}

function summarizeDiscordWatchlistFilters(settingsInput) {
  const s = normalizeSettings(settingsInput);
  if (!s.enabled) return 'désactivé';
  const bits = [];
  if (s.minLevel > 0 && s.maxLevel != null) bits.push(`+${s.minLevel} à +${s.maxLevel}`);
  else if (s.minLevel > 0) bits.push(`≥ +${s.minLevel}`);
  else if (s.maxLevel != null) bits.push(`≤ +${s.maxLevel}`);
  else bits.push('tous niveaux');
  if (s.wclMode === 'wait_required') bits.push('WCL obligatoire');
  else if (s.wclMode === 'immediate') bits.push('sans attendre WCL');
  else bits.push('WCL si possible');
  if (s.dungeons.length) bits.push(`${s.dungeons.length} donjon(s)`);
  if (s.dungeonsExclude.length) bits.push(`${s.dungeonsExclude.length} donjon(s) exclus`);
  if (s.roles.length) bits.push(s.roles.join(', '));
  if (s.classes.length) bits.push(s.classes.join(', '));
  if (s.chests.length) bits.push(`coffres ${s.chests.join('/')}`);
  if (s.maxDeaths != null) bits.push(`≤ ${s.maxDeaths} morts`);
  if (s.minWatchlistPlayers && s.minWatchlistPlayers > 1) {
    bits.push(`≥ ${s.minWatchlistPlayers} persos`);
  }
  if (s.sendHoursParis.length) bits.push(`${s.sendHoursParis.length}h d’envoi`);
  if (s.sendWeekdays.length) bits.push(`${s.sendWeekdays.length} jour(s)`);
  return bits.join(' · ');
}

function listClassOptions() {
  return Object.entries(CLASS_NAMES)
    .map(([id, name]) => ({ id: Number(id), name }))
    .sort((a, b) => a.name.localeCompare(b.name, 'en'));
}

function listSpecOptions() {
  return Object.entries(SPEC_META)
    .map(([id, meta]) => ({
      id: Number(id),
      name: meta.name,
      className: CLASS_NAMES[meta.classId] || '',
      role: meta.role
    }))
    .sort((a, b) => {
      const c = a.className.localeCompare(b.className, 'en');
      if (c) return c;
      return a.name.localeCompare(b.name, 'en');
    });
}

function listDungeonOptions() {
  return getSeasonDungeonNames().map((name) => ({
    name,
    abbr: dungeonAbbr({ dungeon: name })
  }));
}

function collectAffixesFromRuns(runs) {
  const byId = new Map();
  for (const a of KNOWN_AFFIXES) byId.set(Number(a.id), a);
  for (const item of runs || []) {
    const run = item?.run || item;
    for (const a of run?.affixes || []) {
      if (a?.id == null || !a.name) continue;
      byId.set(Number(a.id), { id: Number(a.id), name: String(a.name) });
    }
  }
  return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name, 'en'));
}

function playerTokenFromChar(char) {
  return `${char.name}|${char.realm_slug || char.realmSlug || char.realm || ''}`;
}

function emptyPendingStore() {
  return { updatedAt: null, users: {} };
}

function loadPendingStore() {
  try {
    if (!fs.existsSync(PENDING_PATH)) return emptyPendingStore();
    const raw = JSON.parse(fs.readFileSync(PENDING_PATH, 'utf8'));
    return {
      updatedAt: raw.updatedAt || null,
      users: raw.users && typeof raw.users === 'object' ? raw.users : {}
    };
  } catch {
    return emptyPendingStore();
  }
}

function savePendingStore(store) {
  const dir = path.dirname(PENDING_PATH);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const payload = {
    updatedAt: new Date().toISOString(),
    users: store.users || {}
  };
  const tmp = `${PENDING_PATH}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(payload, null, 2), { mode: 0o660 });
  fs.renameSync(tmp, PENDING_PATH);
  try {
    fs.chmodSync(PENDING_PATH, 0o660);
  } catch { /* ignore */ }
  return payload;
}

function prunePendingUser(entry, nowMs = Date.now()) {
  const ids = entry?.ids && typeof entry.ids === 'object' ? entry.ids : {};
  const next = {};
  for (const [id, iso] of Object.entries(ids)) {
    const t = iso ? new Date(iso).getTime() : NaN;
    if (!id) continue;
    if (Number.isFinite(t) && nowMs - t > PENDING_MAX_AGE_MS) continue;
    next[id] = iso || null;
  }
  return next;
}

function listPendingRunIds(userId) {
  const key = String(userId);
  const store = loadPendingStore();
  return prunePendingUser(store.users[key] || {});
}

function mergePendingRunIds(userId, metas) {
  const key = String(userId);
  const store = loadPendingStore();
  const current = prunePendingUser(store.users[key] || {});
  for (const meta of metas || []) {
    const id = String(meta?.id || '').trim();
    if (!id) continue;
    current[id] = meta.completedAt || current[id] || null;
  }
  store.users[key] = { ids: current };
  savePendingStore(store);
  return current;
}

function dropPendingRunIds(userId, ids) {
  const key = String(userId);
  const drop = new Set([...(ids || [])].map((id) => String(id || '').trim()).filter(Boolean));
  if (!drop.size) return listPendingRunIds(userId);
  const store = loadPendingStore();
  const current = prunePendingUser(store.users[key] || {});
  for (const id of drop) delete current[id];
  store.users[key] = { ids: current };
  savePendingStore(store);
  return current;
}

module.exports = {
  DEFAULTS,
  WCL_MODES,
  KNOWN_AFFIXES,
  FILTER_REASON_FR,
  SETTINGS_PATH,
  loadDiscordWatchlistFilterSettings,
  loadDiscordWatchlistFilterStore,
  saveDiscordWatchlistFilterSettings,
  resetDiscordWatchlistFilterSettings,
  parseDiscordWatchlistFilterForm,
  normalizeSettings,
  runMatchesStaticFilters,
  runMatchesDeathsFilter,
  sendWindowAllowsNow,
  summarizeDiscordWatchlistFilters,
  filterPlayersByIncludeExclude,
  groupedPlayers,
  listClassOptions,
  listSpecOptions,
  listDungeonOptions,
  collectAffixesFromRuns,
  playerTokenFromChar,
  playerKey,
  parisNowParts,
  listPendingRunIds,
  mergePendingRunIds,
  dropPendingRunIds,
  PENDING_MAX_AGE_MS
};
