'use strict';
/**
 * Wowhead "gallery cards" parity for /news/:id (added 2026-10-19, article 383450).
 *
 * Wowhead BB `[item=ID card]`, `[mount=ID card]`, `[battle-pet=ID card]` render on
 * wowhead.com as a grid of cards: model thumbnail (zamimg webthumbs, or the Blizzard
 * render for some mounts), name, and a "3D" button (ZamModelViewer, Wowhead-only).
 * The current pipeline turns item/mount cards into 14px chips, so the preview is lost.
 *
 * Also: Wowhead patch-diff vendor lists (`[div class=patch-diff]`, `[ins]`, `[del]`,
 * `[span class="patch-diff-new"]NEW[/span]`) were left as raw `[ins]` BB / bare "NEW",
 * and the bare "NEW" text blocks made the LLM write "Aucune source anglaise fournie…".
 *
 * Wired into the cron pipeline since 2026-10-19 (deploy-v4b): lib/wow-news-fetch.js (enrich),
 * lib/wow-news-translate.js (blocks never sent to the LLM), lib/wow-news-qa.js (audits),
 * server/news-routes.js (display) — plus the noindex preview (/news/preview/:id). See AGENTS.md.
 *
 * Images: thumbnails are hotlinked from wow.zamimg.com (ACAO *, same as pet cards) or
 * render.worldofwarcraft.com; CSP img-src already allows https:. No script added.
 */
const https = require('https');

const ICON_BASE = 'https://wow.zamimg.com/images/wow/icons/medium';

function escapeHtml(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
const escapeAttr = escapeHtml;

/* ------------------------------------------------------------------ */
/* Page data (WH.Gatherer.addData)                                     */
/* ------------------------------------------------------------------ */

function* gathererBlocks(pageHtml) {
  const src = String(pageHtml || '');
  const re = /WH\.Gatherer\.addData\(\s*(\d+)\s*,\s*(\d+)\s*,\s*\{/g;
  let m;
  while ((m = re.exec(src))) {
    // balanced-brace scan (JSON strings may contain braces)
    let i = m.index + m[0].length - 1;
    let depth = 0;
    let inStr = false;
    let start = i;
    for (; i < src.length; i += 1) {
      const c = src[i];
      if (inStr) {
        if (c === '\\') i += 1;
        else if (c === '"') inStr = false;
        continue;
      }
      if (c === '"') inStr = true;
      else if (c === '{') depth += 1;
      else if (c === '}') {
        depth -= 1;
        if (depth === 0) break;
      }
    }
    let data = null;
    try {
      data = JSON.parse(src.slice(start, i + 1));
    } catch {
      data = null;
    }
    if (data) yield { type: Number(m[1]), env: Number(m[2]), data };
    re.lastIndex = i;
  }
}

/**
 * displayIds per entity, from the Wowhead article page:
 *  - type 3 (item): jsonequip.displayid, name_enus, quality, icon
 *  - type 168 (mount): displayId
 *  - type 1 (npc / battle pet): model
 */
function extractModelDataFromPage(pageHtml) {
  const out = { item: {}, mount: {}, npc: {}, decor: {} };
  for (const { type, env, data } of gathererBlocks(pageHtml)) {
    for (const [id, v] of Object.entries(data || {})) {
      if (!v || typeof v !== 'object') continue;
      if (type === 3) {
        const d = Number(v.jsonequip && v.jsonequip.displayid);
        out.item[id] = {
          displayId: Number.isFinite(d) && d > 0 ? d : null,
          name: v.name_enus || null,
          quality: Number.isFinite(Number(v.quality)) ? Number(v.quality) : null,
          icon: v.icon || null,
          env
        };
      } else if (type === 168) {
        const d = Number(v.displayId);
        out.mount[id] = { displayId: Number.isFinite(d) && d > 0 ? d : null, spellId: v.spellId || null, env };
      } else if (type === 1) {
        const d = Number(v.model);
        out.npc[id] = { displayId: Number.isFinite(d) && d > 0 ? d : null, name: v.name_enus || null, env };
      } else if (type === 201) {
        // Housing decor (2026-10-19, news 383489): Wowhead card image = thumbnailUrl (zamimg fileId)
        const t = typeof v.thumbnailUrl === 'string' && /^https:\/\/wow\.zamimg\.com\//.test(v.thumbnailUrl) ? v.thumbnailUrl : null;
        out.decor[id] = { displayId: null, name: v.name_enus || v.name || null, thumb: t, env };
      }
    }
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Thumbnails                                                          */
/* ------------------------------------------------------------------ */

function webthumbUrl(kind, displayId, branch) {
  const d = Number(displayId);
  const folder = ((d % 256) + 256) % 256;
  return `https://wow.zamimg.com/modelviewer/${branch}/webthumbs/${kind}/${folder}/${d}.webp`;
}

/** Same order Wowhead ends up with: webthumb of the page branch, other branch, Blizzard render. */
function modelThumbCandidates(kind, displayId, dataEnv) {
  const d = Number(displayId);
  if (!Number.isFinite(d) || d <= 0) return [];
  const ptrFirst = Number(dataEnv) !== 1 && Number(dataEnv) !== 0;
  const branches = ptrFirst ? ['ptr', 'live'] : ['live', 'ptr'];
  const thumbKind = kind === 'item' ? 'item' : 'npc';
  const list = branches.map((b) => webthumbUrl(thumbKind, d, b));
  if (thumbKind === 'npc') list.push(`https://render.worldofwarcraft.com/us/npcs/zoom/creature-display-${d}.jpg`);
  return list;
}

/**
 * Decor card image (2026-10-27, news 383598): the Gatherer thumbnailUrl when the page has one,
 * else the live decor webthumb Wowhead builds from the id alone (16:9, 3840×2160, maxWidth=300 → 300×168).
 */
function decorThumbCandidates(id, pageThumb) {
  const d = Number(id);
  const list = pageThumb ? [`${pageThumb}?maxWidth=300`, pageThumb] : [];
  if (Number.isFinite(d) && d > 0) list.push(`${webthumbUrl('decor', d, 'live')}?maxWidth=300`);
  return [...new Set(list)];
}

/** Wowhead decor webthumbs are 16:9 (fileId thumbnails are square). */
function isWideThumb(url) {
  return /\/modelviewer\/[a-z0-9-]+\/webthumbs\/decor\//i.test(String(url || ''));
}

const headCache = new Map();
function headOk(url, timeoutMs = 3000) {
  if (headCache.has(url)) return headCache.get(url);
  const p = new Promise((resolve) => {
    let done = false;
    const finish = (v) => { if (!done) { done = true; resolve(v); } };
    try {
      const req = https.request(url, { method: 'HEAD', headers: { 'User-Agent': 'Mozilla/5.0 (compatible; guez.io-wow-news/1.1; +https://guez.io)' } }, (res) => {
        res.resume();
        const ct = String(res.headers['content-type'] || '');
        finish(res.statusCode === 200 && /^image\//i.test(ct));
      });
      req.setTimeout(timeoutMs, () => { req.destroy(); finish(false); });
      req.on('error', () => finish(false));
      req.end();
    } catch {
      finish(false);
    }
  });
  headCache.set(url, p);
  return p;
}

/** First candidate (in priority order) answering 200 image/*; all candidates probed in parallel. */
async function pickThumb(candidates) {
  const list = (candidates || []).filter(Boolean);
  if (!list.length) return null;
  const oks = await Promise.all(list.map((u) => headOk(u)));
  const i = oks.indexOf(true);
  return i >= 0 ? list[i] : null;
}

/** Run `fn` over `items` with at most `limit` in flight. */
async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const k = next++;
      // eslint-disable-next-line no-await-in-loop
      out[k] = await fn(items[k], k);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) || 0 }, worker));
  return out;
}
const THUMB_CONCURRENCY = 6;
const THUMB_BUDGET_MS = 60000;

/* ------------------------------------------------------------------ */
/* BB tokenizing (before wowheadMarkupToHtml)                          */
/* ------------------------------------------------------------------ */

const CARD_TAG_RE = /\[(item|mount|battle-pet|decor)=(\d+)([^\]]*)\]/gi;

function cardKey(kind, id) {
  return `${kind === 'battle-pet' ? 'npc' : kind}:${id}`;
}

/**
 * Replace runs of `[item|mount|battle-pet=ID card]` by one ⟦MGRID:…⟧ token and the
 * patch-diff BB by tokens, so the existing converter cannot flatten them to chips.
 */
