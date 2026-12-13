const { SPEC_FILTER_ROLES, SPEC_META, resolveSpecFilterRole } = require('./spec-meta');

const LISTING_MESSAGE_MAX_LENGTH = 600;
const VALID_FILTER_ROLES = new Set(SPEC_FILTER_ROLES.map((r) => r.id));

const LISTING_ACTIVITY_TYPES = [
  { id: 'push', label: 'PUSH', labelKey: 'avail.activity.push' },
  { id: 'chill', label: 'CHILL', labelKey: 'avail.activity.chill' },
  { id: 'boost_seek', label: 'WANT TO BE BOOSTED', labelKey: 'lfg.listings.activity.boostSeek' },
  { id: 'boost_offer', label: 'OFFERS BOOSTING', labelKey: 'lfg.listings.activity.boostOffer' }
];

const LISTING_ACTIVITY_BY_ID = Object.fromEntries(LISTING_ACTIVITY_TYPES.map((t) => [t.id, t]));
const VALID_LISTING_ACTIVITIES = new Set(LISTING_ACTIVITY_TYPES.map((t) => t.id));

function parseListingMessage(value) {
  const raw = String(value ?? '').trim();
  if (!raw) throw new Error('Message cannot be empty.');
  if (raw.length > LISTING_MESSAGE_MAX_LENGTH) {
    throw new Error(`Message must be ${LISTING_MESSAGE_MAX_LENGTH} characters or fewer.`);
  }
  return raw;
}

function parseVerifiedCharacterId(value) {
  const id = Number(value);
  if (!Number.isInteger(id) || id < 1) {
    throw new Error('Select a character.');
  }
  return id;
}

function parseStringList(value) {
  if (value == null || value === '') return [];
  const items = Array.isArray(value) ? value : String(value).split(',');
  return [...new Set(items.map((item) => String(item).trim()).filter(Boolean))];
}

function parseSpecIdList(value) {
  const items = parseStringList(value);
  const ids = [];
  for (const item of items) {
    const id = Number(item);
    if (!Number.isInteger(id) || id <= 0 || !SPEC_META[id]) continue;
    ids.push(id);
  }
  return [...new Set(ids)];
}

function parseListingActivity(value) {
  const raw = String(value ?? '').trim().toLowerCase();
  if (!raw) return null;
  if (!VALID_LISTING_ACTIVITIES.has(raw)) {
    throw new Error('Invalid activity type.');
  }
  return raw;
}

function listingActivityLabel(typeId) {
  return LISTING_ACTIVITY_BY_ID[typeId]?.label || String(typeId || '');
}

function listingActivityLabelKey(typeId) {
  return LISTING_ACTIVITY_BY_ID[typeId]?.labelKey || null;
}

function parseListingFilters(input = {}) {
  const roles = parseStringList(input.roles ?? input.filter_roles)
    .filter((role) => VALID_FILTER_ROLES.has(role));
  const specIds = parseSpecIdList(input.specIds ?? input.spec_ids ?? input.filter_spec_ids);
  const activityList = parseStringList(input.activities ?? input.filter_activities)
    .map((id) => parseListingActivity(id))
    .filter(Boolean);
  const activities = activityList.length ? [activityList[activityList.length - 1]] : [];
  const minRaw = input.minResilience ?? input.min_resilience;
  const minResilience = minRaw == null || minRaw === ''
    ? null
    : Number(minRaw);
  if (minResilience != null && (!Number.isInteger(minResilience) || minResilience < 2 || minResilience > 99)) {
    throw new Error('Invalid resilience level.');
  }

  for (const specId of specIds) {
    const role = resolveSpecFilterRole(specId);
    if (roles.length && role && !roles.includes(role)) {
      throw new Error('Selected specs must match selected roles.');
    }
  }

  return {
    roles,
    specIds,
    activities,
    minResilience: minResilience ?? null
  };
}

function serializeListingFilters(filters) {
  return JSON.stringify(filters || {});
}

function deserializeListingFilters(raw) {
  if (!raw) return { roles: [], specIds: [], activities: [], minResilience: null };
  try {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    const roles = parseStringList(parsed.roles).filter((role) => VALID_FILTER_ROLES.has(role));
    const specIds = parseSpecIdList(parsed.specIds);
    const activityList = parseStringList(parsed.activities)
      .map((id) => {
        try {
          return parseListingActivity(id);
        } catch {
          return null;
        }
      })
      .filter(Boolean);
    const activities = activityList.length ? [activityList[activityList.length - 1]] : [];
    const minRaw = parsed.minResilience;
    const minResilience = minRaw == null || minRaw === ''
      ? null
      : Number(minRaw);
    return {
      roles,
      specIds,
      activities,
      minResilience: Number.isInteger(minResilience) && minResilience >= 2 ? minResilience : null
    };
  } catch {
    return { roles: [], specIds: [], activities: [], minResilience: null };
  }
}

module.exports = {
  LISTING_MESSAGE_MAX_LENGTH,
  LISTING_ACTIVITY_TYPES,
  VALID_FILTER_ROLES,
  parseListingMessage,
  parseVerifiedCharacterId,
  parseListingActivity,
  listingActivityLabel,
  listingActivityLabelKey,
  parseListingFilters,
  serializeListingFilters,
  deserializeListingFilters
};