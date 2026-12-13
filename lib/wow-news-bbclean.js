'use strict';
/**
 * 2026-10-30 news-tags : filet de sécurité générique contre les balises BB Wowhead brutes
 * (`[major-heading]…[/major-heading]`, `[minor-heading]`, `[foo=…]`…) restées dans le HTML stocké
 * ou réinjectées par la traduction / le LLM. Appliqué à l'affichage (couvre tout le stock sans
 * réécrire data/) et réutilisé par le convertisseur (futurs imports).
 *
 * Règles :
 *  - Titres Wowhead (`major-heading`, `heading`, `minor-heading`, `subheading`, `h4`…) → <h2>/<h3>
 *    avec id (le sommaire les reprend).
 *  - Repli final : toute balise BB *minuscule* (`[nom]`, `[/nom]`, `[nom=…]`, `[nom attr=…]`) est
 *    retirée en gardant le texte intérieur, uniquement dans les nœuds texte (jamais dans un attribut,
 *    <code> ou <pre>). Le texte légitime entre crochets est conservé : `[PH]`, `[Updated]`, `[Notes]`
 *    (majuscule), nombres `[1]`, noms d'objets `[Grimoire]`, `[sic]` isolé.
 *  - Liens dont le libellé est l'URL brute → libellé = nom de domaine.
 *  - Citations de dialogue PNJ (« X says: … X yells: … ») → une ligne par réplique, couleurs
 *    Wowhead say/yell/whisper ; étiquette « Quote: / Citation : » des citations anonymes retirée
 *    (Wowhead n'en affiche pas).
 * Doute → rien. Aucune balise → même chaîne (no-op octet pour octet).
 */

const H2_NAMES = new Set(['major-heading', 'majorheading', 'heading', 'section-heading', 'h1']);
const H3_NAMES = new Set(['minor-heading', 'minorheading', 'subheading', 'sub-heading', 'small-heading', 'h4', 'h5', 'h6']);

/** Wowhead BB vocabulary (always markup even when unpaired). */
const KNOWN = new Set([
  'div', 'center', 'b', 'i', 'u', 's', 'code', 'quote', 'ul', 'ol', 'li', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'img', 'url', 'icon', 'table', 'tr', 'td', 'th', 'toc', 'db', 'cta-button', 'screenshot', 'video', 'spell',
  'item', 'npc', 'object', 'currency', 'achievement', 'faction', 'title', 'storyline', 'anchor', 'small', 'html',
  'color', 'size', 'font', 'list', 'listitem', 'hr', 'br', 'p', 'span', 'tabs', 'tab', 'youtube', 'twitch',
  'reddit', 'reddit-video', 'tweet', 'twitter', 'bluesky', 'money', 'pad', 'ul-icon', 'li-icon', 'sup', 'sub',
  'strike', 'del', 'ins', 'left', 'right', 'justify', 'zone', 'quest', 'itemset', 'pet', 'mount', 'build',
  'skill', 'class', 'race', 'event', 'transmog-set', 'outfit', 'guide', 'statistic', 'spoiler', 'collapse',
  'minibox', 'box', 'tooltip', 'symbol', 'map', 'sound', 'emote', 'compare', 'image', 'gallery', 'wowhead',
  'major-heading', 'minor-heading', 'heading', 'subheading', 'sub-heading', 'section-heading', 'small-heading',
  'ins', 'hidden', 'noscript', 'markup', 'tbody', 'thead', 'caption', 'columns', 'column', 'row', 'grid'
]);

// Lowercase BB token: [name], [/name], [name=…], [name attr=…]. Name must start lowercase; uppercase → prose.
const TOKEN_RE = /\[(\/?)([a-z][a-z0-9]*(?:[-_][a-z0-9]+)*)((?:=|\s+[a-z][a-z0-9_-]*=)[^\[\]\n]{0,300})?\]/g;

