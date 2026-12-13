'use strict';
/**
 * 2026-10-28 news-items-design — generic corrections to object blocks, on display (displayBody),
 * for ALL cached articles (no data/ rewriting).
 *  1. nested tabs (details.news-tab in the .news-tab__body of the previous one) → moved back to siblings;
 *  2. duplicate title (h2-h4 at tab header = <summary> text) → class news-heading--dup (hidden
 *     visually, the id remains a valid anchor for the summary);
 *  3. empty field (…__v without text or image) → the key/value line is removed (never « Achievement : » empty);
 *  4. tables / lists of objects → classes news-table--items / news-list--items (+ previous title
 *     news-heading--items), data-label on cells (mobile), news-td--item on smart cells,
 *     news-list__lead on the head link of a line without a bullet, icons small → medium (clear in 20-28 px);
 *  5. Mistranslated column header (« armure Slot ») → « Emplacement ».
 * Identical output (same string) if no trigger is present in the HTML.
 */
const TRIGGER = /news-tab\b|news-wh-item\b|__v"/;

let lib = null;
let loadFailed = false; // require failure remembered: a single error (logged by the caller), then unchanged HTML without retrying
function load() {
  if (lib) return lib;
  try {
    // htmlparser2 / domutils / dom-serializer: sanitize-html dependencies (already installed)
    lib = { ...require('htmlparser2'), DU: require('domutils'), render: require('dom-serializer').default || require('dom-serializer') };
  } catch (e) {
    loadFailed = true;
    throw e;
  }
  return lib;
}

const cls = (e) => ((e && e.attribs && e.attribs.class) || '').split(/\s+/).filter(Boolean);
const hasCls = (e, c) => cls(e).includes(c);
const addCls = (e, c) => { if (!hasCls(e, c)) e.attribs.class = (cls(e).concat(c)).join(' '); };
const isTag = (e) => e && e.type === 'tag';
const kids = (e) => (e.children || []).filter(isTag);
const isBlank = (n) => n.type === 'text' && !n.data.trim();
const norm = (s) => String(s || '').replace(/\s+/g, ' ').trim().toLowerCase();

function textOf(DU, e) { return DU.textContent(e).replace(/\s+/g, ' ').trim(); }
function hasMedia(DU, e) { return !!DU.findOne((x) => x.name === 'img' || x.name === 'svg' || x.name === 'iframe', [e], true); }

function unnestTabs(DU, doc) {
  let n = 0;
  for (let guard = 0; guard < 50; guard++) {
    const inner = DU.findOne((e) => e.name === 'details' && hasCls(e, 'news-tab') && hasCls(e.parent, 'news-tab__body')
      && e.parent.parent && e.parent.parent.name === 'details', doc.children, true);
    if (!inner) break;
    const body = inner.parent, outer = body.parent;
    const sibs = body.children.slice(body.children.indexOf(inner));
    // only if everything that follows is a tab (otherwise ambiguous structure: we don't touch)
    if (!sibs.every((s) => isBlank(s) || (s.name === 'details' && hasCls(s, 'news-tab')))) break;
    let after = outer;
    for (const s of sibs) { DU.removeElement(s); if (isTag(s)) { DU.append(after, s); after = s; n++; } }
  }
  return n;
}

function markDupHeadings(DU, doc) {
  let n = 0;
  for (const d of DU.findAll((e) => e.name === 'details', doc.children)) {
    const sm = kids(d).find((e) => e.name === 'summary');
    const body = kids(d).find((e) => e.name !== 'summary');
    if (!sm || !body) continue;
    const first = (body.children || []).find((x) => isTag(x) || (x.type === 'text' && x.data.trim()));
    if (first && isTag(first) && /^h[2-4]$/.test(first.name) && norm(textOf(DU, first)) === norm(textOf(DU, sm))) {
      addCls(first, 'news-heading--dup'); n++;
    }
  }
  return n;
}

function dropEmptyFields(DU, doc) {
  let n = 0;
  for (const v of DU.findAll((e) => cls(e).some((c) => /__(v|value|val)$/.test(c)), doc.children)) {
    if (textOf(DU, v) || hasMedia(DU, v)) continue;
    const row = v.parent;
    const k = v.prev && isTag(v.prev) && cls(v.prev).some((c) => /__(k|key|label)$/.test(c)) ? v.prev : null;
    // line <li> = only key + empty value → we remove the line; otherwise we remove the key/value pair
    if (row && row.name === 'li' && textOf(DU, row) === (k ? textOf(DU, k) : '')) DU.removeElement(row);
    else { if (k) DU.removeElement(k); DU.removeElement(v); }
    n++;
  }
  return n;
}

