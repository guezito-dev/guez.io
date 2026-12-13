const https = require('https');
const path = require('path');
const {
  dungeonAbbr,
  dungeonTitle,
  dungeonIconUrl,
  FALLBACK_DUNGEON_ICON
} = require('./dungeon-display');
const { playerPagePath, formatTimeAgo } = require('./player-profile');
const { hasWatchlistGroups } = require('../server/watchlist-limits');
const {
  claimNotifiedRunIds,
  releaseNotifiedRunIds,
  isRunNotified
} = require('./watchlist-notified-runs');
const btGuezQueue = require('./discord-bluteam-guez-queue');
const {
  enrichRunsWithWclUrls,
  parseWclFightFromUrl,
  wclGraphql
} = require('./wcl-run-url');
const {
  loadDiscordWatchlistFilterSettings,
  runMatchesStaticFilters,
  runMatchesDeathsFilter,
  sendWindowAllowsNow,
  listPendingRunIds,
  mergePendingRunIds,
  dropPendingRunIds
} = require('./discord-watchlist-filters');
const { listWatchlistDiscordWebhooks } = require('./discord-watchlist-webhooks');
const { fetchJson } = require('./fetch-json');
const { SEASON } = require('../config/seasons');

const EMBED_COLOR = 0x10b981;
const DEFAULT_DISCORD_WATCHLIST_USER = 'guezio';
const DEFAULT_DATA_DIR = path.join(__dirname, '../data');

/** Fallback if admin settings fail to load. 0 = no minimum. */
const MIN_DISCORD_KEY_LEVEL = 0;

/**
 * When a new key has no WCL link yet, wait inside the cron and re-query
 * before posting. If still missing and the key is fresh, defer without claiming
 * so the next cron can try again (logs often land a few minutes after RIO).
 */
const WCL_WAIT_ATTEMPTS = 3;
const WCL_WAIT_DELAY_MS = 20 * 1000;
const WCL_DEFER_MAX_AGE_MS = 90 * 60 * 1000;
const WCL_DEATHS_TIMEOUT_MS = 12 * 1000;

/**
 * Raider.io often publishes timed runs minutes (sometimes hours) after completed_at.
 * We only notify runs not already in the previous payload, but completed_at can be
 * older than previous generatedAt when the run first appears → without a lookback
 * window those keys are permanently skipped (no Discord / push).
 * 12h covers slow RIO nights without replaying full history when adding a character.
 *
 * Snapshot-only dedup is not enough: a run can drop out of user_*_recent_keys.json
 * (partial RIO fetch, timeout, concurrent refresh) then reappear later while still
 * inside the lookback window, which re-fired the same Discord webhook. Durable
 * claim via watchlist-notified-runs.js ensures one notify per keystone_run_id.
 */
const NEW_RUN_LOOKBACK_MS = 12 * 60 * 60 * 1000;
// 2026-11-01 discord-roster : roster RIO de la run (co-équipiers watchlist pas encore visibles sur leur profil).
const RIO_ROSTER_TIMEOUT_MS = 4000;
const ROSTER_FILL_MAX_AGE_MS = 15 * 60 * 1000;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function runMythicLevel(run) {
  const n = Number(run?.mythic_level);
  return Number.isFinite(n) ? n : 0;
}

function filterRunsByMinLevel(runs, minLevel = MIN_DISCORD_KEY_LEVEL) {
  const parsed = Number(minLevel);
  const min = Number.isFinite(parsed) ? parsed : MIN_DISCORD_KEY_LEVEL;
  if (min <= 0) return runs || [];
  return (runs || []).filter((item) => runMythicLevel(item?.run) >= min);
}

function runCompletedAgeMs(run) {
  const iso = run?.completed_at || run?.completedAt;
  if (!iso) return Infinity;
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return Infinity;
  return Math.max(0, Date.now() - t);
}

function clearWclForRetry(run) {
  if (!run) return;
  run.wcl_url = undefined;
  run.wcl_report_code = undefined;
  run.wcl_fight_id = undefined;
}

/**
 * Re-query WCL for grouped runs still missing a fight URL.
 * Mutates run objects in place.
 */
async function waitForWclUrls(groupedRuns, {
  attempts = WCL_WAIT_ATTEMPTS,
  delayMs = WCL_WAIT_DELAY_MS
} = {}) {
  const groups = groupedRuns || [];
  if (!groups.length) return { resolved: 0, stillMissing: 0 };

  let resolved = 0;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const missing = groups.filter((g) => !g?.run?.wcl_url);
    if (!missing.length) break;
    if (attempt > 0) {
      // eslint-disable-next-line no-await-in-loop
      await sleep(delayMs);
    }
    for (const group of missing) {
      if (!group?.run) continue;
      const players = [];
      const seen = new Set();
      for (const p of [
        ...(group.players || []),
        ...(group.watchlistPlayers || [])
      ]) {
        if (!p?.name) continue;
        const key = playerFilterKey(p.name, p.realmSlug || p.realm);
        if (!key || seen.has(key)) continue;
        seen.add(key);
        players.push(p);
      }
      if (!players.length) continue;

      clearWclForRetry(group.run);
      // Try every co-watchlist player: the primary may not have uploaded logs yet.
      for (const primary of players) {
        if (group.run.wcl_url) break;
        // eslint-disable-next-line no-await-in-loop
        await enrichRunsWithWclUrls(primary, [group.run], {
          persistCache: true,
          skipNegativeCache: true,
          // Re-query live: a prior rankings best-parse can poison positive cache.
          skipUrlCache: true,
          // Do not persist "no log" mid-wait; only on last attempt for last player.
          cacheMisses: attempt === attempts - 1 && primary === players[players.length - 1],
          wclTimeoutMs: 12000,
          specName: primary.spec_name || '',
          className: primary.class || ''
        });
      }
      if (group.run.wcl_url) resolved += 1;
    }
  }

  const stillMissing = groups.filter((g) => !g?.run?.wcl_url).length;
  return { resolved, stillMissing };
}

/**
 * Total player deaths in the WCL fight (whole party), not per-player only.
 */
