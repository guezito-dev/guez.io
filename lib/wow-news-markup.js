/**
 * Convert Wowhead news BB-markup (WH.markup.printHtml payload) to structured HTML.
 */
const fs = require('fs');
const path = require('path');
const { resolveSpells, renderSpellChip } = require('./wow-news-spells');
const { replaceUpToLast, headUpToLast } = require('./wow-news-redos');
const {
  extractGathererNames,
  resolveItems,
  resolveNpcs,
  resolveAchievements,
  resolveQuests,
  resolveDecors,
  resolveMounts,
  extractStorylinesFromPage,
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
  resolveNetherEntity
} = require('./wow-news-entities');

/**
 * Wowhead `[anchor="slug"]` → empty `<a id="slug">` deep-link target (invisible).
 * Same semantics as WH.markup.tags.anchor.
 */
function parseBbAnchorId(attrStr) {
  const s = String(attrStr || '').trim();
  const eq =
    s.match(/^=\s*"([^"]+)"/)
    || s.match(/^=\s*'([^']+)'/)
    || s.match(/^=\s*([^\s\]]+)/);
  if (eq) return String(eq[1] || '').trim();
  const idAttr =
    s.match(/\bid\s*=\s*"([^"]+)"/i)
    || s.match(/\bid\s*=\s*'([^']+)'/i)
    || s.match(/\bid\s*=\s*([^\s\]]+)/i);
  if (idAttr) return String(idAttr[1] || '').trim();
  const bare = s.match(/^"?([A-Za-z][\w:.-]*)"?$/);
  return bare ? bare[1] : '';
}

function convertAnchorBb(html) {
  return replaceUpToLast(/\]/g, String(html || ''), /\[anchor([^\]]*)\]/gi, (_, attrs) => {
    const id = parseBbAnchorId(attrs);
    // HTML ids must start with a letter; Wowhead slugs always do
    if (!id || !/^[A-Za-z][\w:.-]*$/.test(id)) return '';
    return `<a id="${escapeAttr(id)}" class="news-bb-anchor"></a>`;
  });
}

/**
 * `[storyline=ID]` → named link (Gatherer type 44 / page anchors).
 */
function convertStorylineBb(html, storylineMeta, opts = {}) {
  const locale = opts.locale === 2 ? 2 : 0;
  const metaMap = storylineMeta || {};
  return String(html || '').replace(/\[storyline=(\d+)[^\]]*\]/gi, (_, id) => {
    const meta = metaMap[id] || { id };
    return renderStorylineLink(
      {
        id,
        name: meta.name || null,
        slug: meta.slug || null,
        href: meta.href || null,
        locale
      },
      id,
      { locale }
    );
  });
}

/**
 * Build type:id → {href, name} from Wowhead page HTML (noscript + anchors).
 * Used as a fallback when a BB entity tag is not yet handled explicitly.
 */
