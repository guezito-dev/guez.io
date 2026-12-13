const { sqliteUtcToIso } = require('./sqlite-datetime');

function escapeAttr(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;');
}

function parseTimestamp(value) {
  if (!value) return null;
  const iso = sqliteUtcToIso(value) || String(value).trim();
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

function localTimeTag(value, { format = 'browser', className = '' } = {}) {
  const d = parseTimestamp(value);
  if (!d) return '…';
  const cls = className ? ` class="${escapeAttr(className)}"` : '';
  return `<time datetime="${d.toISOString()}" data-local-time data-local-format="${format}"${cls}>…</time>`;
}

const LOCAL_DATETIME_VERSION = '4';
const LOCAL_DATETIME_SCRIPT = `<script src="/js/local-datetime.js?v=${LOCAL_DATETIME_VERSION}"></script>`;

module.exports = {
  parseTimestamp,
  localTimeTag,
  LOCAL_DATETIME_SCRIPT
};