function chipLead(li) {
  // li whose first content is an item bullet (a.news-wh-item or strong > a.news-wh-item)
  const first = (li.children || []).find((x) => isTag(x) || (x.type === 'text' && x.data.trim()));
  if (!first || !isTag(first)) return false;
  if (hasCls(first, 'news-wh-item')) return true;
  if (first.name === 'strong' || first.name === 'b') {
    const f2 = (first.children || []).find((x) => isTag(x) || (x.type === 'text' && x.data.trim()));
    return !!(f2 && isTag(f2) && hasCls(f2, 'news-wh-item'));
  }
  return false;
}

function upIcons(DU, root) {
  for (const img of DU.findAll((e) => e.name === 'img' && hasCls(e, 'news-wh-item__icon'), [root])) {
    if (img.attribs.src && /\/images\/wow\/icons\/small\//.test(img.attribs.src)) {
      img.attribs.src = img.attribs.src.replace('/icons/small/', '/icons/medium/');
    }
  }
}

function markItemBlocks(DU, doc) {
  let n = 0;
  for (const t of DU.findAll((e) => e.name === 'table', doc.children)) {
    const tbody = kids(t).find((e) => e.name === 'tbody') || t;
    if (!DU.findOne((e) => hasCls(e, 'news-wh-item'), [tbody], true)) continue;
    addCls(t, 'news-table--items'); n++;
    const head = DU.findOne((e) => e.name === 'thead', [t], true);
    const labels = head ? DU.findAll((e) => e.name === 'th', [head]).map((th) => {
      if (/^(armure|armor)\s+slot$/i.test(textOf(DU, th))) {
        // replaces the single text node while keeping the envelope (<strong>…)
        const hit = DU.filter((c) => c.type === 'text' && /(armure|armor)\s+slot/i.test(c.data), [th], true)[0];
        if (hit) hit.data = hit.data.replace(/(armure|armor)\s+slot/i, 'Emplacement');
      }
      return textOf(DU, th);
    }) : [];
    if (labels.length) {
      for (const tr of DU.findAll((e) => e.name === 'tr', [tbody])) {
        kids(tr).filter((c) => c.name === 'td').forEach((td, i) => { if (labels[i] && !td.attribs['data-label']) td.attribs['data-label'] = labels[i]; });
      }
    }
    // cell containing a bullet: class placed here so that the CSS does not need :has()
    for (const td of DU.findAll((e) => e.name === 'td', [tbody])) {
      if (DU.findOne((e) => hasCls(e, 'news-wh-item'), [td], true)) addCls(td, 'news-td--item');
    }
    upIcons(DU, t);
  }
  for (const ul of DU.findAll((e) => (e.name === 'ul' || e.name === 'ol'), doc.children)) {
    const lis = kids(ul).filter((e) => e.name === 'li');
    const lead = lis.filter(chipLead).length;
    if (lis.length < 2 || lead < 2 || lead * 2 < lis.length) continue;
    if (ul.parent && hasCls(ul.parent, 'news-decor-tip')) continue;
    addCls(ul, 'news-list--items'); n++;
    let prev = ul.prev; while (prev && isBlank(prev)) prev = prev.prev;
    if (prev && isTag(prev) && /^h[2-4]$/.test(prev.name)) addCls(prev, 'news-heading--items');
    // mixed list: line without bullets whose first content is a link (shop offer, etc.) → aligned with bullets
    for (const li of lis) {
      if (chipLead(li)) continue;
      const first = (li.children || []).find((x) => isTag(x) || (x.type === 'text' && x.data.trim()));
      if (first && isTag(first) && first.name === 'a') addCls(first, 'news-list__lead');
    }
    upIcons(DU, ul);
  }
  return n;
}

