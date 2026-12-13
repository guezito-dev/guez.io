/**
 * Slash command /guezio: missing timed keys for RESI N+ (Blue Team only).
 */

const {
  getDiscordWatchlistUsername,
  getDiscordWatchlistGroupName,
  getDiscordWatchlistGroupId
} = require('./load-api-secrets');
const {
  fetchCharacterProfile,
  playerPagePath,
  extractSeasonScore,
  classIdFromProfile,
  RESI_PROFILE_FIELDS,
  SEASON
} = require('./player-profile');
const { computeResilienceLevel, computeMissingResilienceDungeons } = require('./resilience');
const { formatRealmSlugDisplay } = require('./realm-slug');
const { CLASS_COLORS } = require('./spec-meta');
const { buildWclUrlFromProfile } = require('./wcl-url');

const EMBED_COLOR = 0x10b981;
const SITE_ORIGIN = process.env.GUEZ_PUBLIC_ORIGIN || 'https://guez.io';

/** Discord embed color integer from WoW class hex (e.g. #A330C9 → 0xA330C9). */
function discordColorFromClassId(classId) {
  const hex = CLASS_COLORS[Number(classId)];
  if (!hex) return EMBED_COLOR;
  const n = parseInt(String(hex).replace('#', ''), 16);
  return Number.isFinite(n) ? n : EMBED_COLOR;
}

function normalizePlayerQuery(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/**
 * Discord slash command name from character name.
 * Must match ^[-_\w]{1,32}$ (lowercase). Bingchillíng → bingchilling.
 */
function slashCommandNameFromCharacter(name) {
  const base = normalizePlayerQuery(name)
    .replace(/[^a-z0-9_-]/g, '')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  return base || null;
}

/**
 * Map Discord command name → BLUE TEAM character (exact command slug match).
 */
function resolveCharacterFromSlashCommand(db, commandName) {
  const cmd = slashCommandNameFromCharacter(commandName);
  if (!cmd) return { error: 'Invalid command name.' };
  const { characters, groupId } = listBlueTeamCharacters(db);
  if (!characters.length) {
    return { error: 'No characters in BLUE TEAM (watchlist group 2).' };
  }
  const matches = characters.filter(
    (c) => slashCommandNameFromCharacter(c.name) === cmd
  );
  if (!matches.length) {
    return {
      error: `\`/${cmd}\` is not a BLUE TEAM command.`,
      candidates: characters
    };
  }
  if (matches.length > 1) {
    return {
      error: `Several BLUE TEAM characters map to \`/${cmd}\`.`,
      candidates: matches
    };
  }
  return { character: matches[0], groupId, candidates: characters };
}

/**
 * One no-option slash command per BLUE TEAM player (English copy for Discord).
 */
function buildBlueTeamSlashCommands(db) {
  const { characters } = listBlueTeamCharacters(db);
  const used = new Set();
  const commands = [];
  for (const c of characters) {
    const name = slashCommandNameFromCharacter(c.name);
    if (!name || used.has(name)) continue;
    used.add(name);
    const realm = formatRealmSlugDisplay(c.realm_slug);
    commands.push({
      name,
      description: `${c.name} (${realm}): missing timed keys for next RESI level`.slice(0, 100),
      type: 1
      // no options: player + next RESI target are implicit
    });
  }
  // Stable order by command name for predictable Discord UI
  commands.sort((a, b) => a.name.localeCompare(b.name, 'en'));
  return commands;
}

function resolveWatchlistOwnerUserId(db) {
  const username = getDiscordWatchlistUsername() || 'guezio';
  try {
    const user = db.getUserByUsername(username);
    return user?.id || null;
  } catch {
    return null;
  }
}

function resolveBlueTeamGroupId(db, ownerUserId) {
  const envId = getDiscordWatchlistGroupId();
  if (envId) {
    const group = db.getWatchlistGroup(ownerUserId, envId);
    if (group) return group.id;
  }
  const want = String(getDiscordWatchlistGroupName() || 'BLUE TEAM').toLowerCase();
  const groups = db.getWatchlistGroups(ownerUserId) || [];
  const match = groups.find((g) => String(g.name || '').toLowerCase() === want);
  if (match) return match.id;
  // Explicit fallback used by guez.io watchlist?group=2
  const group2 = db.getWatchlistGroup(ownerUserId, 2);
  if (group2) return group2.id;
  return groups[0]?.id || null;
}

function listBlueTeamCharacters(db) {
  const ownerUserId = resolveWatchlistOwnerUserId(db);
  if (!ownerUserId) return { ownerUserId: null, groupId: null, characters: [] };
  const groupId = resolveBlueTeamGroupId(db, ownerUserId);
  if (!groupId) return { ownerUserId, groupId: null, characters: [] };
  const characters = db.getTrackedCharacters(ownerUserId, { groupId }) || [];
  return { ownerUserId, groupId, characters };
}

/**
 * Match a query against Blue Team characters (exact > prefix > includes).
 * @returns {{ character: object, candidates?: object[] } | { error: string, candidates?: object[] }}
 */
function resolveBlueTeamCharacter(db, query) {
  const { characters, groupId } = listBlueTeamCharacters(db);
  if (!characters.length) {
    return { error: 'No characters in BLUE TEAM (watchlist group 2).' };
  }

  const q = normalizePlayerQuery(query);
  if (!q) {
    return {
      error: 'Provide a BLUE TEAM player name.',
      candidates: characters
    };
  }

  const scored = characters.map((c) => {
    const name = normalizePlayerQuery(c.name);
    const realm = normalizePlayerQuery(c.realm_slug);
    const full = `${name}-${realm}`;
    let score = 0;
    if (name === q || full === q) score = 100;
    else if (name.startsWith(q)) score = 80;
    else if (name.includes(q)) score = 60;
    else if (full.includes(q)) score = 40;
    return { character: c, score };
  }).filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || String(a.character.name).localeCompare(String(b.character.name), 'en'));

  if (!scored.length) {
    return {
      error: `"${String(query).trim()}" is not in BLUE TEAM.`,
      candidates: characters
    };
  }

  const top = scored[0];
  const ties = scored.filter((x) => x.score === top.score && x.score >= 60);
  if (ties.length > 1 && top.score < 100) {
    return {
      error: `Several players match "${String(query).trim()}".`,
      candidates: ties.map((t) => t.character)
    };
  }

  return { character: top.character, groupId, candidates: characters };
}

