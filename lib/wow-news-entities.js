/**
 * Resolve Wowhead entity BB tags ([item], [npc], …) via nether tooltip API + page Gatherer names.
 */
const fs = require('fs');
const path = require('path');
const https = require('https');

const CACHE_PATH = path.join(__dirname, '../data/wow-entity-cache.json');
const ICON_BASE = 'https://wow.zamimg.com/images/wow/icons/small';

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

function fetchJson(url, timeoutMs = 12000, redirectLeft = 5) {
  return new Promise((resolve) => {
    const req = https.get(
      url,
      { headers: { 'User-Agent': 'guez.io-wow-news/1.1', Accept: 'application/json' } },
      (res) => {
        // Nether redirects tooltip/mount/ID → tooltip/item/… (mounts are item-backed)
        if (
          redirectLeft > 0
          && res.statusCode >= 301
          && res.statusCode <= 308
          && res.headers.location
        ) {
          res.resume();
          let next;
          try {
            next = new URL(res.headers.location, url).href;
          } catch {
            resolve({ ok: false, data: null });
            return;
          }
          resolve(fetchJson(next, timeoutMs, redirectLeft - 1));
          return;
        }
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          try {
            resolve({
              ok: res.statusCode === 200,
              data: JSON.parse(Buffer.concat(chunks).toString('utf8'))
            });
          } catch {
            resolve({ ok: false, data: null });
          }
        });
      }
    );
    req.setTimeout(timeoutMs, () => {
      req.destroy();
      resolve({ ok: false, data: null });
    });
    req.on('error', () => resolve({ ok: false, data: null }));
  });
}