async function fetchFightTotalDeaths(run) {
  if (!run?.wcl_url) return null;
  const fight = (run.wcl_report_code && run.wcl_fight_id)
    ? { code: run.wcl_report_code, fightId: Number(run.wcl_fight_id) }
    : parseWclFightFromUrl(run.wcl_url);
  if (!fight?.code || !Number.isFinite(fight.fightId)) return null;

  try {
    const query = `query ($code: String!, $fight: Int!) {
      reportData {
        report(code: $code) {
          deaths: events(fightIDs: [$fight], dataType: Deaths, limit: 300) { data }
        }
      }
    }`;
    const res = await wclGraphql(query, {
      code: fight.code,
      fight: fight.fightId
    }, { timeoutMs: WCL_DEATHS_TIMEOUT_MS });
    const raw = res?.data?.reportData?.report?.deaths?.data;
    let events = raw;
    if (typeof events === 'string') {
      try { events = JSON.parse(events); } catch { events = []; }
    }
    if (!Array.isArray(events)) return null;
    const count = events.filter((e) => e && (e.type === 'death' || e.type === 'Deaths')).length;
    return count;
  } catch {
    return null;
  }
}

async function attachDeathsToGroupedRuns(groupedRuns) {
  for (const group of groupedRuns || []) {
    if (!group?.run?.wcl_url) continue;
    if (group.run.wcl_fight_deaths != null) continue;
    // eslint-disable-next-line no-await-in-loop
    const deaths = await fetchFightTotalDeaths(group.run);
    if (deaths != null) group.run.wcl_fight_deaths = deaths;
  }
}

function getDiscordWebhookUrl() {
  try {
    const { getDiscordWatchlistWebhookUrl } = require('./load-api-secrets');
    return getDiscordWatchlistWebhookUrl();
  } catch {
    return process.env.DISCORD_WATCHLIST_WEBHOOK_URL || null;
  }
}

function resolveDiscordWatchlistGroupId(db, userId, settings = null) {
  const overrideId = Number(settings?.groupId);
  if (Number.isFinite(overrideId) && overrideId > 0) {
    const group = db.getWatchlistGroup(userId, overrideId);
    if (group) return group.id;
  }

  try {
    const { getDiscordWatchlistGroupName, getDiscordWatchlistGroupId } = require('./load-api-secrets');
    const envGroupId = getDiscordWatchlistGroupId();
    if (envGroupId) return envGroupId;

    const groupName = getDiscordWatchlistGroupName();
    if (groupName) {
      const groups = db.getWatchlistGroups(userId) || [];
      const match = groups.find((g) => String(g.name || '').toLowerCase() === groupName.toLowerCase());
      if (match) return match.id;
    }
  } catch { /* optional env */ }

  const groups = db.getWatchlistGroups(userId) || [];
  return groups[0]?.id || null;
}

function resolveDiscordWatchlistUsername(settings = null) {
  const fromSettings = String(settings?.username || '').trim().toLowerCase();
  if (fromSettings) return fromSettings;
  try {
    const { getDiscordWatchlistUsername } = require('./load-api-secrets');
    return getDiscordWatchlistUsername();
  } catch {
    return DEFAULT_DISCORD_WATCHLIST_USER;
  }
}

function extractRunIds(payload) {
  return new Set(
    (payload?.runs || [])
      .map((item) => item?.run?.keystone_run_id)
      .filter(Boolean)
      .map(String)
  );
}

function playerFilterKey(name, realmOrSlug) {
  const realm = String(realmOrSlug || '').toLowerCase().trim().replace(/[^a-z0-9]/g, '');
  return `${String(name || '').toLowerCase().trim()}-${realm}`;
}

function runMeta(item) {
  return {
    id: String(item?.run?.keystone_run_id || ''),
    completedAt: item?.run?.completed_at || item?.run?.completedAt || null
  };
}

function mergePendingFromPayload(nextPayload, pendingMap) {
  if (!pendingMap || !Object.keys(pendingMap).length) return [];
  const want = new Set(Object.keys(pendingMap));
  return (nextPayload?.runs || []).filter((item) => {
    const id = item?.run?.keystone_run_id;
    return id && want.has(String(id));
  });
}

function uniqueRunsById(items) {
  const seen = new Set();
  const out = [];
  for (const item of items || []) {
    const id = String(item?.run?.keystone_run_id || '');
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(item);
  }
  return out;
}

function findNewWatchlistRuns(previousPayload, nextPayload, lookbackMs = NEW_RUN_LOOKBACK_MS) {
  const prevGeneratedAt = previousPayload?.generatedAt
    ? new Date(previousPayload.generatedAt).getTime()
    : NaN;
  if (!Number.isFinite(prevGeneratedAt)) return [];

  const minCompletedAt = prevGeneratedAt - Math.max(0, Number(lookbackMs) || 0);
  const prevIds = extractRunIds(previousPayload);
  return (nextPayload?.runs || []).filter((item) => {
    const id = item?.run?.keystone_run_id;
    if (!id || prevIds.has(String(id))) return false;
    const completed = item?.run?.completed_at || item?.run?.completedAt;
    if (!completed) return false;
    return new Date(completed).getTime() > minCompletedAt;
  });
}

function filterRunsForGroup(runs, trackedChars) {
  if (!trackedChars?.length) return [];
  const keys = new Set(trackedChars.map((c) => playerFilterKey(c.name, c.realm_slug)));
  return runs.filter((item) => {
    const list = resolveItemPlayers(item);
    return list.some((p) => keys.has(playerFilterKey(p.name, p.realmSlug || p.realm)));
  });
}

/**
 * Prefer watchlistPlayers (all co-members on the same keystone_run_id).
 * Falls back to single player field for older payloads.
 */
function resolveItemPlayers(item) {
  if (Array.isArray(item?.watchlistPlayers) && item.watchlistPlayers.length) {
    return item.watchlistPlayers;
  }
  if (item?.player?.name) return [item.player];
  return [];
}

function groupRunsByKeystoneId(runs) {
  const byId = new Map();
  for (const item of runs) {
    const id = String(item?.run?.keystone_run_id || '');
    if (!id) continue;
    if (!byId.has(id)) byId.set(id, []);
    byId.get(id).push(item);
  }

  return [...byId.values()].map((items) => {
    const seen = new Set();
    const players = [];
    for (const item of items) {
      for (const p of resolveItemPlayers(item)) {
        const key = playerFilterKey(p.name, p.realmSlug || p.realm);
        if (!key || seen.has(key)) continue;
        seen.add(key);
        players.push(p);
      }
    }
    players.sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'fr', { sensitivity: 'base' }));
    return { players, run: items[0]?.run || {}, watchlistPlayers: players };
  });
}

const comparePlayersByName = (a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'fr', { sensitivity: 'base' });

/**
 * 2026-11-01 discord-roster : ajoute EN PLACE à group.players (même tableau que group.watchlistPlayers) les membres du
 * roster Raider.io de la run qui sont dans la watchlist (trackedChars) et absents de la liste. Jamais de joueur hors
 * watchlist. Erreur / timeout / 429 / JSON invalide => liste inchangée. Ne lève jamais ; renvoie le nombre ajouté.
 * N'écrit aucun fichier et ne touche pas aux claims / à la file (uniquement le contenu de l'embed).
 */
