/**
 * Slash command /rank: FR + EU Mythic+ ranks for Name-Realm, with guez.io / RIO / WCL links.
 */

const fs = require('fs');
const path = require('path');
const {
  fetchCharacterProfile,
  playerPagePath,
  extractSeasonScore,
  classIdFromProfile,
  SEASON
} = require('./player-profile');
const { resolveApiRealmSlug, formatRealmSlugDisplay, resolvePlayerRealmSlug } = require('./realm-slug');
const { CLASS_COLORS } = require('./spec-meta');
const { buildWclUrl, wclClassFromWowName, wclClassFromId } = require('./wcl-url');
const {
  findPlayerAcrossBoards,
  findPlayerInAllSpecs
} = require('./leaderboard-lookup');
const { getCachedAvatarEntry, playerAvatarPublicPath } = require('./player-avatar-cache');
const { computeResilienceLevel } = require('./resilience');
const { fetchSeasonCutoffs } = require('./rio-score');
const { cutoffProgressLines } = require('./discord-cutoffs-command');

const SITE_ORIGIN = process.env.GUEZ_PUBLIC_ORIGIN || 'https://guez.io';
const ROOT = path.join(__dirname, '..');
const EMBED_COLOR = 0x10b981;
const RANK_COMMAND_NAME = 'rank';

const RANK_SLASH_COMMAND = {
  name: RANK_COMMAND_NAME,
  description: 'FR and EU Mythic+ ranks for a player (Name-Realm)',
  type: 1,
  options: [
    {
      type: 3,
      name: 'player',
      description: 'Character as Name-Realm (example: Djusko-Voljin)',
      required: true,
      autocomplete: true
    }
  ]
};

function discordColorFromClassId(classId) {
  const hex = CLASS_COLORS[Number(classId)];
  if (!hex) return EMBED_COLOR;
  const n = parseInt(String(hex).replace('#', ''), 16);
  return Number.isFinite(n) ? n : EMBED_COLOR;
}

function formatRank(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0 || n === 9999) return null;
  return `#${n}`;
}

function displayNameRealm(name, realmSlug, realmDisplay) {
  const realm = realmDisplay || formatRealmSlugDisplay(realmSlug);
  return `${name}-${realm}`;
}

/** Paris wall clock as JJ/MM/AAAA HH:MM (24h). */
function formatParisDateTime(date = new Date()) {
  const fmt = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Paris',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23'
  });
  const parts = Object.fromEntries(fmt.formatToParts(date).map((p) => [p.type, p.value]));
  return `${parts.day}/${parts.month}/${parts.year} ${parts.hour}:${parts.minute}`;
}

function resolveRankThumbnailUrl(profile, name, realmSlug) {
  const rio = String(profile?.thumbnail_url || '').trim();
  if (rio) return rio;
  if (getCachedAvatarEntry(name, realmSlug)) {
    return `${SITE_ORIGIN}${playerAvatarPublicPath(name, realmSlug)}`;
  }
  return null;
}

function decodePathPart(value) {
  try {
    return decodeURIComponent(String(value || ''));
  } catch {
    return String(value || '');
  }
}

/**
 * Parse Discord /rank input: Name-Realm, Name Realm, or a guez.io / Raider.io URL.
 * Character names have no hyphen; realm slugs may (Twisting-Nether).
 */
