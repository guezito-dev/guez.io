const https = require('https');

const TWITCH_GQL_URL = 'https://gql.twitch.tv/gql';
/** Public client id embedded in twitch.tv (sufficient for stream lookups). */
const TWITCH_GQL_CLIENT_ID = 'kimne78kx3ncx6brgo4mv6wki5h1ko';
/**
 * Twitch GQL rejects a query with more than 15 root field aliases
 * (400 "exceeds the root field aliases limit allowed (15)", seen 2026-10-07).
 * Each handle is one alias (`uN: user(...)`), so keep batches at 12 for margin.
 */
const TWITCH_GQL_MAX_ROOT_ALIASES = 15;
const BATCH_SIZE = Math.min(12, TWITCH_GQL_MAX_ROOT_ALIASES);
const REQUEST_TIMEOUT_MS = 8000;
/** Twitch game ids for any WoW category (retail + classic family). */
const WOW_TWITCH_GAME_IDS = new Set([
  '18122', // World of Warcraft (retail)
  '490422', // World of Warcraft PTR
  '516575' // World of Warcraft Classic
]);

/** Retail / PTR only — used for guez.io marquee & “live on current expansion”. */
const RETAIL_WOW_TWITCH_GAME_IDS = new Set([
  '18122',
  '490422'
]);

/**
 * Stream title clearly not current retail M+ (Classic family, private servers): dropped.
 * Also used by lib/rio-fr-streaming.js.
 */
const NON_RETAIL_STREAM_TITLE_RE =
  /\b(?:classic|hardcore|season\s*of\s*discovery|sod|anniversary|fresh|era|tbc|wotlk|vanilla|conquest\s*of\s*azeroth|coa|projet\s*ascension|ascension|warmane|sirus\.?su)\b/i;

/**
 * WoW Forever streams sit in the retail category (game id 18122, seen 2026-11-13):
 * kept on /twitch but flagged. Signals in the title or the streamer's free tags.
 * Named: "forever" / "wowforever" / the Forever sign U+267E (checked before the Classic words).
 * Leveling: a level below 70 ("lvl 44", Forever caps at 60), "1-60", pex / pexing / leveling.
 */
const FOREVER_NAMED_RE = /\b(?:wow\s*)?forever\b|\u267e/i;
const FOREVER_LEVELING_RE =
  /\b(?:lvl|level|niveau|niv)\s*\.?\s*[1-6]?\d(?!\d)|\b1\s*-\s*60\b|\b(?:pex|pexing|leveling|levelling|lvling)\b/i;
/** Title says retail content (M+, keys, raid): never flagged Forever from retail inactivity alone. */
const RETAIL_NAMED_TITLE_RE = /\b(?:retail|midnight|mythique|mythic|keys?|cl[ée]s?|push|raid)\b|\bm\+|\+\s?\d{1,2}\b/i;

function normalizeTwitchHandle(handle) {
  const value = String(handle || '').trim().toLowerCase();
  return value && value !== 'none' ? value : null;
}

