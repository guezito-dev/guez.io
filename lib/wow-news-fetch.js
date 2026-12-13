const https = require('https');
const { URL } = require('url');

const WOWHEAD_NEWS_RSS = 'https://www.wowhead.com/news/rss/all';
const FETCH_TIMEOUT_MS = 25000;
const USER_AGENT =
  'Mozilla/5.0 (compatible; guez.io-wow-news/1.1; +https://guez.io; private admin mirror)';

function fetchText(url, timeoutMs = FETCH_TIMEOUT_MS, redirectsLeft = 5) {
  return new Promise((resolve) => {
    let settled = false;
    const done = (result) => {
      if (settled) return;
      settled = true;
      resolve(result);
    };

    let parsed;
    try {
      parsed = new URL(url);
    } catch {
      return done({ status: 0, text: '', error: 'bad_url' });
    }

    const lib = parsed.protocol === 'http:' ? require('http') : https;
    const req = lib.get(
      {
        protocol: parsed.protocol,
        hostname: parsed.hostname,
        path: parsed.pathname + parsed.search,
        headers: {
          'User-Agent': USER_AGENT,
          Accept: 'application/rss+xml, application/xml, text/xml, */*'
        }
      },
      (res) => {
        const status = res.statusCode || 0;
        const loc = res.headers.location;
        if (status >= 300 && status < 400 && loc && redirectsLeft > 0) {
          res.resume();
          const nextUrl = new URL(loc, url).toString();
          return fetchText(nextUrl, timeoutMs, redirectsLeft - 1).then(done);
        }
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          done({
            status,
            text: Buffer.concat(chunks).toString('utf8'),
            contentType: res.headers['content-type'] || ''
          });
        });
      }
    );

    req.setTimeout(timeoutMs, () => {
      req.destroy();
      done({ status: 0, text: '', error: 'timeout' });
    });
    req.on('error', (err) => done({ status: 0, text: '', error: err.message }));
  });
}

function decodeXmlEntities(str) {
  return String(str || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/&amp;/g, '&');
}

function extractTag(block, tag) {
  const re = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, 'i');
  const m = block.match(re);
  return m ? decodeXmlEntities(m[1].trim()) : '';
}

function extractAllTags(block, tag) {
  const re = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, 'gi');
  const out = [];
  let m;
  while ((m = re.exec(block))) {
    out.push(decodeXmlEntities(m[1].trim()));
  }
  return out;
}

function extractContentEncoded(block) {
  const m = block.match(
    /<content:encoded(?:\s[^>]*)?>([\s\S]*?)<\/content:encoded>/i
  );
  if (!m) return '';
  return decodeXmlEntities(m[1].trim());
}

function stripHtmlToText(html) {
  return String(html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Remove Wowhead chrome / CTA noise from titles, summaries and bodies.
 * e.g. "Continue reading »", "Lire la suite", empty trailing symbols.
 */
function scrubNewsChrome(text) {
  let out = String(text || '');
  // HTML link variants
  out = out.replace(/<a\b[^>]*>\s*(?:Continue reading|Lire la suite|Read more|Lire plus)\s*»?\s*<\/a>/gi, '');
  // Plain text CTAs (with optional surrounding punctuation/spaces)
  out = out.replace(
    /\s*(?:Continue reading|Lire la suite|Read more|Lire plus|Click here to read more|Cliquez ici pour en savoir plus)\s*»?/gi,
    ''
  );
  // Trailing "»" / "..." leftovers after CTA removal
  out = out.replace(/\s*»+\s*$/g, '');
  out = out.replace(/\s*»+\s*(?=<|$)/g, ' ');
  // Empty paragraphs left behind
  out = out.replace(/<p>\s*<\/p>/gi, '');
  out = out.replace(/\s{2,}/g, ' ');
  out = out.replace(/\s+([.!?])/g, '$1');
  return out.trim();
}

function extractMediaImage(block) {
  // <media:content url="..." medium="image" .../>
  const m = String(block || '').match(
    /<media:content[^>]*\burl="([^"]+)"[^>]*(?:medium="image"|type="image\/)[^>]*\/?>/i
  ) || String(block || '').match(
    /<media:content[^>]*(?:medium="image"|type="image\/)[^>]*\burl="([^"]+)"[^>]*\/?>/i
  ) || String(block || '').match(
    /<media:thumbnail[^>]*\burl="([^"]+)"[^>]*\/?>/i
  ) || String(block || '').match(
    /<media:content[^>]*\burl="(https?:\/\/[^"]+\.(?:jpg|jpeg|png|webp|gif)[^"]*)"[^>]*\/?>/i
  );
  return m ? decodeXmlEntities(m[1].trim()) : null;
}

