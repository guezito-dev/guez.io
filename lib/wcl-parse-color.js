// Warcraft Logs percentile colors (official hex values).
const WCL_PARSE_COLORS = [
  { min: 100, color: '#e5cc80' },
  { min: 99, color: '#e268a8' },
  { min: 95, color: '#ff8000' },
  { min: 75, color: '#a335ee' },
  { min: 50, color: '#0070ff' },
  { min: 25, color: '#1eff00' },
  { min: 0, color: '#666666' }
];

function normalizePercent(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.min(n, 100);
}

function wclParseColorForPercent(percent) {
  const normalized = normalizePercent(percent);
  if (normalized == null) return null;
  for (const tier of WCL_PARSE_COLORS) {
    if (normalized >= tier.min) return tier.color;
  }
  return WCL_PARSE_COLORS[WCL_PARSE_COLORS.length - 1].color;
}

/**
 * Warcraft Logs prints a whole-number parse on the report page (floor, not
 * round: 74.43 shows 74). Keep the same figure so text and color match WCL.
 */
function wclDisplayPercent(value) {
  const normalized = normalizePercent(value);
  if (normalized == null) return null;
  return Math.floor(normalized);
}

function firstPercentField(entry, fields) {
  for (const field of fields) {
    const raw = entry?.[field];
    if (raw == null || raw === '' || raw === '-') continue;
    const n = Number(raw);
    if (Number.isFinite(n)) return n;
  }
  return null;
}

/**
 * Parse % of one rank of character encounterRankings (byBracket: true).
 * There rankPercent is already the key-level bracket percentile, but it is
 * the *historical* value (frozen when the key was logged). The report page
 * shows the current one, which is todayPercent. Fall back to rankPercent.
 */
function wclRankPercentFromEntry(rank) {
  if (!rank || typeof rank !== 'object') return null;
  return wclDisplayPercent(firstPercentField(rank, ['todayPercent', 'rankPercent']));
}

/**
 * Parse % of a character in report.rankings(fightIDs) (the report fight).
 * Careful: in that payload rankPercent is the percentile across *all* key
 * levels (almost always 99 for a high key). The figure Warcraft Logs prints
 * on the report damage-done page is bracketPercent (same key level).
 * Never fall back to rankPercent here.
 */
function wclFightParsePercentFromCharacter(char) {
  if (!char || typeof char !== 'object') return null;
  return wclDisplayPercent(firstPercentField(char, ['bracketPercent']));
}

function wclKeyPercentFromEntry(rank) {
  return wclRankPercentFromEntry(rank);
}

module.exports = {
  WCL_PARSE_COLORS,
  wclParseColorForPercent,
  wclDisplayPercent,
  wclRankPercentFromEntry,
  wclFightParsePercentFromCharacter,
  wclKeyPercentFromEntry
};