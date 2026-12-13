/**
 * LFG listing notifications.
 * Bell: all logged-in users (except publisher).
 * Push: admins only (see notifyUsersOfLfgListing) — others get the bell only.
 */

const fs = require('fs');
const path = require('path');

const LFG_NOTIF_PREFIX = 'lfg:';
const LFG_EVENTS_FILE = 'lfg-listing-events.json';
const MAX_EVENTS = 40;
const EVENT_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
/** Skip re-notify on rapid schedule tweaks (same character). Create always notifies. */
const REPUBLISH_THROTTLE_MS = 15 * 60 * 1000;

function eventsPath(dataDir) {
  return path.join(dataDir, LFG_EVENTS_FILE);
}

function loadEvents(dataDir) {
  try {
    const file = eventsPath(dataDir);
    if (!fs.existsSync(file)) return [];
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    return Array.isArray(raw?.events) ? raw.events : [];
  } catch {
    return [];
  }
}

function saveEvents(dataDir, events) {
  const file = eventsPath(dataDir);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  // 2026-10-25 security-fixes: tmp+rename replaces the inode, so the tmp file must be created 0600.
  fs.writeFileSync(tmp, JSON.stringify({
    updatedAt: new Date().toISOString(),
    events
  }, null, 2), { mode: 0o660 });
  fs.renameSync(tmp, file);
}

function pruneEvents(events, now = Date.now()) {
  return (events || [])
    .filter((e) => {
      const at = Date.parse(e?.createdAt || '') || 0;
      return at && now - at < EVENT_MAX_AGE_MS;
    })
    .slice(0, MAX_EVENTS);
}

function activityLabelFromType(activityType) {
  const raw = String(activityType || '').trim();
  if (!raw) return null;
  // Prefs may store JSON array or single id
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length) {
      return parsed.map((x) => String(x).toUpperCase()).join(', ');
    }
  } catch { /* plain string */ }
  return raw.toUpperCase();
}

/**
 * Record a LFG publish event when appropriate.
 * @returns {object|null} the new event, or null if skipped
 */
function recordLfgListingEvent(dataDir, {
  userId,
  verifiedCharacterId,
  playerName,
  realmSlug,
  activityType = null,
  hadSlotsBefore = false,
  hasSlotsNow = false
} = {}) {
  if (!hasSlotsNow) return null;
  if (!verifiedCharacterId || !userId || !playerName) return null;

  const now = Date.now();
  const events = pruneEvents(loadEvents(dataDir), now);

  // First publish (empty → slots): always notify.
  // Existing schedule update: throttle per character.
  if (hadSlotsBefore) {
    const last = events.find((e) => Number(e.verifiedCharacterId) === Number(verifiedCharacterId));
    if (last) {
      const lastAt = Date.parse(last.createdAt || '') || 0;
      if (lastAt && now - lastAt < REPUBLISH_THROTTLE_MS) {
        return null;
      }
    }
  }

  const createdAt = new Date(now).toISOString();
  const event = {
    id: `${LFG_NOTIF_PREFIX}${verifiedCharacterId}:${now}`,
    userId: Number(userId),
    verifiedCharacterId: Number(verifiedCharacterId),
    playerName: String(playerName),
    realmSlug: String(realmSlug || ''),
    activityType: activityType || null,
    activityLabel: activityLabelFromType(activityType),
    isNewListing: !hadSlotsBefore,
    createdAt
  };

  saveEvents(dataDir, pruneEvents([event, ...events], now));
  return event;
}

function parseUtcMs(value) {
  if (!value) return 0;
  const s = String(value).trim();
  const iso = /T/.test(s) ? s : `${s.replace(' ', 'T')}${/Z$/i.test(s) ? '' : 'Z'}`;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? t : 0;
}

/** Only accounts that already existed when the listing was published. */
function viewerExistedWhenListingPushed(viewer, event) {
  const accountAt = parseUtcMs(viewer?.created_at);
  const eventAt = parseUtcMs(event?.createdAt);
  if (!accountAt || !eventAt) return false;
  return accountAt < eventAt;
}

/**
 * Bell notifications for authenticated users (excludes own listings).
 * New signups do not inherit the backlog of listings published before they joined.
 */
function buildLfgListingNotifications(db, dataDir, viewer) {
  if (!viewer?.id || !dataDir) return [];

  const dismissed = new Set(db.getDismissedNotificationIds(viewer.id));
  const now = Date.now();
  const events = pruneEvents(loadEvents(dataDir), now);

  return events
    .filter((e) => Number(e.userId) !== Number(viewer.id))
    .filter((e) => viewerExistedWhenListingPushed(viewer, e))
    .filter((e) => e?.id && !dismissed.has(e.id))
    .slice(0, 15)
    .map((e) => {
      const activity = e.activityLabel ? ` (${e.activityLabel})` : '';
      const title = e.isNewListing ? 'New LFG listing' : 'LFG schedule updated';
      const message = e.isNewListing
        ? `${e.playerName}${activity} · open Group Search`
        : `${e.playerName}${activity} updated their schedule · open Group Search`;
      return {
        id: e.id,
        type: 'lfg_listing',
        category: 'lfg',
        titleKey: e.isNewListing ? 'notif.lfgNew.title' : 'notif.lfgUpdate.title',
        messageKey: e.isNewListing ? 'notif.lfg.message' : 'notif.lfgUpdate.message',
        i18nVars: {
          name: e.playerName,
          activity: e.activityLabel || ''
        },
        title,
        message,
        url: '/lfg',
        playerName: e.playerName,
        realmSlug: e.realmSlug,
        verifiedCharacterId: e.verifiedCharacterId,
        created_at: e.createdAt
      };
    });
}

module.exports = {
  LFG_NOTIF_PREFIX,
  recordLfgListingEvent,
  buildLfgListingNotifications,
  viewerExistedWhenListingPushed,
  loadEvents,
  eventsPath
};
