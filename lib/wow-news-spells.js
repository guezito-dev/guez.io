/**
 * Wowhead spell metadata (name + icon) via nether tooltip API.
 * locale: 0 = EN, 2 = FR
 */
const fs = require('fs');
const path = require('path');
const https = require('https');

const CACHE_PATH = path.join(__dirname, '../data/wow-spell-cache.json');
const ICON_BASE = 'https://wow.zamimg.com/images/wow/icons/small';
const ICON_MED = 'https://wow.zamimg.com/images/wow/icons/medium';

let memCache = null;

function loadCache() {
  if (memCache) return memCache;
  try {
    if (fs.existsSync(CACHE_PATH)) {
      memCache = JSON.parse(fs.readFileSync(CACHE_PATH, 'utf8')) || {};
    } else {
      memCache = {};
    }
  } catch {
    memCache = {};
  }
  return memCache;
}

function saveCache() {
  try {
    const dir = path.dirname(CACHE_PATH);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(CACHE_PATH, JSON.stringify(memCache || {}, null, 0));
  } catch {
    /* ignore */
  }
}

function fetchJson(url, timeoutMs = 12000) {
  return new Promise((resolve) => {
    const req = https.get(url, { headers: { 'User-Agent': 'guez.io-wow-news/1.0', Accept: 'application/json' } }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        try {
          resolve({ ok: res.statusCode === 200, data: JSON.parse(Buffer.concat(chunks).toString('utf8')) });
        } catch {
          resolve({ ok: false, data: null });
        }
      });
    });
    req.setTimeout(timeoutMs, () => {
      req.destroy();
      resolve({ ok: false, data: null });
    });
    req.on('error', () => resolve({ ok: false, data: null }));
  });
}

function cacheKey(spellId, locale) {
  return `${spellId}:${locale}`;
}

/**
 * Wowhead FR (and other locales) wraps untranslated PTR spell names as `[English Name]`.
 * Those brackets look like leftover BBCode and get stripped by enhance/polish — which
 * empties spell chips to icon-only. Always surface a clean display name.
 */
function normalizeSpellDisplayName(name) {
  let n = String(name || '').trim();
  if (!n) return n;
  // Unwrap one or more layers of [Untranslated Name]
  for (let i = 0; i < 3; i += 1) {
    const m = n.match(/^\[([^\]]+)\]$/);
    if (!m) break;
    n = String(m[1] || '').trim();
  }
  return n;
}

/**
 * @returns {Promise<{ id: string, name: string, icon: string, iconUrl: string, iconUrlMed: string, tooltipHtml: string|null }>}
 */
async function resolveSpell(spellId, locale = 0) {
  const id = String(spellId || '').replace(/\D/g, '');
  if (!id) return null;
  const loc = Number(locale) || 0;
  const cache = loadCache();
  const key = cacheKey(id, loc);
  if (cache[key]?.name && cache[key]?.icon) {
    const name = normalizeSpellDisplayName(cache[key].name) || `Spell #${id}`;
    return {
      id,
      name,
      icon: cache[key].icon,
      iconUrl: `${ICON_BASE}/${cache[key].icon}.jpg`,
      iconUrlMed: `${ICON_MED}/${cache[key].icon}.jpg`,
      tooltipHtml: cache[key].tooltipHtml || null
    };
  }

  const url = `https://nether.wowhead.com/tooltip/spell/${id}?dataEnv=1&locale=${loc}`;
  const res = await fetchJson(url);
  if (!res.ok || !res.data?.name) {
    // fallback EN if FR fails
    if (loc !== 0) return resolveSpell(id, 0);
    return {
      id,
      name: `Spell #${id}`,
      icon: 'inv_misc_questionmark',
      iconUrl: `${ICON_BASE}/inv_misc_questionmark.jpg`,
      iconUrlMed: `${ICON_MED}/inv_misc_questionmark.jpg`,
      tooltipHtml: null
    };
  }

  const icon = String(res.data.icon || 'inv_misc_questionmark').replace(/\.jpg$/i, '');
  const rawName = String(res.data.name || '');
  // Cache the raw Wowhead name (may include [brackets]) so we keep API fidelity;
  // display path always goes through normalizeSpellDisplayName.
  const entry = {
    name: rawName,
    icon,
    tooltipHtml: typeof res.data.tooltip === 'string' ? res.data.tooltip : null,
    cachedAt: Date.now()
  };
  cache[key] = entry;
  memCache = cache;
  // Persist occasionally (every resolve is fine at this volume)
  saveCache();

  const name = normalizeSpellDisplayName(entry.name) || `Spell #${id}`;
  return {
    id,
    name,
    icon: entry.icon,
    iconUrl: `${ICON_BASE}/${entry.icon}.jpg`,
    iconUrlMed: `${ICON_MED}/${entry.icon}.jpg`,
    tooltipHtml: entry.tooltipHtml
  };
}

async function resolveSpells(ids, locale = 0) {
  const unique = [...new Set((ids || []).map((x) => String(x).replace(/\D/g, '')).filter(Boolean))];
  const out = {};
  for (const id of unique) {
    // sequential to be gentle on nether
    // eslint-disable-next-line no-await-in-loop
    out[id] = await resolveSpell(id, locale);
  }
  return out;
}

function renderSpellChip(meta, { medium = false, locale = 0 } = {}) {
  if (!meta) return '';
  const { wowheadEntityUrl, wowheadDataAttr } = require('./wow-news-wowhead');
  const icon = medium ? meta.iconUrlMed : meta.iconUrl;
  // Defensive: never emit [Untranslated] form into HTML (BB leftover strip would empty it)
  const displayName = normalizeSpellDisplayName(meta.name) || `Spell #${meta.id || ''}`;
  const name = escapeHtml(displayName);
  const href = wowheadEntityUrl('spell', meta.id, locale);
  const dw = wowheadDataAttr('spell', meta.id, locale);
  // Single-line inline link (no box, no whitespace that forces line breaks)
  return `<a class="news-spell" href="${href}" data-wowhead="${dw}" data-spell-id="${meta.id}" data-spell-name="${name}" data-spell-icon="${escapeHtml(meta.icon)}" target="_blank" rel="noopener noreferrer"><img class="news-spell__icon" src="${escapeHtml(icon)}" alt="" width="14" height="14" loading="lazy" decoding="async" referrerpolicy="no-referrer"><span class="news-spell__name">${name}</span></a>`;
}

function escapeHtml(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

module.exports = {
  resolveSpell,
  resolveSpells,
  renderSpellChip,
  normalizeSpellDisplayName,
  ICON_BASE
};