function extractRenderedEntityLinksFromPage(pageHtml) {
  const map = {};
  const src = String(pageHtml || '');
  const re = /href="([^"]+)"[^<>]*>([^<]{1,160})/gi;
  let m;
  while ((m = re.exec(src))) {
    const hrefRaw = m[1];
    if (!/wowhead\.com|^\//i.test(hrefRaw)) continue;
    if (/\/(?:news|guide|user|list|search)\b/i.test(hrefRaw)) continue;
    let name = String(m[2] || '').replace(/\s+/g, ' ').trim();
    if (!name || name.length < 2) continue;

    let kind = null;
    let id = null;
    let eq = hrefRaw.match(/(?:^|\/)([a-z0-9-]+)=(\d+)/i);
    if (eq) {
      kind = eq[1].toLowerCase();
      id = eq[2];
    } else {
      const path = hrefRaw.match(
        /(?:^|\/)([a-z0-9-]+)\/(?:([a-z0-9-]+)-)?(\d+)(?:\/|$|\?|#)/i
      );
      if (!path) continue;
      kind = path[1].toLowerCase();
      id = path[3];
    }
    if (!kind || !id) continue;
    if (/^(news|guide|user|list|search|home|ptr|ptr-2|fr|cn|de|es|mx|pt|ru|ko|tw)$/i.test(kind)) {
      continue;
    }
    const href = /^https?:\/\//i.test(hrefRaw)
      ? hrefRaw
      : `https://www.wowhead.com${hrefRaw.startsWith('/') ? '' : '/'}${hrefRaw}`;
    const key = `${kind}:${id}`;
    if (!map[key]) map[key] = { kind, id, name, href };
  }
  return map;
}

/**
 * Fallback: leftover `[kind=ID …]` that still look like Wowhead BB → integrate
 * as on the original page (named link from noscript / Gatherer), instead of
 * leaving raw BB for the reader.
 *
 * Skips tags already handled by dedicated converters when they produced chips;
 * only rewrites remaining literal BB.
 */
function convertUnresolvedEntityBbFromPage(html, pageHtml, opts = {}) {
  let out = String(html || '');
  if (!pageHtml || !/\[[a-z][a-z0-9-]*=\d+/i.test(out)) return out;

  const locale = opts.locale === 2 ? 2 : 0;
  const entityMap = extractRenderedEntityLinksFromPage(pageHtml);
  const storylines = extractStorylinesFromPage(pageHtml);

  // Dedicated fast paths first
  out = convertAnchorBb(out);
  out = convertStorylineBb(out, storylines, { locale });

  // Generic numeric entity BB still present
  out = out.replace(/\[([a-z][a-z0-9-]*)=(\d+)([^\]]*)\]/gi, (full, type, id) => {
    const kind = String(type || '').toLowerCase();
    // Keep known layout/chrome for other strippers; don't invent fake links
    if (
      /^(db|toc|pad|div|center|b|i|u|s|code|ul|ol|li|h[1-6]|img|url|icon|table|tr|td|th|small|html|color|size|font|list|hr|br|p|span|tabs|tab|toggler|grid|box|box-highlight|decor|model|large|section|columns|column|row|cell|card|slider|carousel|gallery|screenshot|video|youtube|twitch|cta-button|quote|bluetweet|spoiler|map|sup|sub|anchor)$/i.test(
        kind
      )
    ) {
      return full;
    }
    if (kind === 'storyline') {
      return renderStorylineLink(storylines[id] || { id }, id, { locale });
    }
    const hit = entityMap[`${kind}:${id}`];
    if (hit && hit.href && hit.name) {
      return (
        `<a class="news-entity news-entity--${escapeAttr(kind)}" href="${escapeAttr(hit.href)}"`
        + ` data-wowhead="${escapeAttr(`${kind}=${id}${locale === 2 ? '&domain=fr' : ''}`)}"`
        + ` data-${escapeAttr(kind)}-id="${escapeAttr(id)}"`
        + ` target="_blank" rel="noopener noreferrer">`
        + `<span class="news-entity__name">${escapeHtml(hit.name)}</span></a>`
      );
    }
    // Still unresolved — leave for QA gate (don't invent empty chips)
    return full;
  });

  return out;
}

/**
 * Copy storyline chips from EN → FR when FR still has literal `[storyline=]`.
 */
function syncStorylineChipsFromEn(enHtml, frHtml) {
  let out = String(frHtml || '');
  if (!/\[storyline=\d+/i.test(out)) return out;
  const en = String(enHtml || '');
  const byId = {};
  const re =
    /<a\b[^<>]*\bnews-entity--storyline\b[^<>]*\bdata-storyline-id=["']?(\d+)["']?[^<>]*>[\s\S]*?<\/a>/gi;
  let m;
  while ((m = re.exec(en))) {
    byId[m[1]] = m[0];
  }
  out = out.replace(/\[storyline=(\d+)[^\]]*\]/gi, (full, id) => {
    if (!byId[id]) return full;
    try {
      const { forceFrenchWowheadHrefs } = require('./wow-news-wowhead');
      return forceFrenchWowheadHrefs(byId[id]);
    } catch {
      return byId[id];
    }
  });
  return out;
}

/** Wowhead BB site=/domain= → nether dataEnv (ptr2 news mounts). */
function parseBbSiteDataEnv(attrs) {
  const m = String(attrs || '').match(/\b(?:site|domain)\s*=\s*["']?([a-z0-9_-]+)/i);
  if (!m) return null;
  const v = String(m[1] || '')
    .toLowerCase()
    .replace(/_/g, '-');
  if (v === 'ptr2' || v === 'ptr-2') return 10;
  if (v === 'ptr') return 2;
  if (v === 'www' || v === 'live') return 1;
  return null;
}

/** Last Wowhead `[db=X]` of a post (`[db=live][db=ptr]` → ptr): 2 / 10 for ptr / ptr2, else null (keep resolved env). */
function parseBbDocDataEnv(markup) {
  const all = [...String(markup || '').matchAll(/\[db=([a-z0-9_-]+)\]/gi)];
  if (!all.length) return null;
  const env = parseBbSiteDataEnv(`domain=${all[all.length - 1][1]}`);
  return env === 2 || env === 10 ? env : null;
}

function stripTags(html) {
  return String(html || '').replace(/<[^<>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

function slugifyHeading(text) {
  return String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64) || 'section';
}

function unescapeJsString(raw) {
  return String(raw || '')
    .replace(/\\u([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/\\x([0-9a-fA-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/\\r\\n/g, '\n')
    .replace(/\\n/g, '\n')
    .replace(/\\r/g, '\n')
    .replace(/\\t/g, '\t')
    .replace(/\\\//g, '/')
    .replace(/\\"/g, '"')
    .replace(/\\'/g, "'")
    .replace(/\\\\/g, '\\');
}

/** Decode leftover literal \u2013 sequences if they slipped through. */
function decodeUnicodeEscapes(text) {
  return String(text || '')
    .replace(/\\u([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/\\u2013/gi, '–')
    .replace(/\\u2014/gi, '—')
    .replace(/\\u2019/gi, '’')
    .replace(/\\u2018/gi, '‘')
    .replace(/\\u2026/gi, '…');
}

function escapeAttr(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;');
}

function escapeHtml(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const CTA_ENTITY_TYPES = [
  'guide',
  'news',
  'item',
  'spell',
  'achievement',
  'npc',
  'quest',
  'object',
  'currency',
  'faction',
  'title'
];

function absolutizeWowheadHref(href) {
  const h = String(href || '').trim();
  if (!h) return '';
  if (/^https?:\/\//i.test(h)) return h;
  if (h.startsWith('//')) return `https:${h}`;
  if (h.startsWith('/')) return `https://www.wowhead.com${h}`;
  return h;
}

/** Parse [cta-button=URL key=val] / [cta-button guide=34224 icon=…] attrs. */
function parseCtaButtonAttrs(attrStr) {
  let rest = String(attrStr || '').trim();
  const attrs = {};
  if (rest.startsWith('=')) {
    rest = rest.slice(1);
    const m = rest.match(/^(\S+)(?:\s+(.*))?$/);
    if (m) {
      attrs._value = m[1];
      rest = m[2] || '';
    }
  }
  const re = /([a-z][\w-]*)\s*=\s*(\S+)/gi;
  let m;
  while ((m = re.exec(rest))) {
    attrs[String(m[1]).toLowerCase()] = m[2];
  }
  return attrs;
}

function resolveCtaHref(attrs) {
  const a = attrs || {};
  const direct = a.href || a.url || a.link || '';
  if (direct) return absolutizeWowheadHref(direct);
  if (a._value && /^(https?:\/\/|\/\/|\/)/i.test(a._value)) {
    return absolutizeWowheadHref(a._value);
  }
  for (const type of CTA_ENTITY_TYPES) {
    if (a[type] && /^\d+$/.test(a[type])) {
      return `https://www.wowhead.com/${type}=${a[type]}`;
    }
  }
  return '';
}

function normalizeCtaHref(href) {
  return String(href || '')
    .replace(/&amp;/gi, '&')
    .trim();
}

function collectCtaHrefs(html) {
  const hrefs = [];
  const re = /<a\b([^<>]*)>/gi;
  let m;
  while ((m = re.exec(String(html || '')))) {
    const attrs = m[1] || '';
    if (!/\bnews-cta\b/.test(attrs)) continue;
    const hm = attrs.match(/\bhref="([^"]+)"/i);
    if (hm && hm[1]) hrefs.push(normalizeCtaHref(hm[1]));
  }
  return hrefs;
}

function localizeCtaLabel(label, lang) {
  let t = String(label || '');
  if (lang !== 'fr') return t;
  t = t.replace(
    /\bUlria's Tier Set DPS Spreadsheet\b/gi,
    'Tableur DPS des sets de tiers d’Ulria'
  );
  t = t.replace(/\bTier Set DPS Spreadsheet\b/gi, 'Tableur DPS des sets de tiers');
  t = t.replace(
    /\bWrath of the Lich King Timewalking Guide\b/gi,
    'Guide des Marcheurs du temps de Wrath of the Lich King'
  );
  return t;
}

function renderCtaButton(attrStr, label, lang) {
  const attrs = parseCtaButtonAttrs(attrStr);
  const href = resolveCtaHref(attrs);
  const rawLabel = String(label || '')
    .replace(/<[^<>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const text = localizeCtaLabel(rawLabel || href, lang);
  if (!href || !text) return text;
  const strong = String(attrs.border || '').toLowerCase() === 'strong';
  const cls = strong ? 'news-cta news-cta--strong' : 'news-cta';
  // [cta-button … icon=inv_misc_tabard_lorewalkers] → Wowhead icon before the label
  const iconName = /^[a-z0-9_-]+$/i.test(String(attrs.icon || '')) ? String(attrs.icon).toLowerCase() : '';
  const icon = iconName
    ? `<img class="news-cta__spec" src="https://wow.zamimg.com/images/wow/icons/small/${iconName}.jpg" alt="" width="16" height="16" loading="lazy" decoding="async" referrerpolicy="no-referrer">`
    : '';
  return `<a class="${cls}" href="${escapeAttr(href)}" target="_blank" rel="noopener noreferrer">${icon}${text}</a>`;
}

/**
 * Wowhead [cta-button=URL]label[/cta-button] / [cta-button guide=ID]label[/cta-button].
 * Never drop these — they are the article's primary outbound links (Google Sheets, guides).
 */
function parseQuoteAttrs(attrStr) {
  const raw = String(attrStr || '').trim();
  const attrs = {};
  if (raw.startsWith('=')) {
    const m = raw.slice(1).match(/^(\S+)(?:\s+(.*))?$/);
    if (m) {
      attrs._value = m[1].replace(/^["']|["']$/g, '');
      Object.assign(attrs, parseQuoteSpaceAttrs(m[2] || ''));
      return attrs;
    }
  }
  return parseQuoteSpaceAttrs(raw);
}

function parseQuoteSpaceAttrs(rest) {
  const attrs = {};
  const re = /([a-z][\w-]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|(\S+))/gi;
  let m;
  while ((m = re.exec(String(rest || '')))) {
    attrs[String(m[1]).toLowerCase()] = m[2] || m[3] || m[4] || '';
  }
  return attrs;
}

function isBlizzardQuoteAttrs(attrs) {
  const a = attrs || {};
  const type = String(a.type || a._value || '').toLowerCase();
  return type === 'blizzard' || type === 'diablo-iv-blizzard' || type === 'blue';
}

function quoteAuthorFromAttrs(attrs) {
  const a = attrs || {};
  return String(a._value || a.name || a.author || a.pname || '').trim();
}

function renderQuoteSaidLine(author, lang) {
  const name = String(author || '').trim();
  if (!name) return '';
  const said = lang === 'fr' ? ' a dit :' : ' said:';
  return (
    `<div class="news-quote__source">`
    + `<span class="news-quote__author">${escapeHtml(name)}</span>`
    + `<span class="news-quote__said">${said}</span>`
    + `</div>`
  );
}

function renderQuoteOriginalLink(url, lang) {
  const href = String(url || '').trim();
  if (!href) return '';
  const label = lang === 'fr' ? 'Voir l’original' : 'View Original';
  return (
    `<a class="news-quote__original" href="${escapeAttr(href)}" target="_blank" rel="noopener noreferrer">${label}</a>`
  );
}

function renderBlizzardQuote(inner, url, { author = 'Blizzard', lang = 'en' } = {}) {
  const who = String(author || 'Blizzard').trim() || 'Blizzard';
  const cite = url ? ` cite="${escapeAttr(url)}"` : '';
  return (
    `\n\n<blockquote class="news-quote news-quote--blizzard"${cite} data-quote-author="${escapeAttr(who)}">`
    + `<div class="news-quote__header">${renderQuoteOriginalLink(url, lang)}</div>`
    + renderQuoteSaidLine(who, lang)
    + `<div class="news-quote__body">${String(inner || '').trim()}</div>`
    + `</blockquote>\n\n`
  );
}

function renderAnonymousQuoteLabel(lang) {
  const label = lang === 'fr' ? 'Citation :' : 'Quote:';
  return (
    `<div class="news-quote__source">`
    + `<span class="news-quote__said">${label}</span>`
    + `</div>`
  );
}

function renderGenericQuote(inner, { author = '', url = '', lang = 'en' } = {}) {
  const who = String(author || '').trim();
  const href = String(url || '').trim();
  const cite = href ? ` cite="${escapeAttr(href)}"` : '';
  const whoAttr = who ? ` data-quote-author="${escapeAttr(who)}"` : '';
  const said = who ? renderQuoteSaidLine(who, lang) : renderAnonymousQuoteLabel(lang);
  const original = href
    ? `<a class="news-quote__original news-quote__original--inline" href="${escapeAttr(href)}" target="_blank" rel="noopener noreferrer">${lang === 'fr' ? 'Voir l’original' : 'View Original'}</a>`
    : '';
  const source = original
    ? said.replace('</div>', `${original}</div>`)
    : said;
  return (
    `\n\n<blockquote class="news-quote"${cite}${whoAttr}>`
    + source
    + `<div class="news-quote__body">${String(inner || '').trim()}</div>`
    + `</blockquote>\n\n`
  );
}

/**
 * Wowhead [quote type=blizzard url="…"]…[/quote] → official blue Blizzard frame.
 * [quote=Name] → generic pull-quote with "Name said:" (Wowhead said_format).
 * Nested [quote]…[/quote] (forum posts quoting someone) are converted innermost-first.
 */
function convertQuotes(s, lang = 'en') {
  let out = String(s || '');
  const innermost =
    /\[quote(?:=[^\]]*)?(?:\s[^\]]*)?\]((?:(?!\[quote\b)[\s\S])*?)\[\/quote\]/gi;
  for (let guard = 0; guard < 24; guard += 1) {
    let hits = 0;
    out = out.replace(innermost, (full, inner) => {
      hits += 1;
      const open = full.match(/^\[quote([^\]]*)\]/i);
      const attrs = parseQuoteAttrs(open ? open[1] : '');
      const url = attrs.url || attrs.href || '';
      const author = quoteAuthorFromAttrs(attrs);
      if (isBlizzardQuoteAttrs(attrs)) {
        return renderBlizzardQuote(inner, url, { author: author || 'Blizzard', lang });
      }
      return renderGenericQuote(inner, { author, url, lang });
    });
    if (!hits) break;
  }
  return out;
}

/**
 * Nested-aware <blockquote> collector. Non-greedy regex stops at the first
 * </blockquote> and would swallow an outer forum quote's tail (symptoms list…).
 */
function collectTagBlocks(html, tagName) {
  const tag = String(tagName || 'blockquote');
  const src = String(html || '');
  const openRe = new RegExp(`<${tag}\\b[^<>]*>`, 'gi');
  const closeRe = new RegExp(`</${tag}\\s*>`, 'gi');
  const events = [];
  let m;
  while ((m = openRe.exec(src))) {
    events.push({ type: 'open', index: m.index, len: m[0].length, tag: m[0] });
  }
  while ((m = closeRe.exec(src))) {
    events.push({ type: 'close', index: m.index, len: m[0].length });
  }
  events.sort((a, b) => a.index - b.index || (a.type === 'close' ? -1 : 1));
  const stack = [];
  const blocks = [];
  for (const ev of events) {
    if (ev.type === 'open') {
      stack.push(ev);
      continue;
    }
    if (!stack.length) continue;
    const open = stack.pop();
    const length = ev.index + ev.len - open.index;
    const raw = src.slice(open.index, open.index + length);
    blocks.push({ 0: raw, index: open.index, length, openTag: open.tag });
  }
  return blocks;
}

function collectQuoteBlocks(html) {
  return collectTagBlocks(html, 'blockquote');
}

function quoteOpenTag(block) {
  const m = String(block || '').match(/^<blockquote\b[^<>]*>/i);
  return m ? m[0] : '';
}

function extractDivByClass(html, className) {
  const src = String(html || '');
  const re = new RegExp(`<div\\b[^<>]*class="[^"]*\\b${className}\\b[^"]*"[^<>]*>`, 'i');
  const m = src.match(re);
  if (!m || m.index == null) return null;
  const openEnd = m.index + m[0].length;
  let depth = 1;
  const reTag = /<div\b[^<>]*>|<\/div>/gi;
  reTag.lastIndex = openEnd;
  let t;
  while ((t = reTag.exec(src))) {
    if (t[0][1] === '/') depth -= 1;
    else depth += 1;
    if (depth === 0) {
      return { inner: src.slice(openEnd, t.index), start: m.index, end: t.index + t[0].length };
    }
  }
  return null;
}

function quoteBodyInner(block) {
  const src = String(block || '');
  const body = extractDivByClass(src, 'news-quote__body');
  if (body) return body.inner.trim();
  return src
    .replace(/^<blockquote\b[^<>]*>/i, '')
    .replace(/<\/blockquote>\s*$/i, '')
    .replace(/<div class="news-quote__(?:header|source)"[^<>]*>[\s\S]*?<\/div>/gi, '')
    .trim();
}

const QUOTE_INNER_BLOCK_RE =
  /<(p|ul|ol|blockquote|h[1-6]|figure|div|pre|table|hr)\b[^<>]*>[\s\S]*?<\/\1>|<hr\s*\/?>/gi;

/** Wrap leftover prose (not already a block) in <p> — quotes often mix [ul] + bare lines. */
function wrapLooseHtmlFragments(html) {
  const src = String(html || '');
  if (!src.trim()) return '';
  const parts = [];
  let last = 0;
  let m;
  const re = new RegExp(QUOTE_INNER_BLOCK_RE.source, 'gi');
  while ((m = re.exec(src))) {
    if (m.index > last) parts.push({ type: 'loose', html: src.slice(last, m.index) });
    parts.push({ type: 'block', html: m[0] });
    last = m.index + m[0].length;
  }
  if (last < src.length) parts.push({ type: 'loose', html: src.slice(last) });
  return parts
    .map((p) => {
      if (p.type === 'block') return p.html;
      const chunks = String(p.html || '')
        .split(/\n{2,}/)
        .map((c) => c.replace(/\s+/g, ' ').trim())
        .filter(Boolean);
      if (!chunks.length) return '';
      return chunks
        .map((c) => (/^<(p|ul|ol|blockquote|div|h[1-6])\b/i.test(c) ? c : `<p>${c}</p>`))
        .join('\n');
    })
    .filter(Boolean)
    .join('\n');
}

function paragraphizeOneQuote(block) {
  const src = String(block || '');
  if (/news-bluetweet/.test(src)) return src;
  const open = quoteOpenTag(src);
  if (!open) return src;
  const closeAt = src.toLowerCase().lastIndexOf('</blockquote>');
  if (closeAt <= open.length) return src;
  const inner = src.slice(open.length, closeAt);
  const bodyHit = extractDivByClass(inner, 'news-quote__body');
  if (bodyHit) {
    const nested = paragraphizeQuoteBodies(bodyHit.inner);
    const wrapped = wrapLooseHtmlFragments(nested);
    const nextInner =
      inner.slice(0, bodyHit.start)
      + `<div class="news-quote__body">${wrapped}</div>`
      + inner.slice(bodyHit.end);
    return `${open}${nextInner}${src.slice(closeAt)}`;
  }
  let prefixEnd = 0;
  const headerHit = extractDivByClass(inner, 'news-quote__header');
  const sourceHit = extractDivByClass(inner, 'news-quote__source');
  if (headerHit) prefixEnd = Math.max(prefixEnd, headerHit.end);
  if (sourceHit) prefixEnd = Math.max(prefixEnd, sourceHit.end);
  const prefix = inner.slice(0, prefixEnd);
  const rest = paragraphizeQuoteBodies(inner.slice(prefixEnd));
  return `${open}${prefix}<div class="news-quote__body">${wrapLooseHtmlFragments(rest)}</div>${src.slice(closeAt)}`;
}

function isTopLevelQuoteBlock(block, all) {
  return !all.some(
    (other) =>
      other !== block
      && other.index < block.index
      && other.index + other[0].length > block.index + block[0].length
  );
}

function paragraphizeQuoteBodies(html) {
  let out = String(html || '');
  const all = collectQuoteBlocks(out).filter((b) => !/news-bluetweet/.test(b[0]));
  const top = all.filter((b) => isTopLevelQuoteBlock(b, all)).sort((a, b) => b.index - a.index);
  for (const b of top) {
    const next = paragraphizeOneQuote(b[0]);
    if (next !== b[0]) {
      out = out.slice(0, b.index) + next + out.slice(b.index + b[0].length);
    }
  }
  return out;
}

function ensureBlizzardQuoteChrome(block, { lang = 'en' } = {}) {
  const src = String(block || '');
  const url = (src.match(/\bcite="([^"]+)"/i) || [])[1] || '';
  const author =
    (src.match(/\bdata-quote-author="([^"]*)"/i) || [])[1]
    || 'Blizzard';
  let open = quoteOpenTag(src);
  if (!open) {
    open = `<blockquote class="news-quote news-quote--blizzard"${url ? ` cite="${escapeAttr(url)}"` : ''} data-quote-author="${escapeAttr(author)}">`;
  } else {
    if (!/news-quote--blizzard/.test(open)) {
      if (/\bclass="/i.test(open)) {
        open = open.replace(/\bclass="([^"]*)"/i, (_, cls) => {
          const next = /\bnews-quote\b/.test(cls)
            ? cls.replace(/\bnews-quote\b/, 'news-quote news-quote--blizzard')
            : `${cls} news-quote news-quote--blizzard`;
          return `class="${next}"`;
        });
      } else {
        open = open.replace(/<blockquote\b/i, '<blockquote class="news-quote news-quote--blizzard"');
      }
    }
    if (!/\bdata-quote-author=/i.test(open)) {
      open = open.replace(/<blockquote\b/i, `<blockquote data-quote-author="${escapeAttr(author)}"`);
    }
  }
  return (
    `${open}`
    + `<div class="news-quote__header">${renderQuoteOriginalLink(url, lang)}</div>`
    + renderQuoteSaidLine(author, lang)
    + `<div class="news-quote__body">${quoteBodyInner(src)}</div>`
    + `</blockquote>`
  );
}

function ensureGenericQuoteChrome(block, { lang = 'en' } = {}) {
  const src = String(block || '');
  if (/news-bluetweet/.test(src)) return src;
  const url =
    (src.match(/\bcite="([^"]+)"/i) || [])[1]
    || '';
  const author = (src.match(/\bdata-quote-author="([^"]*)"/i) || [])[1] || '';
  const inner = quoteBodyInner(src);
  return renderGenericQuote(inner, { author, url, lang }).trim();
}

/** Add Wowhead-style "X said:" + View Original on already-converted quotes. */
function ensureQuoteAttribution(html, lang = 'en') {
  let out = String(html || '');
  if (!out) return out;
  const all = collectQuoteBlocks(out).filter((b) => !/news-bluetweet/.test(b[0]));
  const top = all.filter((b) => isTopLevelQuoteBlock(b, all)).sort((a, b) => b.index - a.index);
  for (const b of top) {
    const raw = b[0];
    const nestedInner = ensureQuoteAttribution(quoteBodyInner(raw), lang);
    let next;
    if (/news-quote--blizzard/.test(raw)) {
      const url = (raw.match(/\bcite="([^"]+)"/i) || [])[1] || '';
      const author = (raw.match(/\bdata-quote-author="([^"]*)"/i) || [])[1] || 'Blizzard';
      next = renderBlizzardQuote(nestedInner, url, { author, lang }).trim();
    } else if (/news-quote/.test(raw) || /\bdata-quote-author=/.test(raw)) {
      const url = (raw.match(/\bcite="([^"]+)"/i) || [])[1] || '';
      const author = (raw.match(/\bdata-quote-author="([^"]*)"/i) || [])[1] || '';
      next = renderGenericQuote(nestedInner, { author, url, lang }).trim();
    } else {
      continue;
    }
    if (lang === 'fr') {
      next = next
        .replace(/(<span class="news-quote__said">)\s*said:\s*(<\/span>)/gi, '$1 a dit :$2')
        .replace(/(<span class="news-quote__said">)\s*Quote:\s*(<\/span>)/gi, '$1 Citation :$2')
        .replace(/(<a class="news-quote__original"[^<>]*>)View Original(<\/a>)/gi, '$1Voir l’original$2');
    }
    if (next !== raw) {
      out = out.slice(0, b.index) + next + out.slice(b.index + raw.length);
    }
  }
  return out;
}

function quotePlainKey(html) {
  return String(html || '')
    .replace(/<[^<>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
    .slice(0, 72);
}

function quotesShareLead(a, b) {
  const x = quotePlainKey(a);
  const y = quotePlainKey(b);
  if (!x || !y) return false;
  const n = Math.min(36, x.length, y.length);
  if (n < 16) return x === y;
  return x.slice(0, n) === y.slice(0, n) || x.includes(y.slice(0, 24)) || y.includes(x.slice(0, 24));
}

/** Copy Blizzard quote chrome from EN onto FR (position first, then text; insert only if still missing). */
function syncBlizzardQuotesFromEn(enHtml, frHtml) {
  let out = String(frHtml || '');
  if (!out) return out;
  const enAll = collectQuoteBlocks(enHtml);
  const enBliz = enAll.filter((m) => /news-quote--blizzard/.test(m[0]));
  if (!enBliz.length) {
    return out.replace(
      /<blockquote\b[^<>]*news-quote--blizzard[\s\S]*?<\/blockquote>/gi,
      (b) => ensureBlizzardQuoteChrome(b, { lang: 'fr' })
    );
  }

  const replaceFrAt = (idx, next) => {
    const blocks = collectQuoteBlocks(out);
    if (!blocks[idx]) return;
    const cur = blocks[idx][0];
    out = out.slice(0, blocks[idx].index) + next + out.slice(blocks[idx].index + cur.length);
  };

  const frAll = collectQuoteBlocks(out);
  if (frAll.length === enAll.length && countBlizzardQuotes(out) <= enBliz.length) {
    for (let i = frAll.length - 1; i >= 0; i -= 1) {
      if (!/news-quote--blizzard/.test(enAll[i][0])) continue;
      replaceFrAt(i, ensureBlizzardQuoteChrome(frAll[i][0], { lang: 'fr' }));
    }
    return out;
  }

  const used = new Set();
  for (const em of enBliz) {
    const enBlock = em[0];
    const frBlocks = collectQuoteBlocks(out);
    let hit = -1;
    for (let i = 0; i < frBlocks.length; i += 1) {
      if (used.has(i)) continue;
      if (quotesShareLead(enBlock, frBlocks[i][0])) {
        hit = i;
        break;
      }
    }
    if (hit >= 0) {
      used.add(hit);
      replaceFrAt(hit, ensureBlizzardQuoteChrome(frBlocks[hit][0], { lang: 'fr' }));
    }
  }

  if (countBlizzardQuotes(out) > enBliz.length) {
    out = pruneExtraBlizzardQuotes(out, enBliz);
  }
  if (countBlizzardQuotes(out) >= enBliz.length) return out;

  if (!collectQuoteBlocks(out).length) {
    out = wrapFlattenedBlizzardQuotes(enHtml, out, enBliz);
  }
  return out;
}

/**
 * Older enrich stripped [quote=Blizzard type=blizzard] as leftover BB, so FR
 * is flat paragraphs. Wrap the matching tail (same number of <p> before the quote).
 */
function wrapFlattenedBlizzardQuotes(enHtml, frHtml, enBliz) {
  if (!enBliz || enBliz.length !== 1) return frHtml;
  const q = enBliz[0][0];
  const qAt = String(enHtml).indexOf(q);
  if (qAt < 0) return frHtml;
  const pBefore = (String(enHtml).slice(0, qAt).match(/<p\b/gi) || []).length;
  const frPs = [...String(frHtml).matchAll(/<p\b/gi)];
  if (frPs.length <= pBefore) return frHtml;
  const start = frPs[pBefore].index;
  const after = String(frHtml).slice(start);
  const stop = after.search(/<figure\b/i);
  const chunk = (stop >= 0 ? after.slice(0, stop) : after).trim();
  if (chunk.length < 40) return frHtml;
  const rest = stop >= 0 ? after.slice(stop) : '';
  const cite = (q.match(/\bcite="([^"]+)"/i) || [])[1] || '';
  return `${String(frHtml).slice(0, start)}\n${renderBlizzardQuote(chunk, cite, { lang: 'fr' })}${rest}`;
}

function downgradeToGenericQuote(block) {
  return String(block || '')
    .replace(/\s*news-quote--blizzard\b/g, '')
    .replace(/<div class="news-quote__header"[^<>]*>\s*<\/div>/gi, '')
    .replace(/<div class="news-quote__body">([\s\S]*?)<\/div>/i, '$1');
}

function pruneExtraBlizzardQuotes(html, enBliz) {
  let out = String(html || '');
  const wanted = Array.isArray(enBliz) ? enBliz : [];
  const target = wanted.length;
  for (;;) {
    const blocks = collectQuoteBlocks(out).filter((m) => /news-quote--blizzard/.test(m[0]));
    if (blocks.length <= target) break;
    const extra = [...blocks].reverse().find((m) => !wanted.some((em) => quotesShareLead(em[0], m[0])))
      || blocks[blocks.length - 1];
    const next = downgradeToGenericQuote(extra[0]);
    out = out.slice(0, extra.index) + next + out.slice(extra.index + extra[0].length);
  }
  return out;
}

function countBlizzardQuotes(html) {
  return collectQuoteBlocks(html).filter((m) => /news-quote--blizzard/.test(m[0])).length;
}

function convertCtaButtons(s, lang) {
  let out = String(s || '').replace(
    /\[cta-button([^\]]*)\]([\s\S]*?)\[\/cta-button\]/gi,
    (_, attrStr, label) => renderCtaButton(attrStr, label, lang)
  );
  out = out.replace(
    /(<div class="news-cta-row">[\s\S]*?<\/div>)|(?:<a class="news-cta\b[^"]*"[^<>]*>[\s\S]*?<\/a>\s*)+/gi,
    (full, already) => (already ? already : `<div class="news-cta-row">${full.trim()}</div>`)
  );
  return out;
}

/** FR CTA kept its href but lost the EN `icon=` image (translator / older body). */
function syncCtaIconsFromEn(en, fr) {
  const icons = new Map();
  for (const m of en.matchAll(/<a\b([^<>]*\bnews-cta\b[^<>]*)>\s*(<img\b[^<>]*\bnews-cta__spec\b[^<>]*>)/gi)) {
    const hm = m[1].match(/\bhref="([^"]+)"/i);
    if (hm) icons.set(normalizeCtaHref(hm[1]), m[2]);
  }
  if (!icons.size) return fr;
  return fr.replace(/<a\b([^<>]*\bnews-cta\b[^<>]*)>(?!\s*<img\b[^<>]*\bnews-cta__spec\b)/gi, (full, attrs) => {
    const hm = attrs.match(/\bhref="([^"]+)"/i);
    const icon = hm && icons.get(normalizeCtaHref(hm[1]));
    return icon ? `${full}${icon}` : full;
  });
}

/**
 * Copy EN CTA rows into FR when the translator / previous strip dropped them.
 */
function syncMissingCtaButtons(enHtml, frHtml) {
  const en = String(enHtml || '');
  const fr = String(frHtml || '');
  if (!fr) return fr;
  const enHrefs = collectCtaHrefs(en);
  if (!enHrefs.length) return fr;
  const frSet = new Set(collectCtaHrefs(fr));
  if (enHrefs.every((h) => frSet.has(h))) return syncCtaIconsFromEn(en, fr);

  const rows = [...en.matchAll(/<div class="news-cta-row">[\s\S]*?<\/div>/gi)].map((m) => m[0]);
  const snippet = rows.length
    ? rows.map((row) => localizeCtaLabel(row, 'fr')).join('\n')
    : '';
  if (!snippet) return fr;

  if (/<div class="news-cta-row">/i.test(fr)) {
    return fr.replace(
      /<div class="news-cta-row">[\s\S]*?<\/div>/i,
      snippet
    );
  }

  const cover = fr.match(/<figure\b[^<>]*news-figure--cover[\s\S]*?<\/figure>/i);
  const start = cover ? cover.index + cover[0].length : 0;
  const rest = fr.slice(start);
  const pClose = rest.search(/<\/p>/i);
  if (pClose < 0) {
    return `${fr.slice(0, start)}\n${snippet}\n${rest}`;
  }
  const cut = start + pClose + 4;
  return `${fr.slice(0, cut)}\n${snippet}\n${fr.slice(cut)}`;
}

/**
 * Linkify bare URLs in plain text only — never inside HTML tags/attributes
 * (avoids href="<a href=…"> nested breakage).
 */
function linkifyUrls(text) {
  return String(text || '')
    .split(/(<[^<>]+>)/g)
    .map((part) => {
      if (!part || part.startsWith('<')) return part;
      return part.replace(/(https?:\/\/[^\s<>"']+)/g, (url) => {
        const clean = url.replace(/[.,;:!?)]+$/, '');
        const trail = url.slice(clean.length);
        return `<a href="${escapeAttr(clean)}" target="_blank" rel="noopener noreferrer">${escapeAttr(clean)}</a>${trail}`;
      });
    })
    .join('');
}

/** Repair already-broken nested href="<a href=…">…</a>" from older runs. */
function repairNestedAnchorHrefs(html) {
  return replaceUpToLast(/<\/a>"/gi, String(html || ''),
    /href="<a\s+href="([^"]+)"[^<>]*>[\s\S]*?<\/a>"/gi,
    'href="$1"'
  );
}

/** Lines like "00:00 – Track Title" → tracklist. */
function isTimestampLine(line) {
  return /^\d{1,2}:\d{2}(?::\d{2})?\s*[–—\-−]\s+\S/.test(String(line || '').trim());
}

function renderTracklist(lines) {
  const items = lines.map((line) => {
    const m = String(line).trim().match(/^(\d{1,2}:\d{2}(?::\d{2})?)\s*[–—\-−]\s+(.+)$/);
    if (!m) return `<li>${linkifyUrls(line)}</li>`;
    return `<li class="news-track"><span class="news-track__time">${escapeAttr(m[1])}</span><span class="news-track__title">${linkifyUrls(m[2].trim())}</span></li>`;
  });
  return `<ol class="news-tracklist">${items.join('')}</ol>`;
}

/**
 * Extract WH.markup.printHtml("markup", "elementId") body from a Wowhead news HTML page.
 * First argument is a JS double-quoted string (escapes: \", \\, \n, \/, …).
 */
function extractWowheadMarkupFromPage(html) {
  const src = String(html || '');
  const marker = 'WH.markup.printHtml("';
  const start = src.indexOf(marker);
  if (start < 0) return null;
  const after = start + marker.length;
  // Walk the JS string until the closing unescaped double-quote
  let i = after;
  let out = '';
  while (i < src.length) {
    const ch = src[i];
    if (ch === '\\') {
      // keep escape pair for unescapeJsString
      out += src.slice(i, i + 2);
      i += 2;
      continue;
    }
    if (ch === '"') break;
    out += ch;
    i += 1;
  }
  if (i >= src.length || src[i] !== '"') return null;
  const markup = unescapeJsString(out).trim();
  return markup.length > 40 ? markup : null;
}

/**
 * Build spell id → display name from rendered anchors on the page (fallback).
 */
function extractSpellNamesFromPage(html) {
  const map = {};
  const re = /href="\/(?:[a-z]{2}\/)?spell=(\d+)\/[^"]*"[^<>]*>([^<]{1,80})<\/a>/gi;
  let m;
  while ((m = re.exec(html))) {
    const id = m[1];
    const name = m[2].trim();
    if (id && name && !map[id]) map[id] = name;
  }
  return map;
}

function collectSpellIds(markup) {
  const ids = new Set();
  const re = /\[spell=(\d+)[^\]]*\]/gi;
  let m;
  while ((m = re.exec(markup))) ids.add(m[1]);
  return [...ids];
}

/**
 * True if a table cell is a header label (bold-only short text).
 */
function cellLooksLikeHeader(html) {
  const plain = stripTags(html);
  if (!plain || plain.length > 72) return false;
  const t = String(html || '').replace(/\s+/g, ' ').trim();
  if (/^<strong>[\s\S]*<\/strong>$/i.test(t)) return true;
  if (/^\[b\][\s\S]*\[\/b\]$/i.test(t)) return true;
  if (/<strong>/i.test(t) && plain.length <= 48) return true;
  return false;
}

/**
 * Unwrap nested [center] / leftover center divs inside a table cell.
 */
function unwrapCellCenter(html) {
  let t = String(html || '');
  t = t.replace(/\[center\]([\s\S]*?)\[\/center\]/gi, '$1');
  t = t.replace(/\[\/?center\]/gi, '');
  t = t.replace(/<div class="news-center">([\s\S]*?)<\/div>/gi, '$1');
  return t.trim();
}

/**
 * Wowhead often uses a [table] purely as layout (2–4 item tooltips side by side / 2×2).
 * That is not a data table on their site — do not render our bordered .news-table.
 * Cells are still BB at this stage: [item=281429 tooltip], etc.
 */
function isLayoutOnlyBbTable(rows) {
  if (!rows || rows.length < 1 || rows.length > 4) return false;
  if (rows.some((r) => r.header)) return false;
  const cells = rows.flatMap((r) => r.cells || []);
  if (cells.length < 1 || cells.length > 8) return false;
  // Each cell = one entity/spell tag (optional attrs), nothing else
  const entityOnly =
    /^\[(?:item|spell|npc|object|currency|achievement|faction|title)=\d+[^\]]*\]$/i;
  return cells.every((c) => {
    const html = typeof c === 'string' ? c : c && c.html;
    return entityOnly.test(String(html || '').trim());
  });
}

function renderItemShowcase(cells) {
  const parts = cells
    .map((c) => String(c || '').trim())
    .filter(Boolean)
    .map((c) => `<div class="news-item-showcase__item">${c}</div>`);
  if (!parts.length) return '';
  return `\n\n<div class="news-item-showcase">${parts.join('')}</div>\n\n`;
}

/**
 * Convert Wowhead BB [table]/[tr]/[td] blocks into real HTML tables
 * — or a non-table item showcase when Wowhead only used [table] for layout.
 * Supports attributes: [table class="grid"], [tr background=red], [td=header], …
 * Must run BEFORE global [center]→div conversion (nested centers would otherwise
 * split the table) and before leftover-BB stripping.
 */
function parseBbCellOpen(attrRaw) {
  const raw = String(attrRaw || '').trim();
  const isHeader =
    raw === 'header'
    || raw === '=header'
    || /(?:^|[\s=])header\b/i.test(raw);
  const colspanM = raw.match(/\bcolspan\s*=\s*["']?(\d+)/i);
  const rowspanM = raw.match(/\browspan\s*=\s*["']?(\d+)/i);
  const alignM = raw.match(/\balign\s*=\s*["']?(left|center|right|justify)/i);
  return {
    header: isHeader,
    colspan: colspanM ? Math.max(1, Number(colspanM[1])) : 1,
    rowspan: rowspanM ? Math.max(1, Number(rowspanM[1])) : 1,
    align: alignM ? alignM[1].toLowerCase() : '',
    html: ''
  };
}

function renderHtmlCell(tag, cell) {
  const bits = [];
  if (cell.colspan > 1) bits.push(`colspan="${Number(cell.colspan)}"`);
  if (cell.rowspan > 1) bits.push(`rowspan="${Number(cell.rowspan)}"`);
  if (cell.align === 'center' || cell.align === 'right') {
    bits.push(`style="text-align:${cell.align}"`);
  }
  const attr = bits.length ? ` ${bits.join(' ')}` : '';
  return `<${tag}${attr}>${cell.html || ''}</${tag}>`;
}

function convertBbTables(s) {
  return String(s || '').replace(/\[table([^\]]*)\]([\s\S]*?)\[\/table\]/gi, (full, tableAttrs, inner) => {
    const rows = [];
    const trRe = /\[tr([^\]]*)\]([\s\S]*?)\[\/tr\]/gi;
    let trM;
    while ((trM = trRe.exec(inner))) {
      const trAttrs = String(trM[1] || '');
      const rowHeaderByAttr =
        /background\s*=/i.test(trAttrs)
        || /\bheader\b/i.test(trAttrs)
        || /class\s*=\s*["']?[^"'\]]*header/i.test(trAttrs);
      const cells = [];
      let headerMarks = 0;
      const tdRe = /\[td([^\]]*)\]([\s\S]*?)\[\/td\]/gi;
      let tdM;
      while ((tdM = tdRe.exec(trM[2]))) {
        const parsed = parseBbCellOpen(tdM[1]);
        if (parsed.header) headerMarks += 1;
        parsed.html = unwrapCellCenter(tdM[2]);
        cells.push(parsed);
      }
      if (!cells.length) continue;
      const headerishCount = cells.filter((c) => c.header || cellLooksLikeHeader(c.html)).length;
      const allHeaderish = headerishCount === cells.length;
      rows.push({
        header:
          rowHeaderByAttr
          || allHeaderish
          || (headerMarks > 0 && headerishCount >= Math.ceil(cells.length * 0.5)),
        cells
      });
    }
    if (!rows.length) return full;

    // Layout-only: 1 row of item/entity tooltips → flex showcase, not bordered table
    if (isLayoutOnlyBbTable(rows)) {
      return renderItemShowcase(rows[0].cells.map((c) => c.html));
    }

    let start = 0;
    const headRows = [];
    while (start < rows.length && rows[start].header) {
      headRows.push(rows[start]);
      start += 1;
    }
    const thead = headRows.length
      ? `<thead>${headRows.map((r) => `<tr>${r.cells.map((c) => renderHtmlCell('th', c)).join('')}</tr>`).join('')}</thead>`
      : '';
    const bodyRows = [];
    for (let i = start; i < rows.length; i += 1) {
      const tag = rows[i].header ? 'th' : 'td';
      bodyRows.push(`<tr>${rows[i].cells.map((c) => renderHtmlCell(tag, c)).join('')}</tr>`);
    }
    const tbody = bodyRows.length ? `<tbody>${bodyRows.join('')}</tbody>` : '';
    const isGrid = /\bclass\s*=\s*["']?[^"'\]]*grid/i.test(String(tableAttrs || ''));
    const tableClass = isGrid ? 'news-table news-table--grid' : 'news-table';
    return `\n\n<div class="news-table-wrap"><table class="${tableClass}">${thead}${tbody}</table></div>\n\n`;
  });
}

/**
 * Wowhead `[symbol=wow-hero-talent-<slug>]` → round atlas icon.
 * The following name stays as written (EN or FR). Unknown slugs stay raw so QA can block them.
 * Atlas names match WH.markup.tags.symbol (global-tags.js), live TextureAtlas.
 */
const HERO_TALENT_ATLAS = {
  deathbringer: 'talents-heroclass-deathknight-deathbringer',
  'rider-of-the-apocalypse': 'talents-heroclass-deathknight-rideroftheapocalypse',
  sanlayn: 'talents-heroclass-deathknight-sanlayn',
  'aldrachi-reaver': 'talents-heroclass-demonhunter-aldrachireaver',
  'fel-scarred': 'talents-heroclass-demonhunter-felscarred',
  annihilator: 'talents-heroclass-demonhunter-annihilator',
  'void-scarred': 'talents-heroclass-demonhunter-felscarred2',
  'druid-of-the-claw': 'talents-heroclass-druid-druidoftheclaw',
  'elunes-chosen': 'talents-heroclass-druid-eluneschosen',
  'keeper-of-the-grove': 'talents-heroclass-druid-keeperofthegrove',
  wildstalker: 'talents-heroclass-druid-wildstalker',
  chronowarden: 'talents-heroclass-evoker-chronowarden',
  flameshaper: 'talents-heroclass-evoker-flameshaper',
  scalecommander: 'talents-heroclass-evoker-scalecommander',
  'dark-ranger': 'talents-heroclass-hunter-darkranger',
  'pack-leader': 'talents-heroclass-hunter-packleader',
  sentinel: 'talents-heroclass-hunter-sentinel',
  frostfire: 'talents-heroclass-mage-frostfire',
  spellslinger: 'talents-heroclass-mage-spellslinger',
  sunfury: 'talents-heroclass-mage-sunfury',
  'conduit-of-the-celestials': 'talents-heroclass-monk-conduitofthecelestials',
  'master-of-harmony': 'talents-heroclass-monk-masterofharmony',
  'shado-pan': 'talents-heroclass-monk-shadopan',
  'herald-of-the-sun': 'talents-heroclass-paladin-heraldofthesun',
  lightsmith: 'talents-heroclass-paladin-lightsmith',
  templar: 'talents-heroclass-paladin-templar',
  archon: 'talents-heroclass-priest-archon',
  oracle: 'talents-heroclass-priest-oracle',
  voidweaver: 'talents-heroclass-priest-voidweaver',
  deathstalker: 'talents-heroclass-rogue-deathstalker',
  fatebound: 'talents-heroclass-rogue-fatebound',
  trickster: 'talents-heroclass-rogue-trickster',
  farseer: 'talents-heroclass-shaman-farseer',
  stormbringer: 'talents-heroclass-shaman-stormbringer',
  totemic: 'talents-heroclass-shaman-totemic',
  diabolist: 'talents-heroclass-warlock-diabolist',
  hellcaller: 'talents-heroclass-warlock-hellcaller',
  'soul-harvester': 'talents-heroclass-warlock-soulharvester',
  colossus: 'talents-heroclass-warrior-colossus',
  'mountain-thane': 'talents-heroclass-warrior-mountainthane',
  slayer: 'talents-heroclass-warrior-slayer'
};

function convertHeroTalentSymbolBb(html) {
  return String(html || '').replace(/\[symbol=wow-hero-talent-([a-z0-9-]+)\]/gi, (full, slug) => {
    const member = HERO_TALENT_ATLAS[String(slug).toLowerCase()];
    if (!member) return full;
    const src = `https://wow.zamimg.com/images/wow/TextureAtlas/live/${member}.webp`;
    return `<img class="news-hero-symbol" src="${src}" alt="" width="14" height="14" loading="lazy" decoding="async" referrerpolicy="no-referrer">`;
  });
}

const WOW_CLASS_COLORS = {
  deathknight: '#C41E3A',
  demonhunter: '#A330C9',
  druid: '#FF7C0A',
  evoker: '#33937F',
  hunter: '#AAD372',
  mage: '#3FC7EB',
  monk: '#00FF98',
  paladin: '#F48CBA',
  priest: '#FFFFFF',
  rogue: '#FFF468',
  shaman: '#0070DD',
  warlock: '#8788EE',
  warrior: '#C69B6D'
};

function convertColorBb(s) {
  return replaceUpToLast(/\[\/color\]/gi, String(s || ''), /\[color=([^\]]{1,500})\]([\s\S]*?)\[\/color\]/gi, (_, raw, inner) => {
    const key = String(raw || '').trim().toLowerCase();
    if (WOW_CLASS_COLORS[key]) {
      return `<span class="news-class news-class--${key}" style="color:${WOW_CLASS_COLORS[key]}">${inner}</span>`;
    }
    if (key === 'skill-green' || key === 'green') {
      return `<span class="news-pct news-pct--up">${inner}</span>`;
    }
    if (key === 'skill-red' || key === 'red') {
      return `<span class="news-pct news-pct--down">${inner}</span>`;
    }
    if (key === 'skill-yellow' || key === 'yellow' || key === 'skill-orange') {
      return `<span class="news-pct news-pct--mid">${inner}</span>`;
    }
    // 2026-10-30 news-tags : dialogues PNJ Wowhead ([color=say|yell|whisper]) — couleur conservée,
    // une réplique par ligne (<br> survit au regroupement en paragraphes des citations).
    if (key === 'say' || key === 'yell' || key === 'whisper') {
      return `<span class="news-say news-say--${key}">${String(inner).replace(/^\s+|\s+$/g, (w) => (/\n/.test(w) ? '' : w)).replace(/[ \t]*\r?\n[ \t]*/g, '<br>')}</span>`;
    }
    if (/^#?[0-9a-f]{3,8}$/i.test(key)) {
      const hex = key.startsWith('#') ? key : `#${key}`;
      return `<span style="color:${hex}">${inner}</span>`;
    }
    return inner;
  });
}

function convertSpoilers(s, lang = 'en') {
  const label = lang === 'fr' ? 'Notes' : 'Notes';
  return replaceUpToLast(/\[\/spoiler\]/gi, String(s || ''),
    /\[spoiler\]([\s\S]*?)\[\/spoiler\]/gi,
    (_, inner) =>
      `<details class="news-spoiler"><summary>${label}</summary><div class="news-spoiler__body">${String(inner).trim()}</div></details>`
  );
}

/**
 * Unwrap Wowhead `[html]…[/html]` (raw HTML islands inside tabs / togglers).
 */
function unwrapHtmlBb(s) {
  return String(s || '').replace(/\[html\]([\s\S]*?)\[\/html\]/gi, '$1');
}

/**
 * Wowhead `[tabs][tab name="X"]…[/tab][/tabs]` → nested <details> panels.
 * Innermost tabs first (boss journal nests Overview/Abilities inside Dungeon Journal).
 */
function convertTabsBb(s) {
  let out = String(s || '');
  for (let pass = 0; pass < 8; pass += 1) {
    const next = out.replace(/\[tabs[^\]]*\]([\s\S]*?)\[\/tabs\]/gi, (_, inner) => {
      const tabs = [];
      const tabRe = /\[tab([^\]]*)\]([\s\S]*?)\[\/tab\]/gi;
      let m;
      while ((m = tabRe.exec(String(inner)))) {
        const attrs = String(m[1] || '');
        const nameM =
          attrs.match(/name\s*=\s*"([^"]*)"/i)
          || attrs.match(/name\s*=\s*'([^']*)'/i)
          || attrs.match(/name\s*=\s*([^\s\]]+)/i);
        const name = (nameM && nameM[1] ? nameM[1] : 'Tab').trim() || 'Tab';
        tabs.push({ name, body: String(m[2] || '').trim() });
      }
      if (!tabs.length) return String(inner).trim();
      const names = tabs.map((t) => String(t.name || '').trim().toLowerCase());
      const isJournalSubs = names.length >= 2 && names.every((n) =>
        /^(loot|overview|abilities|butin|aperçu|apercu|capacités|capacites|vue d[’']ensemble)$/.test(n)
      );
      const isBossRow = tabs.some((t) => /bossicons|class="news-tabs"/.test(t.body));
      const wrapClass = isJournalSubs ? 'news-tabs news-tabs--journal-subs' : (isBossRow ? 'news-tabs news-tabs--journal-bosses' : 'news-tabs');
      return (
        `<div class="${wrapClass}">`
        + tabs.map((t, i) => {
          const openAttr = i === 0 ? ' open' : '';
          return (
            `<details class="news-tab"${openAttr}>`
            + `<summary>${escapeHtml(t.name)}</summary>`
            + `<div class="news-tab__body">${t.body}</div>`
            + `</details>`
          );
        }).join('')
        + `</div>`
      );
    });
    if (next === out) break;
    out = next;
  }
  return out;
}

/**
 * Wowhead `[toggler name="…" closed=true]…[/toggler]` → <details> (collapsed when closed).
 * Used for dungeon journals that must not dump abilities in the clear by default.
 */
function convertTogglerBb(s) {
  return String(s || '').replace(
    /\[toggler([^\]]*)\]([\s\S]*?)\[\/toggler\]/gi,
    (_, attrs, inner) => {
      const a = String(attrs || '');
      const nameM =
        a.match(/name\s*=\s*"([^"]*)"/i)
        || a.match(/name\s*=\s*'([^']*)'/i)
        || a.match(/name\s*=\s*([^\s\]]+)/i);
      const name = (nameM && nameM[1] ? nameM[1] : 'Details').trim() || 'Details';
      const closed = /\bclosed\s*=\s*true\b/i.test(a) || /(?:^|[\s])closed(?:[\s]|$)/i.test(a);
      const openAttr = closed ? '' : ' open';
      const iconM = a.match(/icon\s*=\s*"([^"]+)"/i) || a.match(/icon\s*=\s*'([^']+)'/i);
      const icon = iconM ? String(iconM[1]).replace(/[^\w-]/g, '') : '';
      const iconHtml = icon
        ? `<img class="news-toggler__icon" src="https://wow.zamimg.com/images/wow/icons/small/${icon}.jpg" alt="" width="18" height="18" loading="lazy" decoding="async" referrerpolicy="no-referrer"> `
        : '';
      return (
        `\n<details class="news-toggler"${openAttr}>`
        + `<summary>${iconHtml}<span class="news-toggler__label">${escapeHtml(name)}</span></summary>`
        + `<div class="news-toggler__body">${String(inner).trim()}</div>`
        + `</details>\n`
      );
    }
  );
}

/**
 * Wowhead `[box-highlight name="…" color=rogue]…[/box-highlight]` → callout aside.
 * Also repairs half-converted HTML where open/close tags remain as text (often inside <p>).
 * color= may contain FR class spans (color=<span class="news-class--rogue">rogue</span>).
 * Layout matches Wowhead: narrow cards (~275px) in a centered flex grid when several sit in a row.
 */
function convertBoxHighlightBb(s) {
  const stripTags = (t) => String(t || '').replace(/<[^<>]+>/g, '').trim();
  let out = replaceUpToLast(/\[\/box-highlight\](?:\s*<\/p>)?/gi, String(s || ''),
    /(?:<p>\s*)?\[box-highlight([^\]]{0,500})\](?:\s*<\/p>)?([\s\S]*?)(?:<p>\s*)?\[\/box-highlight\](?:\s*<\/p>)?/gi,
    (_, attrs, inner) => {
      const a = String(attrs || '');
      const nameM =
        a.match(/name\s*=\s*"([^"]*)"/i)
        || a.match(/name\s*=\s*'([^']*)'/i)
        || a.match(/name\s*=\s*([^\s\]]+)/i);
      const name = stripTags(nameM && nameM[1] ? nameM[1] : '');
      // Prefer class slug when FR colorize polluted color=<span class="news-class--rogue">…
      let color = '';
      const cm = a.match(/news-class--([a-z0-9_-]+)/i);
      if (cm) {
        color = String(cm[1]).toLowerCase();
      } else {
        const colorM = a.match(/color\s*=\s*([a-z0-9_-]+)/i);
        if (colorM) color = String(colorM[1]).toLowerCase();
      }
      const colorAttr = color ? ` data-color="${escapeHtml(color)}"` : '';
      const title = name
        ? `<div class="news-box-highlight__heading"><span class="news-box-highlight__title">${escapeHtml(name)}</span></div>`
        : '';
      const body = String(inner || '').trim();
      return (
        `\n<aside class="news-box-highlight"${colorAttr}>`
        + `${title}<div class="news-box-highlight__body">${body}</div>`
        + `</aside>\n`
      );
    }
  );
  out = normalizeBoxHighlightHeadings(out);
  out = wrapConsecutiveBoxHighlights(out);
  out = wrapConsecutiveFigures(out);
  return out;
}

/** Upgrade legacy `<div class="news-box-highlight__title">` into heading + span (Wowhead-like). */
function normalizeBoxHighlightHeadings(s) {
  return String(s || '').replace(
    /(<aside\b[^<>]*\bnews-box-highlight\b[^<>]*>)\s*<div class="news-box-highlight__title">([\s\S]*?)<\/div>/gi,
    (_, open, title) =>
      `${open}<div class="news-box-highlight__heading"><span class="news-box-highlight__title">${title}</span></div>`
  );
}

/**
 * Wrap adjacent news-box-highlight asides in a flex grid (Wowhead .markup-grid).
 * Idempotent: unwraps existing grids first, then re-wraps consecutive runs.
 * Unwrap must only match a grid whose children are asides — never the first inner </div>
 * (heading), or the heading close is eaten and body nests inside the heading.
 */
function wrapConsecutiveBoxHighlights(s) {
  let out = String(s || '');
  out = out.replace(
    /<div class="news-box-highlight-grid">(\s*(?:<aside\b[^<>]*\bclass="[^"]*\bnews-box-highlight\b[^"]*"[^<>]*>[\s\S]*?<\/aside>\s*)+)<\/div>/gi,
    '$1'
  );
  return replaceUpToLast(/<\/aside>\s*/gi, out,
    /((?:<aside\b[^<>]*\bclass="[^"]*\bnews-box-highlight\b[^"]*"[^<>]*>[\s\S]*?<\/aside>\s*)+)/gi,
    (block) => `<div class="news-box-highlight-grid">${block.trim()}</div>\n`
  );
}

/**
 * Close dangling news <details> / tab bodies left open by LLM translate or bad BB.
 * Unclosed <div class="news-tab__body"> makes the article body's </div> close the tab
 * instead — Wowhead logo + "back to news" then sit inside a collapsed abilities panel.
 */
function balanceNewsDisclosureMarkup(html) {
  const s = String(html || '');
  if (!s) return s;
  const stack = [];
  const re = /<\/?(details|div)\b([^<>]*)>/gi;
  let m;
  while ((m = re.exec(s))) {
    const full = m[0];
    const isClose = full.startsWith('</');
    const tag = String(m[1] || '').toLowerCase();
    const attrs = m[2] || '';
    if (!isClose) {
      if (tag === 'details') stack.push('details');
      else if (/\bnews-tabs\b/.test(attrs)) stack.push('news-tabs');
      else if (/\bnews-tab__body\b/.test(attrs)) stack.push('tab-body');
      else if (/\bnews-toggler__body\b/.test(attrs)) stack.push('toggler-body');
      else if (/\bnews-spoiler__body\b/.test(attrs)) stack.push('spoiler-body');
      continue;
    }
    if (tag === 'details') {
      const top = stack[stack.length - 1];
      if (top === 'tab-body' || top === 'toggler-body' || top === 'spoiler-body') {
        stack.pop();
      }
      if (stack[stack.length - 1] === 'details') stack.pop();
      continue;
    }
    // </div>
    const top = stack[stack.length - 1];
    if (top === 'tab-body' || top === 'toggler-body' || top === 'spoiler-body' || top === 'news-tabs') {
      stack.pop();
    }
  }
  if (!stack.length) return s;
  let suffix = '';
  for (let i = stack.length - 1; i >= 0; i -= 1) {
    suffix += stack[i] === 'details' ? '</details>' : '</div>';
  }
  return s + suffix;
}

function countUnbalancedDetails(html) {
  const src = String(html || '');
  const open = (src.match(/<details\b/gi) || []).length;
  const close = (src.match(/<\/details>/gi) || []).length;
  return open - close;
}

/** Convert nested layout chrome: html unwrap → tabs → toggler → box-highlight (order matters). */
function convertLayoutChromeBb(s) {
  let out = String(s || '');
  out = unwrapHtmlBb(out);
  out = convertTabsBb(out);
  out = convertTogglerBb(out);
  out = convertBoxHighlightBb(out);
  // Spacers / leftover pad
  out = out.replace(/\[pad[^\]]*\]/gi, '');
  out = out.replace(/\[\/pad\]/gi, '');
  out = balanceNewsDisclosureMarkup(out);
  // Journal HTML islands keep root-relative /ptr-2/spell=… — pin to Wowhead (#137).
  try {
    const { absolutizeWowheadRelativeHrefs } = require('./wow-news-wowhead');
    out = absolutizeWowheadRelativeHrefs(out);
  } catch {
    /* keep */
  }
  return out;
}

function convertGuideUrls(s) {
  return String(s || '').replace(
    /\[url\s+guide=(\d+)[^\]]*\]([\s\S]*?)\[\/url\]/gi,
    (_, id, label) =>
      `<a class="news-wh-guide" href="https://www.wowhead.com/guide=${id}" target="_blank" rel="noopener noreferrer">${label}</a>`
  );
}

function collectCurrencyChips(html) {
  const out = [];
  const re = /<a\b[^<>]*\bnews-entity--currency\b[^<>]*>[\s\S]*?<\/a>/gi;
  let m;
  while ((m = re.exec(String(html || '')))) {
    const full = m[0];
    const id = (full.match(/data-currency-id="(\d+)"/) || [])[1] || '';
    const amount = (full.match(/data-currency-amount="(\d+)"/) || [])[1] || '';
    const nameM = full.match(/class="news-entity__name"[^<>]*>([\s\S]*?)<\/span>/i);
    let name = nameM
      ? String(nameM[1]).replace(/<[^<>]+>/g, '').trim()
      : String(full)
        .replace(/<span class="news-entity__amount">[\s\S]*?<\/span>/gi, '')
        .replace(/<[^<>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    name = name.replace(/^\d+\s+/, '');
    out.push({ full, id, amount, name, index: m.index });
  }
  return out;
}

/**
 * Copy Wowhead [currency=ID amount=N] values from EN onto FR chips (same order / id).
 * The translator often drops the number and leaves a bare "Timewarped Badge".
 */
function syncCurrencyAmountsFromEn(enHtml, frHtml) {
  const en = collectCurrencyChips(enHtml).filter((c) => c.amount);
  if (!en.length || !frHtml) return String(frHtml || '');
  const queues = {};
  for (const c of en) {
    if (!queues[c.id]) queues[c.id] = [];
    queues[c.id].push(c.amount);
  }
  return String(frHtml).replace(/<a\b[^<>]*\bnews-entity--currency\b[^<>]*>[\s\S]*?<\/a>/gi, (full) => {
    const id = (full.match(/data-currency-id="(\d+)"/) || [])[1];
    if (!id) return full;
    const q = queues[id];
    const amount = (q && q.length ? q.shift() : '')
      || (full.match(/data-currency-amount="(\d+)"/) || [])[1]
      || '';
    const nameM = full.match(/class="news-entity__name"[^<>]*>([\s\S]*?)<\/span>/i);
    let name = nameM
      ? String(nameM[1]).replace(/<[^<>]+>/g, '').trim()
      : String(full)
        .replace(/<span class="news-entity__amount">[\s\S]*?<\/span>/gi, '')
        .replace(/<[^<>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    name = name.replace(/^\d+\s+/, '');
    return renderSimpleEntityLink('currency', id, name, amount ? { amount, locale: 2 } : { locale: 2 });
  });
}

function parseMapOpen(attrStr) {
  const zone = (String(attrStr || '').match(/\bzone\s*=\s*(\d+)/i) || [])[1] || '';
  const floorM = String(attrStr || '').match(/\bfloor\s*=\s*(\d+)/i);
  return { zone, floor: floorM ? floorM[1] : null };
}

function parseMapPins(inner) {
  const pins = [];
  const re = /\[pin([^\]]*)\]([\s\S]*?)\[\/pin\]/gi;
  let m;
  while ((m = re.exec(inner))) {
    const x = Number((String(m[1]).match(/\bx\s*=\s*([\d.]+)/i) || [])[1]);
    const y = Number((String(m[1]).match(/\by\s*=\s*([\d.]+)/i) || [])[1]);
    const name = stripTags(m[2]);
    if (!name) continue;
    pins.push({
      x: Number.isFinite(x) ? x : 50,
      y: Number.isFinite(y) ? y : 50,
      name
    });
  }
  if (pins.length) return pins;
  const names = String(inner || '')
    .replace(/\[\/?pin[^\]]*\]/gi, ' ')
    .replace(/<[^<>]+>/g, '\n')
    .split(/\n+/)
    .map((l) => l.replace(/\[\/?\w+[^\]]*\]/g, '').trim())
    .filter((l) => l && !/^\/way\b/i.test(l));
  return names.map((name, i) => ({
    x: 50 + (i % 2 === 0 ? -1.2 : 1.2),
    y: 48 + i * 2.4,
    name
  }));
}

const MAP_IMAGE_BASE = 'https://wow.zamimg.com/images/wow/maps/enus/original';

/**
 * Zamimg map files are inconsistent: older zones use `{id}-{floor}.jpg` (often floor=1),
 * Midnight / new zones often omit floor in BB (`[map zone=16535]`) and only ship `{id}.jpg`
 * or `{id}-0.jpg`. Never default a missing floor to 1.
 */
function mapImageCandidates(zone, floor) {
  const z = String(zone || '').replace(/[^\d]/g, '');
  if (!z) return [];
  const fRaw = floor == null || floor === '' ? '' : String(floor).replace(/[^\d]/g, '');
  const names = [];
  const add = (n) => {
    if (n && !names.includes(n)) names.push(n);
  };
  if (fRaw) {
    add(`${z}-${fRaw}.jpg`);
    add(`${z}.jpg`);
    add(`${z}-0.jpg`);
    if (fRaw !== '1') add(`${z}-1.jpg`);
  } else {
    add(`${z}.jpg`);
    add(`${z}-0.jpg`);
    add(`${z}-1.jpg`);
  }
  return names.map((n) => `${MAP_IMAGE_BASE}/${n}`);
}

function mapImageUrl(zone, floor) {
  return mapImageCandidates(zone, floor)[0] || '';
}

function renderWowheadMap({ zone, floor, pins, way }) {
  const z = String(zone || '').replace(/[^\d]/g, '');
  if (!z) return '';
  const href = `https://www.wowhead.com/zone=${z}`;
  const pinHtml = (pins || [])
    .map((p) => {
      const left = Math.min(98, Math.max(2, Number(p.x) || 50));
      const top = Math.min(98, Math.max(2, Number(p.y) || 50));
      return (
        `<span class="news-map__pin" style="left:${left}%;top:${top}%">`
        + `<span class="news-map__dot"></span>`
        + `<span class="news-map__label">${escapeHtml(p.name)}</span>`
        + `</span>`
      );
    })
    .join('');
  const cap = way
    ? `<figcaption class="news-map__way"><code>${escapeHtml(way)}</code></figcaption>`
    : '';
  const urls = mapImageCandidates(z, floor);
  const src = urls[0] || '';
  const alts = urls.slice(1);
  const altAttr = alts.length ? ` data-map-alts="${escapeAttr(alts.join(' '))}"` : '';
  return (
    `\n\n<figure class="news-map">`
    + `<a class="news-map__link" href="${escapeAttr(href)}" target="_blank" rel="noopener noreferrer">`
    + `<span class="news-map__stage">`
    + `<img class="news-map__img" src="${escapeAttr(src)}"${altAttr} alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">`
    + pinHtml
    + `</span></a>${cap}</figure>\n\n`
  );
}

function convertWowheadMaps(s) {
  let out = String(s || '');
  const replaceMap = (attrs, inner) => {
    const { zone, floor } = parseMapOpen(attrs);
    if (!zone) return '';
    return renderWowheadMap({
      zone,
      floor,
      pins: parseMapPins(inner)
    });
  };
  out = replaceUpToLast(/\[\/map\]/gi, out, /\[map([^\]]{0,500})\]([\s\S]*?)\[\/map\]/gi, (_, attrs, inner) => replaceMap(attrs, inner));
  // Stale HTML where [map] was paragraphized and [pin] already stripped
  out = replaceUpToLast(/\[\/map\]\s*(?:<\/p>)?/gi, out,
    /(?:<p\b[^<>]*>\s*)?\[map([^\]]{0,500})\]\s*(?:<\/p>\s*)?([\s\S]*?)(?:<p\b[^<>]*>\s*)?\[\/map\]\s*(?:<\/p>)?/gi,
    (_, attrs, inner) => replaceMap(attrs, inner)
  );
  out = out.replace(
    /(?:\[center\]|<p class="news-caption">|<div class="news-center">)\s*(\/way[^<\]]+)\s*(?:\[\/center\]|<\/p>|<\/div>)\s*(<figure class="news-map">)([\s\S]*?)(<\/figure>)/gi,
    (_, way, open, mid, close) => {
      if (/news-map__way/.test(mid)) return `${open}${mid}${close}`;
      return `${open}${mid}<figcaption class="news-map__way"><code>${escapeHtml(String(way).trim())}</code></figcaption>${close}`;
    }
  );
  // Stale articles: attach fallback URLs so a 404 `{id}-1.jpg` can retry `{id}.jpg`
  out = replaceUpToLast(/<\/figure>/gi, out, /<figure class="news-map">([\s\S]*?)<\/figure>/gi, (full) => {
    if (/\bdata-map-alts=/.test(full)) return full;
    const zone = (full.match(/wowhead\.com\/zone=(\d+)/i) || full.match(/\/original\/(\d+)/i) || [])[1];
    const srcM = full.match(/class="news-map__img"[^<>]*\bsrc="([^"]+)"/i)
      || full.match(/\bsrc="([^"]+)"[^<>]*class="news-map__img"/i);
    if (!zone || !srcM) return full;
    const src = srcM[1];
    const floorM = String(src).match(/\/\d+-(\d+)\.(?:jpg|png|webp)/i);
    const urls = mapImageCandidates(zone, floorM ? floorM[1] : null);
    const alts = urls.filter((u) => u !== src);
    if (!alts.length) return full;
    if (/\bdata-map-alts=/.test(full)) return full;
    return full.replace(
      /(<img\b[^<>]*\bclass="[^"]*\bnews-map__img\b[^"]*"[^<>]*)(\/?>)/i,
      `$1 data-map-alts="${escapeAttr(alts.join(' '))}"$2`
    );
  });
  return out;
}