/** Wrap Mythic/Mythique + sibling news-list-block uls into .news-loot-cols. */
function wrapLootColumns(html) {
  const src = String(html || '');
  if (!/news-list-block/.test(src) || /news-loot-cols/.test(src)) return src;
  return src.replace(
    /(<div(?:\s+class="news-loot-diff")?>\s*<strong>\s*(?:Mythique|Mythic)\s*<\/strong>\s*<\/div>\s*)((?:(?:<div>\s*)?<ul class="news-list-block[^"]*">[\s\S]*?<\/ul>(?:\s*<\/div>)?\s*){2,})/gi,
    (_, label, lists) => {
      const uls = lists.match(/<ul class="news-list-block[^"]*">[\s\S]*?<\/ul>/gi) || [];
      if (uls.length < 2) return label + lists;
      const cols = uls.slice(0, 2).map((u) => `<div class="news-loot-col">${u}</div>`).join('');
      const rest = uls.slice(2).join('');
      return `${label}<div class="news-loot-cols">${cols}</div>${rest}`;
    }
  );
}

function fixNewsBlocks(html, stats) {
  const src = String(html || '');
  if (loadFailed || !TRIGGER.test(src)) return wrapLootColumns(src);
  const { parseDocument, DU, render } = load();
  const doc = parseDocument(src, { decodeEntities: false });
  const s = {
    unnested: unnestTabs(DU, doc),
    dupHeadings: markDupHeadings(DU, doc),
    emptyFields: dropEmptyFields(DU, doc),
    itemBlocks: markItemBlocks(DU, doc),
  };
  if (stats) Object.assign(stats, s);
  let out = src;
  if (s.unnested || s.dupHeadings || s.emptyFields || s.itemBlocks) {
    out = render(doc, { decodeEntities: false, encodeEntities: false, selfClosingTags: true });
  }
  return wrapLootColumns(out);
}

/**
 * 2026-11-03 news-currency-icons — Wowhead-style in-game currencies, on display (all cached articles,
 * no rewriting of data/). Detection by the link Wowhead currency=ID (a.news-entity--currency
 * data-currency-id, set by the generator from the BB [currency=ID amount=N]), never by the name.
 *  - amount (data-currency-amount, or number pasted just before the link: « Coût : 800 [lien] ») →
 *    « 800 » + single icon; the name remains in the link, visually hidden (screen readers, tooltip
 *    Wowhead power.js via data-wowhead, title as backup) and redisplayed if the icon does not load;
 *  - without amount → icon + name (like Wowhead).
 * Icon = data/wow-entity-cache.json (currency:ID:locale keys, filled by the generator via nether),
 * otherwise the nether statement below (news currencies already cached as of 2026-11-03). Unknown icon or
 * invalid icon name → unchanged link (text only). URL accepted: https://wow.zamimg.com/…/(small|medium)/X.jpg (medium 36 px served, displayed in 24 px)
 * only. Injected text (alt, title) escaped.
 */
const fs = require('fs');
const path = require('path');

const CURRENCY_ICON_SEED = {
  1166: 'pvecurrency-justice',
  2032: 'tradingpostcurrency',
  3028: 'inv_10_blacksmithing_consumable_key_color1',
  3310: 'inv_gizmo_hardenedadamantitetube',
  3316: 'inv_112_raidtrinkets_voidprism',
  3418: 'inv_1205_voidforge_fluctuatingvoidcores_green',
};
const ENTITY_CACHE = path.join(__dirname, '../data/wow-entity-cache.json');
const ICON_NAME_RE = /^[a-z0-9_-]{1,120}$/;
const ICON_URL_RE = /^https:\/\/wow\.zamimg\.com\/images\/wow\/icons\/(?:small|medium)\/[a-z0-9_-]{1,120}\.jpg$/;
const CACHE_CHECK_MS = 60000;
let curIcons = {};
let curMtime = -1;
let curChecked = 0;

function refreshCurrencyIcons() {
  const now = Date.now();
  if (now - curChecked < CACHE_CHECK_MS) return;
  curChecked = now;
  try {
    const mt = fs.statSync(ENTITY_CACHE).mtimeMs;
    if (mt === curMtime) return;
    const raw = JSON.parse(fs.readFileSync(ENTITY_CACHE, 'utf8')) || {};
    const map = {};
    for (const k of Object.keys(raw)) {
      const m = /^currency:(\d{1,9}):(\d{1,2})$/.exec(k);
      if (!m) continue;
      const icon = String((raw[k] && raw[k].icon) || '').toLowerCase().replace(/\.jpg$/, '');
      if (!ICON_NAME_RE.test(icon)) continue;
      if (!map[m[1]] || m[2] === '0') map[m[1]] = icon;
    }
    curIcons = map;
    curMtime = mt;
  } catch {
    /* cache missing or being written: previous card retained */
  }
}

function currencyIconUrl(id) {
  refreshCurrencyIcons();
  const icon = curIcons[id] || CURRENCY_ICON_SEED[id] || '';
  if (!ICON_NAME_RE.test(icon)) return '';
  const url = `https://wow.zamimg.com/images/wow/icons/medium/${icon}.jpg`; // 2026-11-03 icons-24 : medium (36 px) net en 24 px
  return ICON_URL_RE.test(url) ? url : '';
}

const decodeText = (s) => String(s || '')
  .replace(/<[^<>]*>/g, '')
  .replace(/&nbsp;|&#160;/gi, ' ')
  .replace(/&quot;|&#34;/gi, '"').replace(/&#39;|&#x27;|&apos;/gi, "'")
  .replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').replace(/&amp;/gi, '&')
  .replace(/\s+/g, ' ').trim();
const escAttr = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
  .replace(/</g, '&lt;').replace(/>/g, '&gt;');

// [edge][number][spaces]<a … news-entity--currency …>…</a> ; the number (optional) must be pasted into the link
const CURRENCY_RE = /(?:(^|[\s>(:;\u00a0\u202f])(\d{1,3}(?:[\u00a0\u202f ,.]\d{3})+|\d{1,9})((?:[ \t\u00a0\u202f]|&nbsp;|&#160;|&#8239;)*))?(<a\b[^<>]*\bnews-entity--currency\b[^<>]*>)([\s\S]*?)<\/a>/gi;

function iconizeCurrencies(html, stats) {
  const src = String(html || '');
  if (!/news-entity--currency\b/.test(src)) return src;
  let n = 0;
  const out = src.replace(CURRENCY_RE, (full, edge, num, gap, open, inner, offset) => {
    if (/\bnews-entity--currency-icon\b|<img\b/i.test(open + inner)) return full;
    const id = (open.match(/\bdata-currency-id="(\d{1,9})"/) || [])[1];
    const url = id ? currencyIconUrl(id) : '';
    if (!url) return full;
    const nameM = inner.match(/<span class="news-entity__name">([\s\S]*?)<\/span>/i);
    const amtM = inner.match(/<span class="news-entity__amount">([\s\S]*?)<\/span>/i);
    const name = decodeText(nameM ? nameM[1] : inner.replace(/<span class="news-entity__amount">[\s\S]*?<\/span>/i, ''));
    if (!name) return full;
    let amount = amtM ? decodeText(amtM[1]) : '';
    let lead = '';
    // number preceded by a closing tag (« <ins>1</ins>75 », price diff): fragment, left as is
    const fragment = num != null && edge === '>' && /<\/[a-z][a-z0-9]*\s*>$/i.test(src.slice(0, offset + 1));
    if (num == null) lead = '';
    else if (amount || fragment) lead = edge + num + gap; // amount already in the link / fragment: unchanged text
    else { lead = edge; amount = num.replace(/ /g, '\u00a0'); }
    const cls = amount ? 'news-entity--currency-icon news-entity--currency-amt' : 'news-entity--currency-icon';
    let a = open.replace(/\bclass="([^"]*)"/, (m0, c) => `class="${c} ${cls}"`);
    if (!/\stitle="/.test(a)) a = a.replace(/>$/, ` title="${escAttr(name)}">`);
    const img = `<img class="news-entity__icon news-entity__icon--currency" src="${url}" alt="${escAttr(name)}"`
      + ' width="24" height="24" loading="lazy" decoding="async" referrerpolicy="no-referrer">';
    const nameHtml = `<span class="news-entity__name">${escAttr(name)}</span>`;
    n++;
    return amount
      ? `${lead}${a}<span class="news-entity__amount">${escAttr(amount)}</span>${img}${nameHtml}</a>`
      : `${lead}${a}${img}${nameHtml}</a>`;
  });
  if (stats) stats.currencyIcons = n;
  return n ? out : src;
}

module.exports = { fixNewsBlocks, iconizeCurrencies, wrapLootColumns };