// 2026-10-28 : largeur/hauteur natives annoncées par la balise media:content qui porte CETTE url
// (Wowhead donne la taille de l'original). Sert au rendu (bannière jamais agrandie au-delà de sa taille).
// null si absentes ou incohérentes (jamais deviné).
function extractMediaImageDims(block, url) {
  if (!url) return null;
  const tags = String(block || '').match(/<media:(?:content|thumbnail)\b[^>]*>/gi) || [];
  for (const tag of tags) {
    const u = tag.match(/\burl="([^"]+)"/i);
    if (!u || decodeXmlEntities(u[1].trim()) !== url) continue;
    const w = Number((tag.match(/\bwidth="(\d{1,5})"/i) || [])[1]);
    const h = Number((tag.match(/\bheight="(\d{1,5})"/i) || [])[1]);
    if (w >= 16 && h >= 16 && w <= 20000 && h <= 20000) return { width: w, height: h };
    return null;
  }
  return null;
}

function isSafeImageUrl(url) {
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return false;
    // Wowhead / Blizzard CDN hosts
    const host = u.hostname.toLowerCase();
    return (
      host.endsWith('zamimg.com')
      || host.endsWith('wowhead.com')
      || host.endsWith('blizzard.com')
      || host.endsWith('battle.net')
      || host.endsWith('wow.zamimg.com')
    );
  } catch {
    return false;
  }
}

/**
 * Wowhead RSS bodies often use bare <p> as section separators (no </p>), e.g.:
 *   intro text<p>Heading<p>More body…
 * Turn that into readable structured HTML: cover image + p / h3 / lists.
 */