/**
 * Wowhead screenshot CDN extension by Gatherer imageType
 * (from WH.getScreenshotUrl: 2=.jpg, 3=.png, 18=.webp; default .jpg).
 */
const SCREENSHOT_IMAGE_TYPE_EXT = {
  2: '.jpg',
  3: '.png',
  18: '.webp'
};

function screenshotExtForImageType(imageType) {
  const t = Number(imageType);
  return SCREENSHOT_IMAGE_TYPE_EXT[t] || SCREENSHOT_IMAGE_TYPE_EXT[2];
}

/**
 * Build zamimg screenshot URL (parity with WH.getScreenshotUrl, without optional slug).
 * @param {string|number} id
 * @param {string} [size]
 * @param {number|string|null} [imageType]
 */
function buildScreenshotUrl(id, size = 'normal', imageType = 2) {
  const safeId = String(id || '').replace(/[^\d]/g, '');
  if (!safeId) return '';
  const safeSize = /^(thumb|small|resized|normal)$/i.test(String(size || ''))
    ? String(size).toLowerCase()
    : 'normal';
  const ext = screenshotExtForImageType(imageType);
  return `https://wow.zamimg.com/uploads/screenshots/${safeSize}/${safeId}${ext}`;
}

/**
 * Parse WH.Gatherer.addData(91, …) screenshot meta from a Wowhead news page.
 * Type 91 = GATHERER_SCREENSHOT; fields include imageType / width / height / staffOnly.
 * @returns {Record<string, { id: string, imageType: number, width?: number, height?: number, staffOnly?: number }>}
 */