async function addWatchlistPlayersFromRioRoster(group, trackedChars) {
  const id = String(group?.run?.keystone_run_id ?? '').trim();
  try {
    if (!/^\d{1,12}$/.test(id) || !Array.isArray(group.players) || !Array.isArray(trackedChars) || !trackedChars.length) {
      return 0;
    }
    const nfcKey = (name, realm) => playerFilterKey(String(name || '').normalize('NFC'), realm);
    const tracked = new Map(trackedChars.map((c) => [nfcKey(c?.name, c?.realm_slug), c]));
    const have = new Set(group.players.map((p) => nfcKey(p?.name, p?.realmSlug || p?.realm)));
    const season = (String(group.run.url || '').match(/\/mythic-plus-runs\/([a-z0-9-]+)\//) || [])[1] || SEASON;
    const url = `https://raider.io/api/v1/mythic-plus/run-details?season=${encodeURIComponent(season)}&id=${id}`;
    let timer;
    const res = await Promise.race([
      fetchJson(url, RIO_ROSTER_TIMEOUT_MS),
      new Promise((resolve) => { timer = setTimeout(() => resolve({ status: 0, timedOut: true }), RIO_ROSTER_TIMEOUT_MS + 1000); })
    ]).finally(() => clearTimeout(timer));
    const data = res?.data;
    if (res?.status !== 200 || !Array.isArray(data?.roster) || String(data.keystone_run_id) !== id) {
      console.warn(`[discord-watchlist] run=${id} roster RIO indisponible (status=${res?.status}${res?.timedOut ? ' timeout' : ''}${res?.status === 200 ? ' réponse inattendue' : ''}) : liste inchangée`);
      return 0;
    }
    let added = 0;
    for (const member of data.roster) {
      const ch = member?.character;
      if (typeof ch?.name !== 'string' || typeof ch?.realm?.slug !== 'string') continue;
      const key = nfcKey(ch.name, ch.realm.slug);
      const c = tracked.get(key);
      if (!key || !c || have.has(key)) continue;
      have.add(key);
      group.players.push({
        name: ch.name,
        realm: ch.realm.name || c.realm_slug,
        realmSlug: c.realm_slug,
        profile_url: `https://raider.io/characters/eu/${encodeURIComponent(c.realm_slug)}/${encodeURIComponent(ch.name)}?season=${encodeURIComponent(season)}`,
        class: ch.class?.name || null,
        class_id: Number(ch.class?.id) || null,
        spec_name: ch.spec?.name || null,
        spec_id: Number(ch.spec?.id) || null,
        role: member.role || ch.spec?.role || null
      });
      added += 1;
    }
    if (added) {
      group.players.sort(comparePlayersByName);
      console.log(`[discord-watchlist] run=${id} roster RIO : +${added} joueur(s) watchlist`);
    }
    return added;
  } catch (err) {
    console.warn(`[discord-watchlist] run=${id} roster RIO KO (${err?.message}) : liste inchangée`);
    return 0;
  }
}

function resolveDungeonThumbnail(run) {
  const url = run?.icon_url || run?.background_image_url || dungeonIconUrl(run) || FALLBACK_DUNGEON_ICON;
  return url && String(url).startsWith('http') ? String(url) : FALLBACK_DUNGEON_ICON;
}

function namesTitleLabel(players) {
  const names = players.map((p) => p.name || 'Player').filter(Boolean);
  if (!names.length) return 'Watchlist';
  if (names.length === 1) return names[0];
  if (names.length === 2) return `${names[0]} + ${names[1]}`;
  return `${names[0]} +${names.length - 1}`;
}

/**
 * Discord watchlist WCL link: fight as a query param, damage-done view.
 * Stored runs use `#fight=`; WCL opens damage-done via `?fight=&type=damage-done`.
 */
function discordWclDamageDoneUrl(wclUrl) {
  const value = String(wclUrl || '').trim();
  if (!value) return value;
  const fight = parseWclFightFromUrl(value);
  if (fight?.code && Number.isFinite(fight.fightId)) {
    return `https://www.warcraftlogs.com/reports/${fight.code}?fight=${fight.fightId}&type=damage-done`;
  }
  if (/[?&]type=damage-done(?:&|$)/i.test(value)) return value;
  return `${value}${value.includes('?') ? '&' : '?'}type=damage-done`;
}

function buildGroupedLinkLine(players, run) {
  const links = [];
  const primary = players[0] || {};
  const rioUrl = run.url || primary.profile_url;
  if (rioUrl) links.push(`[Raider.io](${rioUrl})`);
  if (run.wcl_url) links.push(`[Warcraft Logs](${discordWclDamageDoneUrl(run.wcl_url)})`);
  if (players.length === 1 && primary.name) {
    const guezUrl = `https://guez.io${playerPagePath(primary.name, primary.realmSlug || primary.realm)}`;
    links.push(`[guez.io](${guezUrl})`);
  }
  return links.join(' · ');
}

/**
 * Simple watchlist embed (original formula):
 *  - title: Player · +level abbr  (multi: A + B · +level abbr)
 *  - thumbnail: dungeon icon only
 *  - fixed emerald sidebar (no class color / no class icon)
 *  - body: dungeon, time, remaining, completed, links
 *  - multi: list co-watchlist players once (names only)
 */
function buildDiscordEmbed(group) {
  const players = group?.players?.length
    ? group.players
    : (group?.watchlistPlayers?.length
      ? group.watchlistPlayers
      : [group?.player || {}].filter((p) => p?.name));
  const run = group?.run || {};
  const primary = players[0] || {};
  const dungeon = dungeonTitle(run) || run.dungeon || run.short_name || 'Unknown';
  const abbr = dungeonAbbr(run);
  const level = run.mythic_level || '?';
  const timeCell = run.timeDisplay
    || `${formatMs(run.clear_time_ms)} / ${formatMs(run.par_time_ms)}`;
  const remaining = run.time_remaining_display || '…';
  const completed = run.completed_at || run.completedAt;
  const timeAgo = run.timeAgo || '';

  const title = `${namesTitleLabel(players)} · +${level} ${abbr}`.slice(0, 256);

  const deaths = run.wcl_fight_deaths;
  const deathsLabel = deaths == null
    ? null
    : `**Deaths** ${deaths}`;

  const descriptionParts = [
    `**${dungeon}** (+${level})`,
    `**Time** ${timeCell}`,
    `**Remaining** ${remaining}`
  ];
  if (deathsLabel) descriptionParts.push(deathsLabel);
  if (completed) {
    descriptionParts.push(
      `**Completed** ${formatCompletedAt(completed)}${timeAgo ? ` (${timeAgo} ago)` : ''}`
    );
  }
  if (players.length > 1) {
    const list = players.map((p) => `• **${p.name || 'Player'}**`).join('\n');
    descriptionParts.unshift(list);
  }
  const links = buildGroupedLinkLine(players, run);
  if (links) descriptionParts.push(links);

  const embed = {
    title,
    description: descriptionParts.join('\n').slice(0, 4096),
    color: EMBED_COLOR,
    timestamp: completed || new Date().toISOString(),
    footer: {
      text: players.length > 1
        ? `guez.io watchlist · ${players.length} players`
        : 'guez.io watchlist'
    },
    thumbnail: { url: resolveDungeonThumbnail(run) }
  };

  const rioUrl = run.url || primary.profile_url;
  if (rioUrl) embed.url = rioUrl;

  return { embeds: [embed] };
}

function formatMs(ms) {
  if (!ms) return '?';
  const totalSec = Math.floor(ms / 1000);
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return `${min}:${sec.toString().padStart(2, '0')}`;
}

function formatCompletedAt(iso) {
  try {
    return new Intl.DateTimeFormat('fr-FR', {
      timeZone: 'Europe/Paris',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    }).format(new Date(iso));
  } catch {
    return String(iso);
  }
}

function postDiscordWebhook(webhookUrl, body) {
  return new Promise((resolve) => {
    let parsed;
    try {
      parsed = new URL(webhookUrl);
    } catch {
      resolve({ ok: false, status: 0, maybeDelivered: false });
      return;
    }

    const payload = JSON.stringify(body);
    // bt-guez-queue-fix : maybeDelivered = la requête a pu atteindre Discord (connexion établie ou socket keep-alive
    // réutilisé, ou timeout). false seulement pour un échec certain avant connexion (DNS, refus, TLS, URL invalide).
    let connected = false;
    let settled = false;
    const done = (r) => { if (!settled) { settled = true; resolve(r); } };
    const req = https.request({
      hostname: parsed.hostname,
      path: `${parsed.pathname}${parsed.search}`,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(payload)
      }
    }, (res) => {
      res.resume();
      done({ ok: res.statusCode >= 200 && res.statusCode < 300, status: res.statusCode || 0 });
    });

    req.on('socket', (sock) => {
      if (req.reusedSocket || !sock.connecting) { connected = true; return; }
      sock.once(sock.encrypted ? 'secureConnect' : 'connect', () => { connected = true; });
    });
    req.on('error', () => done({ ok: false, status: 0, maybeDelivered: connected }));
    req.setTimeout(12000, () => {
      done({ ok: false, status: 0, timedOut: true, maybeDelivered: true });
      req.destroy();
    });
    req.write(payload);
    req.end();
  });
}

/**
 * @param {string} webhookUrl
 * @param {Array<{content?: string, embeds?: object[]}|object>} messages
 */
async function sendDiscordWatchlistEmbeds(webhookUrl, messages) {
  if (!webhookUrl || !messages?.length) return { sent: 0, failed: 0 };

  let sent = 0;
  let failed = 0;
  for (const msg of messages) {
    const body = (msg && (msg.embeds || msg.content))
      ? {
          content: msg.content || undefined,
          embeds: msg.embeds || undefined
        }
      : { embeds: [msg] };

    const result = await postDiscordWebhook(webhookUrl, body);
    if (result.ok) sent += 1;
    else failed += 1;
  }
  return { sent, failed };
}

function listWatchlistDestinations() {
  const dests = [];
  const envUrl = getDiscordWebhookUrl();
  let legacySettings = null;
  try {
    legacySettings = loadDiscordWatchlistFilterSettings();
  } catch {
    legacySettings = null;
  }
  if (envUrl) {
    dests.push({
      id: 'legacy',
      url: envUrl,
      label: 'Blue TEAM (secret)',
      lockedUrl: true,
      ...(legacySettings || {})
    });
  }
  for (const hook of listWatchlistDiscordWebhooks()) {
    dests.push({ ...hook, lockedUrl: false });
  }
  return dests;
}

async function notifyOneWatchlistDest(db, user, dest, previousPayload, nextPayload, dataDir) {
  const webhookUrl = dest?.url;
  if (!webhookUrl) return { sent: 0, failed: 0, skipped: 'no_webhook' };
  if (dest.enabled === false) return { sent: 0, failed: 0, skipped: 'disabled' };

  const settings = dest;
  const userId = user.id;
  const targetUser = resolveDiscordWatchlistUsername(settings);
  if (user.username.toLowerCase() !== String(targetUser || '').toLowerCase()) {
    return { sent: 0, failed: 0, skipped: 'not_target_user' };
  }

  // 2026-10-31 bt-guez-queue : runs Guez -> file manuelle /admin/discord (jamais auto).
  if (dest.id === 'legacy') {
    await queueGuezRunsForBlueTeam(userId, settings, previousPayload, nextPayload, dataDir);
  }

  const groupId = resolveDiscordWatchlistGroupId(db, userId, settings);
  if (!groupId) return { sent: 0, failed: 0, skipped: 'no_group' };
  const group = db.getWatchlistGroup(userId, groupId);
  if (!group) return { sent: 0, failed: 0, skipped: 'no_group' };

  const tracked = db.getTrackedCharacters(userId, { groupId });
  const allNew = findNewWatchlistRuns(previousPayload, nextPayload);
  const pendingMap = listPendingRunIds(userId);
  const fromPending = mergePendingFromPayload(nextPayload, pendingMap);
  let candidates = [...allNew, ...fromPending];
  if (dest.id === 'legacy') {
    // Fail-closed, indépendant du fichier de file : Guez présent => jamais d'envoi auto.
    // 2026-10-31 bt-guez-queue-fix : ids Guez calculés sur TOUS les items AVANT la dédup
    // (ancien format = 1 item par joueur : l'item d'un co-équipier ne doit pas passer seul).
    // (pending WCL partagé entre dests : non modifié, purgé à 48 h par le code existant)
    const guezIds = collectGuezRunIds(allNew, fromPending, nextPayload?.runs);
    candidates = candidates.filter((item) => !guezIds.has(runIdKey(item)));
  }
  candidates = uniqueRunsById(candidates);
  const groupRuns = filterRunsForGroup(candidates, tracked);
  if (!groupRuns.length) return { sent: 0, failed: 0, skipped: 'no_new_runs' };

  const groupedRuns = groupRunsByKeystoneId(groupRuns).filter((item) => {
    return runMatchesStaticFilters(item, settings || {}).ok;
  });
  if (!groupedRuns.length) {
    dropPendingRunIds(userId, groupRuns.map((item) => String(item?.run?.keystone_run_id || '')).filter(Boolean));
    const minLevel = settings?.minLevel ?? MIN_DISCORD_KEY_LEVEL;
    return { sent: 0, failed: 0, skipped: 'filtered', minLevel };
  }

  const window = sendWindowAllowsNow(settings || {});
  if (!window.ok) {
    mergePendingRunIds(userId, groupedRuns.map(runMeta).filter((m) => m.id));
    return { sent: 0, failed: 0, skipped: window.reason || 'quiet_hours' };
  }

  const wclMode = settings?.wclMode || 'wait_optional';
  const deferMaxMs = Number.isFinite(Number(settings?.wclDeferMinutes))
    ? Math.max(5, Number(settings.wclDeferMinutes)) * 60 * 1000
    : WCL_DEFER_MAX_AGE_MS;

  if (wclMode !== 'immediate') {
    const missingBefore = groupedRuns.filter((g) => !g?.run?.wcl_url).length;
    if (missingBefore) {
      const wait = await waitForWclUrls(groupedRuns);
      console.log(
        `[discord-watchlist] user=${userId} dest=${dest.id} wcl-wait missing_before=${missingBefore}`
        + ` resolved=${wait.resolved} still_missing=${wait.stillMissing}`
      );
    }
  }

  const ready = [];
  const deferredItems = [];
  for (const item of groupedRuns) {
    if (item?.run?.wcl_url) {
      ready.push(item);
      continue;
    }
    if (wclMode === 'immediate') {
      ready.push(item);
      continue;
    }
    if (wclMode === 'wait_required') {
      deferredItems.push(item);
      continue;
    }
    const age = runCompletedAgeMs(item?.run);
    if (age <= deferMaxMs) {
      deferredItems.push(item);
      continue;
    }
    ready.push(item);
  }

  if (deferredItems.length) {
    mergePendingRunIds(userId, deferredItems.map(runMeta).filter((m) => m.id));
  }

  if (!ready.length) {
    return {
      sent: 0,
      failed: 0,
      skipped: deferredItems.length ? 'waiting_wcl' : 'no_new_runs',
      deferred: deferredItems.length
    };
  }

  if (settings?.includeDeaths !== false) {
    try {
      await attachDeathsToGroupedRuns(ready);
    } catch (err) {
      console.warn(`[discord-watchlist] deaths fetch failed user=${userId}:`, err.message);
    }
  }

  const afterDeaths = ready.filter((item) => runMatchesDeathsFilter(item, settings || {}).ok);
  const droppedDeaths = ready.filter((item) => !runMatchesDeathsFilter(item, settings || {}).ok);
  if (droppedDeaths.length) {
    dropPendingRunIds(userId, droppedDeaths.map((item) => String(item?.run?.keystone_run_id || '')).filter(Boolean));
  }
  if (!afterDeaths.length) {
    return { sent: 0, failed: 0, skipped: 'filtered_deaths', deferred: deferredItems.length };
  }

  const claimMetas = afterDeaths.map((item) => ({
    id: String(item?.run?.keystone_run_id || ''),
    completedAt: item?.run?.completed_at || item?.run?.completedAt || null
  })).filter((m) => m.id);

  let claimedIds;
  try {
    claimedIds = await claimNotifiedRunIds(
      dataDir,
      userId,
      'discord',
      claimMetas,
      previousPayload,
      dest.id
    );
  } catch (err) {
    console.error(`[discord-watchlist] claim failed user=${userId} dest=${dest.id}:`, err.message);
    return { sent: 0, failed: 0, skipped: 'claim_failed' };
  }

  const toSend = afterDeaths.filter((item) => {
    const id = String(item?.run?.keystone_run_id || '');
    return id && claimedIds.has(id);
  });
  if (!toSend.length) {
    return {
      sent: 0,
      failed: 0,
      skipped: 'already_notified',
      deferred: deferredItems.length
    };
  }

  dropPendingRunIds(userId, toSend.map((item) => String(item?.run?.keystone_run_id || '')).filter(Boolean));

  // 2026-11-01 discord-roster : runs < 15 min seulement, APRÈS le claim (contenu de l'embed, dédup inchangée).
  const recentToSend = toSend.filter((item) => runCompletedAgeMs(item?.run) <= ROSTER_FILL_MAX_AGE_MS);
  if (recentToSend.length) {
    try {
      const watchlistChars = db.getAllTrackedCharacters(userId);
      for (const item of recentToSend) await addWatchlistPlayersFromRioRoster(item, watchlistChars);
    } catch (err) {
      console.warn(`[discord-watchlist] user=${userId} dest=${dest.id} roster RIO ignoré (${err.message})`);
    }
  }

  const messages = toSend.map((item) => buildDiscordEmbed(item));
  const result = await sendDiscordWatchlistEmbeds(webhookUrl, messages);
  const minLevel = settings?.minLevel ?? MIN_DISCORD_KEY_LEVEL;
  if (result.sent > 0) {
    console.log(
      `[discord-watchlist] user=${userId} dest=${dest.id} group=${groupId} sent=${result.sent} new_keys`
      + (deferredItems.length ? ` deferred_wcl=${deferredItems.length}` : '')
      + ` min_level=${minLevel}`
      + ` wcl=${wclMode}`
    );
  } else if (result.failed > 0) {
    console.warn(`[discord-watchlist] user=${userId} dest=${dest.id} webhook failed (ids claimed, no retry)`);
  }
  return { ...result, claimed: claimedIds.size, deferred: deferredItems.length, minLevel };
}

const BT_GUEZ_DEATHS_PER_PASS = 4;

function runIdKey(item) {
  return String(item?.run?.keystone_run_id ?? '').trim();
}

/** 2026-10-31 bt-guez-queue-fix : ids des runs où Guez apparaît dans AU MOINS un item. */
function collectGuezRunIds(...lists) {
  const ids = new Set();
  for (const list of lists) {
    for (const item of Array.isArray(list) ? list : []) {
      const id = runIdKey(item);
      if (id && btGuezQueue.itemHasGuez(item)) ids.add(id);
    }
  }
  return ids;
}

/** Codes stables -> messages fixes côté admin (jamais e.message brut dans l'URL). */
function btqError(code, message) {
  const err = new Error(message);
  err.btqCode = code;
  return err;
}

/**
 * 2026-10-31 bt-guez-queue : dépose les runs timed de Guez (filtres statiques Blue TEAM,
 * fenêtre 12 h comme findNewWatchlistRuns) dans la file manuelle ; rafraîchit les runs déjà
 * en attente (log WCL arrivé après coup) et compte leurs morts WCL (comme le flux auto).
 * Ne lève jamais : une erreur ici ne doit pas bloquer les envois des autres joueurs.
 */
async function queueGuezRunsForBlueTeam(userId, settings, previousPayload, nextPayload, dataDir) {
  try {
    const prevAt = new Date(previousPayload?.generatedAt || '').getTime();
    const anchor = Number.isFinite(prevAt) ? prevAt : Date.now();
    const minCompletedAt = anchor - NEW_RUN_LOOKBACK_MS;
    // bt-guez-queue-fix : tous les items des runs Guez (co-équipiers inclus, ancien format)
    const guezIds = collectGuezRunIds(nextPayload?.runs);
    const items = (nextPayload?.runs || []).filter((item) => (
      guezIds.has(runIdKey(item)) && Number(item?.run?.num_keystone_upgrades) >= 1
    ));
    const groups = groupRunsByKeystoneId(items)
      .filter((g) => runMatchesStaticFilters(g, settings || {}).ok);
    const { added } = await btGuezQueue.upsertGuezCandidates(dataDir, userId, groups, {
      isAlreadyNotified: (id) => isRunNotified(dataDir, userId, 'discord', id),
      canAdd: (g) => {
        const t = new Date(g?.run?.completed_at || g?.run?.completedAt || '').getTime();
        return Number.isFinite(t) && t > minCompletedAt;
      }
    });
    if (added.length) {
      console.log(`[bt-guez-queue] user=${userId} queued=${added.join(',')} (attente validation /admin/discord)`);
    }
    const deaths = settings?.includeDeaths === false
      ? 0
      : await countDeathsForQueuedGuezRuns(dataDir, userId);
    return { queued: added.length, deaths };
  } catch (err) {
    console.error(`[bt-guez-queue] user=${userId} file non mise à jour: ${err.message} (runs Guez ni envoyés ni en file)`);
    await btGuezQueue.recordCronError(dataDir, `file non mise à jour : ${err.message}`);
    return { queued: 0, error: err.message };
  }
}

/** Morts WCL des runs en attente qui ont un log (hors lock pendant l'appel WCL). Ne lève jamais. */
async function countDeathsForQueuedGuezRuns(dataDir, userId) {
  let done = 0;
  try {
    const loaded = btGuezQueue.readQueue(dataDir);
    if (!loaded.ok) return 0;
    const todo = Object.values(loaded.queue.runs || {})
      .filter((e) => String(e?.userId) === String(userId) && btGuezQueue.needsDeathsFetch(e))
      .slice(0, BT_GUEZ_DEATHS_PER_PASS);
    for (const entry of todo) {
      const wclUrl = entry.item.run.wcl_url;
      // eslint-disable-next-line no-await-in-loop
      const count = await fetchFightTotalDeaths(entry.item.run);
      // eslint-disable-next-line no-await-in-loop
      await btGuezQueue.setDeaths(dataDir, entry.id, { wclUrl, count });
      if (count == null) {
        console.warn(`[bt-guez-queue] run=${entry.id} morts WCL indisponibles (essai enregistré)`);
      } else {
        done += 1;
        console.log(`[bt-guez-queue] run=${entry.id} morts=${count} (WCL)`);
      }
    }
  } catch (err) {
    console.warn(`[bt-guez-queue] user=${userId} morts WCL non enregistrées: ${err.message}`);
  }
  return done;
}

function sendFailureMessage(result) {
  if (result?.timedOut) return 'Discord ne répond pas (timeout 12 s) : message peut-être posté.';
  if (result?.status) return `Discord a refusé l’envoi (HTTP ${result.status}).`;
  if (result?.maybeDelivered) return 'Connexion à Discord coupée pendant l’envoi : message peut-être posté.';
  return 'Discord injoignable (connexion impossible ou URL webhook invalide) : rien posté.';
}

/** Échec certain (rien n'a pu être posté) : réponse HTTP d'erreur reçue, ou échec avant connexion. */
function sendSurelyNotDelivered(result) {
  if (!result || result.ok) return false;
  if (result.timedOut) return false;
  if (result.status >= 400) return true;
  return result.status === 0 && result.maybeDelivered === false;
}

async function finishSendWithRetry(dataDir, id, state, patch) {
  let lastErr;
  for (let i = 0; i < 3; i += 1) {
    try {
      return await btGuezQueue.finishSend(dataDir, id, state, patch);
    } catch (err) {
      lastErr = err;
      // eslint-disable-next-line no-await-in-loop
      await sleep(250);
    }
  }
  throw lastErr;
}

/** Run à jour depuis le cache user_N_recent_keys.json, sinon snapshot de la file. */
function buildGroupForQueuedRun(dataDir, entry, { includeDeaths = true } = {}) {
  const snapshot = JSON.parse(JSON.stringify(entry?.item || { players: [], run: {} }));
  let fresh = null;
  try {
    const { loadUserRecentKeysFile } = require('./recent-keys');
    const payload = loadUserRecentKeysFile(dataDir, entry.userId);
    const items = (payload?.runs || []).filter((item) => String(item?.run?.keystone_run_id || '') === String(entry.id));
    if (items.length) fresh = groupRunsByKeystoneId(items)[0] || null;
  } catch (err) {
    console.warn(`[bt-guez-queue] cache illisible run=${entry.id}, snapshot utilisé: ${err.message}`);
  }
  const group = fresh ? JSON.parse(JSON.stringify(fresh)) : snapshot;
  if (!group.players?.length) group.players = snapshot.players || [];
  group.watchlistPlayers = group.players;
  if (!group.run) group.run = {};
  if (!group.run.wcl_url && snapshot.run?.wcl_url) {
    group.run.wcl_url = snapshot.run.wcl_url;
    group.run.wcl_report_code = snapshot.run.wcl_report_code;
    group.run.wcl_fight_id = snapshot.run.wcl_fight_id;
  }
  // morts comptées pendant l'attente (même log WCL uniquement) ; jamais d'appel WCL ici
  const deaths = btGuezQueue.storedDeathsFor(entry, group.run);
  if (deaths != null && group.run.wcl_fight_deaths == null && includeDeaths !== false) {
    group.run.wcl_fight_deaths = deaths;
  }
  const completed = group.run.completed_at || group.run.completedAt;
  if (completed) group.run.timeAgo = formatTimeAgo(completed);
  return group;
}

/**
 * 2026-10-31 bt-guez-queue : bouton « Envoyer » de /admin/discord.
 * Idempotent : verrou de file (pending -> sending) + claim durable Blue TEAM avant le POST.
 * Échec Discord : claim relâché, run remise en pending avec lastError, erreur levée.
 * POST OK mais état non enregistré : sent_unknown (jamais renvoyé sans force).
 * force (bouton « Renvoyer quand même ») : seulement utile sur sent_unknown ; ignore le claim existant.
 * @returns {Promise<{status: string, runId: string, label?: string, forced?: boolean}>}
 *   status: sent | already_notified | sending | sent_before | sent_unknown | ignored | expired | not_found | bad_state
 * Erreurs : err.btqCode = bad_id | no_webhook | disabled | claim_failed | discord_refused | discord_uncertain
 *   | resend_failed | sent_unrecorded
 */
async function sendQueuedGuezRunToBlueTeam(db, { dataDir = DEFAULT_DATA_DIR, runId, force = false } = {}) {
  const id = String(runId || '').trim();
  if (!btGuezQueue.isValidRunId(id)) throw btqError('bad_id', 'Identifiant de run invalide.');
  const dest = listWatchlistDestinations().find((d) => d.id === 'legacy');
  if (!dest?.url) throw btqError('no_webhook', 'Webhook Blue TEAM absent (DISCORD_WATCHLIST_WEBHOOK_URL).');
  if (dest.enabled === false) throw btqError('disabled', 'Blue TEAM est désactivé dans les filtres : réactive-le avant d’envoyer.');

  const begin = await btGuezQueue.beginSend(dataDir, id, { force: force === true });
  if (!begin.go) {
    return { status: begin.reason === 'sent' ? 'sent_before' : begin.reason, runId: id };
  }
  const entry = begin.entry;
  const userId = entry.userId;

  let claimed;
  try {
    claimed = await claimNotifiedRunIds(
      dataDir,
      userId,
      'discord',
      [{ id, completedAt: entry.completedAt || null }],
      null,
      'legacy'
    );
  } catch (err) {
    await finishSendWithRetry(dataDir, id, 'pending', {
      lastError: `Verrou anti-doublon indisponible (${err.message})`,
      lastErrorAt: new Date().toISOString()
    });
    throw btqError('claim_failed', `Verrou anti-doublon indisponible (${err.message}). La run reste en file.`);
  }
  if (!claimed.has(id) && !entry.claimedByQueue && !begin.forced) {
    await finishSendWithRetry(dataDir, id, 'sent', {
      note: 'Déjà notifiée sur Blue TEAM (claim existant) : aucun nouvel envoi.'
    });
    console.log(`[bt-guez-queue] run=${id} déjà notifiée (claim existant), pas d'envoi`);
    return { status: 'already_notified', runId: id };
  }
  if (claimed.has(id)) {
    try {
      await btGuezQueue.markClaimed(dataDir, id, true);
    } catch (err) {
      // Sens sûr : sans claimedByQueue, un retry verra le claim et ne renverra pas.
      console.warn(`[bt-guez-queue] run=${id} markClaimed KO: ${err.message}`);
    }
  }

  const group = buildGroupForQueuedRun(dataDir, entry, { includeDeaths: dest.includeDeaths !== false });
  // 2026-11-01 discord-roster : co-équipiers watchlist absents du cache (profil RIO pas encore à jour).
  try {
    await addWatchlistPlayersFromRioRoster(group, db.getAllTrackedCharacters(userId));
  } catch (err) {
    console.warn(`[bt-guez-queue] run=${id} roster RIO ignoré (${err.message})`);
  }
  const hadDeaths = group.run?.wcl_fight_deaths != null;
  if (!group.run?.wcl_url) {
    try {
      await waitForWclUrls([group], { attempts: 1, delayMs: 0 });
    } catch (err) {
      console.warn(`[bt-guez-queue] run=${id} WCL lookup KO: ${err.message}`);
    }
  }
  if (dest.includeDeaths !== false && group.run?.wcl_url) {
    try {
      await attachDeathsToGroupedRuns([group]);
    } catch (err) {
      console.warn(`[bt-guez-queue] run=${id} deaths KO: ${err.message}`);
    }
  }
  const message = buildDiscordEmbed(group);
  const result = await postDiscordWebhook(dest.url, { embeds: message.embeds });
  const label = message.embeds?.[0]?.title || id;

  if (result.ok) {
    try {
      await finishSendWithRetry(dataDir, id, 'sent', {
        lastError: null,
        lastErrorAt: null,
        sentWithWcl: Boolean(group.run?.wcl_url),
        sentDeaths: group.run?.wcl_fight_deaths ?? null,
        ...(!hadDeaths && group.run?.wcl_fight_deaths != null
          ? { deaths: { count: group.run.wcl_fight_deaths, wclUrl: group.run.wcl_url, fetchedAt: new Date().toISOString() } }
          : {})
      });
    } catch (err) {
      console.error(`[bt-guez-queue] run=${id} ENVOYÉE mais état non enregistré: ${err.message}`);
      // bt-guez-queue-fix : sent_unknown => plus jamais renvoyé sans force. Si même ça échoue,
      // l'entrée reste 'sending' et devient sent_unknown après 2 min (beginSend / cron / admin).
      try {
        await btGuezQueue.finishSend(dataDir, id, 'sent_unknown', { sentUnknownReason: 'finish_failed' });
      } catch (err2) {
        console.error(`[bt-guez-queue] run=${id} sent_unknown non enregistré: ${err2.message}`);
      }
      throw btqError('sent_unrecorded', `Envoyé sur Discord, mais l’état n’a pas pu être enregistré (${err.message}). Ne pas renvoyer.`);
    }
    console.log(`[bt-guez-queue] run=${id} envoyée sur Blue TEAM (manuel${begin.forced ? ', forcé' : ''}) wcl=${group.run?.wcl_url ? 'yes' : 'no'} deaths=${group.run?.wcl_fight_deaths ?? 'n/a'}`);
    return { status: 'sent', runId: id, label, forced: Boolean(begin.forced) };
  }

  const reason = sendFailureMessage(result);
  const fetchedDeaths = !hadDeaths && group.run?.wcl_fight_deaths != null
    && group.run.wcl_url === entry.item?.run?.wcl_url
    ? { deaths: { count: group.run.wcl_fight_deaths, wclUrl: group.run.wcl_url, fetchedAt: new Date().toISOString() } }
    : {};
  if (begin.forced) {
    // Renvoi forcé KO : on reste en sent_unknown (le 1er message est peut-être sur le salon), claim gardé.
    try {
      await finishSendWithRetry(dataDir, id, 'sent_unknown', { ...fetchedDeaths, lastError: reason, lastErrorAt: new Date().toISOString() });
    } catch (err) {
      console.error(`[bt-guez-queue] run=${id} retour sent_unknown KO: ${err.message}`);
    }
    console.warn(`[bt-guez-queue] run=${id} renvoi forcé KO status=${result.status || 0}${result.timedOut ? ' timeout' : ''}`);
    throw btqError('resend_failed', `${reason} La run reste « envoi non confirmé ».`);
  }
  if (!sendSurelyNotDelivered(result)) {
    // timeout / coupure après connexion : Discord a pu poster. Claim GARDÉ, sent_unknown (jamais renvoyé sans force).
    try {
      await finishSendWithRetry(dataDir, id, 'sent_unknown', {
        ...fetchedDeaths,
        sentUnknownReason: 'send_uncertain',
        lastError: reason,
        lastErrorAt: new Date().toISOString()
      });
    } catch (err) {
      // reste 'sending' => sent_unknown 'interrupted' après 2 min ; claim gardé dans tous les cas
      console.error(`[bt-guez-queue] run=${id} sent_unknown (envoi incertain) non enregistré: ${err.message}`);
    }
    console.warn(`[bt-guez-queue] run=${id} envoi incertain status=${result.status || 0}${result.timedOut ? ' timeout' : ''} => sent_unknown, claim gardé`);
    throw btqError('discord_uncertain', `${reason} Run marquée « envoi non confirmé » : vérifie le salon.`);
  }
  let released = false;
  try {
    released = (await releaseNotifiedRunIds(dataDir, userId, 'discord', [id])) > 0;
  } catch (err) {
    console.error(`[bt-guez-queue] run=${id} release claim KO: ${err.message}`);
  }
  try {
    await finishSendWithRetry(dataDir, id, 'pending', {
      ...fetchedDeaths,
      claimedByQueue: !released,
      lastError: reason,
      lastErrorAt: new Date().toISOString()
    });
  } catch (err) {
    console.error(`[bt-guez-queue] run=${id} remise en file KO: ${err.message}`);
  }
  console.warn(`[bt-guez-queue] run=${id} envoi refusé status=${result.status || 0} => remise en file`);
  throw btqError('discord_refused', `${reason} La run reste en file.`);
}

/** Bouton « Ignorer ». */
async function ignoreQueuedGuezRun({ dataDir = DEFAULT_DATA_DIR, runId } = {}) {
  const id = String(runId || '').trim();
  if (!btGuezQueue.isValidRunId(id)) throw btqError('bad_id', 'Identifiant de run invalide.');
  const res = await btGuezQueue.ignoreRun(dataDir, id);
  if (res.ok) console.log(`[bt-guez-queue] run=${id} ignorée`);
  return { status: res.ok ? 'ignored' : res.reason, runId: id };
}

async function notifyDiscordWatchlistRuns(db, userId, previousPayload, nextPayload, dataDir = DEFAULT_DATA_DIR) {
  const user = db.getUserById(userId);
  if (!user || !hasWatchlistGroups(user)) return { sent: 0, failed: 0, skipped: 'not_eligible' };

  const dests = listWatchlistDestinations();
  if (!dests.length) return { sent: 0, failed: 0, skipped: 'no_webhook' };

  let sent = 0;
  let failed = 0;
  let matched = 0;
  for (const dest of dests) {
    const targetUser = resolveDiscordWatchlistUsername(dest);
    if (user.username.toLowerCase() !== String(targetUser || '').toLowerCase()) continue;
    matched += 1;
    const result = await notifyOneWatchlistDest(
      db,
      user,
      dest,
      previousPayload,
      nextPayload,
      dataDir
    );
    sent += result.sent || 0;
    failed += result.failed || 0;
  }
  if (!matched) return { sent: 0, failed: 0, skipped: 'not_target_user' };
  return { sent, failed, dests: matched };
}

async function sendDiscordWatchlistFilterTest(db, { dataDir = DEFAULT_DATA_DIR, destId = null } = {}) {
  const dests = listWatchlistDestinations();
  const dest = destId
    ? dests.find((d) => d.id === String(destId))
    : dests[0];
  if (!dest?.url) throw new Error('Aucun webhook Discord watchlist configuré.');
  if (dest.enabled === false) {
    throw new Error('Ce webhook watchlist est désactivé.');
  }

  const settings = dest;
  const username = resolveDiscordWatchlistUsername(settings);
  const user = db.getUserByUsername(username);
  if (!user) throw new Error(`Compte watchlist introuvable: ${username}`);

  const groupId = resolveDiscordWatchlistGroupId(db, user.id, settings);
  if (!groupId) throw new Error('Aucun groupe watchlist cible.');

  const tracked = db.getTrackedCharacters(user.id, { groupId });
  const { loadUserRecentKeysFile } = require('./recent-keys');
  const payload = loadUserRecentKeysFile(dataDir, user.id);
  if (!payload?.runs?.length) throw new Error('Aucune clé récente en cache pour ce compte.');

  const grouped = groupRunsByKeystoneId(
    filterRunsForGroup(payload.runs, tracked)
  ).filter((item) => dest.id !== 'legacy' || !btGuezQueue.itemHasGuez(item));
  const match = grouped.find((item) => runMatchesStaticFilters(item, settings).ok);
  if (!match) {
    throw new Error('Aucune clé récente ne correspond aux filtres (niveau / WCL).');
  }

  if (settings.includeDeaths !== false && match.run?.wcl_url) {
    try {
      await attachDeathsToGroupedRuns([match]);
    } catch { /* test still sends */ }
  }

  const result = await sendDiscordWatchlistEmbeds(dest.url, [buildDiscordEmbed(match)]);
  if (!result.sent) throw new Error('Échec de l’envoi Discord (webhook).');
  return {
    sent: result.sent,
    destId: dest.id,
    dungeon: match.run?.dungeon || match.run?.dungeonName || '',
    level: match.run?.mythic_level,
    players: (match.players || []).map((p) => p.name).filter(Boolean)
  };
}

module.exports = {
  getDiscordWebhookUrl,
  NEW_RUN_LOOKBACK_MS,
  MIN_DISCORD_KEY_LEVEL,
  findNewWatchlistRuns,
  filterRunsForGroup,
  filterRunsByMinLevel,
  groupRunsByKeystoneId,
  buildDiscordEmbed,
  waitForWclUrls,
  fetchFightTotalDeaths,
  notifyDiscordWatchlistRuns,
  sendDiscordWatchlistEmbeds,
  sendDiscordWatchlistFilterTest,
  sendQueuedGuezRunToBlueTeam,
  addWatchlistPlayersFromRioRoster,
  buildGroupForQueuedRun,
  ignoreQueuedGuezRun,
  listWatchlistDestinations,
  resolveItemPlayers,
  resolveDiscordWatchlistGroupId,
  resolveDiscordWatchlistUsername
};
