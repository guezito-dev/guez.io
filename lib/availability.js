const DEFAULT_TIMEZONE = 'Europe/Paris';
const NOTE_MAX_LENGTH = 200;

const ACTIVITY_TYPES = [
  { id: 'push', label: 'PUSH', labelKey: 'avail.activity.push' },
  { id: 'chill', label: 'CHILL', labelKey: 'avail.activity.chill' },
  { id: 'boost_seek', label: 'WANT TO BE BOOSTED', labelKey: 'lfg.listings.activity.boostSeek' },
  { id: 'boost_offer', label: 'OFFERS BOOSTING', labelKey: 'lfg.listings.activity.boostOffer' }
];

const ACTIVITY_TYPE_BY_ID = Object.fromEntries(ACTIVITY_TYPES.map((t) => [t.id, t]));

const WEEKDAYS = [
  { id: 1, key: 'mon', label: 'Monday', short: 'Mon' },
  { id: 2, key: 'tue', label: 'Tuesday', short: 'Tue' },
  { id: 3, key: 'wed', label: 'Wednesday', short: 'Wed' },
  { id: 4, key: 'thu', label: 'Thursday', short: 'Thu' },
  { id: 5, key: 'fri', label: 'Friday', short: 'Fri' },
  { id: 6, key: 'sat', label: 'Saturday', short: 'Sat' },
  { id: 7, key: 'sun', label: 'Sunday', short: 'Sun' }
];

const WEEKDAY_BY_ID = Object.fromEntries(WEEKDAYS.map((d) => [d.id, d]));
const WEEKDAY_BY_KEY = Object.fromEntries(WEEKDAYS.map((d) => [d.key, d]));