function escapeHtml(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function escapeAttr(s) {
  return escapeHtml(s).replace(/'/g, '&#39;');
}

/**
 * Parse WH.Gatherer.addData payloads for name_enus / name maps.
 * Used for currency, titles, factions that lack a reliable tooltip API.
 */
function extractGathererNames(pageHtml) {
  const out = {
    item: {},
    currency: {},
    title: {},
    npc: {},
    faction: {},
    object: {},
    quest: {},
    decor: {},
    storyline: {},
    npcModels: {},
    npcDataEnv: {},
    other: {}
  };
  const src = String(pageHtml || '');
  // "1234":{"name_enus":"Foo"} or "name":"Foo"
  const re = /"(\d+)"\s*:\s*\{([^{}]{0,400})\}/g;
  let m;
  while ((m = re.exec(src))) {
    const id = m[1];
    const body = m[2];
    const nameM =
      body.match(/"name_enus"\s*:\s*"((?:\\.|[^"\\])*)"/)
      || body.match(/"name"\s*:\s*"((?:\\.|[^"\\])*)"/);
    if (!nameM) continue;
    let name = nameM[1]
      .replace(/\\u([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
      .replace(/\\"/g, '"')
      .replace(/\\\\/g, '\\');
    // Titles often use "%s" placeholder
    name = name.replace(/\s*%s\s*/g, ' ').trim();
    if (!name) continue;
    // Heuristic type from nearby context (last 80 chars before match)
    const pre = src.slice(Math.max(0, m.index - 120), m.index);
    if (/currency|Crest|Mana-Crystal|Coffer/i.test(pre + body) || /addData\(\s*17\b/.test(pre)) {
      out.currency[id] = name;
    } else if (/quest|addData\(\s*5\b/i.test(pre + body)) {
      // WH.Gatherer type 5 = quest (not world object)
      out.quest[id] = name;
      out.other[id] = name;
    } else if (
      /object|gameobject|addData\(\s*2\b/i.test(pre + body)
      || /Canopic|Bauble|Shell|Satchel|Reliquary|Chest|Crate|Jar/i.test(name)
    ) {
      // World objects (chests, jars, etc.) — also kept in other for fallback
      out.object[id] = name;
      out.other[id] = name;
    } else if (/title|addData\(\s*11\b|%s/i.test(pre + body) || /Snake Eater|the\s/i.test(name)) {
      // loose — also store in other
      if (/%s/.test(nameM[1]) || /addData\(\s*\d+\s*,\s*\d+\s*,\s*\{\s*"\d+"\s*:\s*\{\s*"name_enus"/.test(pre)) {
        out.title[id] = name;
      }
      out.other[id] = name;
    } else {
      out.other[id] = name;
    }
  }

  // More reliable: type-coded Gatherer blocks
  // WH.Gatherer.addData(TYPE, locale, {…})
  const blockRe = /WH\.Gatherer\.addData\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\{[\s\S]*?\})\s*\)\s*;/g;
  let bm;
  while ((bm = blockRe.exec(src))) {
    const type = Number(bm[1]);
    const blockEnv = Number(bm[2]);
    const jsonStr = bm[3];
    let data;
    try {
      data = JSON.parse(jsonStr);
    } catch {
      continue;
    }
    // WH.Gatherer types: 1=npc, 2=object, 3=item, 5=quest, 8=faction, 11=title, 17=currency, 44=storyline, 201=decor
    const bucket =
      type === 3
        ? 'item'
        : type === 1
          ? 'npc'
          : type === 2
            ? 'object'
            : type === 5
              ? 'quest'
              : type === 17
                ? 'currency'
                : type === 11
                  ? 'title'
                  : type === 8
                    ? 'faction'
                    : type === 44
                      ? 'storyline'
                      : type === 201
                        ? 'decor'
                        : 'other';
    for (const [id, val] of Object.entries(data || {})) {
      if (!val || typeof val !== 'object') continue;
      // Battle pets: type 1 carries displayId `model`. On EN news pages the
      // second addData argument is the dataEnv (2 = PTR), not a locale.
      if (type === 1) {
        const model = Number(val.model);
        if (Number.isFinite(model) && model > 0 && out.npcModels[id] == null) {
          out.npcModels[id] = model;
        }
        if (Number.isFinite(blockEnv) && out.npcDataEnv[id] == null) {
          out.npcDataEnv[id] = blockEnv;
        }
      }
      let name = val.name_enus || val.name || val.name_frfr || '';
      if (typeof name !== 'string' || !name) continue;
      name = name.replace(/\s*%s\s*/g, ' ').trim();
      if (!out[bucket]) out[bucket] = {};
      if (!out[bucket][id]) out[bucket][id] = name;
      if (!out.other[id]) out.other[id] = name;
    }
  }

  return out;
}

/**
 * Nether tooltip dataEnv:
 * 1=live, 2=ptr, 10=ptr2 (e.g. 12.1.5), 15=mists…
 * Midnight achievements often only resolve on dataEnv=2; patch .5 loot on 10.
 */
function dataEnvsForKind(kind) {
  if (kind === 'achievement') return [2, 10, 1, 0];
  // Mounts in patch .5 news are often ptr2-only (dataEnv=10)
  if (kind === 'mount') return [10, 2, 1, 0];
  return [1, 2, 10, 0];
}

/** Wowhead FR (locale=2) returns name "Inconnu" + empty tooltip when the entity is untranslated. */
function isPlaceholderNetherName(name) {
  const n = String(name || '').trim();
  if (!n) return true;
  return /^(inconnu|unknown)$/i.test(n);
}

/** PTR FR often wraps untranslated strings as [Name] — strip for display chips. */
function normalizeEntityDisplayName(name) {
  let n = String(name || '').trim();
  for (let i = 0; i < 3; i += 1) {
    const m = n.match(/^\[([^\]]+)\]$/);
    if (!m) break;
    n = String(m[1] || '').trim();
  }
  return n;
}

function isUsableNetherPayload(data) {
  return !!(data && !isPlaceholderNetherName(data.name));
}

async function resolveNetherEntity(kind, id, locale = 0) {
  const cleanId = String(id || '').replace(/\D/g, '');
  if (!cleanId) return null;
  const loc = Number(locale) || 0;
  const cache = loadCache();
  const key = `${kind}:${cleanId}:${loc}`;
  // Prefer cached entry with icon when available; re-fetch if achievement lacks icon
  // or if we never recorded which dataEnv worked (needed for inline PTR2 tips).
  if (
    cache[key]?.name
    && !isPlaceholderNetherName(cache[key].name)
    && (cache[key].icon || kind !== 'achievement')
    && cache[key].dataEnv != null
  ) {
    return {
      id: cleanId,
      kind,
      name: normalizeEntityDisplayName(cache[key].name) || cache[key].name,
      icon: cache[key].icon || null,
      quality: cache[key].quality,
      dataEnv: cache[key].dataEnv,
      tooltipHtml: cache[key].tooltipHtml || null
    };
  }

  let data = null;
  let usedEnv = null;
  for (const dataEnv of dataEnvsForKind(kind)) {
    const url = `https://nether.wowhead.com/tooltip/${kind}/${cleanId}?dataEnv=${dataEnv}&locale=${loc}`;
    // eslint-disable-next-line no-await-in-loop
    const res = await fetchJson(url);
    if (res.ok && isUsableNetherPayload(res.data)) {
      data = res.data;
      usedEnv = dataEnv;
      break;
    }
  }
  if (!isUsableNetherPayload(data)) {
    if (loc !== 0) return resolveNetherEntity(kind, cleanId, 0);
    return null;
  }

  const icon = data.icon
    ? String(data.icon).replace(/\.jpg$/i, '')
    : null;
  const entry = {
    name: data.name,
    icon,
    quality: data.quality,
    dataEnv: usedEnv,
    tooltipHtml: typeof data.tooltip === 'string' ? data.tooltip : null,
    cachedAt: Date.now()
  };
  cache[key] = entry;
  memCache = cache;
  saveCache();

  return {
    id: cleanId,
    kind,
    name: normalizeEntityDisplayName(entry.name) || entry.name,
    icon: entry.icon,
    quality: entry.quality,
    dataEnv: entry.dataEnv,
    tooltipHtml: entry.tooltipHtml
  };
}

async function resolveItems(ids, locale = 0) {
  const unique = [...new Set((ids || []).map((x) => String(x).replace(/\D/g, '')).filter(Boolean))];
  const out = {};
  for (const id of unique) {
    // eslint-disable-next-line no-await-in-loop
    out[id] = await resolveNetherEntity('item', id, locale);
  }
  return out;
}

async function resolveNpcs(ids, locale = 0) {
  const unique = [...new Set((ids || []).map((x) => String(x).replace(/\D/g, '')).filter(Boolean))];
  const out = {};
  for (const id of unique) {
    // eslint-disable-next-line no-await-in-loop
    out[id] = await resolveNetherEntity('npc', id, locale);
  }
  return out;
}

async function resolveAchievements(ids, locale = 0) {
  const unique = [...new Set((ids || []).map((x) => String(x).replace(/\D/g, '')).filter(Boolean))];
  const out = {};
  for (const id of unique) {
    // eslint-disable-next-line no-await-in-loop
    out[id] = await resolveNetherEntity('achievement', id, locale);
  }
  return out;
}

async function resolveQuests(ids, locale = 0) {
  const unique = [...new Set((ids || []).map((x) => String(x).replace(/\D/g, '')).filter(Boolean))];
  const out = {};
  for (const id of unique) {
    // eslint-disable-next-line no-await-in-loop
    out[id] = await resolveNetherEntity('quest', id, locale);
  }
  return out;
}

async function resolveDecors(ids, locale = 0) {
  const unique = [...new Set((ids || []).map((x) => String(x).replace(/\D/g, '')).filter(Boolean))];
  const out = {};
  for (const id of unique) {
    // eslint-disable-next-line no-await-in-loop
    out[id] = await resolveNetherEntity('decor', id, locale);
  }
  return out;
}

async function resolveMounts(ids, locale = 0) {
  const unique = [...new Set((ids || []).map((x) => String(x).replace(/\D/g, '')).filter(Boolean))];
  const out = {};
  for (const id of unique) {
    // eslint-disable-next-line no-await-in-loop
    out[id] = await resolveNetherEntity('mount', id, locale);
  }
  return out;
}

/**
 * Re-label existing decor chips to the given locale (EN chips often survive FR translate).
 */
async function syncDecorChipsToLocale(html, locale = 2) {
  let out = String(html || '');
  const ids = [...out.matchAll(/\bdata-decor-id="(\d+)"/gi)].map((m) => m[1]);
  if (!ids.length) return out;
  const meta = await resolveDecors(ids, locale);
  return out.replace(
    /<a\b[^>]*\bnews-entity--decor\b[^>]*>[\s\S]*?<\/a>/gi,
    (full) => {
      const idM = full.match(/\bdata-decor-id="(\d+)"/i);
      if (!idM) return full;
      const id = idM[1];
      const row = meta[id];
      if (!row || !row.name) return full;
      return renderDecorLink(row, id, { locale });
    }
  );
}

/**
 * Re-label existing mount chips to the given locale.
 */
async function syncMountChipsToLocale(html, locale = 2) {
  let out = String(html || '');
  const ids = [...out.matchAll(/\bdata-mount-id="(\d+)"/gi)].map((m) => m[1]);
  if (!ids.length) return out;
  const meta = await resolveMounts(ids, locale);
  return out.replace(
    /<a\b[^>]*\bnews-entity--mount\b[^>]*>[\s\S]*?<\/a>/gi,
    (full) => {
      const idM = full.match(/\bdata-mount-id="(\d+)"/i);
      if (!idM) return full;
      const id = idM[1];
      const row = meta[id];
      if (!row || !row.name) return full;
      const envM = full.match(/\bdata-mount-env="(\d+)"/i);
      const dataEnv =
        row.dataEnv != null
          ? row.dataEnv
          : envM
            ? Number(envM[1])
            : null;
      return renderMountLink({ ...row, dataEnv }, id, { locale, dataEnv });
    }
  );
}

/**
 * Housing decor chip (icon + name). Wowhead BB: [decor=15153] / [decor=15153 card].
 */
function renderDecorLink(meta, idFallback, opts = {}) {
  const { wowheadEntityUrl, wowheadDataAttr } = require('./wow-news-wowhead');
  const id = (meta && meta.id) || idFallback;
  const locale = opts.locale != null ? opts.locale : meta?.locale;
  const name = (meta && meta.name) || `Decor #${id}`;
  const iconName = meta && meta.icon ? String(meta.icon).replace(/\.jpg$/i, '') : '';
  const icon = iconName
    ? `<img class="news-entity__icon" src="${escapeAttr(`${ICON_BASE}/${iconName}.jpg`)}" alt="" width="14" height="14" loading="lazy" decoding="async" referrerpolicy="no-referrer">`
    : '';
  const href = wowheadEntityUrl('decor', id, locale);
  const dw = wowheadDataAttr('decor', id, locale);
  return `<a class="news-entity news-entity--decor" href="${href}" data-wowhead="${dw}" data-decor-id="${id}" target="_blank" rel="noopener noreferrer">${icon}<span class="news-entity__name">${escapeHtml(name)}</span></a>`;
}

/**
 * Square model portrait used by Wowhead battle-pet cards.
 * Folder is displayId % 256. PTR pets (dataEnv 2 / 10) live under /ptr/.
 */
function battlePetPortraitUrl(modelId, dataEnv) {
  const model = Number(modelId);
  if (!Number.isFinite(model) || model <= 0) return '';
  const folder = ((model % 256) + 256) % 256;
  const env = Number(dataEnv);
  const branch = env === 1 || env === 0 ? 'live' : 'ptr';
  return `https://wow.zamimg.com/modelviewer/${branch}/webthumbs/npc/${folder}/${model}.jpg`;
}

/**
 * Wowhead `[battle-pet=ID card]` is a real model card (not a 14px chip).
 * Nether has the NPC name but not the displayId; `model` comes from Gatherer type 1.
 */
function renderBattlePetCard(meta, idFallback, opts = {}) {
  const { wowheadEntityUrl, wowheadDataAttr } = require('./wow-news-wowhead');
  const id = (meta && meta.id) || idFallback;
  const locale = opts.locale != null ? opts.locale : meta?.locale;
  const dataEnv =
    opts.dataEnv != null
      ? Number(opts.dataEnv)
      : meta?.dataEnv != null
        ? Number(meta.dataEnv)
        : 2;
  const name =
    normalizeEntityDisplayName(meta && meta.name)
    || (meta && meta.name)
    || (Number(locale) === 2 ? `Mascotte #${id}` : `Battle Pet #${id}`);
  const model = meta && meta.model != null ? Number(meta.model) : null;
  const portrait = (meta && meta.portrait) || battlePetPortraitUrl(model, dataEnv);
  const img = portrait
    ? `<img class="news-pet-card__portrait" src="${escapeAttr(portrait)}" alt="" width="112" height="112" loading="lazy" decoding="async" referrerpolicy="no-referrer">`
    : '';
  const href = wowheadEntityUrl('npc', id, locale, dataEnv);
  const dw = wowheadDataAttr('npc', id, locale, dataEnv);
  const modelAttr =
    Number.isFinite(model) && model > 0
      ? ` data-pet-model="${escapeAttr(String(model))}"`
      : '';
  const envAttr = Number.isFinite(Number(dataEnv))
    ? ` data-pet-env="${escapeAttr(String(dataEnv))}"`
    : '';
  return (
    `<a class="news-pet-card" href="${escapeAttr(href)}" data-wowhead="${escapeAttr(dw)}"`
    + ` data-npc-id="${escapeAttr(String(id))}"${modelAttr}${envAttr}`
    + ` target="_blank" rel="noopener noreferrer">`
    + `${img}<span class="news-pet-card__name">${escapeHtml(name)}</span></a>`
  );
}

/**
 * Mount chip (icon + name). Wowhead BB: [mount=3138] / [mount=3138 card site=ptr2].
 * WH.Tooltips.replaceWithTooltip has no mount card config — chip + hover only.
 */
function renderMountLink(meta, idFallback, opts = {}) {
  const { wowheadEntityUrl, wowheadDataAttr } = require('./wow-news-wowhead');
  const id = (meta && meta.id) || idFallback;
  const locale = opts.locale != null ? opts.locale : meta?.locale;
  const dataEnv =
    opts.dataEnv != null
      ? Number(opts.dataEnv)
      : meta?.dataEnv != null
        ? Number(meta.dataEnv)
        : null;
  const name =
    normalizeEntityDisplayName(meta && meta.name) || (meta && meta.name) || `Mount #${id}`;
  const iconName = meta && meta.icon ? String(meta.icon).replace(/\.jpg$/i, '') : '';
  const icon = iconName
    ? `<img class="news-entity__icon" src="${escapeAttr(`${ICON_BASE}/${iconName}.jpg`)}" alt="" width="14" height="14" loading="lazy" decoding="async" referrerpolicy="no-referrer">`
    : '';
  const q =
    meta && meta.quality != null && String(meta.quality).trim() !== ''
      ? ` news-entity--q${meta.quality}`
      : '';
  const href = wowheadEntityUrl('mount', id, locale, dataEnv);
  const dw = wowheadDataAttr('mount', id, locale, dataEnv);
  const envAttr =
    dataEnv != null && !Number.isNaN(dataEnv)
      ? ` data-mount-env="${escapeAttr(String(dataEnv))}"`
      : '';
  return (
    `<a class="news-entity news-entity--mount${q}" href="${href}" data-wowhead="${dw}"`
    + ` data-mount-id="${id}"${envAttr} target="_blank" rel="noopener noreferrer">`
    + `${icon}<span class="news-entity__name">${escapeHtml(name)}</span></a>`
  );
}

/**
 * Inline Wowhead item chip (icon + name).
 * Class prefix `news-wh-item` — must NOT use `news-item` (reserved for /news list cards).
 */
function renderItemLink(meta, idFallback, opts = {}) {
  const { wowheadEntityUrl, wowheadDataAttr } = require('./wow-news-wowhead');
  const id = meta?.id || idFallback;
  const locale = opts.locale != null ? opts.locale : meta?.locale;
  const name = normalizeEntityDisplayName(meta?.name) || meta?.name || `Item #${id}`;
  const q = meta?.quality != null ? ` news-wh-item--q${meta.quality}` : '';
  const iconOnly = opts.iconOnly === true;
  const icon = meta?.icon
    ? `<img class="news-wh-item__icon" src="${escapeAttr(`${ICON_BASE}/${meta.icon}.jpg`)}" alt="" width="14" height="14" loading="lazy" decoding="async" referrerpolicy="no-referrer">`
    : '';
  const href = wowheadEntityUrl('item', id, locale);
  const dw = wowheadDataAttr('item', id, locale);
  const cls = iconOnly ? `news-wh-item news-wh-item--icon${q}` : `news-wh-item${q}`;
  return `<a class="${cls}" href="${href}" data-wowhead="${dw}" data-item-id="${id}" target="_blank" rel="noopener noreferrer">${icon}<span class="news-wh-item__name">${escapeHtml(name)}</span></a>`;
}

/**
 * Wowhead BB `[item=ID tooltip]` → host filled client-side by WH.Tooltips.replaceWithTooltip
 * (full inline card like wowhead.com news). Chip inside is no-JS / pre-hydrate fallback.
 */
function renderItemTooltipHost(meta, idFallback, opts = {}) {
  const id = (meta && meta.id) || idFallback;
  const locale = opts.locale != null ? opts.locale : meta?.locale != null ? meta.locale : 0;
  // explicit env (BB domain= / post [db=ptr]) wins over the first env the item resolved on
  const dataEnv =
    opts.dataEnv != null
      ? Number(opts.dataEnv)
      : meta?.dataEnv != null
        ? Number(meta.dataEnv)
        : 1;
  const chip = renderItemLink(meta, id, { locale });
  return (
    `<span class="news-tooltip-host" data-wh-type="item" data-wh-id="${escapeAttr(String(id))}"`
    + ` data-wh-env="${escapeAttr(String(dataEnv))}" data-wh-locale="${escapeAttr(String(locale))}">`
    + `${chip}</span>`
  );
}

/**
 * Wowhead BB `[decor=ID tooltip|tooltip-advanced]` → same host as items, filled by
 * power.js with WH.Types.DECOR (inline housing card). Decor chip = no-JS fallback.
 */
function renderDecorTooltipHost(meta, idFallback, opts = {}) {
  const id = (meta && meta.id) || idFallback;
  const locale = opts.locale != null ? opts.locale : meta?.locale != null ? meta.locale : 0;
  const dataEnv = opts.dataEnv != null ? Number(opts.dataEnv) : 1;
  const chip = renderDecorLink(meta, id, { locale });
  return (
    `<span class="news-tooltip-host" data-wh-type="decor" data-wh-id="${escapeAttr(String(id))}"`
    + ` data-wh-env="${escapeAttr(String(dataEnv))}" data-wh-locale="${escapeAttr(String(locale))}">`
    + `${chip}</span>`
  );
}

function renderNpcLink(meta, idFallback, opts = {}) {
  const { wowheadEntityUrl, wowheadDataAttr } = require('./wow-news-wowhead');
  const id = meta?.id || idFallback;
  const locale = opts.locale != null ? opts.locale : meta?.locale;
  const name = meta?.name || `NPC #${id}`;
  const href = wowheadEntityUrl('npc', id, locale);
  const dw = wowheadDataAttr('npc', id, locale);
  return `<a class="news-npc" href="${href}" data-wowhead="${dw}" data-npc-id="${id}" target="_blank" rel="noopener noreferrer">${escapeHtml(name)}</a>`;
}

function renderSimpleEntityLink(kind, id, name, meta = null) {
  const { wowheadEntityUrl, wowheadDataAttr } = require('./wow-news-wowhead');
  const label = (meta && meta.name) || name || `${kind} #${id}`;
  const locale = meta && meta.locale != null ? meta.locale : 0;
  const pathKind =
    kind === 'currency'
      ? 'currency'
      : kind === 'title'
        ? 'title'
        : kind === 'faction'
          ? 'faction'
          : kind === 'achievement'
            ? 'achievement'
            : kind === 'object'
              ? 'object'
              : kind === 'quest'
                ? 'quest'
                : String(kind || 'spell');
  const href = wowheadEntityUrl(pathKind, id, locale);
  const dw = wowheadDataAttr(pathKind, id, locale);
  // Achievements: small icon chip (like spells/items)
  if (kind === 'achievement') {
    return renderAchievementLink(
      meta && typeof meta === 'object'
        ? { id, name: label, icon: meta.icon || null, locale }
        : { id, name: label, icon: null, locale },
      id,
      { locale }
    );
  }
  if (kind === 'currency') {
    const amount = meta && meta.amount != null && String(meta.amount).trim() !== ''
      ? String(meta.amount).replace(/[^\d]/g, '')
      : '';
    const amountAttr = amount ? ` data-currency-amount="${escapeAttr(amount)}"` : '';
    const amountHtml = amount
      ? `<span class="news-entity__amount">${escapeHtml(amount)}</span>`
      : '';
    return (
      `<a class="news-entity news-entity--currency" href="${href}" data-wowhead="${dw}"`
      + ` data-currency-id="${id}"${amountAttr} target="_blank" rel="noopener noreferrer">`
      + `${amountHtml}<span class="news-entity__name">${escapeHtml(label)}</span></a>`
    );
  }
  return `<a class="news-entity news-entity--${escapeAttr(kind)}" href="${href}" data-wowhead="${dw}" data-${escapeAttr(kind)}-id="${id}" target="_blank" rel="noopener noreferrer">${escapeHtml(label)}</a>`;
}

/** Quest link (name from nether tooltip / Gatherer type 5). */
function renderQuestLink(meta, idFallback, opts = {}) {
  const id = (meta && meta.id) || idFallback;
  const name = (meta && meta.name) || `Quest #${id}`;
  const locale = opts.locale != null ? opts.locale : meta?.locale;
  return renderSimpleEntityLink('quest', id, name, { ...(meta || {}), locale });
}

/**
 * Storyline link — Wowhead path is /storyline/slug-ID (not storyline=ID).
 * Names come from Gatherer type 44 / noscript anchors on the news page.
 */
function renderStorylineLink(meta, idFallback, opts = {}) {
  const { wowheadEntityUrl, wowheadDataAttr } = require('./wow-news-wowhead');
  const id = (meta && meta.id) || idFallback;
  const locale = opts.locale != null ? opts.locale : meta?.locale;
  const name = (meta && meta.name) || `Storyline #${id}`;
  const slug =
    (meta && meta.slug)
    || String(name || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .replace(/-\d+$/, '')
    || 'storyline';
  const href =
    (meta && meta.href && /^https?:\/\//i.test(meta.href))
      ? meta.href
      : wowheadEntityUrl('storyline', id, locale, null, { slug });
  const dw = wowheadDataAttr('storyline', id, locale);
  return (
    `<a class="news-entity news-entity--storyline" href="${escapeAttr(href)}"`
    + ` data-wowhead="${escapeAttr(dw)}" data-storyline-id="${escapeAttr(id)}"`
    + ` target="_blank" rel="noopener noreferrer">`
    + `<span class="news-entity__name">${escapeHtml(name)}</span></a>`
  );
}

/**
 * Extract storyline id → {name, slug, href} from a Wowhead news page
 * (Gatherer type 44 + noscript / rendered anchors).
 */
function extractStorylinesFromPage(pageHtml) {
  const map = {};
  const src = String(pageHtml || '');

  const blockRe = /WH\.Gatherer\.addData\(\s*44\s*,\s*\d+\s*,\s*(\{[\s\S]*?\})\s*\)\s*;/g;
  let bm;
  while ((bm = blockRe.exec(src))) {
    let data;
    try {
      data = JSON.parse(bm[1]);
    } catch {
      continue;
    }
    for (const [id, val] of Object.entries(data || {})) {
      if (!val || typeof val !== 'object') continue;
      let name = val.name_enus || val.name || val.name_frfr || '';
      if (typeof name !== 'string' || !name) continue;
      name = name.replace(/\s*%s\s*/g, ' ').trim();
      if (!name) continue;
      if (!map[id]) map[id] = { id, name, slug: null, href: null };
      else if (!map[id].name) map[id].name = name;
    }
  }

  const linkRe =
    /href="((?:https?:\/\/(?:www\.)?wowhead\.com)?(?:\/(?:fr|cn|de|es|mx|pt|ru|ko|tw))?\/storyline\/([a-z0-9-]+)-(\d+))"[^>]*>([^<]{0,120})/gi;
  let m;
  while ((m = linkRe.exec(src))) {
    const hrefPath = m[1];
    const slug = m[2];
    const id = m[3];
    let name = String(m[4] || '').replace(/\s+/g, ' ').trim();
    const href = /^https?:\/\//i.test(hrefPath)
      ? hrefPath
      : `https://www.wowhead.com${hrefPath.startsWith('/') ? '' : '/'}${hrefPath}`;
    if (!map[id]) map[id] = { id, name: name || null, slug, href };
    else {
      if (name && !map[id].name) map[id].name = name;
      map[id].slug = map[id].slug || slug;
      map[id].href = map[id].href || href;
    }
  }

  return map;
}

/**
 * Achievement chip: small icon + name (gold, Wowhead-style).
 */
function renderAchievementLink(meta, idFallback, opts = {}) {
  const { wowheadEntityUrl, wowheadDataAttr } = require('./wow-news-wowhead');
  const id = (meta && meta.id) || idFallback;
  const locale = opts.locale != null ? opts.locale : meta?.locale;
  const name = (meta && meta.name) || `Achievement #${id}`;
  const iconName = meta && meta.icon ? String(meta.icon).replace(/\.jpg$/i, '') : '';
  const icon = iconName
    ? `<img class="news-entity__icon" src="${escapeAttr(`${ICON_BASE}/${iconName}.jpg`)}" alt="" width="14" height="14" loading="lazy" decoding="async" referrerpolicy="no-referrer">`
    : '';
  const href = wowheadEntityUrl('achievement', id, locale);
  const dw = wowheadDataAttr('achievement', id, locale);
  return `<a class="news-entity news-entity--achievement" href="${href}" data-wowhead="${dw}" data-achievement-id="${id}" target="_blank" rel="noopener noreferrer">${icon}<span class="news-entity__name">${escapeHtml(name)}</span></a>`;
}

/**
 * Extract object id → name from rendered page anchors / Gatherer as fallback.
 */
function extractObjectNamesFromPage(pageHtml) {
  const map = {};
  const src = String(pageHtml || '');
  // href="/object=123/cracked-canopic-jar" or full wowhead URL
  const re = /(?:href|data-wowhead)=["'][^"']*object=(\d+)(?:\/([^"'?#\s]+))?[^"']*["'][^>]*>([^<]{0,100})/gi;
  let m;
  while ((m = re.exec(src))) {
    const id = m[1];
    if (map[id]) continue;
    let name = String(m[3] || '').replace(/\s+/g, ' ').trim();
    if (!name || name.length < 2) {
      const slug = String(m[2] || '').replace(/[-_]+/g, ' ').trim();
      if (slug) {
        name = slug.replace(/\b\w/g, (c) => c.toUpperCase());
      }
    }
    if (name) map[id] = name;
  }
  return map;
}

module.exports = {
  extractGathererNames,
  extractObjectNamesFromPage,
  extractStorylinesFromPage,
  resolveItems,
  resolveNpcs,
  resolveAchievements,
  resolveQuests,
  resolveDecors,
  resolveMounts,
  resolveNetherEntity,
  renderItemLink,
  renderItemTooltipHost,
  renderNpcLink,
  renderSimpleEntityLink,
  renderAchievementLink,
  renderQuestLink,
  renderStorylineLink,
  renderDecorLink,
  renderDecorTooltipHost,
  renderMountLink,
  renderBattlePetCard,
  battlePetPortraitUrl,
  syncDecorChipsToLocale,
  syncMountChipsToLocale,
  normalizeEntityDisplayName,
  dataEnvsForKind,
  ICON_BASE
};