function formatCandidatesLine(characters, limit = 12) {
  return (characters || [])
    .slice(0, limit)
    .map((c) => `• **${c.name}** (${formatRealmSlugDisplay(c.realm_slug)})`)
    .join('\n');
}

function buildAutocompleteChoices(db, focusedValue) {
  const { characters } = listBlueTeamCharacters(db);
  const q = normalizePlayerQuery(focusedValue);
  let list = characters;
  if (q) {
    list = characters.filter((c) => {
      const name = normalizePlayerQuery(c.name);
      const realm = normalizePlayerQuery(c.realm_slug);
      return name.includes(q) || realm.includes(q) || `${name}-${realm}`.includes(q);
    });
  }
  return list
    .slice(0, 25)
    .map((c) => ({
      name: `${c.name} · ${formatRealmSlugDisplay(c.realm_slug)}`.slice(0, 100),
      value: c.name.slice(0, 100)
    }));
}

/**
 * @param {object} db
 * @param {object} character { name, realm_slug }
 * @param {number|null} targetLevelOverride
 */
async function buildResiMissingReportForCharacter(db, character, targetLevelOverride = null) {
  if (!character?.name || !character?.realm_slug) {
    return {
      ok: false,
      content: 'Unknown BLUE TEAM character.',
      ephemeral: true
    };
  }

  // Registered RIO key + lighter fields + retries: avoids timeouts/rate-limits
  // after several /player commands in a row (seen on Bigdpsbigd / Kazzak).
  const profile = await fetchCharacterProfile(character.name, character.realm_slug, {
    fields: RESI_PROFILE_FIELDS,
    timeoutMs: 12000,
    retries: 2
  });
  if (!profile?.name) {
    return {
      ok: false,
      content: `Could not load the Raider.io profile for **${character.name}**. Try again in a moment.`,
      ephemeral: true
    };
  }

  const bestRuns = profile.mythic_plus_best_runs || [];
  const resi = computeResilienceLevel(bestRuns);
  const override = Number(targetLevelOverride);
  const target = Number.isInteger(override) && override >= 1
    ? override
    : Math.max(1, resi + 1);
  const missing = computeMissingResilienceDungeons(bestRuns, target);
  const score = extractSeasonScore(profile);
  const classId = classIdFromProfile(profile);
  const embedColor = discordColorFromClassId(classId);
  const guezPath = playerPagePath(profile.name, character.realm_slug);
  const guezUrl = `${SITE_ORIGIN}${guezPath}`;
  const rioUrl = profile.profile_url
    || `https://raider.io/characters/eu/${encodeURIComponent(character.realm_slug)}/${encodeURIComponent(profile.name)}`;
  const wclUrl = buildWclUrlFromProfile(profile.name, character.realm_slug, profile, null, SEASON);
  const profileLinks = [
    `[guez.io](${guezUrl})`,
    `[Raider.io](${rioUrl})`,
    wclUrl ? `[Warcraft Logs](${wclUrl})` : null
  ].filter(Boolean).join(' · ');

  if (!missing.length) {
    const embed = {
      title: `${profile.name} · RESI ${resi}`.slice(0, 256),
      description: [
        resi >= target
          ? `Already **RESI ${resi}** (target +${target} reached).`
          : `No missing dungeons for **RESI ${target}**.`,
        '',
        profileLinks
      ].join('\n').slice(0, 4096),
      color: embedColor,
      footer: { text: 'guez.io · BLUE TEAM · resilience' },
      timestamp: new Date().toISOString()
    };
    if (Number.isFinite(score) && score > 0) {
      embed.fields = [{ name: 'M+ score', value: String(Math.round(score * 10) / 10), inline: true }];
    }
    return {
      ok: true,
      embeds: [embed],
      meta: { resi, target, missingCount: 0, name: profile.name, classId }
    };
  }

  // Project rule: no long dashes in user-facing copy.
  const cleanLines = missing.map((m) => (
    `• **${m.abbr}** · ${m.dungeonName}`
  ));

  const embed = {
    title: `${profile.name} · TO BE RESI ${target}`.slice(0, 256),
    description: [
      `Currently **RESI ${resi || 0}**`,
      Number.isFinite(score) && score > 0 ? `M+ score **${Math.round(score * 10) / 10}**` : null,
      '',
      `Timed keys missing for **RESI ${target}** (${cleanLines.length}):`,
      ...cleanLines,
      '',
      profileLinks
    ].filter((x) => x != null).join('\n').slice(0, 4096),
    color: embedColor,
    footer: { text: 'guez.io · BLUE TEAM · resilience' },
    timestamp: new Date().toISOString()
  };

  return {
    ok: true,
    embeds: [embed],
    meta: { resi, target, missingCount: missing.length, name: profile.name, classId }
  };
}