function parseTimeHHMM(value) {
  const raw = String(value || '').trim();
  const match = raw.match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (!Number.isInteger(hours) || !Number.isInteger(minutes)) return null;
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

function timeToMinutes(value) {
  const parsed = parseTimeHHMM(value);
  if (!parsed) return null;
  const [h, m] = parsed.split(':').map(Number);
  return h * 60 + m;
}

function normalizeDayOfWeek(value) {
  if (value == null || value === '') return null;
  const key = String(value).trim().toLowerCase();
  if (WEEKDAY_BY_KEY[key]) return WEEKDAY_BY_KEY[key].id;
  const num = Number(value);
  if (Number.isInteger(num) && num >= 1 && num <= 7) return num;
  return null;
}

function normalizeTimezone(value) {
  const tz = String(value || DEFAULT_TIMEZONE).trim();
  if (!tz || tz.length > 64) return DEFAULT_TIMEZONE;
  return tz;
}

function parseAvailabilitySlots(input) {
  const slots = [];
  const seenDays = new Set();

  const rows = Array.isArray(input) ? input : [];
  for (const row of rows) {
    const enabled = row?.enabled === true || row?.enabled === '1' || row?.enabled === 1
      || row?.enabled === 'on' || row?.enabled === 'true';
    if (!enabled && row?.start == null && row?.end == null && !row?.start_time && !row?.end_time) {
      continue;
    }

    const day = normalizeDayOfWeek(row?.day ?? row?.day_of_week ?? row?.dayKey);
    if (!day) throw new Error('Invalid day in availability slot.');

    const start = parseTimeHHMM(row?.start ?? row?.start_time);
    const end = parseTimeHHMM(row?.end ?? row?.end_time);
    if (!start || !end) throw new Error(`Invalid time for ${WEEKDAY_BY_ID[day].label}. Use HH:MM format.`);

    if (start === end) {
      throw new Error(`${WEEKDAY_BY_ID[day].label}: start and end time must be different.`);
    }

    if (seenDays.has(day)) throw new Error(`Duplicate entry for ${WEEKDAY_BY_ID[day].label}.`);
    seenDays.add(day);
    slots.push({ day_of_week: day, start_time: start, end_time: end });
  }

  return slots;
}

function parseAvailabilityFormBody(body) {
  const slots = [];
  for (const day of WEEKDAYS) {
    const enabled = body[`slot_${day.key}_enabled`] === '1' || body[`slot_${day.key}_enabled`] === 'on';
    if (!enabled) continue;
    slots.push({
      day: day.id,
      start: body[`slot_${day.key}_start`],
      end: body[`slot_${day.key}_end`]
    });
  }
  return parseAvailabilitySlots(slots);
}

function rowsToSlotMap(rows) {
  const map = {};
  for (const row of rows || []) {
    map[row.day_of_week] = row;
  }
  return map;
}

function formatSlotRange(start, end) {
  return `${start}–${end}`;
}

function formatDaySpan(days) {
  if (!days.length) return '';
  if (days.length === 1) return days[0].short;

  const ids = days.map((d) => d.id);
  const ranges = [];
  let rangeStart = ids[0];
  let rangeEnd = ids[0];

  for (let i = 1; i < ids.length; i += 1) {
    if (ids[i] === rangeEnd + 1) {
      rangeEnd = ids[i];
    } else {
      ranges.push([rangeStart, rangeEnd]);
      rangeStart = rangeEnd = ids[i];
    }
  }
  ranges.push([rangeStart, rangeEnd]);

  return ranges.map(([start, end]) => {
    const dStart = WEEKDAY_BY_ID[start];
    const dEnd = WEEKDAY_BY_ID[end];
    return start === end ? dStart.short : `${dStart.short}–${dEnd.short}`;
  }).join(', ');
}

function slotsShareSameHours(rows) {
  if (!rows?.length) return false;
  const first = rows[0];
  return rows.every((row) => row.start_time === first.start_time && row.end_time === first.end_time);
}

function groupAvailabilitySlots(rows) {
  const groups = [];
  for (const row of rows) {
    const day = WEEKDAY_BY_ID[row.day_of_week];
    const range = formatSlotRange(row.start_time, row.end_time);
    const last = groups[groups.length - 1];
    if (last && last.range === range && last.endId === day.id - 1) {
      last.endId = day.id;
      last.endShort = day.short;
      continue;
    }
    groups.push({
      startId: day.id,
      endId: day.id,
      startShort: day.short,
      endShort: day.short,
      start_time: row.start_time,
      end_time: row.end_time,
      range
    });
  }
  return groups;
}

function formatGroupLabel(group) {
  return group.startId === group.endId
    ? group.startShort
    : `${group.startShort}–${group.endShort}`;
}

function parseAvailabilityBrowseSchedule(rows) {
  const sorted = [...(rows || [])].sort((a, b) => a.day_of_week - b.day_of_week);
  if (!sorted.length) {
    return { dayIds: [], timeGroups: [] };
  }

  return {
    dayIds: sorted.map((row) => row.day_of_week),
    timeGroups: groupAvailabilitySlots(sorted).map((group) => ({
      startId: group.startId,
      endId: group.endId,
      dayLabel: formatGroupLabel(group),
      start_time: group.start_time,
      end_time: group.end_time
    }))
  };
}

/** @deprecated Use parseAvailabilityBrowseSchedule for browse cards. */
function formatAvailabilityBrowseDisplay(rows) {
  const schedule = parseAvailabilityBrowseSchedule(rows);
  if (!schedule.dayIds.length) return { headline: '', lines: [] };

  const activeDays = WEEKDAYS.filter((d) => schedule.dayIds.includes(d.id));
  const timeGroups = schedule.timeGroups;
  if (timeGroups.length === 1) {
    const group = timeGroups[0];
    const timeRange = formatSlotRange(group.start_time, group.end_time);
    if (activeDays.length === 7) {
      return { headline: timeRange, lines: [] };
    }
    return { headline: `${formatDaySpan(activeDays)} · ${timeRange}`, lines: [] };
  }

  return {
    headline: formatDaySpan(activeDays),
    lines: timeGroups.map((group) => `${group.dayLabel} ${formatSlotRange(group.start_time, group.end_time)}`)
  };
}

function summarizeAvailability(rows, { short = false } = {}) {
  const map = rowsToSlotMap(rows);
  const parts = WEEKDAYS
    .filter((d) => map[d.id])
    .map((d) => {
      const slot = map[d.id];
      const label = short ? d.short : d.label;
      return `${label} ${formatSlotRange(slot.start_time, slot.end_time)}`;
    });
  return parts.length ? parts.join(' · ') : 'No slots set';
}

function parseAvailabilityNote(value) {
  const raw = String(value ?? '').trim();
  if (!raw) return null;
  if (raw.length > NOTE_MAX_LENGTH) {
    throw new Error(`Note must be ${NOTE_MAX_LENGTH} characters or fewer.`);
  }
  return raw;
}

const ACTIVITY_TYPE_MIN_COUNT = 1;

function normalizeActivityTypeId(typeId) {
  const raw = String(typeId || '').trim().toLowerCase();
  return raw === 'boost' ? 'boost_seek' : raw;
}

function parseActivityTypeIds(value) {
  if (value == null || value === '') return [];
  const items = Array.isArray(value) ? value : String(value).split(',');
  const out = [];
  for (const item of items) {
    const normalized = normalizeActivityTypeId(item);
    if (!normalized || !ACTIVITY_TYPE_BY_ID[normalized] || out.includes(normalized)) continue;
    out.push(normalized);
  }
  return out;
}

function serializeActivityTypes(ids) {
  return [...new Set(ids)].join(',');
}

function parseActivityTypes(value, { min = ACTIVITY_TYPE_MIN_COUNT } = {}) {
  const ids = parseActivityTypeIds(value);
  if (ids.length < min) {
    throw new Error(min === 1 ? 'Choose at least one activity type.' : `Select at least ${min} activity types.`);
  }
  return serializeActivityTypes(ids);
}

function parseActivityType(value) {
  const ids = parseActivityTypeIds(value);
  return ids[0] || null;
}

function activityTypeLabel(typeId) {
  const normalized = normalizeActivityTypeId(typeId);
  return ACTIVITY_TYPE_BY_ID[normalized]?.label || null;
}

function activityTypeLabelKey(typeId) {
  const normalized = normalizeActivityTypeId(typeId);
  return ACTIVITY_TYPE_BY_ID[normalized]?.labelKey || null;
}

function availabilityPayload(rows, timezone = DEFAULT_TIMEZONE, prefs = {}) {
  const note = prefs?.note || null;
  const activityType = prefs?.activity_type || null;
  const activityTypes = parseActivityTypeIds(activityType);
  return {
    timezone: timezone || DEFAULT_TIMEZONE,
    note,
    activityType,
    activityTypes,
    activityTypeLabel: activityTypes.map((id) => activityTypeLabel(id)).filter(Boolean).join(' · '),
    slots: (rows || []).map((row) => ({
      day: row.day_of_week,
      dayKey: WEEKDAY_BY_ID[row.day_of_week]?.key || null,
      dayLabel: WEEKDAY_BY_ID[row.day_of_week]?.label || null,
      start: row.start_time,
      end: row.end_time
    })),
    summary: summarizeAvailability(rows)
  };
}

module.exports = {
  DEFAULT_TIMEZONE,
  NOTE_MAX_LENGTH,
  ACTIVITY_TYPES,
  ACTIVITY_TYPE_BY_ID,
  WEEKDAYS,
  WEEKDAY_BY_ID,
  parseTimeHHMM,
  timeToMinutes,
  parseAvailabilitySlots,
  parseAvailabilityFormBody,
  parseAvailabilityNote,
  ACTIVITY_TYPE_MIN_COUNT,
  parseActivityType,
  parseActivityTypeIds,
  parseActivityTypes,
  serializeActivityTypes,
  normalizeActivityTypeId,
  activityTypeLabel,
  activityTypeLabelKey,
  rowsToSlotMap,
  summarizeAvailability,
  formatDaySpan,
  parseAvailabilityBrowseSchedule,
  formatAvailabilityBrowseDisplay,
  availabilityPayload,
  normalizeTimezone
};