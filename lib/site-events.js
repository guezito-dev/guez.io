/**
 * Lightweight first-party click / interaction analytics for guez.io.
 * Events are stored as daily JSONL under data/site-events/YYYY-MM-DD.jsonl
 * (Dubai calendar day, Asia/Dubai).
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..');
const EVENTS_DIR = path.join(ROOT, 'data', 'site-events');
const STATS_TIMEZONE = 'Asia/Dubai';

const ALLOWED_TYPES = new Set([
  'twitch_click',
  'board_switch',
  'player_open',
  'external_link',
  'favorite_toggle',
  'tab_switch',
  'lookup_open',
  'page_view',
  'discord_click'
]);

function dayKeyInStatsTz(date = new Date()) {
  return date.toLocaleDateString('en-CA', { timeZone: STATS_TIMEZONE });
}

function ensureEventsDir() {
  if (!fs.existsSync(EVENTS_DIR)) {
    fs.mkdirSync(EVENTS_DIR, { recursive: true, mode: 0o770 });
  }
}

function eventsFileForDay(dayKey) {
  return path.join(EVENTS_DIR, `${dayKey}.jsonl`);
}

function sanitizeLabel(value, max = 120) {
  return String(value || '')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .trim()
    .slice(0, max);
}

function sanitizeMeta(meta) {
  if (!meta || typeof meta !== 'object') return {};
  const out = {};
  const keys = [
    'handle', 'view', 'boardId', 'name', 'realm', 'target', 'url',
    'favorited', 'tab', 'streamer', 'displayName', 'path',
    'section', 'action'
  ];
  for (const key of keys) {
    if (meta[key] === undefined || meta[key] === null) continue;
    const val = meta[key];
    if (typeof val === 'boolean') out[key] = val;
    else if (typeof val === 'number' && Number.isFinite(val)) out[key] = val;
    else out[key] = sanitizeLabel(val, key === 'url' ? 240 : 120);
  }
  return out;
}

function anonymousVisitorId(req) {
  const ip = String(req?.ip || req?.connection?.remoteAddress || 'unknown');
  const ua = String(req?.headers?.['user-agent'] || '').slice(0, 120);
  return crypto.createHash('sha256').update(`${ip}|${ua}`).digest('hex').slice(0, 16);
}

function normalizeEvent(raw, req) {
  const type = String(raw?.type || '').trim();
  if (!ALLOWED_TYPES.has(type)) return null;

  const pathHint = sanitizeLabel(raw?.path || req?.headers?.referer || '', 200);
  const label = sanitizeLabel(raw?.label || raw?.meta?.handle || raw?.meta?.name || type, 120);
  const meta = sanitizeMeta(raw?.meta || {});

  return {
    ts: Date.now(),
    type,
    label,
    path: pathHint,
    meta,
    visitor: anonymousVisitorId(req),
    userId: req?.user?.id ? Number(req.user.id) : null,
    username: req?.user?.username ? sanitizeLabel(req.user.username, 40) : null
  };
}

function appendEvents(events) {
  if (!events.length) return 0;
  ensureEventsDir();
  const byDay = new Map();
  for (const ev of events) {
    const day = dayKeyInStatsTz(new Date(ev.ts));
    if (!byDay.has(day)) byDay.set(day, []);
    byDay.get(day).push(ev);
  }
  let written = 0;
  for (const [day, list] of byDay) {
    const file = eventsFileForDay(day);
    const lines = list.map((e) => JSON.stringify(e)).join('\n') + '\n';
    // 2026-10-25 security-fixes: daily jsonl created 0600 (mode only applies when the file is created).
    fs.appendFileSync(file, lines, { encoding: 'utf8', mode: 0o660 });
    written += list.length;
  }
  return written;
}

function readEventsForDay(dayKey) {
  const file = eventsFileForDay(dayKey);
  if (!fs.existsSync(file)) return [];
  const text = fs.readFileSync(file, 'utf8');
  const out = [];
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    try {
      out.push(JSON.parse(line));
    } catch {
      /* skip bad line */
    }
  }
  return out;
}

function listEventDays() {
  ensureEventsDir();
  return fs.readdirSync(EVENTS_DIR)
    .filter((f) => /^\d{4}-\d{2}-\d{2}\.jsonl$/.test(f))
    .map((f) => f.replace(/\.jsonl$/, ''))
    .sort();
}

function daysBetween(fromDay, toDayInclusive) {
  const out = [];
  const start = new Date(`${fromDay}T12:00:00Z`);
  const end = new Date(`${toDayInclusive}T12:00:00Z`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || start > end) return out;
  for (let d = new Date(start); d <= end; d.setUTCDate(d.getUTCDate() + 1)) {
    out.push(d.toISOString().slice(0, 10));
  }
  return out;
}

function topCounts(counter, limit = 10) {
  return Object.entries(counter)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([key, count]) => ({ key, count }));
}