function slugify(text) {
  return String(text || '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/<[^<>]*>/g, ' ').replace(/\[\/?[a-z][^\[\]]{0,300}\]/g, ' ').replace(/&[a-z#0-9]+;/gi, ' ')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'section';
}

function headingLevel(name) {
  const n = String(name || '').toLowerCase();
  if (H2_NAMES.has(n)) return 2;
  if (H3_NAMES.has(n)) return 3;
  return 0;
}

/** Split HTML into tag / text parts; text inside <code>/<pre>/<script>/<style> is flagged frozen. */
function splitHtml(html) {
  const parts = String(html).split(/(<[^<>]*>)/g);
  let frozen = 0;
  return parts.map((p) => {
    if (p.startsWith('<')) {
      const m = p.match(/^<(\/?)(code|pre|script|style|textarea)\b/i);
      if (m) frozen = Math.max(0, frozen + (m[1] ? -1 : 1));
      return { tag: true, s: p };
    }
    return { tag: false, s: p, frozen: frozen > 0 };
  });
}

/**
 * [major-heading]X[/major-heading] (and friends) → <h2 class="news-h2" id="…">X</h2>.
 * Hoists the heading out of a wrapping <p> so the document stays valid.
 */
function convertHeadingTags(html, { idPrefix = 'sec-wh' } = {}) {
  let src = String(html || '');
  if (!/\[(?:major|minor|sub|section|small)?-?heading\b|\[h[1-6][\]\s=]/i.test(src)) return src;
  let n = 0;
  const re = /\[([a-z][a-z0-9-]*)(?:[=\s][^\[\]\n]{0,200})?\]([\s\S]{0,400}?)\[\/\1\]/gi;
  let out = src.replace(re, (full, name, inner) => {
    const lvl = headingLevel(name);
    if (!lvl) return full;
    const text = String(inner).replace(/<\/?(?:p|div|br)\b[^<>]*>/gi, ' ').replace(/\s+/g, ' ').trim();
    if (!text) return '';
    n += 1;
    const id = `${idPrefix}-${n}-${slugify(text)}`;
    return `\u0001<h${lvl} class="news-h${lvl}" id="${id}">${text}</h${lvl}>\u0002`;
  });
  if (!n) return src;
  // Hoist out of <p>: <p>A\u0001<h2>…</h2>\u0002B</p> → <p>A</p><h2>…</h2><p>B</p>
  out = out.replace(/\u0001/g, '</p>\n').replace(/\u0002/g, '\n<p>');
  out = out.replace(/<p\b[^<>]*>\s*<\/p>\n?/gi, '');
  // Unbalanced fallout when the heading was not inside a <p>: drop the stray pieces we added.
  out = out.replace(/(^|>)\s*<\/p>\n(<h[23] class="news-h[23]")/g, '$1$2');
  out = out.replace(/(<\/h[23]>)\n<p>(?=\s*<(?:\/|(?:h[1-6]|p|div|figure|blockquote|ul|ol|li|table|section|aside|details|pre)\b)|\s*$)/gi, '$1');
  return out;
}

/** Remove lowercase BB tokens (keeps inner text) from text nodes only. */
function stripResidualBb(html) {
  const src = String(html || '');
  if (!/\[\/?[a-z]/.test(src)) return src;
  const parts = splitHtml(src);
  const textAll = parts.filter((p) => !p.tag && !p.frozen).map((p) => p.s).join('\u0000');
  const opens = new Set();
  const closes = new Set();
  let m;
  TOKEN_RE.lastIndex = 0;
  while ((m = TOKEN_RE.exec(textAll))) (m[1] ? closes : opens).add(m[2]);
  let changed = false;
  for (const p of parts) {
    if (p.tag || p.frozen || !p.s.includes('[')) continue;
    const next = p.s.replace(TOKEN_RE, (full, slash, name, attrs) => {
      const isMarkup =
        KNOWN.has(name)
        || !!slash
        || closes.has(name)
        || (!slash && attrs && attrs.startsWith('='))
        || (!slash && attrs && /^\s+[a-z]/.test(attrs))
        || /[-_]/.test(name);
      return isMarkup ? '' : full;
    });
    if (next !== p.s) {
      p.s = next;
      changed = true;
    }
  }
  if (!changed) return src;
  return parts.map((p) => p.s).join('')
    .replace(/<p\b[^<>]*>\s*<\/p>/gi, '')
    .replace(/[ \t]{2,}/g, ' ');
}

/** Plain-text variant (titles, summaries): same token rules, no HTML. */
function stripResidualBbText(text) {
  const src = String(text ?? '');
  if (!/\[\/?[a-z]/.test(src)) return src;
  const conv = src.replace(/\[([a-z][a-z0-9-]*)(?:[=\s][^\[\]\n]{0,200})?\]([\s\S]*?)\[\/\1\]/g, (full, name, inner) =>
    headingLevel(name) ? inner : full);
  return stripResidualBb(conv.replace(/</g, '\uE0F0')).replace(/\uE0F0/g, '<').replace(/\s{2,}/g, ' ').trim();
}

/** <a href="https://x/y">https://x/y</a> → <a …>x</a> (domain label, never a bare URL). */
function labelBareUrlLinks(html) {
  const src = String(html || '');
  if (!/<a\b[^<>]*>\s*(?:https?:\/\/|www\.)/i.test(src)) return src;
  return src.replace(/(<a\b[^<>]*\bhref="([^"]+)"[^<>]*>)\s*((?:https?:\/\/|www\.)[^<\s]+)\s*(<\/a>)/gi, (full, open, href, text, close) => {
    let host = '';
    try {
      host = new URL(/^https?:/i.test(href) ? href : `https://${href}`).hostname.replace(/^www\./i, '');
    } catch {
      return full;
    }
    if (!host) return full;
    return `${open}${host}${close}`;
  });
}

// Speaker line: « Name says: » / « Nom dit : » (Wowhead [color=say] dialogue).
const SPEECH_VERBS = {
  say: ['says', 'dit', 'déclare'],
  yell: ['yells', 'shouts', 'crie', 'hurle'],
  whisper: ['whispers', 'murmure', 'chuchote']
};
const VERB_KIND = {};
for (const [k, list] of Object.entries(SPEECH_VERBS)) for (const v of list) VERB_KIND[v] = k;
const VERB_ALT = Object.keys(VERB_KIND).join('|');
const SPEAKER = `[A-ZÀ-ÖØ-Þ][^.!?:;<>«»"“”]{0,48}?`;
const LINE_START_RE = new RegExp(`^(${SPEAKER})\\s(${VERB_ALT})\\s?:\\s`, 'u');
const SPLIT_RE = new RegExp(`(?<=[.!?…»"”)\\]])\\s+(?=${SPEAKER}\\s(?:${VERB_ALT})\\s?:\\s)`, 'gu');

function speechKind(line) {
  const m = String(line).replace(/<[^<>]*>/g, '').trim().match(LINE_START_RE);
  return m ? VERB_KIND[m[2].toLowerCase()] || 'say' : '';
}

/** One NPC dialogue paragraph → coloured lines separated by <br>. */
function formatSpeechParagraph(inner) {
  // Already coloured by the converter ([color=say] → .news-say, lines kept with <br>)
  if (/\bnews-say\b/.test(String(inner))) return String(inner);
  const lines = String(inner).split(SPLIT_RE).map((l) => l.trim()).filter(Boolean);
  if (!lines.length || !speechKind(lines[0])) return null;
  return lines
    .map((l) => {
      const k = speechKind(l);
      return k ? `<span class="news-say news-say--${k}">${l}</span>` : l;
    })
    .join('<br>');
}

const ANON_LABEL_RE = /<div class="news-quote__source">\s*<span class="news-quote__said">\s*(?:Quote:|Citation\s*:)\s*<\/span>\s*<\/div>/gi;

/** Wowhead-like quotes: no anonymous label, NPC dialogue one line per reply in say/yell colours. */
function formatQuotes(html) {
  let out = String(html || '');
  if (!/news-quote/.test(out)) return out;
  out = out.replace(ANON_LABEL_RE, '');
  out = out.replace(/(<blockquote class="news-quote)(")([^<>]*>)((?:(?!<\/?blockquote\b)[\s\S])*?)(<\/blockquote>)/gi,
    (full, a, q, rest, body, close) => {
      let speech = false;
      const nextBody = body.replace(/<p>((?:(?!<\/?p\b)[\s\S])*?)<\/p>/gi, (pf, pin) => {
        const f = formatSpeechParagraph(pin);
        if (f == null) return pf;
        speech = true;
        return `<p>${f}</p>`;
      });
      if (!speech) {
        // Bandeau d'avertissement Wowhead ([color=yell]WARNING: …) : texte rouge, comme sur Wowhead.
        const txt = body.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
        if (txt.length <= 300 && /^(?:spoiler\s+)?(?:warning|attention|avertissement)\s*:/i.test(txt)) {
          return `${a} news-quote--warning${q}${rest}${body}${close}`;
        }
        return full;
      }
      return `${a} news-quote--speech${q}${rest}${nextBody}${close}`;
    });
  return out;
}

/** Pre-enhance: headings (so ids + TOC exist). */
function cleanBodyEarly(html) {
  return convertHeadingTags(html);
}

/** Final pass before sanitize: residual tokens, bare URL labels, quote formatting. */
function cleanBodyLate(html) {
  let out = stripResidualBb(html);
  out = labelBareUrlLinks(out);
  out = formatQuotes(out);
  return out;
}

/** Visible-text raw-tag finder (QA + tests). Ignores attributes, <code>, <pre>. */
function findRawBbTags(html) {
  const hits = [];
  for (const p of splitHtml(String(html || ''))) {
    if (p.tag || p.frozen) continue;
    const t = p.s;
    TOKEN_RE.lastIndex = 0;
    let m;
    while ((m = TOKEN_RE.exec(t))) {
      const name = m[2];
      const markup = KNOWN.has(name) || /[-_]/.test(name) || !!m[3] || !!m[1];
      if (markup) hits.push(m[0]);
    }
  }
  return hits;
}

function findBareUrls(html) {
  const hits = [];
  for (const p of splitHtml(String(html || ''))) {
    if (p.tag || p.frozen) continue;
    const m = p.s.match(/\bhttps?:\/\/[^\s<]+/gi);
    if (m) hits.push(...m);
  }
  return hits;
}

/* ——— 2026-10-30 news-tags (suite) : sommaire inline + façade YouTube (page article seulement) ——— */

const TOC_NEST_RE = /<(\/?)(div|section|table|ul|ol|li|blockquote|figure|details|aside|nav)\b[^<>]*>/gi;

/**
 * Sommaire façon Wowhead : inséré juste avant le premier titre du sommaire (= après l'intro).
 * Titre imbriqué (onglet, bloc…) → avant le bloc de premier niveau qui le contient.
 * Titre introuvable → en tête du corps. tocHtml vide → même chaîne.
 */
function insertInlineToc(html, tocHtml, firstId) {
  const src = String(html || '');
  if (!tocHtml) return src;
  let idx = -1;
  if (firstId) {
    const esc = String(firstId).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const m = new RegExp(`<h[1-6]\\b[^<>]*\\bid=["']${esc}["']`, 'i').exec(src);
    if (m) idx = m.index;
  }
  if (idx < 0) return tocHtml + src;
  const prefix = src.slice(0, idx);
  let depth = 0;
  let top = 0;
  TOC_NEST_RE.lastIndex = 0;
  let m;
  while ((m = TOC_NEST_RE.exec(prefix))) {
    if (m[1]) depth = Math.max(0, depth - 1);
    else {
      if (depth === 0) top = m.index;
      depth += 1;
    }
  }
  const at = depth > 0 ? top : idx;
  return src.slice(0, at) + tocHtml + src.slice(at);
}

const YT_IFRAME_RE = /(<div\b[^<>]*\bclass="[^"]*\bnews-embed--youtube\b[^"]*"[^<>]*>\s*)?<iframe\b([^<>]*)>\s*<\/iframe>/gi;
const YT_SRC_RE = /^https:\/\/(?:www\.)?youtube(?:-nocookie)?\.com\/embed\/([A-Za-z0-9_-]{11})(?:\?([^"'<>\s]*))?$/i;

function attrOf(attrs, name) {
  const m = new RegExp(`\\s${name}=("([^"]*)"|'([^']*)')`, 'i').exec(attrs);
  return m ? (m[2] !== undefined ? m[2] : m[3]) : null;
}

function ytQuery(q) {
  if (!q) return '';
  const keep = [];
  for (const part of String(q).replace(/&amp;/g, '&').split('&')) {
    const [k, v = ''] = part.split('=');
    if (/^(start|end|t)$/.test(k) && /^\d{1,6}$/.test(v)) keep.push(`${k === 't' ? 'start' : k}=${v}`);
    else if (k === 'list' && /^[A-Za-z0-9_-]{10,64}$/.test(v)) keep.push(`list=${v}`);
  }
  return keep.length ? `?${keep.join('&amp;')}` : '';
}

/**
 * Façade YouTube façon Wowhead : miniature i.ytimg.com + bouton lecture ; le clic remplace par
 * l'iframe youtube-nocookie autoplay=1 (script nonce de la page). Iframe non YouTube → intacte.
 */
function youtubeFacades(html) {
  const src = String(html || '');
  if (!/<iframe\b/i.test(src)) return src;
  return src.replace(YT_IFRAME_RE, (whole, wrap, attrs) => {
    const m = YT_SRC_RE.exec(attrOf(attrs, 'src') || '');
    if (!m) return whole;
    const id = m[1];
    const embed = `https://www.youtube-nocookie.com/embed/${id}${ytQuery(m[2])}`;
    const title = (attrOf(attrs, 'title') || 'YouTube').replace(/[<>"]/g, '');
    const label = title && title !== 'YouTube' ? `Lire la vidéo : ${title}` : 'Lire la vidéo YouTube';
    const inner = `<button type="button" class="news-yt__btn" aria-label="${label}">`
      + `<img class="news-yt__thumb" src="https://i.ytimg.com/vi/${id}/maxresdefault.jpg" alt="" width="1280" height="720" loading="lazy" decoding="async" referrerpolicy="no-referrer">`
      + '<span class="news-yt__play" aria-hidden="true"></span></button>'
      + `<noscript><a class="news-yt__nojs" href="https://www.youtube.com/watch?v=${id}" rel="noopener noreferrer" target="_blank">YouTube</a></noscript>`;
    const data = ` data-yt-src="${embed}" data-yt-title="${title}"`;
    if (wrap) return wrap.replace(/\bnews-embed--youtube\b/, 'news-embed--youtube news-yt').replace(/>(\s*)$/, `${data}>$1`) + inner;
    return `<div class="news-embed news-embed--youtube news-yt"${data}>${inner}</div>`;
  });
}

/** Script client (inline + nonce CSP) : clic → iframe autoplay ; miniature maxres absente → sd → hq. */
const YT_FACADE_JS = "(function(){function fb(i){var s=i.getAttribute('src')||'',n=s.indexOf('/maxresdefault.')>0?s.replace('/maxresdefault.','/sddefault.'):s.indexOf('/sddefault.')>0?s.replace('/sddefault.','/hqdefault.'):'';if(n)i.src=n}function ck(i){if(i.complete&&i.naturalWidth<=120&&i.getAttribute('src'))fb(i)}function play(b){var x=b.closest('.news-yt'),s=x&&x.getAttribute('data-yt-src')||'';if(!/^https:\\/\\/www\\.youtube-nocookie\\.com\\/embed\\/[A-Za-z0-9_-]{11}(\\?[A-Za-z0-9_=&-]*)?$/.test(s))return;var f=document.createElement('iframe');f.src=s+(s.indexOf('?')<0?'?':'&')+'autoplay=1';f.title=x.getAttribute('data-yt-title')||'YouTube';f.setAttribute('allow','accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share');f.setAttribute('allowfullscreen','');f.setAttribute('referrerpolicy','strict-origin-when-cross-origin');x.replaceChildren(f);x.classList.add('is-playing');try{f.focus({preventScroll:true})}catch(e){}}function init(){document.querySelectorAll('.news-yt__thumb').forEach(function(i){i.addEventListener('error',function(){fb(i)});i.addEventListener('load',function(){ck(i)});ck(i)});document.addEventListener('click',function(e){var b=e.target.closest&&e.target.closest('.news-yt__btn');if(b){e.preventDefault();play(b)}})}if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init()})();";

module.exports = {
  convertHeadingTags,
  stripResidualBb,
  stripResidualBbText,
  labelBareUrlLinks,
  formatQuotes,
  formatSpeechParagraph,
  cleanBodyEarly,
  cleanBodyLate,
  findRawBbTags,
  findBareUrls,
  headingLevel,
  insertInlineToc,
  youtubeFacades,
  YT_FACADE_JS
};