function parsePlayerServerQuery(raw) {
  let s = String(raw || '').trim();
  if (!s) return null;
  s = s.replace(/^<+|>+$/g, '').trim();

  const rio = s.match(/raider\.io\/characters\/eu\/([^/]+)\/([^/?#]+)/i);
  if (rio) {
    const name = decodePathPart(rio[2]).trim();
    const realmSlug = resolveApiRealmSlug(decodePathPart(rio[1]));
    if (name && realmSlug) return { name, realmSlug };
  }

  const guez = s.match(/\/player\/([^/]+)\/([^/?#]+)/i);
  if (guez) {
    const realmSlug = resolveApiRealmSlug(decodePathPart(guez[1]));
    const name = decodePathPart(guez[2]).trim();
    if (name && realmSlug) return { name, realmSlug };
  }

  const hyphen = s.indexOf('-');
  if (hyphen > 0) {
    const name = s.slice(0, hyphen).trim();
    const realmSlug = resolveApiRealmSlug(s.slice(hyphen + 1).trim());
    if (name && realmSlug) return { name, realmSlug };
  }

  const space = s.search(/\s+/);
  if (space > 0) {
    const name = s.slice(0, space).trim();
    const realmSlug = resolveApiRealmSlug(s.slice(space).trim());
    if (name && realmSlug) return { name, realmSlug };
  }

  return null;
}

function pickPrimaryBoardMatch(matches) {
  if (!matches?.length) return null;
  const fr = matches.filter((m) => !m.regionId || m.regionId === 'fr');
  const pool = fr.length ? fr : matches;
  return [...pool].sort((a, b) => (Number(b.player?.score) || 0) - (Number(a.player?.score) || 0))[0] || null;
}

function lookupLeaderboardRanks(name, realmSlug) {
  const matches = findPlayerAcrossBoards(ROOT, name, realmSlug);
  const primary = pickPrimaryBoardMatch(matches);
  const allSpecs = findPlayerInAllSpecs(ROOT, name, realmSlug);
  const specRow = primary?.player || null;
  const allRow = allSpecs?.player || null;
  return {
    primary,
    allSpecs,
    rankFr: formatRank(specRow?.rank),
    rankAllSpecs: formatRank(allRow?.rank),
    rankEu: formatRank(specRow?.euRank) || formatRank(allRow?.euRank),
    score: Number(specRow?.score) || Number(allRow?.score) || null,
    specName: specRow?.spec_name || primary?.board?.label || allRow?.spec_name || null,
    boardId: primary?.boardId || allSpecs?.boardId || null
  };
}

function euRankFromProfile(profile) {
  return formatRank(profile?.mythic_plus_ranks?.overall?.region);
}

const RANK_PROFILE_FIELDS = `mythic_plus_scores_by_season:${SEASON},mythic_plus_ranks,mythic_plus_best_runs:all`;

let autocompleteCache = { mtimeMs: 0, file: '', entries: [] };

function autocompleteIndexPath() {
  return path.join(ROOT, 'full-leaderboard-all-specs-merged.json');
}

function loadAutocompleteEntries() {
  const file = autocompleteIndexPath();
  let mtimeMs = 0;
  try {
    mtimeMs = fs.statSync(file).mtimeMs;
  } catch {
    return [];
  }
  if (autocompleteCache.file === file && autocompleteCache.mtimeMs === mtimeMs) {
    return autocompleteCache.entries;
  }
  let players = [];
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    players = Array.isArray(parsed) ? parsed : [];
  } catch {
    players = [];
  }
  const entries = [];
  const seen = new Set();
  for (const p of players) {
    const name = String(p?.name || '').trim();
    const realmSlug = resolvePlayerRealmSlug(p);
    if (!name || !realmSlug) continue;
    const key = `${name.toLowerCase()}|${realmSlug}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const value = `${name}-${realmSlug}`.slice(0, 100);
    const realm = p.realm || formatRealmSlugDisplay(realmSlug);
    const spec = String(p.spec_name || '').trim();
    const labelBits = [`${name}-${realm}`];
    if (spec) labelBits.push(spec);
    entries.push({
      value,
      name: labelBits.join(' · ').slice(0, 100),
      search: `${name} ${realm} ${realmSlug} ${value}`.toLowerCase()
    });
  }
  autocompleteCache = { mtimeMs, file, entries };
  return entries;
}

function buildRankAutocompleteChoices(focusedValue) {
  const q = String(focusedValue || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
  const entries = loadAutocompleteEntries();
  const filtered = q
    ? entries.filter((e) => e.search.includes(q) || e.value.toLowerCase().includes(q))
    : entries;
  return filtered.slice(0, 25).map((e) => ({ name: e.name, value: e.value }));
}

async function buildRankData(playerQuery, options = {}) {
  const parsed = parsePlayerServerQuery(playerQuery);
  if (!parsed) {
    return {
      ok: false,
      code: 'bad_query',
      error: 'Use Name-Realm (example: Djusko-Voljin).'
    };
  }

  const { name, realmSlug } = parsed;
  const lb = lookupLeaderboardRanks(name, realmSlug);
  const fields = options.fields || RANK_PROFILE_FIELDS;

  const profile = await fetchCharacterProfile(name, realmSlug, {
    fields,
    timeoutMs: 12000,
    retries: 2
  });

  if (!profile?.name && !lb.primary && !lb.allSpecs) {
    return {
      ok: false,
      code: 'not_found',
      error: `No character found for ${displayNameRealm(name, realmSlug)}. Check the name and realm.`,
      name,
      realmSlug
    };
  }

  const displayName = profile?.name || lb.primary?.player?.name || lb.allSpecs?.player?.name || name;
  const displayRealmSlug = profile
    ? resolveApiRealmSlug(profile.realm || realmSlug)
    : realmSlug;
  const displayRealm = profile?.realm
    || lb.primary?.player?.realm
    || lb.allSpecs?.player?.realm
    || formatRealmSlugDisplay(displayRealmSlug);
  const classId = classIdFromProfile(profile);
  const scoreRaw = Number.isFinite(lb.score) && lb.score > 0
    ? lb.score
    : extractSeasonScore(profile);
  const score = Number.isFinite(scoreRaw) && scoreRaw > 0
    ? Math.round(scoreRaw * 10) / 10
    : null;
  const rankFr = lb.rankFr;
  const rankAllSpecs = lb.rankAllSpecs;
  const rankEu = lb.rankEu || euRankFromProfile(profile);
  const thumbnailUrl = resolveRankThumbnailUrl(profile, displayName, displayRealmSlug);
  const guezUrl = `${SITE_ORIGIN}${playerPagePath(displayName, displayRealmSlug)}`;
  const rioUrl = profile?.profile_url
    || `https://raider.io/characters/eu/${encodeURIComponent(displayRealmSlug)}/${encodeURIComponent(displayName)}`;
  const wclUrl = buildWclUrl({
    name: displayName,
    realmSlug: displayRealmSlug,
    wclClass: wclClassFromWowName(profile?.class)
      || wclClassFromId(profile?.class_id)
      || wclClassFromWowName(lb.primary?.board?.className),
    wclSpec: lb.specName || profile?.active_spec_name || profile?.spec,
    boardId: lb.boardId,
    seasonId: SEASON
  });
  const classColor = CLASS_COLORS[Number(classId)] || '#34d399';
  const title = displayNameRealm(displayName, displayRealmSlug, displayRealm);
  const resilienceLevel = computeResilienceLevel(profile?.mythic_plus_best_runs);

  return {
    ok: true,
    name: displayName,
    realm: displayRealm,
    realmSlug: displayRealmSlug,
    title,
    classId,
    classColor,
    specName: lb.specName || profile?.active_spec_name || profile?.spec || null,
    score,
    resilienceLevel,
    rankFr,
    rankAllSpecs,
    rankEu,
    thumbnailUrl,
    guezUrl,
    rioUrl,
    wclUrl,
    updatedAt: formatParisDateTime(),
    profile: options.includeProfile ? (profile || null) : undefined
  };
}

async function buildRankReport(playerQuery) {
  const data = await buildRankData(playerQuery);
  if (!data.ok) {
    const content = data.code === 'bad_query'
      ? 'Use `/rank` with **Name-Realm** (example: `Djusko-Voljin`).'
      : data.error;
    return { ok: false, content, ephemeral: true };
  }

  let cutoffLines = [];
  try {
    const cutoffs = await fetchSeasonCutoffs('eu');
    cutoffLines = cutoffProgressLines(data.score, cutoffs);
  } catch {
    cutoffLines = [];
  }

  const specBit = data.specName ? ` (${data.specName})` : '';
  const profileLinks = [
    `[guez.io](${data.guezUrl})`,
    `[Raider.io](${data.rioUrl})`,
    data.wclUrl ? `[Warcraft Logs](${data.wclUrl})` : null
  ].filter(Boolean).join(' · ');
  const lines = [
    `**Rank FR** ${data.rankFr || 'not listed on guez.io'}${data.rankFr ? specBit : ''}`,
    `**Rank ALL SPECS** ${data.rankAllSpecs || 'not listed on guez.io'}`,
    `**Rank EU** ${data.rankEu || '…'}`,
    data.score != null ? `**M+ score** ${data.score}` : null,
    data.resilienceLevel > 0 ? `**RESI** ${data.resilienceLevel}` : '**RESI** …',
    cutoffLines.length ? '' : null,
    ...cutoffLines,
    '',
    profileLinks
  ].filter((x) => x != null);

  const embed = {
    title: data.title.slice(0, 256),
    url: data.guezUrl,
    description: lines.join('\n').slice(0, 4096),
    color: discordColorFromClassId(data.classId),
    footer: { text: data.updatedAt }
  };
  if (data.thumbnailUrl) {
    embed.thumbnail = { url: data.thumbnailUrl };
  }

  return {
    ok: true,
    embeds: [embed],
    meta: {
      name: data.name,
      realmSlug: data.realmSlug,
      rankFr: data.rankFr,
      rankAllSpecs: data.rankAllSpecs,
      rankEu: data.rankEu,
      classId: data.classId,
      thumbnailUrl: data.thumbnailUrl
    }
  };
}

module.exports = {
  RANK_COMMAND_NAME,
  RANK_SLASH_COMMAND,
  parsePlayerServerQuery,
  buildRankAutocompleteChoices,
  buildRankData,
  buildRankReport,
  lookupLeaderboardRanks,
  formatParisDateTime
};