function summarizeEvents(events) {
  const byType = {};
  const twitch = {};
  const boards = {};
  const players = {};
  const external = {};
  const favorites = { add: 0, remove: 0 };
  const visitors = new Set();
  const users = new Set();

  for (const ev of events) {
    byType[ev.type] = (byType[ev.type] || 0) + 1;
    if (ev.visitor) visitors.add(ev.visitor);
    if (ev.username) users.add(ev.username);

    if (ev.type === 'twitch_click') {
      const key = ev.meta?.handle || ev.meta?.streamer || ev.label || 'unknown';
      twitch[key] = (twitch[key] || 0) + 1;
    } else if (ev.type === 'board_switch') {
      const key = ev.meta?.boardId || ev.label || 'unknown';
      boards[key] = (boards[key] || 0) + 1;
    } else if (ev.type === 'player_open') {
      const key = ev.meta?.name && ev.meta?.realm
        ? `${ev.meta.name}-${ev.meta.realm}`
        : ev.label || 'unknown';
      players[key] = (players[key] || 0) + 1;
    } else if (ev.type === 'external_link') {
      const key = ev.meta?.target || ev.label || 'external';
      external[key] = (external[key] || 0) + 1;
    } else if (ev.type === 'favorite_toggle') {
      if (ev.meta?.favorited === false) favorites.remove += 1;
      else favorites.add += 1;
    }
  }

  return {
    total: events.length,
    uniqueVisitors: visitors.size,
    uniqueUsers: users.size,
    byType,
    topTwitch: topCounts(twitch, 15),
    topBoards: topCounts(boards, 15),
    topPlayers: topCounts(players, 15),
    topExternal: topCounts(external, 10),
    favorites
  };
}

function summarizeEventsForDay(dayKey) {
  return summarizeEvents(readEventsForDay(dayKey));
}

function summarizeEventsForRange(fromDay, toDayInclusive) {
  const days = daysBetween(fromDay, toDayInclusive);
  const all = [];
  for (const day of days) {
    all.push(...readEventsForDay(day));
  }
  const summary = summarizeEvents(all);
  summary.fromDay = fromDay;
  summary.toDay = toDayInclusive;
  summary.days = days.length;
  return summary;
}

function isDiscordGuidePath(rawPath) {
  const pathOnly = String(rawPath || '').split('?')[0].split('#')[0];
  return pathOnly === '/discord' || pathOnly.startsWith('/discord/');
}

function filterDiscordGuideEvents(events) {
  return (events || []).filter((ev) => isDiscordGuidePath(ev.path));
}

function summarizeDiscordGuideEvents(events) {
  const filtered = filterDiscordGuideEvents(events);
  const base = summarizeEvents(filtered);
  const clicks = {};
  let clickCount = 0;
  let pageViews = 0;

  for (const ev of filtered) {
    if (ev.type === 'page_view') {
      pageViews += 1;
      continue;
    }
    clickCount += 1;
    const key = ev.type === 'discord_click'
      ? (ev.label || ev.meta?.action || 'discord_click')
      : (ev.type === 'external_link'
        ? `external:${ev.meta?.target || ev.label || 'link'}`
        : `${ev.type}:${ev.label || '…'}`);
    clicks[key] = (clicks[key] || 0) + 1;
  }

  return {
    ...base,
    pageViews,
    clicks: clickCount,
    topClicks: topCounts(clicks, 20)
  };
}

function summarizeDiscordGuideForDay(dayKey) {
  return summarizeDiscordGuideEvents(readEventsForDay(dayKey));
}

function summarizeDiscordGuideForRange(fromDay, toDayInclusive) {
  const days = daysBetween(fromDay, toDayInclusive);
  const all = [];
  for (const day of days) {
    all.push(...readEventsForDay(day));
  }
  const summary = summarizeDiscordGuideEvents(all);
  summary.fromDay = fromDay;
  summary.toDay = toDayInclusive;
  summary.days = days.length;
  return summary;
}

function formatEventsSummaryText(summary, { title = 'Site interactions' } = {}) {
  const lines = [];
  lines.push(`=== ${title} ===`);
  lines.push(`Total events: ${summary.total || 0}`);
  lines.push(`Unique visitors (approx): ${summary.uniqueVisitors || 0}`);
  lines.push(`Signed-in usernames seen: ${summary.uniqueUsers || 0}`);
  if (summary.byType && Object.keys(summary.byType).length) {
    lines.push('By type:');
    for (const [type, count] of Object.entries(summary.byType).sort((a, b) => b[1] - a[1])) {
      lines.push(`  - ${type}: ${count}`);
    }
  } else {
    lines.push('By type: (none yet)');
  }
  if (summary.topTwitch?.length) {
    lines.push('Top Twitch clicks:');
    for (const row of summary.topTwitch) {
      lines.push(`  - ${row.key}: ${row.count}`);
    }
  }
  if (summary.topBoards?.length) {
    lines.push('Top board switches:');
    for (const row of summary.topBoards) {
      lines.push(`  - ${row.key}: ${row.count}`);
    }
  }
  if (summary.topPlayers?.length) {
    lines.push('Top player profile opens:');
    for (const row of summary.topPlayers) {
      lines.push(`  - ${row.key}: ${row.count}`);
    }
  }
  if (summary.topExternal?.length) {
    lines.push('External links:');
    for (const row of summary.topExternal) {
      lines.push(`  - ${row.key}: ${row.count}`);
    }
  }
  if (summary.favorites) {
    lines.push(`Favorites: +${summary.favorites.add || 0} / -${summary.favorites.remove || 0}`);
  }
  return lines.join('\n');
}

module.exports = {
  ALLOWED_TYPES,
  STATS_TIMEZONE,
  dayKeyInStatsTz,
  normalizeEvent,
  appendEvents,
  readEventsForDay,
  listEventDays,
  summarizeEvents,
  summarizeEventsForDay,
  summarizeEventsForRange,
  isDiscordGuidePath,
  summarizeDiscordGuideEvents,
  summarizeDiscordGuideForDay,
  summarizeDiscordGuideForRange,
  formatEventsSummaryText
};