function escapeGqlString(value) {
  return String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

/** Cumulative per-process counters (logged by backend/update-twitch-live.js). */
const fetchStats = { batches: 0, failedBatches: 0, partialBatches: 0, handles: 0 };

function getTwitchFetchStats() {
  return { ...fetchStats };
}

function resetTwitchFetchStats() {
  fetchStats.batches = 0;
  fetchStats.failedBatches = 0;
  fetchStats.partialBatches = 0;
  fetchStats.handles = 0;
}

/** Short, token-free description of a failed GQL response (status + Twitch error text). */
function describeGqlFailure(res) {
  if (!res) return 'no response';
  const parts = [`status=${res.status ?? 'n/a'}`];
  if (res.error) parts.push(`error=${res.error}`);
  const errs = res.json && res.json.errors;
  const list = Array.isArray(errs) ? errs : errs ? [errs] : [];
  const msg = list.map((e) => String((e && e.message) || e)).join(' | ')
    || (res.json && res.json.message ? String(res.json.message) : '');
  if (msg) parts.push(`reason="${msg.replace(/\s+/g, ' ').slice(0, 160)}"`);
  return parts.join(' ');
}

/** POST a GQL query. Resolves { status, json, error } (never rejects, never logs headers). */
function fetchTwitchGqlRaw(query) {
  return new Promise((resolve) => {
    const body = JSON.stringify({ query });
    const req = https.request(
      TWITCH_GQL_URL,
      {
        method: 'POST',
        headers: {
          'Client-ID': TWITCH_GQL_CLIENT_ID,
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(body)
        },
        timeout: REQUEST_TIMEOUT_MS
      },
      (res) => {
        res.setEncoding('utf8'); // keep multi-byte chars intact across chunks
        let data = '';
        res.on('data', (chunk) => { data += chunk; });
        res.on('end', () => {
          let json = null;
          try {
            json = JSON.parse(data);
          } catch {
            json = null;
          }
          resolve({ status: res.statusCode, json, error: json ? null : 'invalid_json' });
        });
      }
    );
    req.on('timeout', () => {
      req.destroy();
      resolve({ status: null, json: null, error: 'timeout' });
    });
    req.on('error', (err) => resolve({ status: null, json: null, error: (err && err.code) || 'network' }));
    req.write(body);
    req.end();
  });
}

/** Backward-compatible helper: parsed body or null. */
async function fetchTwitchGql(query) {
  const res = await fetchTwitchGqlRaw(query);
  return res && res.json ? res.json : null;
}

function emptyStreamStatus() {
  return { live: false, viewersCount: null, streamStartedAt: null };
}

function isWowTwitchStream(stream) {
  if (!stream) return false;
  const gameId = String(stream?.game?.id || '');
  if (gameId && WOW_TWITCH_GAME_IDS.has(gameId)) return true;
  const gameName = String(stream?.game?.displayName || stream?.game?.name || '').toLowerCase();
  return gameName.includes('world of warcraft');
}

/** Title + free tags, the text the Forever / Classic checks read. */
function streamSignalText(stream) {
  const tags = Array.isArray(stream?.freeformTags)
    ? stream.freeformTags.map((tag) => String(tag?.name || '')).join(' ')
    : '';
  return `${String(stream?.title || '')} ${tags}`;
}

/** 'named' | 'leveling' | null — why a retail-category stream looks like WoW Forever. */
function foreverStreamReason(stream) {
  const text = streamSignalText(stream);
  if (FOREVER_NAMED_RE.test(text)) return 'named';
  if (NON_RETAIL_STREAM_TITLE_RE.test(String(stream?.title || ''))) return null;
  if (FOREVER_LEVELING_RE.test(text)) return 'leveling';
  return null;
}

/** Current retail category stream (not Classic / SoD / private servers). Forever streams pass (flagged elsewhere). */
function isRetailWowTwitchStream(stream) {
  if (!stream) return false;
  const gameId = String(stream?.game?.id || '').trim();
  const title = String(stream?.title || '');
  if (!foreverStreamReason(stream) && NON_RETAIL_STREAM_TITLE_RE.test(title)) return false;
  if (gameId) {
    if (RETAIL_WOW_TWITCH_GAME_IDS.has(gameId)) return true;
    // Explicit classic / other game
    return false;
  }
  // No game id: accept only if title looks like WoW and not classic
  const gameName = String(stream?.game?.displayName || stream?.game?.name || '').toLowerCase();
  if (gameName.includes('classic')) return false;
  if (gameName.includes('world of warcraft')) return true;
  return false;
}

function streamStatusFromGql(stream) {
  const live = String(stream?.type || '').toLowerCase() === 'live';
  // Marquee / “live on guez” = retail WoW only (excludes Classic + COA/Ascension titles)
  if (!live || !isRetailWowTwitchStream(stream)) return emptyStreamStatus();
  const viewersCount = Number(stream?.viewersCount);
  const createdAt = stream?.createdAt ? String(stream.createdAt) : null;
  const foreverReason = foreverStreamReason(stream);
  return {
    live: true,
    viewersCount: Number.isFinite(viewersCount) && viewersCount >= 0 ? viewersCount : null,
    streamStartedAt: createdAt || null,
    forever: Boolean(foreverReason),
    foreverReason,
    retailNamed: RETAIL_NAMED_TITLE_RE.test(String(stream?.title || ''))
  };
}

function resolveStreamStatus(liveByHandle, handle) {
  const key = normalizeTwitchHandle(handle);
  if (!key || !liveByHandle) return emptyStreamStatus();
  const raw = liveByHandle.get(key);
  if (raw == null) return emptyStreamStatus();
  if (typeof raw === 'boolean') {
    return raw ? { live: true, viewersCount: null, streamStartedAt: null } : emptyStreamStatus();
  }
  return {
    live: !!raw.live,
    viewersCount: raw.live && Number.isFinite(Number(raw.viewersCount))
      ? Number(raw.viewersCount)
      : null,
    streamStartedAt: raw.live && raw.streamStartedAt ? String(raw.streamStartedAt) : null,
    forever: Boolean(raw.live && raw.forever),
    foreverReason: raw.live && raw.forever ? raw.foreverReason || null : null,
    retailNamed: Boolean(raw.live && raw.retailNamed)
  };
}

async function fetchTwitchLiveByHandles(handles) {
  const unique = [...new Set(handles.map(normalizeTwitchHandle).filter(Boolean))];
  const result = new Map();
  if (!unique.length) return result;

  for (let offset = 0; offset < unique.length; offset += BATCH_SIZE) {
    const batch = unique.slice(offset, offset + BATCH_SIZE);
    const fields = batch
      .map(
        (handle, idx) =>
          `u${idx}: user(login: "${escapeGqlString(handle)}") { login stream { type title viewersCount createdAt freeformTags { name } game { id name displayName } } }`
      )
      .join('\n');
    const query = `query {\n${fields}\n}`;
    // Timeout/error used to mark the whole batch offline and wipe the marquee
    // (851 handles → ~35 batches; one bad window dropped liveCount to 1–2).
    fetchStats.batches += 1;
    fetchStats.handles += batch.length;
    let res = await fetchTwitchGqlRaw(query);
    if (!res?.json?.data) {
      const first = describeGqlFailure(res);
      res = await fetchTwitchGqlRaw(query);
      if (!res?.json?.data) {
        fetchStats.failedBatches += 1;
        console.warn(
          `[twitch-live] GQL batch failed size=${batch.length} offset=${offset} ` +
          `${describeGqlFailure(res)} (first try: ${first})`
        );
        // Leave these handles unset so callers keep the previous cache status
        // (bounded by LIVE_STATUS_MAX_AGE_MS in lib/twitch-handles.js).
        continue;
      }
    }
    const payload = res.json.data;
    const partial = Array.isArray(res.json.errors) && res.json.errors.length > 0;
    if (partial) {
      fetchStats.partialBatches += 1;
      console.warn(
        `[twitch-live] GQL batch partial size=${batch.length} offset=${offset} ${describeGqlFailure(res)}`
      );
    }

    for (const value of Object.values(payload)) {
      const login = String(value?.login || '').toLowerCase().trim();
      if (!login) continue;
      result.set(login, streamStatusFromGql(value.stream));
    }

    // Successful batch: missing login ⇒ unknown/deleted user ⇒ offline.
    // Partial (data + errors): leave missing handles unknown instead of offline.
    if (partial) continue;
    for (const handle of batch) {
      if (!result.has(handle)) result.set(handle, emptyStreamStatus());
    }
  }

  return result;
}

module.exports = {
  normalizeTwitchHandle,
  emptyStreamStatus,
  isWowTwitchStream,
  isRetailWowTwitchStream,
  foreverStreamReason,
  NON_RETAIL_STREAM_TITLE_RE,
  RETAIL_WOW_TWITCH_GAME_IDS,
  streamStatusFromGql,
  resolveStreamStatus,
  fetchTwitchLiveByHandles,
  getTwitchFetchStats,
  resetTwitchFetchStats,
  BATCH_SIZE,
  TWITCH_GQL_MAX_ROOT_ALIASES
};