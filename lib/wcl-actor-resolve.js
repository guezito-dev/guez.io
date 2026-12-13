const { resolveWclRealmSlug } = require('./wcl-realm-slug');

function wclGraphql(...args) {
  return require('./wcl-run-url').wclGraphql(...args);
}

const HEALER_SPECS = new Set([
  'Restoration',
  'Mistweaver',
  'Preservation',
  'Holy',
  'Discipline'
]);

function tableDataTypeForSpec(specName = '') {
  return HEALER_SPECS.has(String(specName || '').trim()) ? 'Healing' : 'DamageDone';
}

/** Bump when actor-matching logic changes — invalidates dependent caches. */
const ACTOR_RESOLVE_VERSION = 2;

const fightTableCache = new Map();
const FIGHT_TABLE_CACHE_TTL_MS = 30 * 60 * 1000;

function normalizePlayerName(name) {
  return String(name || '').toLowerCase().trim();
}

function normalizeClassLabel(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function normalizeSpecLabel(value) {
  return String(value || '').toLowerCase().trim();
}

function normalizeRealmLabel(value) {
  return resolveWclRealmSlug(value).toLowerCase();
}

function parseWclTableEntries(table) {
  const raw = typeof table === 'string' ? (() => {
    try {
      return JSON.parse(table);
    } catch {
      return null;
    }
  })() : table;
  return raw?.data?.entries || raw?.entries || [];
}

function humanizeCompactClassLabel(value) {
  return String(value || '')
    .replace(/DeathKnight/gi, 'Death Knight')
    .replace(/DemonHunter/gi, 'Demon Hunter')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .trim();
}

function classSpecFromEntryIcon(entry) {
  const icon = String(entry?.icon || '').trim();
  const dash = icon.indexOf('-');
  if (dash <= 0) return { className: '', specName: '' };
  return {
    className: humanizeCompactClassLabel(icon.slice(0, dash)),
    specName: humanizeCompactClassLabel(icon.slice(dash + 1))
  };
}

function entryClassName(entry) {
  if (entry?.type) return String(entry.type);
  return classSpecFromEntryIcon(entry).className;
}

function entrySpecNames(entry) {
  const fromSpecs = (entry?.specs || [])
    .map((row) => row?.spec)
    .filter(Boolean);
  if (fromSpecs.length) return fromSpecs;
  const fromIcon = classSpecFromEntryIcon(entry).specName;
  return fromIcon ? [fromIcon] : [];
}

function entryMatchesClassSpec(entry, className = '', specName = '') {
  const classLabel = normalizeClassLabel(className);
  const specLabel = normalizeSpecLabel(specName);
  if (classLabel) {
    const entryClass = normalizeClassLabel(entryClassName(entry));
    if (!entryClass || entryClass !== classLabel) return false;
  }
  if (specLabel) {
    const specs = entrySpecNames(entry).map(normalizeSpecLabel);
    if (!specs.length || !specs.includes(specLabel)) return false;
  }
  return Boolean(classLabel || specLabel);
}

function entryMatchesRealm(entry, realmSlug = '') {
  const realmLabel = normalizeRealmLabel(realmSlug);
  if (!realmLabel || !entry?.server) return true;
  const entryRealm = normalizeRealmLabel(entry?.server);
  return entryRealm === realmLabel;
}

function findActorIdByName(actors, playerName) {
  const target = normalizePlayerName(playerName);
  const row = (actors || []).find((actor) =>
    actor?.type === 'Player' && normalizePlayerName(actor?.name) === target);
  return row?.id ?? null;
}

function entryRate(entry, fightDurationMs) {
  const total = Number(entry?.total);
  if (!Number.isFinite(total) || total <= 0 || !Number.isFinite(fightDurationMs) || fightDurationMs <= 0) {
    return null;
  }
  return total / (fightDurationMs / 1000);
}

function pickBestTableEntry(candidates, {
  rankingAmount = null,
  fightDurationMs = null,
  realmSlug = ''
} = {}) {
  if (!candidates?.length) return null;
  if (candidates.length === 1) return candidates[0];

  let pool = candidates;
  const realmMatches = pool.filter((entry) => entryMatchesRealm(entry, realmSlug));
  if (realmMatches.length) pool = realmMatches;
  if (pool.length === 1) return pool[0];

  const amount = Number(rankingAmount);
  if (Number.isFinite(amount) && amount > 0 && Number.isFinite(fightDurationMs) && fightDurationMs > 0) {
    let best = null;
    let bestDiff = Infinity;
    for (const entry of pool) {
      const rate = entryRate(entry, fightDurationMs);
      if (rate == null) continue;
      const diff = Math.abs(rate - amount);
      if (diff < bestDiff) {
        bestDiff = diff;
        best = entry;
      }
    }
    if (best) return best;
  }

  return null;
}

function resolveActorIdFromFightTable(tableEntries, {
  playerName = '',
  realmSlug = '',
  className = '',
  specName = '',
  rankingAmount = null,
  fightDurationMs = null
} = {}) {
  const entries = Array.isArray(tableEntries) ? tableEntries : [];
  if (!entries.length) return null;

  const byName = entries.find((entry) =>
    normalizePlayerName(entry?.name) === normalizePlayerName(playerName));
  if (byName?.id != null) return Number(byName.id);

  const classSpecMatches = entries.filter((entry) => entryMatchesClassSpec(entry, className, specName));
  const best = pickBestTableEntry(classSpecMatches, { rankingAmount, fightDurationMs, realmSlug });
  return best?.id != null ? Number(best.id) : null;
}

function resolveActorId({
  actors = [],
  tableEntries = [],
  playerName = '',
  realmSlug = '',
  className = '',
  specName = '',
  rankingAmount = null,
  fightDurationMs = null
} = {}) {
  const direct = findActorIdByName(actors, playerName);
  if (direct != null) return direct;

  return resolveActorIdFromFightTable(tableEntries, {
    playerName,
    realmSlug,
    className,
    specName,
    rankingAmount,
    fightDurationMs
  });
}

function fightTableCacheKey(reportCode, fightId, dataType) {
  return `${reportCode}|${fightId}|${dataType}|actorv${ACTOR_RESOLVE_VERSION}`;
}

async function fetchFightTableEntries(reportCode, fightId, dataType, timeoutMs = 12000) {
  if (!reportCode || !fightId || !dataType) return [];
  const cacheKey = fightTableCacheKey(reportCode, fightId, dataType);
  const cached = fightTableCache.get(cacheKey);
  if (cached && Date.now() - cached.cachedAt < FIGHT_TABLE_CACHE_TTL_MS) {
    return cached.entries;
  }

  const query = `query ($code: String!, $fight: Int!, $dataType: TableDataType!) {
    reportData {
      report(code: $code) {
        fights { id startTime endTime }
        table(fightIDs: [$fight], dataType: $dataType, viewBy: Default)
      }
    }
  }`;
  const result = await wclGraphql(query, {
    code: reportCode,
    fight: Number(fightId),
    dataType
  }, { timeoutMs });
  if (!result || result?.errors?.length) return [];

  const report = result?.data?.reportData?.report;
  const entries = parseWclTableEntries(report?.table);
  fightTableCache.set(cacheKey, { entries, cachedAt: Date.now() });
  return entries;
}

async function verifyPlayerInFight({
  reportCode,
  fightId,
  playerName,
  realmSlug = '',
  className = '',
  specName = '',
  rankingAmount = null,
  timeoutMs = 12000
} = {}) {
  if (!reportCode || !fightId || !playerName) return false;
  const dataType = tableDataTypeForSpec(specName);
  const entries = await fetchFightTableEntries(reportCode, fightId, dataType, timeoutMs);
  if (!entries.length) return false;
  return resolveActorIdFromFightTable(entries, {
    playerName,
    realmSlug,
    className,
    specName,
    rankingAmount
  }) != null;
}

module.exports = {
  ACTOR_RESOLVE_VERSION,
  normalizePlayerName,
  parseWclTableEntries,
  findActorIdByName,
  resolveActorId,
  resolveActorIdFromFightTable,
  fetchFightTableEntries,
  verifyPlayerInFight
};