function normalizeWowheadNewsHtml(html, { imageUrl = null } = {}) {
  let out = String(html || '');
  out = out.replace(/<script[\s\S]*?<\/script>/gi, '');
  out = out.replace(/<style[\s\S]*?<\/style>/gi, '');
  out = out.replace(/\son\w+\s*=\s*(".*?"|'.*?'|[^\s>]+)/gi, '');
  out = out.replace(/javascript:/gi, '');
  out = scrubNewsChrome(out);

  // If already has reasonably closed paragraphs, still clean up a bit
  const openP = (out.match(/<p\b[^>]*>/gi) || []).length;
  const closeP = (out.match(/<\/p>/gi) || []).length;
  const looksBroken = openP > 0 && closeP < openP * 0.5;

  const blocks = [];

  if (imageUrl && isSafeImageUrl(imageUrl)) {
    const src = imageUrl.replace(/"/g, '%22');
    blocks.push(
      `<figure class="news-figure news-figure--cover"><img src="${src}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer"></figure>`
    );
  }

  if (looksBroken || (openP === 0 && out.length > 80 && !/<h[1-6]\b/i.test(out))) {
    // Split on <p ...> and <br><br>
    const chunks = out
      .split(/<\/?p\b[^>]*>|<br\s*\/?>\s*<br\s*\/?>/gi)
      .map((c) => c.replace(/<\/?p\b[^>]*>/gi, '').trim())
      .filter(Boolean);

    for (const chunk of chunks) {
      // Preserve inner links/images; strip empty wrappers
      let inner = chunk.trim();
      if (!inner) continue;

      // Already a block-level element
      if (/^<(h[1-6]|ul|ol|li|blockquote|figure|table|pre)\b/i.test(inner)) {
        blocks.push(inner);
        continue;
      }

      // List-like lines starting with - or *
      if (/^[-*•]\s+\S/m.test(inner) && (inner.match(/\n/g) || []).length >= 1) {
        const items = inner.split(/\n+/).map((l) => l.replace(/^[-*•]\s+/, '').trim()).filter(Boolean);
        if (items.length >= 2) {
          blocks.push(`<ul class="news-list-block">${items.map((i) => `<li>${i}</li>`).join('')}</ul>`);
          continue;
        }
      }

      const plain = stripHtmlToText(inner);
      const wordCount = plain.split(/\s+/).filter(Boolean).length;
      const isHeading =
        plain.length > 0
        && plain.length <= 90
        && wordCount <= 14
        && !/[.!?].+\s/.test(plain)
        && !/<a\b/i.test(inner)
        && !/<img\b/i.test(inner)
        && !/^\d{1,2}\s+\w+\s+\d{4}$/.test(plain); // dates stay as p

      if (isHeading) {
        // Stable id so TOC / deep-links work (RSS path has no [h2]/[h3] BB tags)
        const { slugifyHeading } = require('./wow-news-markup');
        const sid = `sec-rss-${blocks.length + 1}-${slugifyHeading(plain)}`;
        blocks.push(`<h3 class="news-subhead" id="${sid}">${inner}</h3>`);
      } else {
        blocks.push(`<p>${inner}</p>`);
      }
    }
  } else {
    // Decent HTML: keep, just ensure cover figure first
    let body = out.trim();
    // Fix unclosed trailing issues lightly
    body = body.replace(/(<p\b[^>]*>)([\s\S]*?)(?=<p\b|<h[1-6]\b|<ul\b|<ol\b|<figure\b|$)/gi, (m, open, content) => {
      if (/<\/p>/i.test(content)) return m;
      const c = content.trim();
      if (!c) return '';
      return `${open}${c}</p>`;
    });
    blocks.push(body);
  }

  return blocks.join('\n').trim();
}

function sanitizeNewsHtml(html, opts = {}) {
  return normalizeWowheadNewsHtml(html, opts);
}

function parseNewsIdFromLink(link) {
  const m = String(link || '').match(/news[=/](\d+)/i);
  return m ? m[1] : null;
}

function parseSlugFromLink(link) {
  const m = String(link || '').match(/news=\d+\/([^?#]+)/i);
  if (m) return m[1];
  const m2 = String(link || '').match(/\/news\/(\d+)\/([^?#]+)/i);
  return m2 ? m2[2] : '';
}

function resolveChannel(categories) {
  const cats = (categories || []).map((c) => String(c).toLowerCase());
  // Only Live / PTR are kept on guez.io (no Classic / TBC / SoD / etc.)
  if (cats.includes('ptr')) return 'ptr';
  if (cats.includes('live')) return 'live';
  return null;
}

function isLiveOrPtrChannel(channel) {
  return channel === 'live' || channel === 'ptr';
}

/**
 * Skip Wowhead posts that are unreadable spell/tooltip dumps once translated.
 * Keep editorial recaps, hotfixes prose, music datamines, class reviews, etc.
 *
 * Skipped: "Datamined Class Tuning and Tier Set Changes - Sub Rogue…"
 * Kept: "Datamining Recap for Last Week", "Music Datamined", class reviews.
 */
function shouldSkipWowheadArticle({ titleEn = '', summaryEn = '', bodyHtmlEn = '', slug = '' } = {}) {
  const title = String(titleEn || '');
  const slugStr = String(slug || '');

  const titleSkip = [
    /datamined\s+class\s+tuning/i,
    /datamined\s+spell/i,
    /datamined\s+talent/i,
    /class\s+tuning\s+and\s+tier\s+set/i,
    /tier\s+set\s+changes?\s*[-–—].*(rogue|paladin|warrior|mage|priest|druid|hunter|shaman|monk|warlock|evoker|death\s*knight|demon\s*hunter)/i,
    /ptr\s+datamined\s+class/i,
    /datamined\s+class\s+and\s+spell/i,
    /spell\s+tuning\s+changes?\s+on\s+the\s+.*ptr/i
  ];
  if (titleSkip.some((re) => re.test(title) || re.test(slugStr))) {
    return { skip: true, reason: 'datamined_class_dump' };
  }

  // Body: dense Wowhead spell-tool dump
  const body = String(bodyHtmlEn || summaryEn || '');
  if (body.length > 800) {
    const markers = [
      /Apply Aura:/gi,
      /Effect #\d+/gi,
      /Modifies (?:Max Stacks|Damage|Healing|Effect)/gi,
      /Affected Spells:/gi,
      /Class Tools/gi,
      /Specialization\s*\(\d+\)/gi,
      /Talents\s*\(\d+\)/gi,
      /NEW Effect #\d+/gi
    ];
    let hits = 0;
    for (const re of markers) {
      const m = body.match(re);
      if (m) hits += m.length;
    }
    if (hits >= 8) {
      return { skip: true, reason: 'spell_tooltip_dump', hits };
    }
  }

  return { skip: false };
}

function parseRssItems(xml, { includeSkipped = false } = {}) {
  const items = [];
  const re = /<item>([\s\S]*?)<\/item>/gi;
  let m;
  while ((m = re.exec(xml))) {
    const block = m[1];
    const title = extractTag(block, 'title');
    const link = extractTag(block, 'link');
    const pubDate = extractTag(block, 'pubDate');
    const description = extractTag(block, 'description');
    const content = extractContentEncoded(block) || description;
    const categories = extractAllTags(block, 'category');
    const id = parseNewsIdFromLink(link) || extractTag(block, 'guid').replace(/\D/g, '') || null;
    if (!id || !title) continue;

    const channel = resolveChannel(categories);
    if (!isLiveOrPtrChannel(channel)) continue;

    const image = extractMediaImage(block);
    const bodyHtml = sanitizeNewsHtml(content, { imageUrl: image });
    const summaryText = scrubNewsChrome(
      stripHtmlToText(description || content)
    ).slice(0, 320);
    const publishedAt = pubDate ? new Date(pubDate).toISOString() : null;
    const titleEn = scrubNewsChrome(title);
    const slug = parseSlugFromLink(link);

    const skipInfo = shouldSkipWowheadArticle({
      titleEn,
      summaryEn: summaryText,
      bodyHtmlEn: bodyHtml,
      slug
    });
    if (skipInfo.skip && !includeSkipped) continue;

    items.push({
      id: String(id),
      slug,
      url: link,
      titleEn,
      summaryEn: summaryText,
      bodyHtmlEn: bodyHtml,
      categories,
      channel,
      publishedAt: publishedAt && !Number.isNaN(Date.parse(publishedAt))
        ? publishedAt
        : new Date().toISOString(),
      image: image && isSafeImageUrl(image) ? image : null,
      // clés présentes seulement si connues : la fusion (...prev, ...item) garde sinon l'ancienne valeur
      ...(() => {
        const d = image && isSafeImageUrl(image) ? extractMediaImageDims(block, image) : null;
        return d ? { imageWidth: d.width, imageHeight: d.height } : {};
      })(),
      skipped: Boolean(skipInfo.skip),
      skipReason: skipInfo.skip ? (skipInfo.reason || 'skipped') : null
    });
  }
  return items;
}

async function fetchWowheadNewsRss(url = WOWHEAD_NEWS_RSS, opts = {}) {
  const includeSkipped = Boolean(opts && opts.includeSkipped);
  const res = await fetchText(url);
  if (res.status !== 200 || !res.text) {
    return {
      ok: false,
      error: res.error || `http_${res.status}`,
      items: []
    };
  }
  if (!/<rss[\s>]/i.test(res.text) && !/<item>/i.test(res.text)) {
    return { ok: false, error: 'not_rss', items: [] };
  }
  const items = parseRssItems(res.text, { includeSkipped });
  return { ok: true, items, fetchedAt: new Date().toISOString() };
}

/**
 * Fetch full Wowhead news page and rebuild bodyHtmlEn from rich markup
 * (headings, lists, quotes, [spell=id] chips).
 */
async function enrichArticleFromWowheadPage(article, { placeholderRetry = false } = {}) {
  if (!article?.url) return { ok: false, error: 'no_url', article };
  const res = await fetchText(article.url, 30000);
  if (res.status !== 200 || !res.text) {
    return { ok: false, error: res.error || `http_${res.status}`, article };
  }

  const {
    extractWowheadMarkupFromPage,
    wowheadMarkupToHtml
  } = require('./wow-news-markup');

  const markup = extractWowheadMarkupFromPage(res.text);
  if (!markup || markup.length < 80) {
    return { ok: false, error: 'no_markup', article };
  }

  const buildEn = async (markupIn) => {
    const b = await wowheadMarkupToHtml(markupIn, {
      coverImage: article.image,
      locale: 0,
      // Gatherer names on the page (currency / title / faction) + full HTML for screenshots context
      pageHtml: res.text
    });
    let html = b.html;
    let headings = b.headings || [];
    if (html && html.length >= 40) {
      // Images + structure polish on EN body (TOC, figures)
      try {
        const { enhanceNewsHtml, extractHeadings } = require('./wow-news-enhance');
        html = enhanceNewsHtml(html);
        const extracted = extractHeadings(html);
        if (extracted.length) headings = extracted;
      } catch {
        /* keep raw */
      }
    }
    return { built: b, html, headings };
  };

  // 2026-10-19 model cards (see AGENTS.md): [item|mount|battle-pet=ID card] runs → Wowhead-style
  // card grid with 3D thumbnails; [div class=patch-diff] + [ins]/[del] → vendor diff list.
  // Any failure → previous behaviour (chips), never a broken article.
  let res1 = null;
  try {
    const mc = require('./wow-news-model-cards');
    const tok = mc.tokenizeWowheadCardMarkup(markup);
    if (tok.markup !== markup) {
      const r = await buildEn(tok.markup);
      if (r.html && r.html.length >= 40) {
        const ent = require('./wow-news-entities');
        const meta = await mc.buildModelCardMeta(tok.cardKeys, mc.extractModelDataFromPage(res.text), {
          locale: 0,
          resolvers: { resolveItems: ent.resolveItems, resolveMounts: ent.resolveMounts, resolveNpcs: ent.resolveNpcs, resolveDecors: ent.resolveDecors }
        });
        const html = mc.detokenizeModelCards(r.html, meta, { locale: 0 });
        if (!/⟦[^⟧]*⟧/.test(html)) res1 = { ...r, html };
      }
    }
  } catch {
    res1 = null;
  }
  // Placeholder-only retry (R2): never fall back to chips over a model-card body.
  if (placeholderRetry && !res1) {
    console.warn(`[wow-news] placeholder retry skipped ${article.id}: model cards not rebuilt`);
    return { ok: true, article, unchanged: true };
  }
  const { built, html: builtHtml, headings: builtHeadings } = res1 || await buildEn(markup);

  if (!built.html || built.html.length < 40) {
    return { ok: false, error: 'empty_html', article };
  }

  let bodyHtmlEn = builtHtml;
  const headingsEn = builtHeadings;

  const prevBody = String(article.bodyHtmlEn || '');
  const prevWasEnriched = article.markupSource === 'wowhead-page' && prevBody.length >= 200;
  // Only wipe FR when the EN body really changed (or first enrich from RSS stub).
  // Re-enriching the same page every cron was wiping done translations and
  // re-billing the LLM (~$25/day burn on 4 articles every 10 min).
  const bodyMeaningfullyChanged =
    !prevWasEnriched
    || prevBody !== bodyHtmlEn
    || Math.abs(prevBody.length - bodyHtmlEn.length) > 80;

  // Keep FR for done *and* qa_fail when EN body is unchanged.
  // Previously only `done` was kept → re-enrich wiped qa_fail FR and re-queued
  // full LLM passes (patch notes loop burning tokens every cron).
  const status = String(article.translationStatus || '');
  let keepFr = !bodyMeaningfullyChanged
    && (status === 'done' || status === 'qa_fail')
    && article.bodyHtmlFr
    && article.titleFr;

  // 2026-10-27 (news 383598): placeholder-card retry where only the model blocks changed
  // (Wowhead data arrived, same text) → FR blocks rebuilt from the new EN ones, no LLM, FR kept.
  let bodyHtmlFrNext = keepFr ? article.bodyHtmlFr : null;
  if (!keepFr && prevWasEnriched && status === 'done' && article.bodyHtmlFr && article.titleFr) {
    try {
      const mc = require('./wow-news-model-cards');
      if (mc.hasPlaceholderModelCards(prevBody)) {
        const ent = require('./wow-news-entities');
        const fr = await mc.refreshFrModelBlocks(prevBody, bodyHtmlEn, article.bodyHtmlFr, {
          resolvers: { resolveItems: ent.resolveItems, resolveMounts: ent.resolveMounts, resolveNpcs: ent.resolveNpcs, resolveDecors: ent.resolveDecors },
          renderItemLink: ent.renderItemLink
        });
        if (fr) { bodyHtmlFrNext = fr; keepFr = true; }
      }
    } catch (e) {
      // structural change → normal re-translation (logged, not fatal)
      console.warn(`[wow-news] FR model-card refresh skipped for ${article.id}: ${e && e.message}`);
    }
  }

  // Placeholder-only retry (R2): accept the new body only when the prose is the same (FR kept or
  // FR blocks resynced, no LLM) and it has strictly fewer placeholder cards; otherwise keep it all.
  if (placeholderRetry) {
    const mc = require('./wow-news-model-cards');
    const before = mc.countPlaceholderModelCards(prevBody);
    const after = mc.countPlaceholderModelCards(bodyHtmlEn);
    if (!keepFr || after >= before) {
      console.warn(`[wow-news] placeholder retry skipped ${article.id}: ${!keepFr ? 'prose changed or FR not syncable' : `placeholders ${before} -> ${after}`}`);
      return { ok: true, article, unchanged: true };
    }
  }

  const next = {
    ...article,
    markupSource: 'wowhead-page',
    bodyHtmlEn,
    headingsEn,
    spellIds: built.spellIds || [],
    bodyHtmlFr: keepFr ? bodyHtmlFrNext : null,
    titleFr: keepFr ? article.titleFr : (article.titleFr || null),
    summaryFr: keepFr ? article.summaryFr : (article.summaryFr || null),
    headingsFr: keepFr ? article.headingsFr : null,
    translationStatus: keepFr ? article.translationStatus : 'pending',
    translationEngine: keepFr ? article.translationEngine : null,
    translatedAt: keepFr ? article.translatedAt : null,
    translationError: keepFr ? article.translationError : null,
    qaStatus: keepFr ? article.qaStatus : undefined,
    qaErrors: keepFr ? article.qaErrors : undefined,
    enrichedAt: new Date().toISOString()
  };

  return { ok: true, article: next, markupLen: markup.length, bodyChanged: bodyMeaningfullyChanged };
}

/**
 * RSS normalize path invents `sec-rss-*` / `.news-subhead` headings from bare
 * lines. A real wowhead-page enrich uses `news-h2` / CTA / chips / bluetweets.
 * Detect contaminated bodies so cron re-fetches instead of treating them as done.
 */
function looksLikeRssNewsBody(html) {
  const body = String(html || '');
  if (!body) return true;
  if (/id="sec-rss-/i.test(body)) return true;
  // Claimed enrich but still only RSS-style subheads and no page widgets
  if (
    /\bnews-subhead\b/i.test(body)
    && !/\bnews-h2\b/i.test(body)
    && !/\bnews-cta\b/i.test(body)
    && !/\bnews-bluetweet\b/i.test(body)
    && !/\bnews-wh-item\b/i.test(body)
    && !/\bnews-spell\b/i.test(body)
  ) {
    return true;
  }
  return false;
}

/**
 * True when the article still needs a first full Wowhead page fetch.
 * Do NOT require news-spell / news-h2: many legit articles never have them,
 * and that check re-enriched + re-translated the same 4 items every 10 min.
 */
function articleNeedsEnrich(article, force = false) {
  if (force) return true;
  if (!article) return false;
  if (article.markupSource !== 'wowhead-page') return true;
  const body = String(article.bodyHtmlEn || '');
  // RSS stubs are short; full pages are longer. Re-fetch only if still stubby.
  if (body.length < 200) return true;
  // Merge bug / early stub: marked wowhead-page but body is still RSS-shaped
  if (looksLikeRssNewsBody(body)) return true;
  return false;
}

/**
 * 2026-10-27 (news 383598): cards enriched before Wowhead had the data (no image / "Decor #id")
 * → enrichArticles retries every 2 h while the article is < 72 h old (not part of articleNeedsEnrich:
 * the pipeline monitor would report a live article as "awaiting_wowhead_page").
 * Same body → FR kept; model blocks only → FR blocks synced; otherwise normal re-translation.
 */
const PLACEHOLDER_RETRY_MS = 2 * 60 * 60 * 1000;
const PLACEHOLDER_MAX_AGE_MS = 72 * 60 * 60 * 1000;
const PLACEHOLDER_MAX_RETRIES = 12;
const PLACEHOLDER_RETRIES_PER_RUN = 3;
function placeholderCardsRetryDue(article, body, now = Date.now()) {
  let mc;
  try { mc = require('./wow-news-model-cards'); } catch { return false; }
  if (!mc.hasPlaceholderModelCards(body)) return false;
  if ((Number(article.placeholderRetries) || 0) >= PLACEHOLDER_MAX_RETRIES) return false;
  const pub = Date.parse(article.publishedAt || article.pubDate || '');
  if (!Number.isFinite(pub) || now - pub > PLACEHOLDER_MAX_AGE_MS) return false;
  // Spacing from the last attempt, successful (enrichedAt) or not (placeholderRetryAt).
  const last = Math.max(Date.parse(article.enrichedAt || '') || 0, Date.parse(article.placeholderRetryAt || '') || 0);
  return !last || now - last >= PLACEHOLDER_RETRY_MS;
}

/**
 * Enrich a batch of articles missing rich markup.
 */
async function enrichArticles(articles, { limit = 6, force = false, ids = null, onProgress } = {}) {
  const list = [...(articles || [])];
  const want = ids && ids.length ? new Set(ids.map(String)) : null;
  let done = 0;
  let errors = 0;
  // Placeholder-only retries: own per-run budget, stopped for the run on Wowhead 429/5xx.
  let retries = 0;
  let retriesStopped = false;
  for (let i = 0; i < list.length && done < limit; i += 1) {
    const a = list[i];
    if (want && !want.has(String(a.id))) continue;
    const placeholderRetry = !articleNeedsEnrich(a, force);
    if (placeholderRetry && (retriesStopped || retries >= PLACEHOLDER_RETRIES_PER_RUN
      || !placeholderCardsRetryDue(a, String(a.bodyHtmlEn || '')))) continue;
    if (onProgress) onProgress({ id: a.id, title: a.titleEn });
    if (placeholderRetry) {
      retries += 1;
      console.log(`[wow-news] placeholder retry #${(Number(a.placeholderRetries) || 0) + 1} ${a.id}`);
    }
    // eslint-disable-next-line no-await-in-loop
    const res = await enrichArticleFromWowheadPage(a, { placeholderRetry });
    if (res.ok) {
      list[i] = res.article;
      if (!placeholderRetry) done += 1;
    } else {
      errors += 1;
      if (placeholderRetry) console.warn(`[wow-news] placeholder retry failed ${a.id}: ${res.error}`);
      if (placeholderRetry && /^http_(429|5\d\d)$/.test(String(res.error))) retriesStopped = true;
    }
    // Every placeholder-only attempt (ok, skipped or failed) is recorded → 2 h spacing + cap persist.
    if (placeholderRetry) {
      list[i] = { ...list[i], placeholderRetryAt: new Date().toISOString(), placeholderRetries: (Number(a.placeholderRetries) || 0) + 1 };
    }
    // be polite to Wowhead
    // eslint-disable-next-line no-await-in-loop
    await new Promise((r) => setTimeout(r, 400));
  }
  return { articles: list, enriched: done, errors };
}

/**
 * Merge freshly fetched items into the store articles array.
 * Preserves existing FR translations when title/body EN unchanged.
 */
function mergeNewsItems(existingArticles, freshItems, { maxArticles = 80 } = {}) {
  // Rebuild from fresh Live/PTR items only (drops Classic / other leftovers).
  const byId = new Map();
  let added = 0;
  let updated = 0;
  const prevById = new Map((existingArticles || []).map((a) => [String(a.id), a]));

  for (const item of freshItems) {
    if (!isLiveOrPtrChannel(item.channel)) continue;
    // Also drop unreadable dumps if they slipped in (re-fetch / old RSS)
    if (shouldSkipWowheadArticle(item).skip) continue;
    const prev = prevById.get(item.id);
    if (!prev) {
      byId.set(item.id, {
        ...item,
        titleFr: null,
        summaryFr: null,
        bodyHtmlFr: null,
        headingsEn: [],
        headingsFr: null,
        spellIds: [],
        markupSource: null,
        translationStatus: 'pending',
        translationEngine: null,
        translatedAt: null,
        translationError: null
      });
      added += 1;
      continue;
    }

    // wowhead-page bodies are authoritative until the next enrich — never demote
    // to RSS. A length/heading heuristic previously let a longer RSS stub replace
    // a short early enrich while keeping markupSource=wowhead-page (lost links,
    // bluetweets, item chips — e.g. 382825 / 382828).
    const keepEnriched =
      prev.markupSource === 'wowhead-page'
      && Boolean(prev.bodyHtmlEn)
      && !looksLikeRssNewsBody(prev.bodyHtmlEn);

    const bodyHtmlEn = keepEnriched ? prev.bodyHtmlEn : item.bodyHtmlEn;
    // Only invalidate FR when the *editorial* EN source really changed.
    // RSS body HTML churn (sanitize / open <p>) must NOT wipe a good LLM pass.
    const titleChanged = (prev.titleEn || '') !== (item.titleEn || '');
    const summaryChanged = (prev.summaryEn || '') !== (item.summaryEn || '');
    const bodyChanged =
      !keepEnriched
      && (prev.bodyHtmlEn || '') !== (item.bodyHtmlEn || '');
    const enChanged = titleChanged || summaryChanged || bodyChanged;

    const next = {
      ...prev,
      ...item,
      bodyHtmlEn,
      // Keep enrich metadata when we kept the rich body; clear when demoting to RSS
      markupSource: keepEnriched
        ? prev.markupSource
        : (item.markupSource || null),
      headingsEn: keepEnriched
        ? prev.headingsEn
        : (item.headingsEn || prev.headingsEn || []),
      spellIds: keepEnriched
        ? prev.spellIds
        : (item.spellIds || prev.spellIds || []),
      enrichedAt: keepEnriched ? prev.enrichedAt : null,
      titleFr: enChanged ? null : prev.titleFr,
      summaryFr: enChanged ? null : prev.summaryFr,
      bodyHtmlFr: enChanged ? null : prev.bodyHtmlFr,
      headingsFr: enChanged ? null : prev.headingsFr,
      translationStatus: enChanged ? 'pending' : prev.translationStatus,
      translationEngine: enChanged ? null : prev.translationEngine,
      translatedAt: enChanged ? null : prev.translatedAt,
      translationError: enChanged ? null : prev.translationError
    };
    if (enChanged) updated += 1;
    byId.set(item.id, next);
  }

  // Keep older Live/PTR articles that fell off the RSS window (RSS is ~30 items).
  // Without this, translated news vanished from /news as soon as Wowhead rotated them out.
  let retained = 0;
  for (const [id, prev] of prevById) {
    if (byId.has(id)) continue;
    if (!isLiveOrPtrChannel(prev.channel)) continue;
    if (shouldSkipWowheadArticle(prev).skip) continue;
    byId.set(id, prev);
    retained += 1;
  }

  let articles = [...byId.values()].sort((a, b) => {
    const ta = Date.parse(a.publishedAt || 0) || 0;
    const tb = Date.parse(b.publishedAt || 0) || 0;
    return tb - ta;
  });

  if (maxArticles > 0 && articles.length > maxArticles) {
    articles = articles.slice(0, maxArticles);
  }

  return { articles, added, updated, retained };
}

module.exports = {
  WOWHEAD_NEWS_RSS,
  fetchWowheadNewsRss,
  parseRssItems,
  extractMediaImageDims,
  mergeNewsItems,
  looksLikeRssNewsBody,
  articleNeedsEnrich,
  enrichArticleFromWowheadPage,
  enrichArticles,
  articleNeedsEnrich,
  placeholderCardsRetryDue,
  sanitizeNewsHtml,
  normalizeWowheadNewsHtml,
  stripHtmlToText,
  scrubNewsChrome,
  resolveChannel,
  isLiveOrPtrChannel,
  shouldSkipWowheadArticle,
  isSafeImageUrl
};