/**
 * @param {object} db
 * @param {string} playerQuery
 * @param {number|null} targetLevelOverride
 */
async function buildResiMissingReport(db, playerQuery, targetLevelOverride = null) {
  const resolved = resolveBlueTeamCharacter(db, playerQuery);
  if (resolved.error) {
    return {
      ok: false,
      content: [
        resolved.error,
        resolved.candidates?.length
          ? `\nBLUE TEAM players:\n${formatCandidatesLine(resolved.candidates)}`
          : ''
      ].join(''),
      ephemeral: true
    };
  }
  return buildResiMissingReportForCharacter(db, resolved.character, targetLevelOverride);
}

/**
 * Handle a per-player slash command (e.g. /guezio, /rolltowork).
 * Always targets next RESI level (no user-supplied level).
 */
async function buildResiMissingReportFromSlashCommand(db, commandName) {
  const resolved = resolveCharacterFromSlashCommand(db, commandName);
  if (resolved.error) {
    return {
      ok: false,
      content: [
        resolved.error,
        resolved.candidates?.length
          ? `\nBLUE TEAM commands:\n${(resolved.candidates || [])
            .map((c) => `• \`/${slashCommandNameFromCharacter(c.name)}\` → **${c.name}**`)
            .join('\n')}`
          : ''
      ].join(''),
      ephemeral: true
    };
  }
  return buildResiMissingReportForCharacter(db, resolved.character, null);
}

module.exports = {
  listBlueTeamCharacters,
  resolveBlueTeamCharacter,
  resolveCharacterFromSlashCommand,
  slashCommandNameFromCharacter,
  buildBlueTeamSlashCommands,
  buildAutocompleteChoices,
  buildResiMissingReport,
  buildResiMissingReportForCharacter,
  buildResiMissingReportFromSlashCommand,
  normalizePlayerQuery
};