function tokenizeWowheadCardMarkup(markup) {
  let s = String(markup || '');
  const keys = [];
  // 2026-10-27 (news 383598): "[large]Name[/large]" + "[decor=ID card|tooltip]" (+ screenshot) is one
  // entry on Wowhead, but far apart there and flattened here → title token, grouped in detokenize.
  s = s.replace(/\[large\]([^\n\[\]]{1,160})\[\/large\](?=\s*\[(item|mount|battle-pet|decor)=(\d+)([^\]]*)\])/gi,
    (f, title, kind, id, attrs) => (/\b(?:card|tooltip)\b/i.test(attrs) ? `⟦ETITLE:${cardKey(kind.toLowerCase(), id)}⟧${title.trim()}⟦/ETITLE⟧` : f));
  const runRe = /(?:\[(?:item|mount|battle-pet|decor)=\d+[^\]]*\bcard\b[^\]]*\]\s*)+/gi;
  s = s.replace(runRe, (run) => {
    const ids = [];
    let m;
    const re = new RegExp(CARD_TAG_RE.source, 'gi');
    while ((m = re.exec(run))) {
      if (!/\bcard\b/i.test(m[3] || '')) continue;
      const k = cardKey(m[1].toLowerCase(), m[2]);
      ids.push(k);
      keys.push(k);
    }
    const trail = /\n\s*$/.test(run) ? '\n\n' : ' ';
    return ids.length ? `⟦MGRID:${ids.join(',')}⟧${trail}` : run;
  });
  // Patch diff (vendor lists): [div class=patch-diff] … [ins]/[del] … NEW badge
  s = s.replace(/\[div\s+class=["']?patch-diff["']?\]/gi, '[div]⟦PATCHDIFF⟧');
  s = s.replace(/\[span\s+class=["']?patch-diff-new["']?\]\s*NEW\s*\[\/span\]/gi, '⟦DIFFNEW⟧');
  s = s.replace(/\[ins\]/gi, '⟦INS⟧').replace(/\[\/ins\]/gi, '⟦/INS⟧');
  s = s.replace(/\[del\]/gi, '⟦DEL⟧').replace(/\[\/del\]/gi, '⟦/DEL⟧');
  s = tokenizeWowheadLayoutMarkup(s);
  return { markup: s, cardKeys: [...new Set(keys)] };
}

/**
 * Wowhead layout BB the converter flattens (2026-10-19, news 383489):
 *  - [h4]…[/h4] (dropped → plain paragraph) → ⟦H4⟧…⟦/H4⟧
 *  - nested [ul] inside [li] (non-greedy regex breaks the tree) → ⟦UL⟧/⟦LI⟧ tokens for the whole tree
 *  - [div style="border:… red …"] warning box (style dropped) → ⟦NOTICE⟧
 *  - [td][img … width<=64][/td] icon cells (became full-width figures) → ⟦TDICON⟧
 */
function tokenizeWowheadLayoutMarkup(markup) {
  let s = String(markup || '');
  s = s.replace(/\[h4(?:\s[^\]]*)?\]([\s\S]*?)\[\/h4\]/gi, (_f, inner) => `\n\n⟦H4⟧${String(inner).trim()}⟦/H4⟧\n\n`);
  s = s.replace(/\[div\s+style\s*=\s*["']?[^\]"']*\bborder\s*:[^\]"']*\bred\b[^\]]*\]/gi, '[div]⟦NOTICE⟧');
  s = s.replace(/\[td\]\s*(\[img\b[^\]]*\bwidth\s*=\s*["']?(\d+)[^\]]*\])\s*\[\/td\]/gi, (f, img, w) => (Number(w) <= 64 ? `[td]⟦TDICON⟧${img}[/td]` : f));
  // nested lists: tokenize every [ul] tree that contains another [ul]
  const open = /\[ul\]/gi;
  let out = '';
  let pos = 0;
  let m;
  while ((m = open.exec(s))) {
    if (m.index < pos) continue;
    // balanced end
    const re = /\[(\/?)ul\]/gi;
    re.lastIndex = m.index;
    let depth = 0;
    let maxDepth = 0;
    let end = -1;
    let t;
    while ((t = re.exec(s))) {
      if (t[1]) { depth -= 1; if (depth === 0) { end = t.index + t[0].length; break; } } else { depth += 1; maxDepth = Math.max(maxDepth, depth); }
    }
    if (end < 0) break;
    if (maxDepth < 2) continue;
    const tree = s.slice(m.index, end)
      .replace(/\[ul\]/gi, '⟦UL⟧').replace(/\[\/ul\]/gi, '⟦/UL⟧')
      .replace(/\[li\]/gi, '⟦LI⟧').replace(/\[\/li\]/gi, '⟦/LI⟧')
      .replace(/\s*\n\s*/g, ' ');
    out += s.slice(pos, m.index) + `\n\n${tree}\n\n`;
    pos = end;
    open.lastIndex = end;
  }
  out += s.slice(pos);
  return out;
}

function detokenizeWowheadLayout(html) {
  let out = String(html || '');
  // h4
  out = out.replace(/<p\b[^<>]*>\s*⟦H4⟧([\s\S]*?)⟦\/H4⟧\s*<\/p>/g, '<h4 class="news-h4">$1</h4>');
  out = out.replace(/⟦H4⟧([\s\S]*?)⟦\/H4⟧/g, '<h4 class="news-h4">$1</h4>');
  // notice box
  out = out.replace(/<div>(\s*(?:<p\b[^<>]*>\s*)?)⟦NOTICE⟧\s*/g, '<div class="news-notice">$1');
  out = out.replace(/⟦NOTICE⟧\s*/g, '');
  // nested lists
  if (/⟦UL⟧/.test(out)) {
    out = out.replace(/<p\b[^<>]*>\s*(⟦UL⟧[\s\S]*?⟦\/UL⟧)\s*<\/p>/g, '$1');
    out = out.replace(/(?:<br\s*\/?>\s*)*⟦(\/?)(UL|LI)⟧(?:\s*<br\s*\/?>)*/g, (_f, close, tag) => {
      if (tag === 'UL') return close ? '</ul>' : '<ul class="news-list-block news-list--nested">';
      return close ? '</li>' : '<li>';
    });
    out = out.replace(/<li>\s+/g, '<li>').replace(/\s+<\/li>/g, '</li>').replace(/<\/li>\s+<li>/g, '</li><li>')
      .replace(/\s+<ul class="news-list-block news-list--nested">/g, '<ul class="news-list-block news-list--nested">')
      .replace(/<\/ul>\s+<\/li>/g, '</ul></li>');
  }
  out = out.replace(/⟦TDICON⟧/g, '');
  // table icon cells (Wowhead [td][img width=50][/td]): the paragraphizer leaves <p> tags
  // straddling cells (<p></td><td>…</td><td></p>) → strip <p> inside such tables, inline the icon.
  out = out.replace(/<table\b[^<>]*>[\s\S]*?<\/table>/g, (tbl) => {
    if (!/<td\b[^<>]*>\s*(?:<\/?p>\s*)*<figure class="news-figure"><img\b[^<>]*\bwidth="(?:[1-5]?\d|6[0-4])"[^<>]*><\/figure>/.test(tbl)) return tbl;
    let t = tbl.replace(/([^>\s])\s*<\/p>\s*<p>\s*(?=[^<\s])/g, '$1<br>').replace(/<\/?p>/g, '');
    t = t.replace(/<td\b([^<>]*)>\s*<figure class="news-figure">(<img\b[^<>]*\bwidth="(\d+)"[^<>]*>)<\/figure>\s*<\/td>/g,
      (f, attrs, img, w) => (Number(w) <= 64 ? `<td${attrs} class="news-td-icon">${img.replace(/^<img\b/, '<img class="news-table-icon"')}</td>` : f));
    return t.replace(/<td\b([^<>]*)>\s+/g, '<td$1>').replace(/\s+<\/td>/g, '</td>');
  });
  // icon-cell tables: drop the empty <p></p> spacers left in text cells
  out = out.replace(/(<td\b[^<>]*>)\s*<p>\s*<\/p>\s*/g, (f, td) => (/news-td-icon/.test(td) ? td : f));
  return out;
}

const MODEL_CSS_TRIGGER_RE = /class="news-entry\b|class="news-model-grid\b|\bnews-patch-diff\b|\bnews-h4\b|\bnews-notice\b|\bnews-list--nested\b|\bnews-td-icon\b|\bnews-diff\b/;
/** Article uses the 2026-10-19 parity markup → inject MODEL_CARD_CSS on its page only. */
function needsModelCss(html) {
  return MODEL_CSS_TRIGGER_RE.test(String(html || ''));
}

/* ------------------------------------------------------------------ */
/* Card metadata                                                       */
/* ------------------------------------------------------------------ */

/**
 * Build {key → card} for the given keys. `resolvers` = { resolveItems, resolveMounts,
 * resolveNpcs } from lib/wow-news-entities (nether names; locale 2 falls back to EN).
 */
async function buildModelCardMeta(keys, pageData, { locale = 0, resolvers = {}, checkThumbs = true, thumbBudgetMs = THUMB_BUDGET_MS } = {}) {
  const byKind = { item: [], mount: [], npc: [], decor: [] };
  for (const k of keys) {
    const [kind, id] = k.split(':');
    if (byKind[kind]) byKind[kind].push(id);
  }
  const names = { item: {}, mount: {}, npc: {}, decor: {} };
  if (resolvers.resolveDecors && byKind.decor.length) {
    try { names.decor = await resolvers.resolveDecors(byKind.decor, locale); } catch { names.decor = {}; }
  }
  if (resolvers.resolveItems && byKind.item.length) names.item = await resolvers.resolveItems(byKind.item, locale);
  if (resolvers.resolveMounts && byKind.mount.length) names.mount = await resolvers.resolveMounts(byKind.mount, locale);
  if (resolvers.resolveNpcs && byKind.npc.length) names.npc = await resolvers.resolveNpcs(byKind.npc, locale);
  const out = {};
  const candByKey = {};
  for (const k of keys) {
    const [kind, id] = k.split(':');
    const pd = (pageData && pageData[kind] && pageData[kind][id]) || {};
    const nm = (names[kind] && names[kind][id]) || {};
    const env = pd.env != null ? pd.env : (nm.dataEnv != null ? nm.dataEnv : 2);
    candByKey[k] = kind === 'decor'
      ? decorThumbCandidates(id, pd.thumb)
      : modelThumbCandidates(kind, pd.displayId, env);
  }
  // review Bob #4: ~6 cards probed at once, 3 s per HEAD, 60 s for the whole article
  // (the cron holds data/wow-news.lock meanwhile); past the budget → first candidate unchecked.
  const thumbByKey = {};
  const deadline = Date.now() + Math.max(0, Number(thumbBudgetMs) || 0);
  await mapLimit([...new Set(keys)], THUMB_CONCURRENCY, async (k) => {
    const c = candByKey[k] || [];
    if (!checkThumbs || Date.now() > deadline) { thumbByKey[k] = c[0] || null; return; }
    thumbByKey[k] = (await pickThumb(c)) || null;
  });
  for (const k of keys) {
    const [kind, id] = k.split(':');
    const pd = (pageData && pageData[kind] && pageData[kind][id]) || {};
    const nm = (names[kind] && names[kind][id]) || {};
    const env = pd.env != null ? pd.env : (nm.dataEnv != null ? nm.dataEnv : 2);
    const thumb = thumbByKey[k] !== undefined ? thumbByKey[k] : ((candByKey[k] || [])[0] || null);
    const rawName = nm.name && !/^(Inconnu|Unknown)$/i.test(nm.name) ? nm.name : (pd.name || null);
    out[k] = {
      key: k,
      kind,
      id,
      name: rawName ? String(rawName).replace(/^\[(.+)\]$/, '$1') : null,
      quality: kind === 'decor' ? null : (nm.quality != null ? Number(nm.quality) : (pd.quality != null ? pd.quality : (kind === 'mount' ? 4 : null))),
      // decor: icon (fileDataId) only used when no thumbnail answered (never an empty card, 2026-10-27)
      icon: /^[a-z0-9_-]+$/i.test(String(nm.icon || pd.icon || '')) ? String(nm.icon || pd.icon) : null,
      displayId: pd.displayId || null,
      dataEnv: Number(env),
      thumb
    };
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Rendering                                                           */
/* ------------------------------------------------------------------ */

function cardHref(card, locale) {
  const { wowheadEntityUrl, wowheadDataAttr } = require('./wow-news-wowhead');
  if (card.kind === 'mount') {
    return { href: wowheadEntityUrl('mount', card.id, locale, card.dataEnv), dw: wowheadDataAttr('mount', card.id, locale, card.dataEnv) };
  }
  if (card.kind === 'npc') {
    return { href: wowheadEntityUrl('npc', card.id, locale, card.dataEnv), dw: wowheadDataAttr('npc', card.id, locale, card.dataEnv) };
  }
  if (card.kind === 'decor') {
    return { href: wowheadEntityUrl('decor', card.id, locale), dw: wowheadDataAttr('decor', card.id, locale) };
  }
  return { href: wowheadEntityUrl('item', card.id, locale), dw: wowheadDataAttr('item', card.id, locale) };
}

/**
 * Deep link that opens Wowhead's official 3D viewer directly (hash #modelviewer,
 * verified in Chrome 2026-10-19: mount, weapon, transmog, pet, live item).
 * PTR: env prefix and NO /fr (/ptr/fr/npc=… shows no viewer; live URL of a PTR item = empty viewer).
 * Live: /fr/ locale. Must NOT go through forceFrenchWowheadHrefs (it would add /fr after /ptr).
 */
function wowheadModelViewerUrl(card, locale) {
  const i = String(card.id || '').replace(/\D/g, '');
  const env = Number(card.dataEnv);
  const envPrefix = env === 10 ? '/ptr-2' : env === 2 ? '/ptr' : '';
  const loc = envPrefix ? '' : (Number(locale) === 2 ? '/fr' : '');
  // Decor pages have a 3D button but no #modelviewer deep link (tested 2026-10-19): open the page.
  if (card.kind === 'decor') return `https://www.wowhead.com${loc}/decor/${i}`;
  const path = card.kind === 'mount' ? `/mount/${i}` : card.kind === 'npc' ? `/npc=${i}` : `/item=${i}`;
  return `https://www.wowhead.com${envPrefix}${loc}${path}#modelviewer`;
}

/**
 * One Wowhead-style gallery card. No nested <a>, sanitizer-safe (div/a/img/span, data-*).
 * `opts.viewer3d` adds the in-site 3D trigger (prototype only); otherwise the "3D" link
 * opens the entity page on Wowhead (where the official viewer lives).
 */
function renderModelCard(card, opts = {}) {
  const locale = Number(opts.locale) === 2 ? 2 : 0;
  const fr = locale === 2;
  const { href, dw } = cardHref(card, locale);
  const q = Number.isFinite(Number(card.quality)) && card.quality !== null ? ` news-model-card--q${Number(card.quality)}` : '';
  const kindLabel = card.kind === 'mount' ? (fr ? 'Monture' : 'Mount') : card.kind === 'npc' ? (fr ? 'Mascotte' : 'Battle pet') : card.kind === 'decor' ? (fr ? 'Décor' : 'Decor') : (fr ? 'Apparence' : 'Appearance');
  const name = card.name || `${kindLabel} #${card.id}`;
  const thumbAlt = `${name} — ${card.kind === 'decor' ? (fr ? 'voir sur Wowhead' : 'view on Wowhead') : (fr ? 'voir en 3D' : 'view in 3D')}`;
  const wide = card.thumb && isWideThumb(card.thumb);
  const hasIcon = card.icon && /^[a-z0-9_-]+$/i.test(String(card.icon));
  // 2026-10-27 (news 383598): never an empty black box: thumb → icon → explicit "view on Wowhead" placeholder
  const img = card.thumb
    ? `<img class="news-model-card__img" src="${escapeAttr(card.thumb)}" alt="${escapeAttr(thumbAlt)}" width="300" height="${wide ? 168 : 300}" loading="lazy" decoding="async" referrerpolicy="no-referrer">`
    : (hasIcon ? `<img class="news-model-card__img news-model-card__img--icon" src="${escapeAttr(`${ICON_BASE}/${card.icon}.jpg`)}" alt="${escapeAttr(thumbAlt)}" width="56" height="56" loading="lazy" decoding="async" referrerpolicy="no-referrer">`
      : `<span class="news-model-card__ph">${escapeHtml(fr ? 'Aperçu sur Wowhead' : 'Preview on Wowhead')}</span>`);
  const noImg = !card.thumb && !hasIcon ? ' news-model-card--noimg' : '';
  const label3d = card.kind === 'decor'
    ? (fr ? 'Voir sur Wowhead (bouton 3D de la page)' : 'View on Wowhead (3D button on the page)')
    : (fr ? 'Voir en 3D sur Wowhead' : 'View in 3D on Wowhead');
  const href3d = wowheadModelViewerUrl(card, locale);
  const btn3d = opts.viewer3d && card.displayId
    ? `<a class="news-model-card__3d" href="${escapeAttr(href)}" target="_blank" rel="noopener noreferrer" data-model-3d="1" title="${escapeAttr(fr ? 'Rendu 3D' : '3D render')}">3D</a>`
    : `<a class="news-model-card__3d" href="${escapeAttr(href3d)}" target="_blank" rel="noopener noreferrer" data-wh-rename-ignore="1" title="${escapeAttr(label3d)}">3D</a>`;
  return (
    `<div class="news-model-card news-model-card--${card.kind}${q}${noImg}" data-model-kind="${escapeAttr(card.kind)}" data-model-id="${escapeAttr(card.id)}"`
    + (card.displayId ? ` data-model-display="${escapeAttr(String(card.displayId))}"` : '')
    + ` data-model-env="${escapeAttr(String(card.dataEnv))}">`
    + `<a class="news-model-card__thumb${wide ? ' news-model-card__thumb--wide' : ''}" href="${escapeAttr(href3d)}" target="_blank" rel="noopener noreferrer" data-wh-rename-ignore="1" title="${escapeAttr(label3d)}">${img}</a>`
    + `<div class="news-model-card__info">`
    + `<a class="news-model-card__name" href="${escapeAttr(href)}" data-wowhead="${escapeAttr(dw)}" target="_blank" rel="noopener noreferrer" translate="no">${escapeHtml(name)}</a>`
    + `<span class="news-model-card__meta"><span class="news-model-card__kind">${escapeHtml(kindLabel)}</span>${btn3d}</span>`
    + `</div></div>`
  );
}

function renderModelGrid(keys, metaByKey, opts = {}) {
  const cards = keys.map((k) => metaByKey[k]).filter(Boolean);
  if (!cards.length) return '';
  const solo = cards.length === 1 ? ' news-model-grid--solo' : '';
  return `<div class="news-model-grid${solo}" data-model-keys="${escapeAttr(keys.join(','))}">${cards.map((c) => renderModelCard(c, opts)).join('')}</div>`;
}

/**
 * After wowheadMarkupToHtml + enhance: tokens → HTML. Unwraps <p>/<div class="news-center">
 * that only hold a grid so the grid is a real block.
 */
function detokenizeModelCards(html, metaByKey, opts = {}) {
  const locale = Number(opts.locale) === 2 ? 2 : 0;
  let out = String(html || '');
  // unresolved card name → the author's title right above it (never "Decor #id" when we know better)
  const titleByKey = {};
  for (const m of out.matchAll(/⟦ETITLE:([^⟧]+)⟧([\s\S]*?)⟦\/ETITLE⟧/g)) {
    const t = decodeBasicEntities(String(m[2]).replace(/<[^<>]+>/g, '')).replace(/\s+/g, ' ').trim();
    if (t && !titleByKey[m[1]]) titleByKey[m[1]] = t;
  }
  const meta = {};
  for (const [k, c] of Object.entries(metaByKey || {})) meta[k] = c && !c.name && titleByKey[k] ? { ...c, name: titleByKey[k] } : c;
  const grid = (list) => renderModelGrid(list.split(','), meta, opts);
  // wrapper that only holds the token (+ whitespace / <br>)
  out = out.replace(
    /<(p|div)\b[^<>]*>\s*(?:<br\s*\/?>\s*)*⟦MGRID:([^⟧]+)⟧\s*(?:<br\s*\/?>\s*)*<\/\1>/gi,
    (_f, _t, list) => grid(list)
  );
  out = out.replace(/⟦MGRID:([^⟧]+)⟧/g, (_f, list) => grid(list));
  // empty center/p left behind
  out = out.replace(/<div class="news-center">\s*<\/div>/gi, '').replace(/<p>\s*<\/p>/gi, '');
  // Patch diff
  out = out.replace(/⟦PATCHDIFF⟧\s*(?:<br\s*\/?>\s*)*<ul class="([^"]*)"/g, (_f, cls) => `<ul class="${cls} news-patch-diff"`);
  out = out.replace(/⟦PATCHDIFF⟧/g, '');
  const NEW = locale === 2 ? 'NOUVEAU' : 'NEW';
  out = out.replace(/⟦DIFFNEW⟧\s*/g, `<span class="news-diff-new" translate="no">${NEW}</span> `);
  out = out.replace(/⟦INS⟧([\s\S]*?)⟦\/INS⟧/g, '<span class="news-diff news-diff--ins">$1</span>');
  out = out.replace(/⟦DEL⟧([\s\S]*?)⟦\/DEL⟧/g, '<del class="news-diff news-diff--del">$1</del>');
  out = out.replace(/⟦\/?(?:INS|DEL)⟧/g, '');
  // Vendor list lines: "Category: …" / "Cost: …" on their own line (Wowhead keeps the newlines)
  out = out.replace(/(<ul class="[^"]*\bnews-patch-diff\b[^"]*"[^<>]*>)([\s\S]*?)(<\/ul>)/g, (_f, open, inner, close) => {
    const li = inner.replace(/<li>([\s\S]*?)<\/li>/g, (_l, body) => `<li>${String(body).trim().replace(/\s*\n\s*/g, '<br>')}</li>`);
    return open + li + close;
  });
  out = detokenizeWowheadLayout(out);
  out = groupModelEntries(out);
  return out;
}

/** Element starting at `start` (div|span), balanced; '' when unbalanced. */
function sliceBalanced(html, start) {
  const tag = (html.slice(start).match(/^<(div|span)\b/i) || [])[1];
  if (!tag) return '';
  const end = balancedBlockEnd(html, start, tag.toLowerCase());
  return end > start ? html.slice(start, end) : '';
}

const ENTRY_NAME_RE = /<a class="news-model-card__name"[^<>]*>([^<]+)<\/a>|<span class="news-entity__name">([^<]+)<\/span>/;

/**
 * 2026-10-27 (news 383598): ⟦ETITLE:key⟧Title⟦/ETITLE⟧ + its card grid / tooltip host (+ the screenshot
 * right after) → one framed `news-entry` block, so each title visibly owns its card and image.
 * Title = the entity name when known (Wowhead titles have typos: "Sconch"), else the author's title.
 * No match → the plain title is kept where it was (previous output).
 */
function groupModelEntries(html) {
  const src = String(html || '');
  if (src.indexOf('⟦ETITLE:') < 0) return src;
  const tokRe = /(<p\b[^<>]*>\s*)?⟦ETITLE:([^⟧]+)⟧([\s\S]*?)⟦\/ETITLE⟧(\s*<\/p>)?/g;
  let out = '';
  let pos = 0;
  let m;
  while ((m = tokRe.exec(src))) {
    if (m.index < pos) continue;
    const wrapped = Boolean(m[1] && m[4]);
    const [, , key, titleHtml] = m;
    const fallback = wrapped ? `<p>${titleHtml}</p>` : `${m[1] || ''}${titleHtml}${m[4] || ''}`;
    let j = m.index + m[0].length;
    const ws = (k) => { const r = src.slice(k).match(/^(?:\s|<br\s*\/?>)*/); return k + r[0].length; };
    let block = '';
    if (wrapped) {
      const b = ws(j);
      const id = key.split(':')[1];
      const head = src.slice(b, b + 400);
      const isGrid = head.startsWith(`<div class="news-model-grid news-model-grid--solo" data-model-keys="${key}"`);
      const isTip = new RegExp(`^(?:<div class="news-center">\\s*)?<span class="news-tooltip-host"[^<>]*\\bdata-wh-id="${id}"`).test(head);
      if (isGrid || isTip) {
        block = sliceBalanced(src, b);
        if (block) j = b + block.length;
      }
    }
    if (!block) {
      out += src.slice(pos, m.index) + fallback;
      pos = m.index + m[0].length;
      continue;
    }
    let fig = '';
    const f = ws(j);
    const fm = src.slice(f).match(/^<figure class="news-figure">\s*<img\b[^<>]*>\s*(?:<figcaption\b[^<>]*>[\s\S]*?<\/figcaption>\s*)?<\/figure>/);
    if (fm) { fig = fm[0]; j = f + fm[0].length; }
    const nm = block.match(ENTRY_NAME_RE);
    const name = nm ? (nm[1] || nm[2]).trim() : '';
    const title = name && !/ #\d+$/.test(name) ? name : titleHtml.trim();
    out += src.slice(pos, m.index)
      + `<div class="news-entry" data-entry-key="${escapeAttr(key)}"><h4 class="news-entry__title">${title}</h4>${block}${fig}</div>`;
    pos = j;
    tokRe.lastIndex = j;
  }
  out += src.slice(pos);
  return out.replace(/⟦\/?ETITLE(?::[^⟧]*)?⟧/g, '');
}

/** FR version of one entry: localized grid / tooltip host, FR title when it was the entity name. */
async function localizeEntry(entryHtml, { resolvers = {} } = {}) {
  let b = String(entryHtml || '');
  const enName = ((b.match(ENTRY_NAME_RE) || []).slice(1).find(Boolean) || '').trim();
  const gi = b.search(/<div class="news-model-grid\b/);
  if (gi >= 0) {
    const g = sliceBalanced(b, gi);
    if (g) b = b.slice(0, gi) + await localizeModelGrid(g, { resolvers }) + b.slice(gi + g.length);
  }
  if (/news-tooltip-host/.test(b)) {
    b = b.replace(/(<span class="news-tooltip-host"[^<>]*\bdata-wh-locale=")\d+"/g, '$12"');
    try {
      b = await require('./wow-news-entities').syncDecorChipsToLocale(b, 2);
    } catch { /* EN chip kept */ }
  }
  const frName = ((b.match(ENTRY_NAME_RE) || []).slice(1).find(Boolean) || '').trim();
  if (enName && frName && frName !== enName) {
    b = b.replace(/(<h4 class="news-entry__title">)([\s\S]*?)(<\/h4>)/, (f, o, t, c) => (t.trim() === enName ? `${o}${frName}${c}` : f));
  }
  return b;
}

/** Card without image (empty thumb, placeholder) or without a real name → worth a later re-enrich. */
function hasPlaceholderModelCards(html) {
  return /class="news-model-card__thumb[^"]*"[^<>]*><\/a>|\bnews-model-card--noimg\b|class="news-model-card__name"[^<>]*>(?:Decor|Mount|Battle pet|Appearance|Décor|Monture|Mascotte|Apparence) #\d+<\/a>/.test(String(html || ''));
}

/** Number of model cards matching hasPlaceholderModelCards (one count per card). */
function countPlaceholderModelCards(html) {
  return String(html || '').split('<div class="news-model-card news-model-card--').slice(1)
    .filter((c) => hasPlaceholderModelCards(c)).length;
}

/* ------------------------------------------------------------------ */
/* FR sync (no LLM)                                                    */
/* ------------------------------------------------------------------ */

const FR_VENDOR_CATEGORY = {
  mounts: 'Montures',
  mount: 'Monture',
  pets: 'Mascottes',
  'battle pets': 'Mascottes de combat',
  transmog: 'Transmog',
  'transmog sets': 'Ensembles de transmog',
  toys: 'Jouets',
  decor: 'Décor',
  illusions: 'Illusions',
  heirlooms: 'Objets en héritage',
  'housing decor': 'Décor de logis'
};

/** Data-only vendor list (Category / Cost) translated deterministically. */
function frenchizePatchDiffList(ulHtml, { itemChipById = {}, currencyChipById = {} } = {}) {
  let out = String(ulHtml || '');
  out = out.replace(/>\s*NEW\s*</g, '>NOUVEAU<');
  out = out.replace(/(^|<br>|\n)\s*Category:\s*([^<\n]+?)\s*(?=<br>|<\/li>|\n)/g, (_f, pre, cat) => {
    const k = String(cat).trim().toLowerCase();
    return `${pre}Catégorie : ${FR_VENDOR_CATEGORY[k] || String(cat).trim()}`;
  });
  out = out.replace(/(^|<br>|\n)\s*Cost:\s*/g, '$1Coût : ');
  // class colouring inside proper item names ("Hunter's Primal Bow") is noise
  out = out.replace(/<span class="news-class news-class--[a-z-]+"[^<>]*>([^<]*)<\/span>/gi, '$1');
  // review Bob #15: Wowhead writes "[b]Sickly Forsaken Quiver [item=242384][/b]" → in FR the EN
  // plain name sat glued to the FR chip. Drop the plain text when it is exactly the chip's EN name.
  out = out.replace(/<strong>([^<]+?)\s*(<a\b[^<>]*\bdata-item-id="(\d+)"[^<>]*>[\s\S]*?<span class="news-wh-item__name">([^<]*)<\/span><\/a>)/gi,
    (full, txt, chip, id, enName) => (itemChipById[id] && txt.trim() === String(enName).trim() ? `<strong>${chip}` : full));
  // Item / currency chips → FR chips by id (FR href + FR name when Wowhead has one)
  out = out.replace(/<a\b[^<>]*\bdata-item-id="(\d+)"[^<>]*>[\s\S]*?<\/a>/gi, (full, id) => itemChipById[id] || full);
  out = out.replace(/<a\b[^<>]*\bdata-currency-id="(\d+)"[^<>]*>[\s\S]*?<\/a>/gi, (full, id) => currencyChipById[id] || full);
  return out;
}

function chipIdsInRun(run) {
  const ids = [];
  const re = /<a\b[^<>]*\b(?:data-item-id="(\d+)"|data-mount-id="(\d+)"|data-npc-id="(\d+)"|data-decor-id="(\d+)")[^<>]*>/gi;
  let m;
  while ((m = re.exec(run))) {
    if (m[1]) ids.push(`item:${m[1]}`);
    else if (m[2]) ids.push(`mount:${m[2]}`);
    else if (m[3]) ids.push(`npc:${m[3]}`);
    else ids.push(`decor:${m[4]}`);
  }
  return ids;
}

/**
 * Replace the FR chip runs that match an EN model grid (same ids, same order) by the FR grid.
 * Works on the current FR store body, so FR prose stays untouched (no LLM).
 */
function syncModelGridsFromEn(enHtml, frHtml, frMetaByKey, opts = {}) {
  const grids = [...String(enHtml || '').matchAll(/<div class="news-model-grid[^"]*" data-model-keys="([^"]+)"/g)].map((m) => m[1]);
  let out = String(frHtml || '');
  const report = [];
  const chip = '<a\\b[^<>]*\\b(?:news-wh-item|news-entity--mount|news-entity--decor|news-pet-card)\\b[^<>]*>(?:(?!<\\/a>)[\\s\\S])*?<\\/a>';
  const runRe = new RegExp(`(?:${chip})(?:\\s*(?:${chip}))*`, 'g');
  for (const list of grids) {
    const keys = list.split(',');
    let replaced = false;
    out = out.replace(runRe, (run) => {
      if (replaced) return run;
      const ids = chipIdsInRun(run);
      if (ids.join(',') !== keys.join(',')) return run;
      replaced = true;
      return `⟦MGRID:${keys.join(',')}⟧`;
    });
    report.push({ keys: keys.length, replaced });
  }
  // pet row wrapper (already a block)
  out = out.replace(/<div class="news-pet-row">\s*(⟦MGRID:[^⟧]+⟧)\s*<\/div>/g, '$1');
  out = detokenizeModelCards(out, frMetaByKey, { ...opts, locale: 2 });
  return { html: out, report };
}


/* ------------------------------------------------------------------ */
/* Display protection                                                  */
/* ------------------------------------------------------------------ */

function balancedBlockEnd(html, start, tag) {
  const re = new RegExp(`<(/?)${tag}\\b[^<>]*>`, 'gi');
  re.lastIndex = start;
  let depth = 0;
  let m;
  while ((m = re.exec(html))) {
    if (m[1]) depth -= 1;
    else depth += 1;
    if (depth === 0) return m.index + m[0].length;
  }
  return -1;
}

/**
 * Swap model grids, patch-diff lists and item chips for ⟦MCB_n⟧ placeholders so the
 * display-time FR polish / enhance (glossary on text nodes: Hunter→Chasseur, Frost→Givre,
 * Blood→Sang, spacing after </span>) cannot rewrite proper item names or "1[ins]7[/ins]5".
 * Same idea as protectDecorCompareBlocks.
 */
function protectModelBlocks(html, { chips = true, tag = 'MCB' } = {}) {
  const T = String(tag).replace(/[^A-Z]/g, '') || 'MCB';
  const src = String(html || '');
  const blocks = [];
  let out = '';
  let i = 0;
  const startRe = chips
    ? /<div class="news-entry\b|<div class="news-model-grid\b|<ul class="[^"]*\bnews-patch-diff\b|<a\b[^<>]*\bclass="news-wh-item\b/gi
    : /<div class="news-entry\b|<div class="news-model-grid\b|<ul class="[^"]*\bnews-patch-diff\b/gi;
  let m;
  while ((m = startRe.exec(src))) {
    if (m.index < i) continue;
    const tag = m[0].startsWith('<div') ? 'div' : m[0].startsWith('<ul') ? 'ul' : 'a';
    const end = tag === 'a' ? src.indexOf('</a>', m.index) + 4 : balancedBlockEnd(src, m.index, tag);
    if (tag !== 'a' && end < 0) break; // unbalanced markup: leave the rest untouched (review Bob #7)
    if (end <= m.index) continue;
    out += src.slice(i, m.index) + `⟦${T}_${blocks.length}⟧`;
    blocks.push(src.slice(m.index, end));
    i = end;
    startRe.lastIndex = end;
  }
  out += src.slice(i);
  return {
    html: out,
    blocks,
    tag: T,
    restore: (s, mapBlock = (b) => b) => String(s || '')
      .replace(new RegExp(`<p>\\s*⟦${T}_(\\d+)⟧\\s*<\\/p>`, 'g'), (f, n) => (blocks[Number(n)] != null && !blocks[Number(n)].startsWith('<a') ? `⟦${T}_${n}⟧` : f))
      .replace(new RegExp(`⟦${T}_(\\d+)⟧`, 'g'), (f, n) => (blocks[Number(n)] != null ? mapBlock(blocks[Number(n)], Number(n)) : f))
  };
}

/**
 * Display treatment for a protected block: FR Wowhead hrefs + sanitizer, but the
 * #modelviewer deep links stay exactly as built (forceFrenchWowheadHrefs would turn
 * /ptr/npc= into /ptr/fr/npc=, which opens no viewer).
 */
function finalizeModelBlock(block, { forceFrench = (x) => x, sanitize = (x) => x } = {}) {
  const keep = [];
  let b = String(block || '').replace(/href="(https:\/\/www\.wowhead\.com\/[^"]*#modelviewer)"/g, (m, u) => {
    keep.push(u);
    return `href="https://guez.invalid/m3d/${keep.length - 1}"`;
  });
  b = forceFrench(b);
  b = b.replace(/href="https:\/\/guez\.invalid\/m3d\/(\d+)"/g, (m, n) => `href="${keep[Number(n)]}"`);
  return sanitize(b);
}

const MODEL_BLOCK_RE = /<div class="news-entry\b|<div class="news-model-grid\b|<ul class="[^"]*\bnews-patch-diff\b/i;

/** True when the HTML holds model-card grids or a patch-diff vendor list (new pipeline output). */
function hasModelBlocks(html) {
  return MODEL_BLOCK_RE.test(String(html || ''));
}

/**
 * No-op protector for bodies without model blocks, so every existing article keeps
 * exactly the same pipeline (byte-identical output).
 */
function protectModelBlocksIfAny(html, opts = {}) {
  if (!hasModelBlocks(html)) {
    const same = String(html || '');
    return { html: same, blocks: [], tag: null, restore: (s) => String(s || '') };
  }
  return protectModelBlocks(html, opts);
}

/** Run `fn(html)` with model blocks (+ chips when present) shielded from glossary/enhance. */
function withModelBlocksProtected(html, fn, opts = {}) {
  const prot = protectModelBlocksIfAny(html, opts);
  if (!prot.blocks.length) return fn(html);
  return prot.restore(fn(prot.html));
}

function decodeBasicEntities(s) {
  return String(s || '')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
}

/** Parse the cards of a rendered EN grid back to card objects (no network). */
function parseModelGrid(gridHtml) {
  const src = String(gridHtml || '');
  const keysAttr = (src.match(/data-model-keys="([^"]+)"/) || [])[1] || '';
  const cards = {};
  const re = /<div class="news-model-card news-model-card--(item|mount|npc|decor)(?: news-model-card--q(\d))?(?: news-model-card--noimg)?" data-model-kind="[^"]*" data-model-id="(\d+)"(?: data-model-display="(\d+)")? data-model-env="(-?\d+)">([\s\S]*?)<\/div><\/div>/g;
  let m;
  while ((m = re.exec(src))) {
    const inner = m[6];
    const img = (inner.match(/<img class="news-model-card__img(?: news-model-card__img--icon)?" src="([^"]+)"/) || [])[1] || null;
    const isIcon = /news-model-card__img--icon/.test(inner);
    const name = decodeBasicEntities((inner.match(/<a class="news-model-card__name"[^<>]*>([\s\S]*?)<\/a>/) || [])[1] || '');
    const key = `${m[1]}:${m[3]}`;
    cards[key] = {
      key,
      kind: m[1],
      id: m[3],
      quality: m[2] != null ? Number(m[2]) : null,
      displayId: m[4] || null,
      dataEnv: Number(m[5]),
      thumb: img && !isIcon ? decodeBasicEntities(img) : null,
      icon: img && isIcon ? (decodeBasicEntities(img).match(/\/([^/]+)\.jpg$/) || [])[1] || null : null,
      name: name || null
    };
  }
  const keys = keysAttr ? keysAttr.split(',') : Object.keys(cards);
  return { keys, cards };
}

/** EN grid → FR grid: FR names from Wowhead FR (EN fallback), same thumbs / ids / env. */
async function localizeModelGrid(gridHtml, { resolvers = {} } = {}) {
  const { keys, cards } = parseModelGrid(gridHtml);
  if (!keys.length) return gridHtml;
  const byKind = { item: [], mount: [], npc: [], decor: [] };
  for (const k of keys) if (cards[k] && byKind[cards[k].kind]) byKind[cards[k].kind].push(cards[k].id);
  const names = { item: {}, mount: {}, npc: {}, decor: {} };
  try {
    if (resolvers.resolveItems && byKind.item.length) names.item = await resolvers.resolveItems(byKind.item, 2);
    if (resolvers.resolveMounts && byKind.mount.length) names.mount = await resolvers.resolveMounts(byKind.mount, 2);
    if (resolvers.resolveNpcs && byKind.npc.length) names.npc = await resolvers.resolveNpcs(byKind.npc, 2);
    if (resolvers.resolveDecors && byKind.decor.length) names.decor = await resolvers.resolveDecors(byKind.decor, 2);
  } catch { /* EN names kept */ }
  const meta = {};
  for (const k of keys) {
    const c = cards[k];
    if (!c) continue;
    const nm = (names[c.kind] && names[c.kind][c.id]) || {};
    const frName = nm.name && !/^(Inconnu|Unknown)$/i.test(nm.name) ? String(nm.name).replace(/^\[(.+)\]$/, '$1') : null;
    meta[k] = { ...c, name: frName || c.name };
  }
  return renderModelGrid(keys, meta, { locale: 2 }) || gridHtml;
}

/**
 * translateArticle helper: EN model blocks were swapped for ⟦MCT_n⟧ before the LLM;
 * put back FR versions (grids → FR names, vendor list → deterministic FR, never LLM).
 * Returns { html, missing } (missing = tokens the LLM dropped → QA fails on parity).
 */
async function restoreModelBlocksFr(frHtml, prot, { resolvers = {}, renderItemLink = null } = {}) {
  if (!prot || !prot.blocks || !prot.blocks.length) return { html: String(frHtml || ''), missing: 0 };
  const mapped = [];
  for (const b of prot.blocks) {
    if (/^<div class="news-entry\b/.test(b)) {
      // eslint-disable-next-line no-await-in-loop
      mapped.push(await localizeEntry(b, { resolvers }));
    } else if (/^<div class="news-model-grid\b/.test(b)) {
      // eslint-disable-next-line no-await-in-loop
      mapped.push(await localizeModelGrid(b, { resolvers }));
    } else if (/^<ul\b/.test(b)) {
      const ids = [...new Set([...b.matchAll(/data-item-id="(\d+)"/g)].map((m) => m[1]))];
      const itemChipById = {};
      if (ids.length && resolvers.resolveItems && renderItemLink) {
        try {
          // eslint-disable-next-line no-await-in-loop
          const fr = await resolvers.resolveItems(ids, 2);
          for (const id of ids) if (fr[id]) itemChipById[id] = renderItemLink(fr[id], id, { locale: 2 });
        } catch { /* keep EN chips */ }
      }
      const currencyChipById = {};
      const curIds = [...new Set([...b.matchAll(/data-currency-id="(\d+)"/g)].map((m) => m[1]))];
      const resolveCur = resolvers.resolveCurrency
        || ((id, loc) => require('./wow-news-entities').resolveNetherEntity('currency', id, loc));
      for (const id of curIds) {
        try {
          // eslint-disable-next-line no-await-in-loop
          const fr = await resolveCur(id, 2);
          const frName = fr && fr.name ? String(fr.name).trim() : '';
          const enChip = (b.match(new RegExp(`<a\\b[^<>]*\\bdata-currency-id="${id}"[^<>]*>[\\s\\S]*?<\\/a>`)) || [])[0];
          if (frName && enChip) {
            currencyChipById[id] = enChip
              .replace(/href="https:\/\/www\.wowhead\.com\/(?:(ptr(?:-2)?|beta)\/)?currency=/, (f, env) => `href="https://www.wowhead.com/${env ? `${env}/` : ''}fr/currency=`)
              .replace(/data-wowhead="currency=(\d+)(?:&amp;domain=[a-z-]+)?"/, 'data-wowhead="currency=$1&domain=fr"')
              .replace(/(<span class="news-entity__name">)[^<]*(<\/span>)/, `$1${escapeHtml(frName)}$2`);
          }
        } catch { /* keep EN currency chip */ }
      }
      mapped.push(frenchizePatchDiffList(b, { itemChipById, currencyChipById }));
    } else {
      mapped.push(b);
    }
  }
  const T = prot.tag || 'MCB';
  const present = new Set([...String(frHtml || '').matchAll(new RegExp(`⟦${T}_(\\d+)⟧`, 'g'))].map((m) => Number(m[1])));
  const missing = prot.blocks.length - present.size;
  return { html: prot.restore(frHtml, (b, n) => mapped[n]), missing };
}

/**
 * Re-enrich of an article whose text is unchanged but whose model blocks changed (thumbs / names
 * arrived on Wowhead): FR body with its model blocks rebuilt from the new EN ones (no LLM).
 * null when anything outside the blocks differs, or the FR does not hold the same blocks.
 */
async function refreshFrModelBlocks(prevEn, nextEn, fr, opts = {}) {
  const T = 'MCU';
  const a = protectModelBlocks(prevEn, { chips: false, tag: T });
  const b = protectModelBlocks(nextEn, { chips: false, tag: T });
  const f = protectModelBlocks(fr, { chips: false, tag: T });
  if (!b.blocks.length || a.html !== b.html || a.blocks.length !== b.blocks.length || f.blocks.length !== b.blocks.length) return null;
  const kinds = (p) => p.blocks.map((x) => x.slice(0, 26)).join('|');
  if (kinds(f) !== kinds(b)) return null;
  const r = await restoreModelBlocksFr(f.html, b, opts);
  if (r.missing) return null;
  return auditModelBlocks(nextEn, r.html).length ? null : r.html;
}

/** QA: model grid / vendor list parity EN vs FR + leftover tokens. */
function auditModelBlocks(enHtml, frHtml) {
  const errors = [];
  const count = (h, re) => (String(h || '').match(re) || []).length;
  const gridRe = /<div class="news-model-grid\b/g;
  const ulRe = /<ul class="[^"]*\bnews-patch-diff\b/g;
  const cardRe = /<div class="news-model-card news-model-card--/g;
  const entryRe = /<div class="news-entry\b/g;
  if (frHtml && count(enHtml, entryRe) !== count(frHtml, entryRe)) errors.push(`model_entry_parity EN=${count(enHtml, entryRe)} FR=${count(frHtml, entryRe)}`);
  if (frHtml && count(enHtml, gridRe) !== count(frHtml, gridRe)) errors.push(`model_grid_parity EN=${count(enHtml, gridRe)} FR=${count(frHtml, gridRe)}`);
  if (frHtml && count(enHtml, cardRe) !== count(frHtml, cardRe)) errors.push(`model_card_parity EN=${count(enHtml, cardRe)} FR=${count(frHtml, cardRe)}`);
  if (frHtml && count(enHtml, ulRe) !== count(frHtml, ulRe)) errors.push(`patch_diff_parity EN=${count(enHtml, ulRe)} FR=${count(frHtml, ulRe)}`);
  for (const [lang, h] of [['en', enHtml], ['fr', frHtml]]) {
    const left = String(h || '').match(/⟦(?:MGRID|\/?ETITLE|PATCHDIFF|DIFFNEW|\/?INS|\/?DEL|MC[A-Z]_\d+)[^⟧]*⟧/g);
    if (left) errors.push(`${lang}:leftover_model_tokens (${left.length})`);
  }
  return errors;
}

/* ------------------------------------------------------------------ */
/* QA: LLM meta answers leaked into the article                        */
/* ------------------------------------------------------------------ */

const LLM_META_LEAK_RE = /(Aucune?\s+(?:source|texte)\s+(?:anglais|anglaise|source)\w*\s+(?:n['’]a\s+été\s+)?fourni|(?:le\s+)?texte\s+(?:anglais\s+|source\s+)?(?:à\s+(?:réécrire|traduire)\s+)?n['’]a\s+pas\s+été\s+fourni|Fournissez(?:-moi)?\s+le\s+texte|Veuillez\s+(?:me\s+)?(?:transmettre|fournir|coller|partager|inclure)\s+(?:le|la|l['’])\s*(?:texte|contenu|source|article)|pour\s+que\s+je\s+puisse\s+(?:le\s+)?(?:traiter|traduire|réécrire)|Impossible\s+de\s+(?:rédiger|traduire|réécrire)\s+(?:l['’]\s*article|le\s+(?:texte|contenu)|ce\s+(?:texte|contenu)|cet\s+article)|aucun\s+texte\s+source|as an AI|I cannot (?:translate|rewrite)|No English (?:source|text) (?:was )?provided|please provide the (?:text|content))/gi;

/**
 * LLM "expansion" of a short bold line (quest / section name) into an invented sentence,
 * e.g. EN "Trick-or-Treating" → FR "Trick-or-Treating : l’événement d’Halloween revient dans World of Warcraft".
 * Bold-only paragraphs are compared pairwise (same count EN/FR required, otherwise skipped).
 */
function findLlmExpansions(enHtml, frHtml) {
  const boldOnly = (h) => [...String(h || '').matchAll(/<p\b[^<>]*>\s*<strong>((?:(?!<\/?(?:p|strong)\b)[\s\S])*)<\/strong>\s*<\/p>/g)]
    .map((m) => m[1].replace(/<[^<>]+>/g, '').replace(/\s+/g, ' ').trim());
  const en = boldOnly(enHtml);
  const fr = boldOnly(frHtml);
  if (!en.length || en.length !== fr.length) return [];
  const out = [];
  for (let k = 0; k < en.length; k += 1) {
    if (fr[k].length > Math.max(en[k].length * 2.5, en[k].length + 40)) out.push({ en: en[k], fr: fr[k] });
  }
  return out;
}

function findLlmMetaLeaks(html) {
  const text = String(html || '').replace(/<[^<>]+>/g, ' ');
  return [...text.matchAll(LLM_META_LEAK_RE)].map((m) => m[0]);
}

/* ------------------------------------------------------------------ */
/* CSS (guez.io design: square corners, #0e0e10 / #1a1a1e, orange hover) */
/* ------------------------------------------------------------------ */

const MODEL_CARD_CSS = `
.news-article-body h4.news-h4 { font-size: 1rem; font-weight: 600; color: #fff; margin: 1.25rem 0 .4rem; line-height: 1.35; }
.news-article-body .news-notice { max-width: 50rem; margin: 1rem auto; padding: .6rem 1rem; border: 2px solid #c62828; border-radius: 0; background: #0e0e10; text-align: center; }
.news-article-body .news-notice p { margin: 0; }
.news-article-body ul.news-list--nested ul.news-list--nested { margin: .3rem 0 .5rem 1.25rem; list-style-type: circle; }
.news-article-body ul.news-list--nested > li { margin-bottom: .45rem; }
/* 2026-12-04 news-nested-mobile : sur écran étroit, ne plus empiler
   padding-left 1.35rem + margin-left 1.25rem à chaque niveau
   (ex. /news/384070, Chevalier de la mort / Deathbringer / Sang, profondeur 5).
   Bureau inchangé. */
@media (max-width: 640px) {
  .news-article-body ul.news-list--nested {
    padding-left: 1.2em;
  }
  .news-article-body ul.news-list--nested ul.news-list--nested {
    margin-left: 0;
    padding-left: 1.2em;
  }
  /* 4e niveau et plus : plus d’alinéa ajouté, puce conservée dans le même filet. */
  .news-article-body ul.news-list--nested ul.news-list--nested ul.news-list--nested ul.news-list--nested {
    margin-left: -1.2em;
    padding-left: 1.2em;
  }
  .news-article-body ul.news-list--nested li {
    overflow-wrap: break-word;
  }
}
.news-article-body .news-table:has(td.news-td-icon) { min-width: 34rem; }
.news-article-body .news-table:has(td.news-td-icon) td { width: auto; min-width: 7rem; max-width: none; color: inherit; font-weight: 400; vertical-align: middle; }
.news-article-body .news-table:has(td.news-td-icon) td.news-td-icon { width: 1%; min-width: 0; padding: .3rem; vertical-align: middle; }
.news-article-body .news-table img.news-table-icon { display: block !important; width: 50px !important; height: 50px !important; max-width: none !important; margin: 0 !important; border: 1px solid #1a1a1e !important; border-radius: 0 !important; }
.news-article-body .news-model-grid {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  width: 100%;
  align-self: stretch;
  text-align: left;
  gap: 0.5rem;
  margin: 0.9rem 0 1.4rem;
}
.news-article-body .news-model-card {
  display: flex;
  flex-direction: column;
  flex: 0 1 10.5rem;
  width: 10.5rem;
  min-width: 0;
  background: #0e0e10;
  border: 1px solid #1a1a1e;
  border-radius: 0;
  transition: border-color .12s ease;
}
.news-article-body .news-model-card:hover { border-color: #ff8000; }
.news-article-body .news-model-card__thumb {
  display: flex;
  align-items: center;
  justify-content: center;
  aspect-ratio: 1 / 1;
  background: #0b0b0d;
  border-bottom: 1px solid #1a1a1e;
  text-decoration: none;
  overflow: hidden;
}
.news-article-body img.news-model-card__img {
  display: block;
  width: 100%;
  height: 100%;
  max-width: none;
  object-fit: contain;
  margin: 0;
  padding: 0;
  border: 0;
  border-radius: 0;
  box-shadow: none;
  background: transparent;
}
.news-article-body img.news-model-card__img--icon { width: 3.5rem; height: 3.5rem; border: 1px solid #1a1a1e; }
.news-article-body .news-model-card__info { display: flex; flex-direction: column; gap: 0.35rem; padding: 0.45rem 0.55rem 0.5rem; min-width: 0; }
.news-article-body .news-model-card a.news-model-card__name {
  color: #f4f4f5 !important;
  font-size: 0.8rem;
  font-weight: 600;
  line-height: 1.25;
  text-decoration: none;
  overflow-wrap: anywhere;
}
.news-article-body .news-model-card--q1 a.news-model-card__name { color: #ffffff !important; }
.news-article-body .news-model-card--q2 a.news-model-card__name { color: #1eff00 !important; }
.news-article-body .news-model-card--q3 a.news-model-card__name { color: #0070dd !important; }
.news-article-body .news-model-card--q4 a.news-model-card__name { color: #a335ee !important; }
.news-article-body .news-model-card--q5 a.news-model-card__name { color: #ff8000 !important; }
.news-article-body .news-model-card a.news-model-card__name:hover { color: #ff8000 !important; }
.news-article-body .news-model-card__meta { display: flex; align-items: center; justify-content: space-between; gap: 0.4rem; }
.news-article-body .news-model-card__kind { color: #71717a; font-size: 0.68rem; text-transform: uppercase; letter-spacing: .04em; }
.news-article-body .news-model-card a.news-model-card__3d {
  display: inline-flex;
  align-items: center;
  padding: 0.1rem 0.4rem;
  border: 1px solid #1a1a1e;
  border-radius: 0;
  background: #141416;
  color: #a1a1aa !important;
  font-size: 0.68rem;
  font-weight: 700;
  line-height: 1.3;
  text-decoration: none;
}
.news-article-body .news-model-card a.news-model-card__3d:hover { color: #ff8000 !important; border-color: #ff8000; }
@media (max-width: 480px) {
  .news-article-body .news-model-grid { gap: 0.4rem; }
  .news-article-body .news-model-card { flex: 0 1 calc(50% - 0.2rem); width: calc(50% - 0.2rem); }
}
/* 2026-10-27 (news 383598): Wowhead proportions (decor webthumbs 16:9), never-empty cards, titled entries */
.news-article-body .news-model-card__thumb--wide { aspect-ratio: 16 / 9; }
.news-article-body .news-model-card__ph { padding: 0.5rem; color: #a1a1aa; font-size: 0.72rem; font-weight: 600; text-align: center; text-transform: uppercase; letter-spacing: .04em; }
.news-article-body .news-model-card--noimg .news-model-card__thumb { aspect-ratio: 16 / 9; background: #141416; }
.news-article-body .news-model-card--noimg .news-model-card__thumb:hover .news-model-card__ph { color: #ff8000; }
.news-article-body .news-entry { margin: 1.25rem 0; border: 1px solid #1a1a1e; border-radius: 0; background: #0e0e10; text-align: left; }
.news-article-body .news-entry + .news-entry { margin-top: 1rem; }
.news-article-body h4.news-entry__title { margin: 0; padding: 0.55rem 0.8rem; border-left: 3px solid #ff8000; border-bottom: 1px solid #1a1a1e; color: #f4f4f5; font-size: 1rem; font-weight: 600; line-height: 1.35; }
.news-article-body .news-entry > .news-model-grid { margin: 0.8rem 0; padding: 0 0.8rem; }
.news-article-body .news-entry .news-model-grid--solo .news-model-card { flex: 0 1 300px; width: 300px; max-width: 100%; }
.news-article-body .news-entry > .news-center, .news-article-body .news-entry > .news-tooltip-host { display: block; margin: 0.8rem; text-align: center; }
.news-article-body .news-entry > figure.news-figure { margin: 0 auto; padding: 0; border-top: 1px solid #1a1a1e; }
.news-article-body .news-entry > figure.news-figure img { display: block; width: auto; max-width: 100%; height: auto; margin: 0 auto; border: 0; border-radius: 0; }
/* Wowhead patch-diff vendor lists */
.news-article-body ul.news-patch-diff { list-style: none; padding-left: 0; margin-left: 0; }
.news-article-body ul.news-patch-diff > li {
  padding: 0.45rem 0.6rem;
  margin: 0;
  border-bottom: 1px solid #1a1a1e;
  color: #a1a1aa;
  line-height: 1.55;
}
.news-article-body ul.news-patch-diff > li strong { color: #f4f4f5; }
.news-article-body ul.news-patch-diff > li { overflow-wrap: anywhere; }
.news-article-body ul.news-patch-diff .news-wh-item { white-space: normal; max-width: 100%; }
.news-article-body ul.news-patch-diff .news-wh-item__name { white-space: normal; }
.news-article-body .news-diff-new {
  display: inline-block;
  padding: 0 0.3rem;
  margin-right: 0.3rem;
  border: 1px solid #1f6f2a;
  background: #0f2a13;
  color: #4ade80;
  font-size: 0.62rem;
  font-weight: 700;
  letter-spacing: .05em;
  line-height: 1.5;
  vertical-align: 0.1em;
}
.news-article-body .news-diff--ins { color: #4ade80; background: #0f2a13; text-decoration: none; }
.news-article-body del.news-diff--del { color: #f87171; text-decoration: line-through; opacity: .85; }
`;

module.exports = {
  tokenizeWowheadLayoutMarkup,
  detokenizeWowheadLayout,
  needsModelCss,
  hasModelBlocks,
  protectModelBlocksIfAny,
  withModelBlocksProtected,
  parseModelGrid,
  localizeModelGrid,
  restoreModelBlocksFr,
  auditModelBlocks,
  wowheadModelViewerUrl,
  finalizeModelBlock,
  extractModelDataFromPage,
  modelThumbCandidates,
  decorThumbCandidates,
  groupModelEntries,
  localizeEntry,
  hasPlaceholderModelCards,
  countPlaceholderModelCards,
  refreshFrModelBlocks,
  pickThumb,
  tokenizeWowheadCardMarkup,
  buildModelCardMeta,
  renderModelCard,
  renderModelGrid,
  detokenizeModelCards,
  frenchizePatchDiffList,
  syncModelGridsFromEn,
  findLlmMetaLeaks,
  findLlmExpansions,
  protectModelBlocks,
  FR_VENDOR_CATEGORY,
  MODEL_CARD_CSS
};