function extractScreenshotMetaFromPage(pageHtml) {
  const map = {};
  const src = String(pageHtml || '');
  // WH.Gatherer.addData(91, 1, {"1293629":{"id":1293629,"imageType":3,…},…});
  const re = /WH\.Gatherer\.addData\(\s*91\s*,\s*\d+\s*,\s*(\{[\s\S]*?\})\s*\)/g;
  let m;
  while ((m = re.exec(src))) {
    let obj;
    try {
      obj = JSON.parse(m[1]);
    } catch {
      continue;
    }
    if (!obj || typeof obj !== 'object') continue;
    for (const [id, meta] of Object.entries(obj)) {
      if (!meta || typeof meta !== 'object') continue;
      const imageType = Number(meta.imageType);
      map[String(id)] = {
        id: String(meta.id != null ? meta.id : id),
        imageType: Number.isFinite(imageType) && imageType > 0 ? imageType : 2,
        width: meta.width != null ? Number(meta.width) : undefined,
        height: meta.height != null ? Number(meta.height) : undefined,
        staffOnly: meta.staffOnly != null ? Number(meta.staffOnly) : undefined
      };
    }
  }
  return map;
}

/** [screenshot id=N width=… alt="…"] → figure image (zamimg CDN, correct ext via imageType). */
function convertScreenshots(s, screenshotMeta = {}) {
  return String(s || '').replace(
    /\[screenshot([^\]]*)\](?:\s*\[\/screenshot\])?/gi,
    (_, attrs = '') => {
      const idM = String(attrs).match(/\bid\s*=\s*(\d+)/i);
      if (!idM) return '';
      const altM = String(attrs).match(/\balt\s*=\s*"([^"]*)"/i);
      const alt = altM ? altM[1] : '';
      const widthM = String(attrs).match(/\bwidth\s*=\s*(\d+)/i);
      const widthAttr = widthM ? ` width="${escapeAttr(widthM[1])}"` : '';
      const id = idM[1];
      const meta = screenshotMeta[id] || screenshotMeta[String(id)] || {};
      const src = buildScreenshotUrl(id, 'normal', meta.imageType);
      return `\n\n<figure class="news-figure"><img src="${escapeAttr(src)}" alt="${escapeAttr(alt)}"${widthAttr} loading="lazy" decoding="async" referrerpolicy="no-referrer"></figure>\n\n`;
    }
  );
}

/**
 * Wrap adjacent body screenshots in a flex row (Wowhead side-by-side width=300 groups).
 * Skips cover figures. Idempotent. Safe inside .news-center (nested flex).
 * Figures are img-only — do NOT use [\s\S]*?</figure> inside a {2,} group (backtracking
 * would swallow </div><p>… and merge unrelated screenshot groups).
 */
function wrapConsecutiveFigures(s) {
  const fig =
    '<figure\\b(?![^<>]*\\bnews-figure--cover\\b)(?![^<>]*\\bnews-decor-tip__shot\\b)[^<>]*\\bclass="[^"]*\\bnews-figure\\b[^"]*"[^<>]*>\\s*<img\\b[^<>]*>\\s*</figure>';
  let out = String(s || '');
  out = out.replace(
    new RegExp(`<div class="news-figure-grid">(\\s*(?:${fig}\\s*){2,})</div>`, 'gi'),
    '$1'
  );
  return out.replace(
    new RegExp(`((?:${fig})(?:\\s*${fig})+)`, 'gi'),
    (block) => `<div class="news-figure-grid">${block.trim()}</div>\n`
  );
}

/**
 * Rewrite already-rendered zamimg screenshot URLs using Gatherer imageType map.
 * Safe no-op when meta is missing for an id.
 */
function rewriteScreenshotUrlsInHtml(html, screenshotMeta = {}) {
  if (!screenshotMeta || !Object.keys(screenshotMeta).length) return String(html || '');
  return String(html || '').replace(
    /https:\/\/wow\.zamimg\.com\/uploads\/screenshots\/(thumb|small|resized|normal)\/(\d+)\.(jpe?g|png|webp)/gi,
    (full, size, id) => {
      const meta = screenshotMeta[id] || screenshotMeta[String(id)];
      if (!meta || meta.imageType == null) return full;
      return buildScreenshotUrl(id, size, meta.imageType) || full;
    }
  );
}

/**
 * Extract Wowhead self-hosted / YouTube video meta from page HTML (`var _ = g_videos; _[id]={…}`).
 * videoType 1 = YouTube (videoId = YT id), 2 = nether.wowhead.com stream (videoId = slug).
 * @returns {Record<string, { id: string, videoType: number, videoId: string, caption?: string, thumbnailScreenshot?: string }>}
 */
