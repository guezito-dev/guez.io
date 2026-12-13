/** SQLite datetime('now') is stored as UTC without a suffix. */
function sqliteUtcToIso(value) {
  if (!value) return null;
  const raw = String(value).trim();
  if (!raw) return null;
  if (raw.includes('T')) {
    if (raw.endsWith('Z') || /[+-]\d{2}:\d{2}$/.test(raw)) return raw;
    return `${raw}Z`;
  }
  return `${raw.replace(' ', 'T')}Z`;
}

module.exports = { sqliteUtcToIso };