function extractWowheadVideosFromPage(pageHtml) {
  const map = {};
  const src = String(pageHtml || '');
  // _[431349]={"id":431349,"user":"…","videoType":2,"videoId":"achievement-back-button-works",…};
  const re =
    /_\s*\[\s*(\d+)\s*\]\s*=\s*\{([^{}]*(?:\{[^{}]*\}[^{}]*)*)\}/g;
  let m;
  while ((m = re.exec(src))) {
    const id = m[1];
    const body = m[2];
    if (!/["']?videoType["']?\s*:/i.test(body) || !/["']?videoId["']?\s*:/i.test(body)) {
      continue;
    }
    const typeM = body.match(/["']?videoType["']?\s*:\s*(\d+)/i);
    const vidM = body.match(/["']?videoId["']?\s*:\s*"([^"]+)"/i);
    if (!typeM || !vidM) continue;
    const capM = body.match(/["']?caption["']?\s*:\s*"((?:\\.|[^"\\])*)"/i);
    const thumbM = body.match(/["']?thumbnailScreenshot["']?\s*:\s*(\d+)/i);
    map[id] = {
      id,
      videoType: Number(typeM[1]) || 0,
      videoId: vidM[1],
      caption: capM ? unescapeJsString(capM[1]) : '',
      thumbnailScreenshot: thumbM ? thumbM[1] : null
    };
  }
  return map;
}

function renderWowheadVideoEmbed(meta, { loop = false, width = null, screenshotMeta = {} } = {}) {
  if (!meta || !meta.videoId) return '';
  const type = Number(meta.videoType) || 0;
  // YouTube
  if (type === 1) {
    const id = String(meta.videoId).replace(/[^A-Za-z0-9_-]/g, '');
    if (!id) return '';
    return `\n\n<div class="news-embed news-embed--youtube"><iframe src="https://www.youtube-nocookie.com/embed/${id}" title="${escapeAttr(meta.caption || 'YouTube')}" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen loading="lazy" referrerpolicy="strict-origin-when-cross-origin"></iframe></div>\n\n`;
  }
  // Wowhead-hosted stream (videoType 2)
  if (type === 2) {
    const streamKey = `${meta.id}-${meta.videoId}`.replace(/[^A-Za-z0-9_-]/g, '');
    if (!streamKey || !meta.id) return '';
    const src = `https://nether.wowhead.com/video-stream/${streamKey}`;
    let poster = '';
    if (meta.thumbnailScreenshot) {
      const thumbId = String(meta.thumbnailScreenshot);
      const ss = screenshotMeta[thumbId] || {};
      poster = buildScreenshotUrl(thumbId, 'normal', ss.imageType);
    }
    const posterAttr = poster ? ` poster="${escapeAttr(poster)}"` : '';
    const loopAttr = loop ? ' loop' : '';
    const widthStyle = width && /^\d+$/.test(String(width)) ? ` style="width:${width}px;max-width:100%"` : '';
    const title = escapeAttr(meta.caption || 'Vidéo');
    return (
      `\n\n<div class="news-embed news-embed--video">`
      + `<video controls playsinline preload="metadata"${loopAttr}${posterAttr}${widthStyle} title="${title}">`
      + `<source src="${escapeAttr(src)}" type="video/mp4">`
      + `</video></div>\n\n`
    );
  }
  return '';
}

/**
 * [video=embed id=N] / [video id=N] → HTML5 / YouTube embed using g_videos meta.
 * Unknown ids are stripped (QA will flag leftover [video=] if conversion failed partially).
 */
/** Hosts allowed as Twitch embed `parent` (must match the page hostname). */
const TWITCH_EMBED_PARENTS = ['guez.io', 'www.guez.io', 'test.guez.io'];

function parseTwitchEmbedUrl(raw) {
  let url = String(raw || '').trim().replace(/^["']+|["']+$/g, '');
  url = url.replace(/\\\//g, '/');
  if (!url) return null;
  if (!/^https?:\/\//i.test(url)) url = `https://${url.replace(/^\/\//, '')}`;
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  const host = parsed.hostname.replace(/^www\./i, '').toLowerCase();
  if (host !== 'twitch.tv' && host !== 'clips.twitch.tv' && host !== 'player.twitch.tv') {
    return null;
  }
  const timeRaw = parsed.searchParams.get('t') || parsed.searchParams.get('time') || '';
  const time = /^[\dhm]+s?$/i.test(timeRaw) ? timeRaw : '';
  let video = parsed.searchParams.get('video');
  let clip = parsed.searchParams.get('clip');
  let channel = parsed.searchParams.get('channel');
  const parts = parsed.pathname.split('/').filter(Boolean);
  if (host === 'clips.twitch.tv' && parts[0]) clip = parts[0];
  else if (parts[0] === 'videos' && parts[1]) video = parts[1];
  else if (parts[0] === 'clip' && parts[1]) clip = parts[1];
  else if (parts[1] === 'clip' && parts[2]) clip = parts[2];
  else if (parts[0] && !['videos', 'directory', 'downloads', 'p', 'settings'].includes(parts[0].toLowerCase())) {
    channel = channel || parts[0];
  }
  video = video && /^\d+$/.test(String(video)) ? String(video) : '';
  clip = clip && /^[A-Za-z0-9_-]+$/.test(String(clip)) ? String(clip) : '';
  channel = channel && /^[A-Za-z0-9_]{3,25}$/.test(String(channel)) ? String(channel) : '';
  if (!video && !clip && !channel) return null;
  return { video, clip, channel, time };
}

function renderTwitchEmbed(meta) {
  if (!meta) return '';
  const parents = TWITCH_EMBED_PARENTS.map((p) => `parent=${encodeURIComponent(p)}`).join('&');
  // Clips must use clips.twitch.tv/embed — player.twitch.tv/?clip= yields
  // "Please specify valid set of arguments".
  if (meta.clip) {
    const q = [`clip=${encodeURIComponent(meta.clip)}`, parents, 'autoplay=false'];
    const src = `https://clips.twitch.tv/embed?${q.join('&')}`;
    return (
      `\n\n<div class="news-embed news-embed--twitch">`
      + `<iframe src="${escapeAttr(src)}" title="Twitch clip" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen loading="lazy"></iframe>`
      + `</div>\n\n`
    );
  }
  const q = [parents, 'autoplay=false'];
  if (meta.video) q.unshift(`video=${meta.video}`);
  else q.unshift(`channel=${encodeURIComponent(meta.channel)}`);
  if (meta.time && meta.video) q.push(`time=${encodeURIComponent(meta.time)}`);
  const src = `https://player.twitch.tv/?${q.join('&')}`;
  return (
    `\n\n<div class="news-embed news-embed--twitch">`
    + `<iframe src="${escapeAttr(src)}" title="Twitch" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen loading="lazy"></iframe>`
    + `</div>\n\n`
  );
}

/**
 * Wowhead `[twitch=URL]` / `[twitch]URL[/twitch]` → player.twitch.tv iframe.
 */
function convertTwitchBb(s) {
  let out = String(s || '');
  out = out.replace(/\[twitch=([^\]]{1,500})\](?:\s*\[\/twitch\])?/gi, (_, url) => {
    const meta = parseTwitchEmbedUrl(url);
    return meta ? renderTwitchEmbed(meta) : '';
  });
  out = out.replace(/\[twitch\]\s*(https?:\/\/[^\]<\s]+)\s*\[\/twitch\]/gi, (_, url) => {
    const meta = parseTwitchEmbedUrl(url);
    return meta ? renderTwitchEmbed(meta) : '';
  });
  return out;
}

/**
 * Wowhead `[reddit=URL width=N]` / `[reddit-video=URL]` → static link card (Wowhead loads the
 * embed.reddit.com widget; we stay CSP-clean, no third-party script). Handles the stored form where
 * the URL was already auto-linked: `[reddit=<a href="URL" …>URL</a>]`. Only https://(www.|old.)reddit.com
 * post URLs become a card; anything else is left as text (unchanged; the auto-link <a> is dropped).
 */
// Bounded quantifiers + href read from the captured tag: the previous nested lazy/greedy form was
// cubic on crafted input (53 KB → 6 s) and enhanceNewsHtml runs it on every /news/:id render.
// Character classes are disjoint from what follows them ([^<>] before ">", no "["/"]"/space in the plain URL,
// tail must start with a space), so every start scans at most to the next "<" or "[": linear on 335 KB.
// Linked form also accepts the closing "]" swallowed by linkifyUrls (`…/slug/]</a>`, stored EN 383614).
const REDDIT_BB_RE = /\[reddit(?:-video)?=\s{0,8}(?:(<a\b[^<>]{0,2000}>)[^<]{0,2000}<\/a>(?:[^\][<]{0,200}\])?|([^\][\s<]{1,2000})(?:\s[^\][<]{0,200})?\])/gi;

function renderRedditCard(rawUrl) {
  let u;
  try {
    u = new URL(String(rawUrl).trim());
  } catch {
    return null;
  }
  if (u.protocol !== 'https:' || !/^(?:www\.|old\.)?reddit\.com$/i.test(u.hostname)) return null;
  if (u.username || u.password || u.port) return null;
  const m = u.pathname.match(/^\/r\/([A-Za-z0-9_]{2,32})\/comments\/([a-z0-9]{1,12})(?:\/([A-Za-z0-9_%-]{0,200}))?\/?$/);
  if (!m) return null;
  const sub = `r/${m[1]}`;
  const href = `https://${u.hostname.toLowerCase()}/r/${m[1]}/comments/${m[2]}/${m[3] ? `${m[3]}/` : ''}`;
  let title = '';
  try {
    title = decodeURIComponent(m[3] || '').replace(/[_-]+/g, ' ').trim();
  } catch {
    title = '';
  }
  title = title ? title.charAt(0).toUpperCase() + title.slice(1) : `Discussion ${sub}`;
  return (
    `<a class="news-reddit" href="${escapeAttr(href)}" target="_blank" rel="noopener noreferrer">`
    + '<span class="news-reddit__icon"></span>'
    + '<span class="news-reddit__body">'
    + `<span class="news-reddit__meta">Reddit · ${escapeHtml(sub)}</span>`
    + `<span class="news-reddit__title">${escapeHtml(title)}</span>`
    + '</span>'
    + '<span class="news-reddit__go">↗</span>'
    + '</a>'
  );
}

function convertRedditBb(s) {
  return String(s || '').replace(REDDIT_BB_RE, (full, aTag, plain) => {
    let raw = plain;
    if (aTag != null) {
      const h = /\shref="([^"]*)"/i.exec(aTag);
      if (!h) return full;
      raw = h[1].replace(/\]+$/, '');
    }
    const url = String(raw).replace(/&amp;/g, '&');
    // Rejected URL: keep the text as it already is (no re-escape -> no "&amp;amp;"); the linked form only loses its
    // <a>. Neither branch of REDDIT_BB_RE can leave a "<" once the tags are stripped.
    const card = renderRedditCard(url);
    if (card) return card;
    return aTag != null ? full.replace(/<[^<>]*>/g, '') : full;
  });
}

/** Wowhead `[money=COPPER]` → gold / silver / copper amounts (coins drawn in CSS). */
function convertMoneyBb(s) {
  return String(s || '').replace(/\[money=(\d{1,15})(?![\d.])[^\]<]{0,200}\]/gi, (_, n) => {
    const c = Number(n);
    const parts = [
      [Math.floor(c / 10000), 'g'],
      [Math.floor(c / 100) % 100, 's'],
      [c % 100, 'c']
    ].filter(([v], i) => v > 0 || (i === 0 && c === 0));
    const fmt = (v) => String(v).replace(/\B(?=(\d{3})+(?!\d))/g, '\u202f');
    return `<span class="news-money">${parts
      .map(([v, k]) => `<span class="news-money__${k}">${fmt(v)}</span>`)
      .join(' ')}</span>`;
  });
}

/** Wowhead `[bluetweet id=N]` → static X/Twitter card (WH.markup.tags.bluetweet). */
const TWEET_CACHE_PATH = path.join(__dirname, '../data/wow-tweet-cache.json');
const TWEET_ID_RE = /^\d{5,25}$/;
let tweetCacheMem = null;

function tweetStatusUrl(id) {
  return `https://x.com/i/web/status/${id}`;
}

function loadTweetCache() {
  if (tweetCacheMem) return tweetCacheMem;
  tweetCacheMem = {};
  try {
    if (fs.existsSync(TWEET_CACHE_PATH)) {
      const raw = JSON.parse(fs.readFileSync(TWEET_CACHE_PATH, 'utf8'));
      if (raw && typeof raw === 'object') tweetCacheMem = raw.tweets || raw;
    }
  } catch {
    tweetCacheMem = {};
  }
  return tweetCacheMem;
}

function saveTweetCache() {
  if (!tweetCacheMem) return;
  try {
    const dir = path.dirname(TWEET_CACHE_PATH);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(
      TWEET_CACHE_PATH,
      JSON.stringify({ updatedAt: new Date().toISOString(), tweets: tweetCacheMem }, null, 2)
    );
  } catch {
    /* ignore */
  }
}

function collectBluetweetIds(html) {
  const ids = new Set();
  const src = String(html || '');
  const res = [
    /\[bluetweet[^\]]*\bid\s*=\s*(\d{5,25})/gi,
    /\[bluetweet=(\d{5,25})/gi,
    /\bdata-tweet-id="(\d{5,25})"/gi
  ];
  for (const re of res) {
    let m;
    while ((m = re.exec(src))) ids.add(m[1]);
  }
  return [...ids];
}

function renderBluetweetCard(id, tweet) {
  const href = (tweet && tweet.url) || tweetStatusUrl(id);
  if (!tweet || !String(tweet.text || '').trim()) {
    return (
      `\n\n<blockquote class="news-bluetweet" data-tweet-id="${escapeAttr(id)}" cite="${escapeAttr(href)}">`
      + `<a class="news-bluetweet__fallback" href="${escapeAttr(href)}" target="_blank" rel="noopener noreferrer" aria-label="Voir le post sur X"></a>`
      + `</blockquote>\n\n`
    );
  }
  const name = tweet.name || tweet.screen_name || 'Tweet';
  const handle = tweet.screen_name ? `@${tweet.screen_name}` : '';
  const avatar = tweet.avatar_url || '';
  const text = escapeHtml(tweet.text || '').replace(/\n/g, '<br>');
  const avatarHtml = avatar
    ? `<img class="news-bluetweet__avatar" src="${escapeAttr(avatar)}" alt="" width="48" height="48" loading="lazy" referrerpolicy="no-referrer">`
    : '';
  const handleHtml = handle
    ? `<span class="news-bluetweet__handle">${escapeHtml(handle)}</span>`
    : '';
  return (
    `\n\n<blockquote class="news-bluetweet" data-tweet-id="${escapeAttr(id)}" cite="${escapeAttr(href)}">`
    + `<a class="news-bluetweet__card" href="${escapeAttr(href)}" target="_blank" rel="noopener noreferrer">`
    + `<div class="news-bluetweet__head">${avatarHtml}<div class="news-bluetweet__who">`
    + `<span class="news-bluetweet__name">${escapeHtml(name)}</span>${handleHtml}`
    + `</div></div>`
    + `<p class="news-bluetweet__text">${text}</p>`
    + `</a></blockquote>\n\n`
  );
}

function convertBluetweetBb(s, tweetMap = {}) {
  let out = String(s || '');
  out = out.replace(
    /(?:<p\b[^<>]*>\s*)?\[bluetweet([^\]]{0,500})\]\s*(?:<\/p>)?/gi,
    (full, attrs) => {
      const idM = String(attrs).match(/(\d{5,25})/);
      if (!idM) return '';
      const id = idM[1];
      return renderBluetweetCard(id, tweetMap[id] || null);
    }
  );
  return out;
}

async function fetchTweetById(id) {
  if (!TWEET_ID_RE.test(String(id))) return null;
  const cache = loadTweetCache();
  if (cache[id] && cache[id].text) return cache[id];
  const { fetchJson } = require('./fetch-json');
  const { status, data } = await fetchJson(`https://api.fxtwitter.com/status/${id}`, 8000);
  const t = data && data.tweet;
  if (status !== 200 || !t) return cache[id] || null;
  const a = t.author || {};
  const row = {
    id: String(t.id || id),
    text: String(t.text || ''),
    name: String(a.name || ''),
    screen_name: String(a.screen_name || ''),
    avatar_url: String(a.avatar_url || ''),
    url: String(t.url || tweetStatusUrl(id))
  };
  cache[id] = row;
  saveTweetCache();
  return row;
}

async function hydrateBluetweetsInHtml(html) {
  let out = convertBluetweetBb(html);
  const ids = collectBluetweetIds(out);
  if (!ids.length) return out;
  const map = {};
  for (const id of ids) {
    try {
      map[id] = await fetchTweetById(id);
    } catch {
      map[id] = null;
    }
  }
  out = out.replace(
    /<blockquote class="news-bluetweet"[^<>]*data-tweet-id="(\d{5,25})"[^<>]*>[\s\S]*?<\/blockquote>/gi,
    (full, id) => {
      if (!map[id] || !map[id].text) return full;
      return renderBluetweetCard(id, map[id]).trim();
    }
  );
  return out;
}

function isRaiderIoIframe(tag) {
  return /<iframe\b/i.test(tag) && /src=["']https?:\/\/(?:www\.)?raider\.io\//i.test(tag);
}

/**
 * Wrap Raider.io raid-roster iframes so CSS + CSP can treat them as news embeds.
 */
function wrapRaiderIoIframes(html) {
  let out = String(html || '');
  out = out.replace(
    /<(div|p)\b([^<>]*\bclass="[^"]*\bnews-center\b[^"]*"[^<>]*)>\s*(<iframe\b[^<>]*\bsrc=["']https?:\/\/(?:www\.)?raider\.io\/[^"']+["'][^<>]*>\s*<\/iframe>)\s*<\/\1>/gi,
    '<div class="news-embed news-embed--rio">$3</div>'
  );
  out = out.replace(/<iframe\b[^<>]*>\s*<\/iframe>/gi, (full, offset) => {
    if (!isRaiderIoIframe(full)) return full;
    const before = out.slice(Math.max(0, offset - 96), offset);
    if (/news-embed--rio[^<>]*>\s*$/i.test(before)) return full;
    return `<div class="news-embed news-embed--rio">${full}</div>`;
  });
  return out;
}

function convertWowheadVideos(s, videoMeta = {}, screenshotMeta = {}) {
  return String(s || '').replace(
    /\[video([^\]]*)\](?:\s*\[\/video\])?/gi,
    (full, attrs = '') => {
      const idM = String(attrs).match(/\bid\s*=\s*(\d+)/i);
      if (!idM) return '';
      const meta = videoMeta[idM[1]];
      if (!meta) {
        // Keep a data marker so QA can detect missing resolution (stripped of playable media)
        return `\n\n<!-- news-video-unresolved id=${idM[1]} -->\n\n`;
      }
      const loop = /\bloop\s*=\s*["']?true["']?/i.test(attrs);
      const widthM = String(attrs).match(/\bwidth\s*=\s*["']?(\d+)/i);
      return renderWowheadVideoEmbed(meta, {
        loop,
        width: widthM ? widthM[1] : null,
        screenshotMeta
      });
    }
  );
}

/**
 * Balanced `[div …]…[/div]` starting at `openIndex` (index of `[div`).
 * Wowhead housing tooltips nest several divs inside the border-image card.
 */
function sliceBalancedBbDiv(src, openIndex) {
  const s = String(src || '');
  if (!s.startsWith('[div', openIndex)) return null;
  let depth = 0;
  let j = openIndex;
  while (j < s.length) {
    if (s.startsWith('[div', j)) {
      depth += 1;
      const close = s.indexOf(']', j);
      if (close < 0) return null;
      j = close + 1;
      continue;
    }
    if (s.startsWith('[/div]', j)) {
      depth -= 1;
      j += 6;
      if (depth === 0) return s.slice(openIndex, j);
      continue;
    }
    j += 1;
  }
  return null;
}

function tokenizeDecorBb(src) {
  const re = /\[(\/?)([A-Za-z][\w-]*)([^\]]*)\]/g;
  const tokens = [];
  let last = 0;
  let m;
  const s = String(src || '');
  while ((m = re.exec(s))) {
    if (m.index > last) tokens.push({ t: 'text', v: s.slice(last, m.index) });
    tokens.push({
      t: 'tag',
      close: Boolean(m[1]),
      name: m[2].toLowerCase(),
      attrs: m[3] || ''
    });
    last = m.index + m[0].length;
  }
  if (last < s.length) tokens.push({ t: 'text', v: s.slice(last) });
  return tokens;
}

function decorBbAttr(attrs, key) {
  const quoted = String(attrs || '').match(new RegExp(`\\b${key}\\s*=\\s*"([^"]*)"`, 'i'));
  if (quoted) return quoted[1];
  const bare = String(attrs || '').match(new RegExp(`\\b${key}\\s*=\\s*([^\\s\\]]+)`, 'i'));
  return bare ? bare[1].replace(/^["']|["']$/g, '') : '';
}

function decorImgSrc(attrs) {
  const raw = decorBbAttr(attrs, 'src');
  if (!raw) return '';
  return raw.replace(/\\\//g, '/');
}

function decorIcoHtml(src) {
  const url = String(src || '');
  if (!/^https:\/\/wow\.zamimg\.com\//i.test(url)) return '';
  if (/wh-logo-81\.png/i.test(url)) return '';
  return (
    `<img class="news-decor-tip__ico" src="${escapeAttr(url)}" alt="" width="14" height="14"`
    + ` loading="lazy" decoding="async" referrerpolicy="no-referrer">`
  );
}

function tidyDecorInline(html) {
  return String(html || '')
    .replace(/[ \t]*\n[ \t]*/g, ' ')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

function decorColorKind(attrs) {
  const a = String(attrs || '').replace(/^=/, '').trim().toLowerCase();
  if (a === 'q') return 'label';
  if (/^#[0-9a-f]{3,8}$/.test(a)) return 'hex';
  if (/^q\d/.test(a)) return 'quality';
  return 'other';
}

const DECOR_VENDOR_LABELS = new Set(['vendor', 'zone', 'cost', 'item']);
const DECOR_BUDGET_ICON = 'https://wow.zamimg.com/images/wow/TextureAtlas/live/house-decor-budget-icon.webp';
const DECOR_XP_ICON = 'https://wow.zamimg.com/images/wow/TextureAtlas/live/housing-dashboard-estatexp-icon.webp';

function parseDecorTooltipCard(bb) {
  const raw = String(bb || '');
  const inner = raw.replace(/^\[div[^\]]*\]/i, '').replace(/\[\/div\]\s*$/i, '');
  const tokens = tokenizeDecorBb(inner);
  const card = {
    href: '',
    quality: 'q2',
    name: '',
    budget: '',
    budgetIcon: DECOR_BUDGET_ICON,
    xpText: '',
    xpIcon: DECOR_XP_ICON,
    cats: [],
    stats: [],
    vendors: [],
    itemHtml: '',
    shot: '',
    badge: ''
  };

  for (let i = 0; i < tokens.length; i += 1) {
    const t = tokens[i];
    if (t.t !== 'tag' || t.close || t.name !== 'url') continue;
    const href = t.attrs.replace(/^=/, '').trim().replace(/\\\//g, '/');
    if (!/\/decor\//i.test(href)) continue;
    if (/^https:\/\/(?:www\.)?wowhead\.com\//i.test(href)) card.href = href;
    let name = '';
    let q = 'q2';
    i += 1;
    while (i < tokens.length && !(tokens[i].t === 'tag' && tokens[i].close && tokens[i].name === 'url')) {
      const u = tokens[i];
      if (u.t === 'tag' && !u.close && u.name === 'color') {
        const qm = String(u.attrs || '').match(/^=(q[0-5])\b/i);
        if (qm) q = qm[1].toLowerCase();
      }
      if (u.t === 'text') name += u.v;
      i += 1;
    }
    card.name = name.replace(/\s+/g, ' ').trim();
    card.quality = q;
    break;
  }

  for (const t of tokens) {
    if (t.t !== 'tag' || t.close || t.name !== 'img') continue;
    const src = decorImgSrc(t.attrs);
    if (/house-decor-budget-icon/i.test(src)) card.budgetIcon = src;
    else if (/housing-dashboard-estatexp-icon/i.test(src)) card.xpIcon = src;
    else if (/category-icons_/i.test(src)) {
      /* filled below with the following text */
    } else if (/\/fileId\//i.test(src) && !card.shot) card.shot = src;
  }

  const budgetM = inner.match(/\[b\]\s*(\d+)\s*\[\/b\]/i);
  if (budgetM) card.budget = budgetM[1];
  const xpM = inner.match(/\+\s*(\d+)\s*House XP/i);
  if (xpM) card.xpText = `+${xpM[1]} House XP`;

  for (let i = 0; i < tokens.length; i += 1) {
    const t = tokens[i];
    if (t.t !== 'tag' || t.close || t.name !== 'img') continue;
    const src = decorImgSrc(t.attrs);
    if (!/category-icons_/i.test(src)) continue;
    let label = '';
    const next = tokens[i + 1];
    if (next && next.t === 'text') label = next.v;
    label = label.replace(/\s+/g, ' ').trim().replace(/\s+-\s+/g, ' : ');
    if (label) card.cats.push({ src, label });
  }

  for (let i = 0; i < tokens.length; i += 1) {
    const t = tokens[i];
    if (t.t !== 'tag' || t.close || t.name !== 'span') continue;
    const style = decorBbAttr(t.attrs, 'style');
    if (!/letter-spacing:\s*\.1em/i.test(style)) continue;
    let text = '';
    for (let k = i + 1; k < tokens.length; k += 1) {
      if (tokens[k].t === 'tag' && tokens[k].close && tokens[k].name === 'span') break;
      if (tokens[k].t === 'text') text += tokens[k].v;
    }
    const badge = text.replace(/\s+/g, '').toUpperCase();
    if (badge === 'OLD' || badge === 'NEW') card.badge = badge;
  }

  function collectValue(start) {
    let html = '';
    let j = start;
    while (j < tokens.length) {
      const t = tokens[j];
      if (t.t === 'tag' && !t.close && t.name === 'color') break;
      if (t.t === 'tag' && !t.close && t.name === 'span') {
        const style = decorBbAttr(t.attrs, 'style');
        const cls = `${t.attrs} ${decorBbAttr(t.attrs, 'class')}`;
        if (/letter-spacing:\s*\.1em/i.test(style)) break;
        if (/tooltip-inside-icon/i.test(cls)) {
          j += 1;
          let depth = 1;
          while (j < tokens.length && depth) {
            if (tokens[j].t === 'tag' && tokens[j].name === 'span' && !tokens[j].close) depth += 1;
            else if (tokens[j].t === 'tag' && tokens[j].name === 'span' && tokens[j].close) depth -= 1;
            j += 1;
          }
          continue;
        }
        if (/line-through/i.test(style) || /rgba\(\s*50\s*,\s*215\s*,\s*75/i.test(style)) {
          j += 1;
          let num = '';
          while (j < tokens.length && !(tokens[j].t === 'tag' && tokens[j].close && tokens[j].name === 'span')) {
            if (tokens[j].t === 'text') num += tokens[j].v;
            j += 1;
          }
          if (j < tokens.length) j += 1;
          const n = num.replace(/\s+/g, '');
          if (n) {
            const kind = /line-through/i.test(style)
              ? ' news-decor-tip__cost--old'
              : ' news-decor-tip__cost--new';
            html += `<span class="news-decor-tip__cost${kind}">${escapeHtml(n)}</span> `;
          }
          continue;
        }
        j += 1;
        continue;
      }
      if (t.t === 'tag' && !t.close && t.name === 'url') {
        const href = t.attrs.replace(/^=/, '').trim();
        const idM = href.match(/item=(\d+)/i);
        j += 1;
        let innerHasName = false;
        let depth = 1;
        while (j < tokens.length && depth) {
          const u = tokens[j];
          if (u.t === 'tag' && u.name === 'url' && !u.close) depth += 1;
          else if (u.t === 'tag' && u.name === 'url' && u.close) depth -= 1;
          else if (u.t === 'tag' && !u.close && u.name === 'color' && /^=q\d/i.test(u.attrs)) innerHasName = true;
          j += 1;
        }
        if (idM) html += innerHasName ? `[item=${idM[1]}] ` : `[item=${idM[1]} guezicon] `;
        continue;
      }
      if (t.t === 'tag' && !t.close && t.name === 'img') {
        const src = decorImgSrc(t.attrs);
        if (!/wh-logo-81\.png|\/fileId\/|category-icons_/i.test(src)) {
          const ico = decorIcoHtml(src);
          if (ico) html += `${ico} `;
        }
        j += 1;
        continue;
      }
      if (t.t === 'tag' && !t.close && t.name === 'model') {
        j += 1;
        while (j < tokens.length && !(tokens[j].t === 'tag' && tokens[j].close && tokens[j].name === 'model')) j += 1;
        if (j < tokens.length) j += 1;
        continue;
      }
      if (t.t === 'text') {
        const text = t.v.replace(/View in 3D/gi, '').replace(/\s+/g, ' ');
        if (text.trim()) html += text;
        j += 1;
        continue;
      }
      j += 1;
    }
    return { html: tidyDecorInline(html), next: j };
  }

  let j = 0;
  while (j < tokens.length) {
    const t = tokens[j];
    if (t.t === 'tag' && !t.close && t.name === 'color' && decorColorKind(t.attrs) === 'hex') {
      j += 1;
      while (j < tokens.length && !(tokens[j].t === 'tag' && tokens[j].close && tokens[j].name === 'color')) j += 1;
      if (j < tokens.length) j += 1;
      continue;
    }
    if (!(t.t === 'tag' && !t.close && t.name === 'color' && decorColorKind(t.attrs) === 'label')) {
      j += 1;
      continue;
    }
    j += 1;
    let labelText = '';
    const labelImgs = [];
    while (j < tokens.length && !(tokens[j].t === 'tag' && tokens[j].close && tokens[j].name === 'color')) {
      if (tokens[j].t === 'text') labelText += tokens[j].v;
      if (tokens[j].t === 'tag' && !tokens[j].close && tokens[j].name === 'img') {
        labelImgs.push(decorImgSrc(tokens[j].attrs));
      }
      j += 1;
    }
    if (j < tokens.length) j += 1;
    const label = labelText.replace(/:\s*$/, '').replace(/\s+/g, ' ').trim();
    const val = collectValue(j);
    j = val.next;
    const iconHtml = labelImgs.map(decorIcoHtml).filter(Boolean).join(' ');
    const valueHtml = tidyDecorInline(`${iconHtml}${iconHtml && val.html ? ' ' : ''}${val.html}`);
    if (!label) continue;
    const key = label.toLowerCase();
    if (key === 'vendor') {
      card.vendors.push({ vendor: valueHtml.replace(/<[^<>]+>/g, '').trim(), zone: '', costHtml: '' });
    } else if (key === 'zone') {
      if (!card.vendors.length) card.vendors.push({ vendor: '', zone: '', costHtml: '' });
      card.vendors[card.vendors.length - 1].zone = valueHtml.replace(/<[^<>]+>/g, '').trim();
    } else if (key === 'cost') {
      if (!card.vendors.length) card.vendors.push({ vendor: '', zone: '', costHtml: '' });
      card.vendors[card.vendors.length - 1].costHtml = valueHtml;
    } else if (key === 'item') {
      card.itemHtml = valueHtml;
    } else if (!DECOR_VENDOR_LABELS.has(key)) {
      card.stats.push({ k: label, v: valueHtml });
    }
  }

  if (!card.name && card.href) {
    const slug = (card.href.match(/\/decor\/([^/?#]+)/i) || [])[1] || '';
    card.name = slug.replace(/-\d+$/, '').replace(/-/g, ' ').trim();
  }
  return card.name ? card : null;
}

function renderDecorTip(card) {
  const side = card.badge === 'NEW' ? 'new' : 'old';
  const q = /^q[0-5]$/.test(card.quality) ? card.quality : 'q2';
  const name = escapeHtml(card.name);
  const nameHtml = card.href
    ? `<a class="news-decor-tip__name news-wh-item--${q}" href="${escapeAttr(card.href)}" target="_blank" rel="noopener noreferrer">${name}</a>`
    : `<span class="news-decor-tip__name news-wh-item--${q}">${name}</span>`;
  const budget = card.budget
    ? `<p class="news-decor-tip__budget">${decorIcoHtml(card.budgetIcon)}<strong>${escapeHtml(card.budget)}</strong>${decorIcoHtml(card.xpIcon)}<span>${escapeHtml(card.xpText || '+10 House XP')}</span></p>`
    : '';
  const cats = card.cats.length
    ? `<p class="news-decor-tip__cats">${card.cats.map((c) => `<span class="news-decor-tip__cat">${decorIcoHtml(c.src)}<span>${escapeHtml(c.label)}</span></span>`).join('')}</p>`
    : '';
  const stats = card.stats.length
    ? `<ul class="news-decor-tip__stats">${card.stats.map((st) => `<li><span class="news-decor-tip__k">${escapeHtml(st.k)}</span><span class="news-decor-tip__v">${st.v}</span></li>`).join('')}</ul>`
    : '';
  const vendors = card.vendors.length
    ? `<ul class="news-decor-tip__vendors">${card.vendors.map((v) => {
      const bits = [];
      if (v.vendor) bits.push(`<span class="news-decor-tip__vendor"><span class="news-decor-tip__k">Vendor</span><span class="news-decor-tip__proper">${escapeHtml(v.vendor)}</span></span>`);
      if (v.zone) bits.push(`<span class="news-decor-tip__vendor"><span class="news-decor-tip__k">Zone</span><span class="news-decor-tip__proper">${escapeHtml(v.zone)}</span></span>`);
      if (v.costHtml) bits.push(`<span class="news-decor-tip__vendor"><span class="news-decor-tip__k">Cost</span><span class="news-decor-tip__v">${v.costHtml}</span></span>`);
      return `<li>${bits.join('')}</li>`;
    }).join('')}</ul>`
    : '';
  const item = card.itemHtml
    ? `<p class="news-decor-tip__item"><span class="news-decor-tip__k">Item</span> ${card.itemHtml}</p>`
    : '';
  const shot = card.shot
    ? `<figure class="news-figure news-decor-tip__shot"><img src="${escapeAttr(card.shot)}" width="200" alt="${escapeAttr(card.name)}" loading="lazy" decoding="async" referrerpolicy="no-referrer"></figure>`
    : '';
  const badge = card.badge
    ? `<span class="news-decor-tip__badge">${escapeHtml(card.badge)}</span>`
    : '';
  return (
    `<div class="news-decor-tip news-decor-tip--${side}">`
    + `<div class="news-decor-tip__body">${nameHtml}${budget}${cats}${stats}${vendors}${item}</div>`
    + `${shot}${badge}</div>`
  );
}

function renderDecorCompareGroup(cards) {
  const chunks = [];
  for (let i = 0; i < cards.length; i += 1) {
    const a = cards[i];
    const b = cards[i + 1];
    if (a && b && a.badge === 'OLD' && b.badge === 'NEW' && a.name === b.name) {
      chunks.push(`<div class="news-decor-compare">\n${renderDecorTip(a)}\n${renderDecorTip(b)}\n</div>`);
      i += 1;
    } else if (a) {
      chunks.push(`<div class="news-decor-compare">\n${renderDecorTip(a)}\n</div>`);
    }
  }
  return chunks.join('\n\n');
}

function decorGapIsChrome(gap) {
  const stripped = String(gap || '')
    .replace(/\[\/?(?:span|div|center|br)(?:\s[^\]]*)?\]/gi, '')
    .replace(/\s+/g, '');
  return stripped.length === 0;
}

/**
 * Wowhead housing price cards (`border-image` of tooltip.png, OLD then NEW)
 * become a side-by-side pair. Icons stay inline. The Wowhead watermark and
 * the dead "View in 3D" model button are dropped.
 */
function convertDecorTooltipBb(markup) {
  const original = String(markup || '');
  if (!/tooltip\.png/i.test(original)) return original;
  const s = original.replace(/\\\//g, '/');
  const ranges = [];
  const re = /\[div\b[^\]]*tooltip\.png[^\]]*\]/gi;
  let m;
  while ((m = re.exec(s))) {
    const full = sliceBalancedBbDiv(s, m.index);
    if (!full) continue;
    ranges.push({ start: m.index, end: m.index + full.length, full });
    re.lastIndex = m.index + full.length;
  }
  if (!ranges.length) return original;
  const parsed = ranges.map((r) => parseDecorTooltipCard(r.full));
  if (parsed.some((c) => !c)) return original;

  const groups = [];
  let cur = [0];
  for (let i = 1; i < ranges.length; i += 1) {
    const gap = s.slice(ranges[i - 1].end, ranges[i].start);
    if (decorGapIsChrome(gap)) cur.push(i);
    else {
      groups.push(cur);
      cur = [i];
    }
  }
  groups.push(cur);

  const replacements = groups.map((idxs) => {
    let a = ranges[idxs[0]].start;
    let b = ranges[idxs[idxs.length - 1]].end;
    const centerOpen = s.lastIndexOf('[center]', a);
    const centerClose = s.indexOf('[/center]', b);
    if (centerOpen >= 0 && centerClose >= b) {
      const lead = s.slice(centerOpen, a);
      const trail = s.slice(b, centerClose + '[/center]'.length);
      if (decorGapIsChrome(lead) && decorGapIsChrome(trail) && !/\[\/center\]/i.test(lead)) {
        a = centerOpen;
        b = centerClose + '[/center]'.length;
      }
    }
    return { a, b, html: renderDecorCompareGroup(idxs.map((i) => parsed[i])) };
  });

  let out = s;
  for (let g = replacements.length - 1; g >= 0; g -= 1) {
    const r = replacements[g];
    out = `${out.slice(0, r.a)}\n\n${r.html}\n\n${out.slice(r.b)}`;
  }
  return out;
}

const DECOR_FR_PHRASES = [
  [/Holiday\/Event/g, 'Fête : événement'],
  [/Large Lights/g, 'grandes lumières'],
  [/House XP/g, 'XP de maison'],
  [/Placed on/g, 'Placé sur']
];
const DECOR_FR_WORDS = [
  ['Placeable', 'Posable'],
  ['Lighting', 'Éclairage'],
  ['Indoors', 'Intérieur'],
  ['Outdoors', 'Extérieur'],
  ['Floor', 'Sol'],
  ['Medium', 'Moyen'],
  ['Small', 'Petit'],
  ['Large', 'Grand'],
  ['Dyeable', 'Teintable'],
  ['Expansion', 'Extension'],
  ['Theme', 'Thème'],
  ['Color', 'Couleur'],
  ['Holiday', 'Fête'],
  ['Vendor', 'Vendeur'],
  ['Cost', 'Coût'],
  ['Item', 'Objet'],
  ['Size', 'Taille'],
  ['Magical', 'Magique'],
  ['Spooky', 'Effrayant'],
  ['Gray', 'Gris'],
  ['Green', 'Vert'],
  ['Human', 'Humain']
];

function localizeDecorTextNode(text) {
  const raw = String(text || '');
  if (!raw.trim()) return raw;
  if (/^\s*No\s*$/.test(raw)) return raw.replace('No', 'Non');
  let out = raw;
  for (const [re, fr] of DECOR_FR_PHRASES) out = out.replace(re, fr);
  for (const [en, fr] of DECOR_FR_WORDS) {
    const re = new RegExp(`(?<![\\p{L}\\p{N}])${en.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'gu');
    out = out.replace(re, fr);
  }
  return out;
}

/**
 * French labels inside housing tooltip cards. Skips decor names, vendor and
 * zone names, OLD/NEW badges, and item chips.
 */
function localizeDecorTooltipLabels(html) {
  const parts = String(html || '').split(/(<[^<>]+>)/g);
  const stack = [];
  const out = [];
  for (const part of parts) {
    if (part.startsWith('<')) {
      const close = part.match(/^<\/([a-z0-9]+)\s*>/i);
      if (close) {
        const name = close[1].toLowerCase();
        for (let k = stack.length - 1; k >= 0; k -= 1) {
          if (stack[k].name === name) {
            stack.splice(k, 1);
            break;
          }
        }
        out.push(part);
        continue;
      }
      const open = part.match(/^<([a-z0-9]+)\b/i);
      if (open && !/\/>$/.test(part)) {
        const cls = (part.match(/\bclass="([^"]*)"/i) || [])[1] || '';
        stack.push({
          name: open[1].toLowerCase(),
          tip: /(^|\s)news-decor-tip(\s|$)/.test(cls),
          skip: /news-decor-tip__(?:name|proper|badge)|\bnews-wh-item\b/.test(cls)
        });
      }
      out.push(part);
      continue;
    }
    const inTip = stack.some((s) => s.tip);
    const skip = stack.some((s) => s.skip);
    out.push(inTip && !skip ? localizeDecorTextNode(part) : part);
  }
  return out.join('');
}

function extractDivsByClass(html, className) {
  const src = String(html || '');
  const re = new RegExp(`<div\\b[^<>]*\\bclass="[^"]*\\b${className}\\b[^"]*"[^<>]*>`, 'gi');
  const found = [];
  let m;
  while ((m = re.exec(src))) {
    const full = sliceBalancedElement(src, m.index);
    if (!full) continue;
    found.push({ index: m.index, full });
    re.lastIndex = m.index + full.length;
  }
  return found;
}

function countDecorTipCards(html) {
  return (String(html || '').match(/class="news-decor-tip /g) || []).length;
}

/**
 * Keep FR housing cards in lockstep with EN. When the translator drops a pair,
 * copy the EN cards and apply the deterministic label map.
 */
function syncDecorTooltipsFromEn(enHtml, frHtml) {
  const enBlocks = extractDivsByClass(enHtml, 'news-decor-compare');
  if (!enBlocks.length) return String(frHtml || '');
  let out = String(frHtml || '');
  const frBlocks = extractDivsByClass(out, 'news-decor-compare');
  const enTips = countDecorTipCards(enHtml);
  const frTips = countDecorTipCards(out);
  if (frTips === enTips && frBlocks.length === enBlocks.length) {
    return localizeDecorTooltipLabels(out);
  }
  const localized = enBlocks.map((b) => localizeDecorTooltipLabels(b.full)).join('\n');
  if (!frBlocks.length) return `${out}\n${localized}`;
  for (let i = frBlocks.length - 1; i >= 0; i -= 1) {
    const b = frBlocks[i];
    out = out.slice(0, b.index) + (i === 0 ? localized : '') + out.slice(b.index + b.full.length);
  }
  return out;
}

function protectDecorCompareBlocks(html) {
  const ranges = extractDivsByClass(html, 'news-decor-compare');
  if (!ranges.length) {
    return { html: String(html || ''), restore: (s) => String(s || '') };
  }
  let out = '';
  let last = 0;
  ranges.forEach((r, i) => {
    out += String(html).slice(last, r.index) + `⟦DECOR_${i}⟧`;
    last = r.index + r.full.length;
  });
  out += String(html).slice(last);
  return {
    html: out,
    restore: (s) => String(s || '').replace(
      /⟦DECOR_(\d+)⟧/g,
      (_, n) => ranges[Number(n)]?.full || _
    )
  };
}

/**
 * Convert one markup string to HTML.
 * @param {string} markup
 * @param {{ coverImage?: string|null, locale?: number, spellMeta?: object, pageHtml?: string, gathererNames?: object, videoMeta?: object, screenshotMeta?: object }} opts
 */
async function wowheadMarkupToHtml(markup, opts = {}) {
  let s = String(markup || '').trim();
  if (!s) return { html: '', headings: [], spellIds: [] };

  const locale = opts.locale === 2 ? 2 : 0;
  const spellIds = collectSpellIds(s);
  const spellMeta = opts.spellMeta || (await resolveSpells(spellIds, locale));

  // Wowhead often uses attrs after the id: [item=281429 tooltip], [npc=123 icon]…
  // Decor tooltips link the reward as /item=ID inside [url], not [item=ID].
  const itemIds = [...new Set([
    ...[...s.matchAll(/\[item=(\d+)[^\]]*\]/gi)].map((m) => m[1]),
    ...[...s.matchAll(/\/item=(\d+)/gi)].map((m) => m[1])
  ])];
  // [battle-pet=274233 card] — NPC + Gatherer displayId, rendered as a portrait card
  const battlePetIds = [...s.matchAll(/\[battle-pet=(\d+)[^\]]*\]/gi)].map((m) => m[1]);
  const npcIds = [...new Set([
    ...[...s.matchAll(/\[npc=(\d+)[^\]]*\]/gi)].map((m) => m[1]),
    ...battlePetIds
  ])];
  const objectIds = [...s.matchAll(/\[object=(\d+)[^\]]*\]/gi)].map((m) => m[1]);
  const achievementIds = [...s.matchAll(/\[achievement=(\d+)[^\]]*\]/gi)].map((m) => m[1]);
  const questIds = [...s.matchAll(/\[quest=(\d+)[^\]]*\]/gi)].map((m) => m[1]);
  // [decor=15153] / [decor=15153 card] — housing decor (Gatherer type 201)
  const decorIds = [...s.matchAll(/\[decor=(\d+)[^\]]*\]/gi)].map((m) => m[1]);
  // [mount=3138 card site=ptr2] — Gatherer type 168
  const mountIds = [...s.matchAll(/\[mount=(\d+)[^\]]*\]/gi)].map((m) => m[1]);
  const itemMeta = opts.itemMeta || (await resolveItems(itemIds, locale));
  const npcMeta = opts.npcMeta || (await resolveNpcs(npcIds, locale));
  const achievementMeta =
    opts.achievementMeta || (await resolveAchievements(achievementIds, locale));
  const questMeta = opts.questMeta || (await resolveQuests(questIds, locale));
  const decorMeta = opts.decorMeta || (await resolveDecors(decorIds, locale));
  const mountMeta = opts.mountMeta || (await resolveMounts(mountIds, locale));
  // 2026-11-03 news-currency-icons : met en cache (data/wow-entity-cache.json, clé currency:ID:0) l'icône
  // Wowhead de chaque [currency=ID] ; l'affichage (iconizeCurrencies, lib/wow-news-blocks.js) la montre après
  // le nombre. Échec réseau → rien (texte seul, comme avant).
  for (const cid of new Set([...s.matchAll(/\[currency=(\d+)[^\]]*\]/gi)].map((m) => m[1]))) {
    try {
      // eslint-disable-next-line no-await-in-loop
      await resolveNetherEntity('currency', cid, 0);
    } catch {
      /* texte seul */
    }
  }
  let extractObjectNamesFromPage = () => ({});
  try {
    extractObjectNamesFromPage = require('./wow-news-entities').extractObjectNamesFromPage;
  } catch {
    /* ignore */
  }
  const gatherer =
    opts.gathererNames
    || (opts.pageHtml ? extractGathererNames(opts.pageHtml) : null)
    || { item: {}, currency: {}, title: {}, npc: {}, faction: {}, object: {}, quest: {}, decor: {}, other: {} };
  if (opts.pageHtml && objectIds.length) {
    const fromPage = extractObjectNamesFromPage(opts.pageHtml) || {};
    gatherer.object = { ...(gatherer.object || {}), ...fromPage };
  }
  const videoMeta =
    opts.videoMeta
    || (opts.pageHtml ? extractWowheadVideosFromPage(opts.pageHtml) : {});
  const screenshotMeta =
    opts.screenshotMeta
    || (opts.pageHtml ? extractScreenshotMetaFromPage(opts.pageHtml) : {});

  s = decodeUnicodeEscapes(s);
  s = s.replace(/\[sup\]([\s\S]*?)\[\/sup\]/gi, '<sup>$1</sup>');
  s = s.replace(/\[sub\]([\s\S]*?)\[\/sub\]/gi, '<sub>$1</sub>');

  const lang = locale === 2 ? 'fr' : 'en';

  // Strip meta / UI chrome — keep [cta-button] (primary outbound links)
  // Wowhead renders the post's inline tooltip cards in its [db=ptr|ptr2] env (PTR-only lines such as "Use:")
  const docDataEnv = parseBbDocDataEnv(s);
  s = s.replace(/\[db=[a-z0-9_-]+\]/gi, '');
  s = s.replace(/\[toc\]/gi, '');
  // Dungeon journal / boss ability chrome BEFORE leftover strip dumps them
  s = convertLayoutChromeBb(s);
  s = convertCtaButtons(s, lang);
  // Housing OLD/NEW tooltip cards before [img] turns every icon into a figure.
  s = convertDecorTooltipBb(s);

  {
    const tweetIds = collectBluetweetIds(s);
    const tweetMeta = { ...(opts.tweetMeta || {}) };
    for (const id of tweetIds) {
      if (tweetMeta[id]) continue;
      try {
        tweetMeta[id] = await fetchTweetById(id);
      } catch {
        tweetMeta[id] = null;
      }
    }
    s = convertBluetweetBb(s, tweetMeta);
  }
  s = s.replace(/Continue reading\s*»?/gi, '');
  s = s.replace(/Lire la suite\s*»?/gi, '');
  s = s.replace(/Read more\s*»?/gi, '');

  // YouTube embed: [youtube=ID width=… height=…]
  s = s.replace(
    /\[youtube=([A-Za-z0-9_-]+)[^\]]*\]/gi,
    (_, id) => `\n\n<div class="news-embed news-embed--youtube"><iframe src="https://www.youtube-nocookie.com/embed/${id}" title="YouTube" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen loading="lazy" referrerpolicy="strict-origin-when-cross-origin"></iframe></div>\n\n`
  );

  // Twitch VOD / clip / channel: [twitch=URL]
  s = convertTwitchBb(s);
  s = convertRedditBb(s);
  s = convertMoneyBb(s);

  // Wowhead hosted / linked videos: [video=embed id=N] (needs g_videos from page)
  s = convertWowheadVideos(s, videoMeta, screenshotMeta);

  // Screenshots + tables BEFORE [center]→div (nested centers inside tables would tear them apart)
  s = convertScreenshots(s, screenshotMeta);
  s = convertBbTables(s);
  s = convertWowheadMaps(s);
  s = convertColorBb(s);
  s = convertHeroTalentSymbolBb(s);
  s = convertSpoilers(s, lang);
  s = convertGuideUrls(s);

  // Keep captions; center blocks become semantic centered divs
  s = s.replace(/\[small\]([\s\S]*?)\[\/small\]/gi, '<p class="news-caption">$1</p>');
  s = s.replace(/\[center\]([\s\S]*?)\[\/center\]/gi, (_, inner) => `\n\n<div class="news-center">${inner.trim()}</div>\n\n`);
  // Wowhead often uses [div align=center]…[/div] (sometimes without close)
  s = s.replace(/\[div\s+align\s*=\s*["']?center["']?\s*\]([\s\S]*?)\[\/div\]/gi, (_, inner) => {
    return `\n\n<div class="news-center">${String(inner).trim()}</div>\n\n`;
  });
  // Unclosed / self-opening center markers (common before boss titles)
  s = s.replace(/\[div\s+align\s*=\s*["']?center["']?\s*\]/gi, '\n\n<div class="news-center">\n');
  s = s.replace(/\[\/div\]/gi, '\n</div>\n\n');
  // float=left loot columns (Wowhead journal: Mythic label + 2 cols)
  s = s.replace(
    /\[div\s+float\s*=\s*["']?left["']?\s+width\s*=\s*["']?100%["']?\s*\]([\s\S]*?)\[\/div\]/gi,
    (_, inner) => `\n<div class="news-loot-diff">${inner}</div>\n`
  );
  s = s.replace(
    /(?:\[div\s+float\s*=\s*["']?left["']?\s*\]([\s\S]*?)\[\/div\]\s*){2,}/gi,
    (full) => {
      const cols = [];
      const re = /\[div\s+float\s*=\s*["']?left["']?\s*\]([\s\S]*?)\[\/div\]/gi;
      let mm;
      while ((mm = re.exec(full))) cols.push(`<div class="news-loot-col">${mm[1]}</div>`);
      if (cols.length < 2) return full;
      return `\n<div class="news-loot-cols">${cols.join('')}</div>\n`;
    }
  );
  // Other [div …] → plain div (drop unknown attrs)
  s = s.replace(/\[div([^\]]*)\]/gi, '\n\n<div>\n');

  // Images FIRST (before [url]/linkify) — Wowhead uses [img src=URL border=0] (often no [/img])
  s = s.replace(/\[img([^\]]*)\](?:([\s\S]*?)\[\/img\])?/gi, (full, attrs = '', body = '') => {
    let src = '';
    const attrSrc = String(attrs).match(/src\s*=\s*([^\s\]]+)/i);
    if (attrSrc) src = attrSrc[1].replace(/^["']|["']$/g, '');
    if (!src && body) {
      const m = String(body).match(/https?:\/\/[^\s\[\]<>"']+/i);
      if (m) src = m[0];
    }
    // Recover URL if attrs already mangled with nested markup
    if (src && !/^https?:\/\//i.test(src)) {
      const m = String(attrs + body).match(/https?:\/\/[^\s\[\]<>"']+/i);
      if (m) src = m[0];
    }
    if (!src || !/^https?:\/\//i.test(src)) return '';
    // Strip trailing punctuation from URL
    src = src.replace(/[),.;]+$/g, '');
    const widthM = String(attrs).match(/\bwidth\s*=\s*(\d+)/i);
    const widthAttr = widthM ? ` width="${escapeAttr(widthM[1])}"` : '';
    return `\n\n<figure class="news-figure"><img src="${escapeAttr(src)}" alt=""${widthAttr} loading="lazy" decoding="async" referrerpolicy="no-referrer"></figure>\n\n`;
  });

  s = convertGuideUrls(s);
  s = s.replace(/\[url=([^\]]+)\]([\s\S]*?)\[\/url\]/gi, (_, href, label) => {
    const h = String(href || '').trim();
    // [url=image.png]…[/url] → show the image, not a bare link
    if (/\.(png|jpe?g|gif|webp)(\?|$)/i.test(h) || /\/cms\/content_entry_media\//i.test(h)) {
      return `\n\n<figure class="news-figure"><img src="${escapeAttr(h)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer"></figure>\n\n`;
    }
    // Label is itself only an image URL / leftover [img…]
    const labelUrl = String(label || '').match(/https?:\/\/[^\s<>"']+\.(?:png|jpe?g|gif|webp)/i);
    if (labelUrl && (!String(label).replace(/<[^<>]+>/g, '').trim() || labelUrl[0] === String(label).trim())) {
      return `\n\n<figure class="news-figure"><img src="${escapeAttr(h)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer"></figure>\n\n`;
    }
    return `<a href="${escapeAttr(h)}" target="_blank" rel="noopener noreferrer">${label}</a>`;
  });
  s = s.replace(/\[icon[^\]]*\]\[\/icon\]/gi, '');
  s = s.replace(/\[icon[^\]]*\/\]/gi, '');

  // Entities: item / object / npc / currency / title / faction / achievement
  // Allow optional attrs: [item=281429 tooltip], [currency=3405 icon], etc.
  // `tooltip` → full inline card host (Wowhead news parity); else chip link.
  s = s.replace(/\[item=(\d+)([^\]]*)\]/gi, (_, id, attrs) => {
    const meta = itemMeta[id] || (gatherer.item[id] ? { id, name: gatherer.item[id] } : null);
    if (/\btooltip\b/i.test(String(attrs || ''))) {
      return renderItemTooltipHost(meta, id, { locale, dataEnv: parseBbSiteDataEnv(attrs) ?? docDataEnv });
    }
    if (/\bguezicon\b/i.test(String(attrs || ''))) {
      return renderItemLink(meta, id, { locale, iconOnly: true });
    }
    return renderItemLink(meta, id, { locale });
  });
  // World objects (chests, jars, shells…) — common in renown tables; were silently dropped
  s = s.replace(/\[object=(\d+)[^\]]*\]/gi, (_, id) => {
    const name =
      (gatherer.object && gatherer.object[id])
      || gatherer.other[id]
      || null;
    return renderSimpleEntityLink('object', id, name, { locale });
  });
  s = s.replace(/\[npc=(\d+)[^\]]*\]/gi, (_, id) => {
    const meta = npcMeta[id] || (gatherer.npc[id] ? { id, name: gatherer.npc[id] } : null);
    return renderNpcLink(meta, id, { locale });
  });
  s = s.replace(/\[currency=(\d+)([^\]]*)\]/gi, (_, id, attrs) => {
    const amountM = String(attrs || '').match(/\bamount\s*=\s*(\d+)/i);
    const name = gatherer.currency[id] || gatherer.other[id] || null;
    return renderSimpleEntityLink(
      'currency',
      id,
      name,
      amountM ? { amount: amountM[1], locale } : { locale }
    );
  });
  s = s.replace(/\[title=(\d+)[^\]]*\]/gi, (_, id) => {
    const name = gatherer.title[id] || gatherer.other[id] || null;
    return renderSimpleEntityLink('title', id, name, { locale });
  });
  s = s.replace(/\[faction=(\d+)[^\]]*\]/gi, (_, id) => {
    const name = gatherer.faction[id] || gatherer.other[id] || null;
    return renderSimpleEntityLink('faction', id, name, { locale });
  });
  s = s.replace(/\[achievement=(\d+)[^\]]*\]/gi, (_, id) => {
    const meta = achievementMeta[id] || null;
    const name = (meta && meta.name) || gatherer.other[id] || null;
    return renderAchievementLink(
      meta ? { id, name: name || meta.name, icon: meta.icon } : { id, name, icon: null },
      id,
      { locale }
    );
  });
  // Quests: [quest=96410] → named link (nether tooltip / Gatherer type 5)
  s = s.replace(/\[quest=(\d+)[^\]]*\]/gi, (_, id) => {
    const meta =
      questMeta[id]
      || (gatherer.quest && gatherer.quest[id] ? { id, name: gatherer.quest[id] } : null)
      || (gatherer.other[id] ? { id, name: gatherer.other[id] } : null);
    return renderQuestLink(meta, id, { locale });
  });
  // Housing decor: [decor=15153] / [decor=15153 card] → chip;
  // [decor=ID tooltip-advanced domain=ptr] → inline Wowhead card host (like items)
  s = s.replace(/\[decor=(\d+)([^\]]*)\]/gi, (_, id, attrs) => {
    const meta =
      decorMeta[id]
      || (gatherer.decor && gatherer.decor[id]
        ? { id, name: gatherer.decor[id] }
        : null)
      || (gatherer.other[id] ? { id, name: gatherer.other[id] } : null);
    if (/\btooltip\b/i.test(String(attrs || ''))) {
      return renderDecorTooltipHost(meta, id, { locale, dataEnv: parseBbSiteDataEnv(attrs) ?? docDataEnv });
    }
    return renderDecorLink(meta, id, { locale });
  });
  // Mounts: [mount=3138] / [mount=3138 card site=ptr2] → icon chips (no WH inline card API)
  s = s.replace(/\[mount=(\d+)([^\]]*)\]/gi, (_, id, attrs) => {
    const siteEnv = parseBbSiteDataEnv(attrs);
    const meta = mountMeta[id] || null;
    const dataEnv =
      siteEnv != null
        ? siteEnv
        : meta && meta.dataEnv != null
          ? meta.dataEnv
          : null;
    return renderMountLink(meta, id, { locale, dataEnv });
  });
  // Battle pets: [battle-pet=ID card] → portrait card. Without `card`, a named NPC link.
  {
    const battlePetMeta = {};
    for (const id of battlePetIds) {
      battlePetMeta[id] = battlePetMetaFor(id, npcMeta, gatherer, null);
    }
    s = convertBattlePetBb(s, battlePetMeta, { locale });
  }
  // Deep-link landmarks: [anchor="slug"] → <a id="slug"> (invisible, Wowhead parity)
  s = convertAnchorBb(s);
  // Storylines: [storyline=6385] → named /storyline/slug-ID link
  {
    const storylineMeta =
      opts.storylineMeta
      || (opts.pageHtml ? extractStorylinesFromPage(opts.pageHtml) : {})
      || {};
    // Merge Gatherer bucket if present
    if (gatherer.storyline) {
      for (const [id, name] of Object.entries(gatherer.storyline)) {
        if (!storylineMeta[id]) storylineMeta[id] = { id, name };
        else if (!storylineMeta[id].name) storylineMeta[id].name = name;
      }
    }
    s = convertStorylineBb(s, storylineMeta, { locale });
  }
  // Space between adjacent achievement chips (BB often concatenates them)
  s = s.replace(
    /(<\/a>)(\s*)(<a\b[^<>]*\bnews-entity--achievement\b)/gi,
    (full, close, ws, open) => (ws && /\S/.test(ws) ? full : `${close} ${open}`)
  );

  // Spells → chips (allow attrs after id, same as items)
  s = s.replace(/\[spell=(\d+)[^\]]*\]/g, (_, id) => {
    const meta = spellMeta[id];
    if (meta) return renderSpellChip(meta, { locale });
    const { wowheadEntityUrl, wowheadDataAttr } = require('./wow-news-wowhead');
    return `<a class="news-spell" href="${wowheadEntityUrl('spell', id, locale)}" data-wowhead="${wowheadDataAttr('spell', id, locale)}" data-spell-id="${id}" target="_blank" rel="noopener noreferrer"><span class="news-spell__name">#${id}</span></a>`;
  });

  // Nested formatting
  s = s.replace(/\[b\]([\s\S]*?)\[\/b\]/gi, '<strong>$1</strong>');
  s = s.replace(/\[i\]([\s\S]*?)\[\/i\]/gi, '<em>$1</em>');
  s = s.replace(/\[u\]([\s\S]*?)\[\/u\]/gi, '<u>$1</u>');
  s = s.replace(/\[s\]([\s\S]*?)\[\/s\]/gi, '<s>$1</s>');
  s = s.replace(/\[code\]([\s\S]*?)\[\/code\]/gi, '<code>$1</code>');

  s = convertQuotes(s, lang);

  // Lists
  s = s.replace(/\[ul\]([\s\S]*?)\[\/ul\]/gi, (_, inner) => {
    const items = [];
    const re = /\[li\]([\s\S]*?)\[\/li\]/gi;
    let m;
    while ((m = re.exec(inner))) items.push(`<li>${m[1].trim()}</li>`);
    if (!items.length) return `<div class="news-list-fallback">${inner}</div>`;
    return `<ul class="news-list-block">${items.join('')}</ul>`;
  });
  s = s.replace(/\[ol\]([\s\S]*?)\[\/ol\]/gi, (_, inner) => {
    const items = [];
    const re = /\[li\]([\s\S]*?)\[\/li\]/gi;
    let m;
    while ((m = re.exec(inner))) items.push(`<li>${m[1].trim()}</li>`);
    return `<ol class="news-list-block">${items.join('')}</ol>`;
  });

  let hCounter = 0;

  // Headings h2 / h3 (document order preserved; TOC built from final HTML)
  s = s.replace(/\[h2(?:\s[^\]]*)?\]([\s\S]*?)\[\/h2\]/gi, (_, inner) => {
    const plain = stripTags(inner);
    hCounter += 1;
    const id = `sec-${hCounter}-${slugifyHeading(plain)}`;
    return `\n\n<h2 class="news-h2" id="${id}">${inner.trim()}</h2>\n\n`;
  });
  s = s.replace(/\[h3(?:\s[^\]]*)?\]([\s\S]*?)\[\/h3\]/gi, (_, inner) => {
    const plain = stripTags(inner);
    hCounter += 1;
    const id = `sec-${hCounter}-${slugifyHeading(plain)}`;
    return `\n\n<h3 class="news-h3" id="${id}">${inner.trim()}</h3>\n\n`;
  });

  // 2026-10-30 news-tags : titres Wowhead [major-heading] / [minor-heading] / [heading] / [subheading]
  // (et h4–h6) → h2/h3 avec id, comme [h2]/[h3] — avant ils tombaient dans le texte brut (news 383482).
  s = s.replace(
    /\[(major-heading|minor-heading|heading|subheading|sub-heading|section-heading|small-heading|h4|h5|h6)(?:[=\s][^\]]*)?\]([\s\S]*?)\[\/\1\]/gi,
    (_, name, inner) => {
      const lvl = /^(?:major-heading|heading|section-heading)$/i.test(name) ? 2 : 3;
      const plain = stripTags(inner);
      if (!plain.trim()) return '';
      hCounter += 1;
      const id = `sec-${hCounter}-${slugifyHeading(plain)}`;
      return `\n\n<h${lvl} class="news-h${lvl}" id="${id}">${inner.trim()}</h${lvl}>\n\n`;
    }
  );

  // Unknown numeric entity BB → integrate like the original Wowhead page (noscript/links)
  if (opts.pageHtml) {
    s = convertUnresolvedEntityBbFromPage(s, opts.pageHtml, { locale });
  }

  // Strip leftover known BB tags only (not `[Rattle]`-style untranslated spell labels)
  {
    const knownBb =
      'div|center|b|i|u|s|code|quote|ul|ol|li|h1|h2|h3|h4|h5|h6|img|url|icon|table|tr|td|th|toc|db|cta-button|screenshot|video|spell|item|npc|object|currency|achievement|faction|title|storyline|anchor|small|html|color|size|font|list|listitem|hr|br|p|span'
      + '|major-heading|minor-heading|heading|subheading|sub-heading|section-heading|small-heading';
    const knownRe = new RegExp(
      `\\[\\/?(?:${knownBb})(?:=[^\\]]*)?(?:\\s[^\\]]*)?\\]`,
      'gi'
    );
    s = s.replace(knownRe, '');
  }

  // Cover image
  const blocks = [];
  if (opts.coverImage) {
    blocks.push(
      `<figure class="news-figure news-figure--cover"><img src="${opts.coverImage.replace(/"/g, '%22')}" alt="" loading="eager" decoding="async" referrerpolicy="no-referrer"></figure>`
    );
  }

  // Split into paragraphs by blank lines, preserve block elements
  const chunks = s.split(/\n{2,}/);
  for (let chunk of chunks) {
    chunk = chunk.trim();
    if (!chunk) continue;
    // already block / embed / caption (include aside/hr — Blizzard [html] dumps)
    if (/^<(h[1-6]|ul|ol|blockquote|figure|pre|table|div|p|aside|hr|section|iframe|details)\b/i.test(chunk)) {
      blocks.push(chunk);
      continue;
    }
    const lines = chunk.split(/\n+/).map((l) => l.trim()).filter(Boolean);
    if (!lines.length) continue;

    // Soundtrack / chapter timestamps
    if (lines.length >= 2 && lines.every(isTimestampLine)) {
      blocks.push(renderTracklist(lines));
      continue;
    }
    // Single-line tracklist jammed into one line: "00:00 – A 02:48 – B …"
    if (lines.length === 1 && (lines[0].match(/\d{1,2}:\d{2}\s*[–—\-−]/g) || []).length >= 3) {
      const parts = lines[0]
        .split(/(?=\d{1,2}:\d{2}\s*[–—\-−])/)
        .map((p) => p.trim())
        .filter(Boolean);
      if (parts.length >= 3 && parts.every(isTimestampLine)) {
        blocks.push(renderTracklist(parts));
        continue;
      }
    }

    if (lines.length > 1 && lines.every((l) => /^[-*•]\s+/.test(l))) {
      blocks.push(
        `<ul class="news-list-block">${lines.map((l) => `<li>${linkifyUrls(l.replace(/^[-*•]\s+/, ''))}</li>`).join('')}</ul>`
      );
      continue;
    }

    // Keep short multi-line blocks as separate paragraphs (credits, links)
    if (lines.length > 1 && lines.every((l) => l.length < 160)) {
      for (const line of lines) {
        blocks.push(`<p>${linkifyUrls(line)}</p>`);
      }
      continue;
    }

    const para = linkifyUrls(lines.join(' ').trim());
    if (para) blocks.push(`<p>${para}</p>`);
  }

  const html = paragraphizeQuoteBodies(wrapRaiderIoIframes(blocks.join('\n')));
  // Build TOC in document order from final HTML
  const headings = [];
  const href = /<(h[23])\b[^<>]*\bid="([^"]+)"[^<>]*>([\s\S]*?)<\/\1>/gi;
  let hm;
  while ((hm = href.exec(html))) {
    const text = stripTags(hm[3]);
    if (text) {
      headings.push({
        id: hm[2],
        level: hm[1].toLowerCase() === 'h2' ? 2 : 3,
        text
      });
    }
  }

  return {
    html,
    headings,
    spellIds
  };
}

/**
 * Wowhead page HTML often uses bare <a href=".../item=ID/...">Name</a>
 * instead of [item=] BB. Turn those into news-wh-item chips (FR names when locale=2)
 * so translation does not LLM every catalog cell.
 */
async function convertWowheadItemAnchorsToChips(html, locale = 0) {
  const src = String(html || '');
  const ids = [...src.matchAll(/wowhead\.com\/(?:[\w-]+\/)?item=(\d+)/gi)].map((m) => m[1]);
  const unique = [...new Set(ids)];
  if (!unique.length) return src;
  const itemMeta = await resolveItems(unique, locale);
  return src.replace(
    /<a\b([^<>]*?)href="(https?:\/\/(?:www\.)?wowhead\.com\/(?:[\w-]+\/)?item=(\d+)[^"]*)"([^<>]*)>([\s\S]*?)<\/a>/gi,
    (full, pre, _href, id, post, inner) => {
      const attrs = `${pre} ${post}`;
      if (/\bnews-wh-item\b/.test(attrs) || /\bnews-cta\b/.test(attrs)) return full;
      if (/<img\b/i.test(inner) && /\bnews-wh-item__icon\b/i.test(inner)) return full;
      const meta = itemMeta[id] || { id, name: String(inner).replace(/<[^<>]+>/g, ' ').replace(/\s+/g, ' ').trim() };
      return renderItemLink(meta, id, { locale });
    }
  );
}

/**
 * Extract a full element starting at `start` (index of '<') with balanced tags.
 * Needed because tooltip-host chips contain nested <span class="news-wh-item__name">.
 */
function sliceBalancedElement(html, start) {
  const src = String(html || '');
  if (start < 0 || start >= src.length || src[start] !== '<') return null;
  const openEnd = src.indexOf('>', start);
  if (openEnd < 0) return null;
  const openTag = src.slice(start + 1, openEnd);
  const tagM = openTag.match(/^([a-z0-9]+)/i);
  if (!tagM) return null;
  const tag = tagM[1].toLowerCase();
  if (/\/>$/.test(openTag)) return src.slice(start, openEnd + 1);
  let i = openEnd + 1;
  let depth = 1;
  const openRe = new RegExp(`<${tag}\\b`, 'i');
  const closeRe = new RegExp(`</${tag}\\s*>`, 'i');
  while (i < src.length && depth > 0) {
    const nextOpen = src.slice(i).search(openRe);
    const nextClose = src.slice(i).search(closeRe);
    if (nextClose < 0) return null;
    if (nextOpen >= 0 && nextOpen < nextClose) {
      depth += 1;
      i += nextOpen + 1;
      continue;
    }
    depth -= 1;
    i += nextClose;
    if (depth === 0) {
      const closeEnd = src.indexOf('>', i);
      if (closeEnd < 0) return null;
      return src.slice(start, closeEnd + 1);
    }
    i += 1;
  }
  return null;
}

/**
 * Name + displayId for `[battle-pet=ID]`. Model is not on the nether tooltip.
 */
function battlePetMetaFor(id, npcMeta, gatherer, siteEnv) {
  const npc = (npcMeta && npcMeta[id]) || null;
  const gName =
    (gatherer && gatherer.npc && gatherer.npc[id])
    || (gatherer && gatherer.other && gatherer.other[id])
    || null;
  const model = gatherer && gatherer.npcModels ? gatherer.npcModels[id] : null;
  const gatheredEnv = gatherer && gatherer.npcDataEnv ? gatherer.npcDataEnv[id] : null;
  const dataEnv =
    siteEnv != null
      ? siteEnv
      : npc && npc.dataEnv != null
        ? npc.dataEnv
        : gatheredEnv != null
          ? gatheredEnv
          : 2;
  return {
    id,
    name: (npc && npc.name) || gName || null,
    model: model != null ? Number(model) : null,
    dataEnv: Number(dataEnv)
  };
}

/**
 * `[battle-pet=ID card]` → a row of portrait cards.
 * A caption or center that only held those tags becomes the row itself,
 * so a later enhance pass does not flatten the cards into a caption.
 */
function convertBattlePetBb(html, metaById, opts = {}) {
  const locale = opts.locale === 2 ? 2 : 0;
  const map = metaById || {};
  let out = String(html || '').replace(/(?:\[battle-pet=\d+[^\]]*\]\s*)+/gi, (run) => {
    const parts = [];
    let cards = 0;
    const re = /\[battle-pet=(\d+)([^\]]*)\]/gi;
    let m;
    while ((m = re.exec(run))) {
      const id = m[1];
      const attrs = m[2] || '';
      const base = map[id] || { id };
      const siteEnv = parseBbSiteDataEnv(attrs);
      const meta = {
        ...base,
        dataEnv: siteEnv != null ? siteEnv : base.dataEnv
      };
      if (/\bcard\b/i.test(attrs)) {
        cards += 1;
        parts.push(renderBattlePetCard(meta, id, { locale, dataEnv: meta.dataEnv }));
      } else {
        parts.push(renderNpcLink(
          { id, name: meta.name, locale },
          id,
          { locale }
        ));
      }
    }
    if (!parts.length) return run;
    if (cards === parts.length) return `<div class="news-pet-row">${parts.join('')}</div>`;
    return parts.join(' ');
  });
  out = liftBattlePetRows(out);
  return out;
}

function liftBattlePetRows(html) {
  // A caption/center that is only the row becomes the row.
  // A caption that also has a price chip keeps that chip as the caption under the row.
  return String(html || '').replace(
    /<(p|div)\b([^<>]*\bclass="[^"]*\b(?:news-caption|news-center)\b[^"]*"[^<>]*)>\s*<div class="news-pet-row">([\s\S]*?)<\/div>\s*([\s\S]*?)<\/\1>/gi,
    (full, tag, attrs, cards, rest) => {
      const row = `<div class="news-pet-row">${cards}</div>`;
      const leftover = String(rest || '').trim();
      if (!leftover) return row;
      return `${row}<${tag}${attrs}>${leftover}</${tag}>`;
    }
  );
}

/**
 * After EN enrich converts `[battle-pet=ID card]` → `.news-pet-card`, copy those
 * cards onto leftover FR tags (and refresh FR cards by npc id).
 */
function syncBattlePetCardsFromEn(enHtml, frHtml) {
  const cards = new Map();
  const cardRe = /<a\b[^<>]*\bnews-pet-card\b[^<>]*>[\s\S]*?<\/a>/gi;
  let m;
  while ((m = cardRe.exec(String(enHtml || '')))) {
    const idM = m[0].match(/\bdata-npc-id="(\d+)"/i);
    if (!idM || cards.has(idM[1])) continue;
    cards.set(idM[1], m[0]);
  }
  if (!cards.size) return frHtml;
  let out = String(frHtml || '');
  out = out.replace(/\[battle-pet=(\d+)[^\]]*\]/gi, (full, id) => cards.get(String(id)) || full);
  out = out.replace(/<a\b[^<>]*\bnews-pet-card\b[^<>]*>[\s\S]*?<\/a>/gi, (full) => {
    const idM = full.match(/\bdata-npc-id="(\d+)"/i);
    if (!idM) return full;
    const enCard = cards.get(idM[1]);
    if (!enCard) return full;
    const frName = (full.match(/news-pet-card__name">([^<]*)</) || [])[1] || '';
    const enName = (enCard.match(/news-pet-card__name">([^<]*)</) || [])[1] || '';
    // A real French label stays. Identical / empty / fallback cards take the EN card
    // (portrait URL and ptr link included).
    if (frName && enName && frName !== enName && !/^Mascotte #/i.test(frName)) return full;
    return enCard;
  });
  out = out.replace(
    /<(p|div)\b([^<>]*\bclass="[^"]*\b(?:news-caption|news-center)\b[^"]*"[^<>]*)>\s*((?:<a\b[^<>]*\bnews-pet-card\b[^<>]*>[\s\S]*?<\/a>\s*)+)([\s\S]*?)<\/\1>/gi,
    (_full, tag, attrs, cards, rest) => {
      const row = `<div class="news-pet-row">${String(cards).trim()}</div>`;
      const leftover = String(rest || '').trim();
      if (!leftover) return row;
      return `${row}<${tag}${attrs}>${leftover}</${tag}>`;
    }
  );
  return liftBattlePetRows(out);
}

/**
 * After EN enrich converts `[mount=ID …]` → `.news-entity--mount`, copy those chips
 * onto leftover FR BB (and refresh FR chips by id).
 */
function syncMountChipsFromEn(enHtml, frHtml) {
  const chips = new Map();
  const chipRe = /<a\b[^<>]*\bnews-entity--mount\b[^<>]*>[\s\S]*?<\/a>/gi;
  let m;
  while ((m = chipRe.exec(String(enHtml || '')))) {
    const idM = m[0].match(/\bdata-mount-id="(\d+)"/i);
    if (!idM) continue;
    if (!chips.has(idM[1])) chips.set(idM[1], m[0]);
  }
  if (!chips.size) return frHtml;
  let out = String(frHtml || '');
  out = out.replace(/\[mount=(\d+)[^\]]*\]/gi, (full, id) => chips.get(String(id)) || full);
  out = out.replace(
    /<a\b[^<>]*\bnews-entity--mount\b[^<>]*>[\s\S]*?<\/a>/gi,
    (full) => {
      const idM = full.match(/\bdata-mount-id="(\d+)"/i);
      if (!idM) return full;
      return chips.get(idM[1]) || full;
    }
  );
  return out;
}

/**
 * After EN re-enrich upgrades `[item=ID tooltip]` → `.news-tooltip-host`, mirror those
 * hosts into FR without a full LLM re-translate (replace matching chips / old hosts).
 */
function syncItemTooltipHostsFromEn(enHtml, frHtml) {
  let out = String(frHtml || '');
  if (!out) return out;
  const en = String(enHtml || '');
  const hosts = [];
  const startRe = /<span\b[^<>]*\bnews-tooltip-host\b[^<>]*>/gi;
  let sm;
  while ((sm = startRe.exec(en))) {
    const full = sliceBalancedElement(en, sm.index);
    if (!full) continue;
    const idM = full.match(/\bdata-wh-id=["']?(\d+)/i);
    if (!idM) continue;
    hosts.push({ id: idM[1], full });
    // Avoid re-matching nested leftovers if any
    startRe.lastIndex = sm.index + full.length;
  }
  for (const { id, full } of hosts) {
    // Prefer FR locale on the host so power.js asks Mamytwink first (EN fallback client-side).
    let host = full;
    if (/\bdata-wh-locale=/i.test(host)) {
      host = host.replace(/\bdata-wh-locale=["']?\d+["']?/i, 'data-wh-locale="2"');
    } else {
      host = host.replace(
        /(<span\b[^<>]*\bnews-tooltip-host\b)/i,
        '$1 data-wh-locale="2"'
      );
    }
    // Replace an existing (possibly broken/nested) host for this id first
    const hostStartRe = new RegExp(
      `<span\\b[^<>]*\\bnews-tooltip-host\\b[^<>]*\\bdata-wh-id=["']?${id}["']?[^<>]*>`,
      'i'
    );
    const hostStart = out.search(hostStartRe);
    if (hostStart >= 0) {
      const prev = sliceBalancedElement(out, hostStart);
      if (prev) {
        out = out.slice(0, hostStart) + host + out.slice(hostStart + prev.length);
        continue;
      }
    }
    const isDecor = /\bdata-wh-type=["']?decor\b/i.test(full);
    const chipRe = new RegExp(
      isDecor
        ? `<a\\b[^<>]*\\bnews-entity--decor\\b[^<>]*\\bdata-decor-id=["']?${id}["']?[^<>]*>[\\s\\S]*?<\\/a>`
        : `<a\\b[^<>]*\\bnews-wh-item\\b[^<>]*\\bdata-item-id=["']?${id}["']?[^<>]*>[\\s\\S]*?<\\/a>`,
      'i'
    );
    if (chipRe.test(out)) {
      out = out.replace(chipRe, host);
    }
  }
  return out;
}

module.exports = {
  extractWowheadMarkupFromPage,
  convertWowheadItemAnchorsToChips,
  extractSpellNamesFromPage,
  extractWowheadVideosFromPage,
  extractScreenshotMetaFromPage,
  buildScreenshotUrl,
  screenshotExtForImageType,
  rewriteScreenshotUrlsInHtml,
  wowheadMarkupToHtml,
  convertBbTables,
  convertWowheadMaps,
  mapImageCandidates,
  mapImageUrl,
  convertSpoilers,
  convertTabsBb,
  convertTogglerBb,
  convertBoxHighlightBb,
  wrapConsecutiveBoxHighlights,
  wrapConsecutiveFigures,
  normalizeBoxHighlightHeadings,
  convertLayoutChromeBb,
  unwrapHtmlBb,
  convertColorBb,
  convertHeroTalentSymbolBb,
  convertGuideUrls,
  syncCurrencyAmountsFromEn,
  collectCurrencyChips,
  convertScreenshots,
  convertWowheadVideos,
  convertTwitchBb,
  convertRedditBb,
  convertMoneyBb,
  convertBluetweetBb,
  hydrateBluetweetsInHtml,
  collectBluetweetIds,
  wrapRaiderIoIframes,
  parseTwitchEmbedUrl,
  convertCtaButtons,
  convertQuotes,
  ensureQuoteAttribution,
  paragraphizeQuoteBodies,
  wrapLooseHtmlFragments,
  collectQuoteBlocks,
  syncMissingCtaButtons,
  syncItemTooltipHostsFromEn,
  syncMountChipsFromEn,
  syncBattlePetCardsFromEn,
  convertDecorTooltipBb,
  localizeDecorTooltipLabels,
  syncDecorTooltipsFromEn,
  protectDecorCompareBlocks,
  convertBattlePetBb,
  syncStorylineChipsFromEn,
  convertAnchorBb,
  convertStorylineBb,
  convertUnresolvedEntityBbFromPage,
  extractRenderedEntityLinksFromPage,
  balanceNewsDisclosureMarkup,
  countUnbalancedDetails,
  syncBlizzardQuotesFromEn,
  countBlizzardQuotes,
  collectCtaHrefs,
  renderWowheadVideoEmbed,
  collectSpellIds,
  slugifyHeading,
  stripTags,
  linkifyUrls,
  repairNestedAnchorHrefs
};
