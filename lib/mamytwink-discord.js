/**
 * Mamytwink RSS → Discord news webhooks.
 * Direct fetch from mamytwink.com often times out from this host; Jina is the fallback.
 */

const crypto = require('crypto');
const fs = require('fs');
const https = require('https');
const http = require('http');
const path = require('path');
const {
  getMamytwinkWebhookTargets,
  getNewsDiscordWebhookById,
  postDiscordWebhook,
  formatParisFooterWhen,
  sleep
} = require('./news-discord-webhook');
const { recordWebhook } = require('./discord-stats');

const FEED_URL = 'https://www.mamytwink.com/feed.xml';
const SITE_ORIGIN = 'https://www.mamytwink.com';
const GUEZ_ORIGIN = 'https://guez.io';
const JINA_PREFIX = 'https://r.jina.ai/';
const CLAIM_PATH = path.join(__dirname, '../data/mamytwink-discord-notified.json');
const EXCERPT_MAX = 280;
const POST_GAP_MS = 900;
const HOOK_GAP_MS = 400;
const DIRECT_TIMEOUT_MS = 12000;
const PROXY_TIMEOUT_MS = 22000;
const USER_AGENT = 'Mozilla/5.0 (compatible; guez.io-mamytwink/1.0; +https://guez.io)';
const EMBED_COLOR = 0xef7f1a;
const FAVICON = `${SITE_ORIGIN}/css/images/favicon.png`;

function fetchText(url, { timeoutMs = PROXY_TIMEOUT_MS, headers = {} } = {}) {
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
    const lib = parsed.protocol === 'http:' ? http : https;
    const req = lib.get(
      {
        protocol: parsed.protocol,
        hostname: parsed.hostname,
        path: parsed.pathname + parsed.search,
        headers: {
          'User-Agent': USER_AGENT,
          Accept: 'application/rss+xml, application/xml, text/html, text/plain, */*',
          ...headers
        }
      },
      (res) => {
        const status = res.statusCode || 0;
        const loc = res.headers.location;
        if (status >= 300 && status < 400 && loc) {
          res.resume();
          const nextUrl = new URL(loc, url).toString();
          return fetchText(nextUrl, { timeoutMs, headers }).then(done);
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

function scrubExcerpt(text) {
  return String(text || '')
    .replace(/\s*(?:Lire la suite|Lire plus|Continue reading|Read more)\s*»?/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function excerptFrom(text) {
  const cleaned = scrubExcerpt(stripHtmlToText(text));
  if (!cleaned) return '';
  if (cleaned.length <= EXCERPT_MAX) return cleaned;
  const cut = cleaned.slice(0, EXCERPT_MAX);
  const last = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '));
  const slice = last >= 120 ? cut.slice(0, last + 1) : cut.replace(/\s+\S*$/, '');
  return `${slice.trim()}…`;
}

function slugFromUrl(url) {
  try {
    const u = new URL(url);
    const parts = u.pathname.split('/').filter(Boolean);
    const last = parts[parts.length - 1] || '';
    return last.replace(/\.(?:jpe?g|png|webp|gif)$/i, '').toLowerCase();
  } catch {
    return '';
  }
}

function itemId(item) {
  const raw = String(item?.guid || item?.url || '').trim();
  if (raw) return raw;
  return `h_${crypto.createHash('sha1').update(String(item?.title || '')).digest('hex').slice(0, 16)}`;
}

function categoryFromUrl(url) {
  const pathName = String(url || '');
  if (/\/guides\//i.test(pathName)) return 'Guide';
  if (/\/actualite\//i.test(pathName)) return 'Actualité';
  return '';
}

function categoryLabel(raw, url) {
  const c = String(raw || '').trim().toLowerCase();
  if (c === 'guides' || c === 'guide') return 'Guide';
  if (c === 'actualite' || c === 'actualité' || c === 'news') return 'Actualité';
  return categoryFromUrl(url);
}

function extractTag(block, tag) {
  const re = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, 'i');
  const m = block.match(re);
  return m ? decodeXmlEntities(m[1].trim()) : '';
}

function imageMapFromXml(xml) {
  const map = new Map();
  const re = /<url>\s*(https?:\/\/[^<]*\/upload\/[^<]+)\s*<\/url>/gi;
  let m;
  while ((m = re.exec(xml))) {
    const imageUrl = decodeXmlEntities(m[1].trim());
    const slug = slugFromUrl(imageUrl);
    if (slug) map.set(slug, imageUrl);
  }
  return map;
}

function normalizeItem(partial) {
  const url = String(partial.url || '').trim();
  if (!url || !/^https:\/\/(?:www\.)?mamytwink\.com\//i.test(url)) return null;
  const title = stripHtmlToText(partial.title || '').trim();
  if (!title) return null;
  const publishedAt = partial.publishedAt || null;
  const ts = publishedAt ? Date.parse(publishedAt) : NaN;
  return {
    id: itemId({ guid: partial.guid || url, url, title }),
    guid: String(partial.guid || url),
    url,
    title,
    summary: excerptFrom(partial.summary || ''),
    category: categoryLabel(partial.category, url),
    publishedAt: Number.isFinite(ts) ? new Date(ts).toISOString() : null,
    publishedMs: Number.isFinite(ts) ? ts : 0,
    image: partial.image || null
  };
}

function parseRssXml(xml) {
  const images = imageMapFromXml(xml);
  const items = [];
  const re = /<item>([\s\S]*?)<\/item>/gi;
  let m;
  while ((m = re.exec(xml))) {
    const block = m[1];
    const url = extractTag(block, 'link') || extractTag(block, 'guid');
    const title = extractTag(block, 'title');
    const summary = extractTag(block, 'description');
    const guid = extractTag(block, 'guid') || url;
    const category = extractTag(block, 'category');
    const publishedAt = extractTag(block, 'pubDate');
    const slug = slugFromUrl(url);
    const item = normalizeItem({
      url,
      title,
      summary,
      guid,
      category,
      publishedAt,
      image: (slug && images.get(slug)) || null
    });
    if (item) items.push(item);
  }
  return items;
}

function parseJinaHtml(html) {
  const items = [];
  const re =
    /<h3>\s*<a href="(https?:\/\/[^"]+)">([\s\S]*?)<\/a>\s*<\/h3>\s*<p>([\s\S]*?)<\/p>[\s\S]*?<time>([\s\S]*?)<\/time>/gi;
  let m;
  while ((m = re.exec(html))) {
    const item = normalizeItem({
      url: decodeXmlEntities(m[1]),
      title: decodeXmlEntities(m[2]),
      summary: decodeXmlEntities(m[3]),
      guid: decodeXmlEntities(m[1]),
      publishedAt: stripHtmlToText(m[4])
    });
    if (item) items.push(item);
  }
  return items;
}

function parseMarkdownFeed(md) {
  const items = [];
  const re =
    /###\s+\[([^\]]+)\]\((https?:\/\/[^)]+)\)\s+([\s\S]*?)\n([A-Z][a-z]{2}, \d{1,2} [A-Z][a-z]{2} \d{4}[^\n]*)/g;
  let m;
  while ((m = re.exec(md))) {
    const item = normalizeItem({
      title: m[1],
      url: m[2],
      summary: m[3],
      guid: m[2],
      publishedAt: m[4].trim()
    });
    if (item) items.push(item);
  }
  return items;
}

function parseFeed(text) {
  const raw = String(text || '');
  if (/<item>/i.test(raw)) return parseRssXml(raw);
  if (/<h3>/i.test(raw)) return parseJinaHtml(raw);
  return parseMarkdownFeed(raw);
}

async function fetchMamytwinkFeed() {
  const direct = await fetchText(FEED_URL, { timeoutMs: DIRECT_TIMEOUT_MS });
  if (direct.status === 200 && direct.text && /<item>/i.test(direct.text)) {
    const items = parseFeed(direct.text);
    if (items.length) {
      return { ok: true, source: 'direct', items, fetchedAt: new Date().toISOString() };
    }
  }

  const jinaHtml = await fetchText(`${JINA_PREFIX}${FEED_URL}`, {
    timeoutMs: PROXY_TIMEOUT_MS,
    headers: { 'X-Return-Format': 'html', Accept: 'text/html, */*' }
  });
  if (jinaHtml.status === 200 && jinaHtml.text) {
    const items = parseFeed(jinaHtml.text);
    if (items.length) {
      return { ok: true, source: 'jina-html', items, fetchedAt: new Date().toISOString() };
    }
  }

  const jinaMd = await fetchText(`${JINA_PREFIX}${FEED_URL}`, {
    timeoutMs: PROXY_TIMEOUT_MS,
    headers: { Accept: 'text/plain, */*' }
  });
  if (jinaMd.status === 200 && jinaMd.text) {
    const items = parseFeed(jinaMd.text);
    if (items.length) {
      return { ok: true, source: 'jina-md', items, fetchedAt: new Date().toISOString() };
    }
  }

  return {
    ok: false,
    error: direct.error || `http_${direct.status || jinaHtml.status || 0}`,
    items: []
  };
}

async function enrichItemImage(item) {
  if (item?.image) return item;
  if (!item?.url) return item;
  const res = await fetchText(`${JINA_PREFIX}${item.url}`, {
    timeoutMs: PROXY_TIMEOUT_MS,
    headers: { Accept: 'application/json' }
  });
  if (res.status !== 200 || !res.text) return item;
  try {
    const data = JSON.parse(res.text);
    const meta = data?.data?.metadata || {};
    const image = String(meta['og:image'] || meta.image || '').trim();
    if (/^https:\/\//i.test(image)) item.image = image;
  } catch {
    /* keep without image */
  }
  return item;
}

function loadClaims() {
  try {
    if (!fs.existsSync(CLAIM_PATH)) return { ids: {} };
    const raw = JSON.parse(fs.readFileSync(CLAIM_PATH, 'utf8'));
    return { ids: raw?.ids && typeof raw.ids === 'object' ? raw.ids : {} };
  } catch {
    return { ids: {} };
  }
}

function saveClaims(state) {
  const dir = path.dirname(CLAIM_PATH);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const cutoff = Date.now() - 180 * 24 * 60 * 60 * 1000;
  const ids = {};
  for (const [id, at] of Object.entries(state.ids || {})) {
    const t = Date.parse(at);
    if (Number.isFinite(t) && t < cutoff) continue;
    ids[id] = at;
  }
  const tmp = `${CLAIM_PATH}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify({ updatedAt: new Date().toISOString(), ids }, null, 2), {
    mode: 0o660
  });
  fs.renameSync(tmp, CLAIM_PATH);
  try {
    fs.chmodSync(CLAIM_PATH, 0o660);
  } catch {
    /* ignore */
  }
}

function wasMamytwinkSent(id) {
  const key = String(id || '');
  if (!key) return false;
  return Boolean(loadClaims().ids[key]);
}

function claimMamytwink(id) {
  const key = String(id || '');
  if (!key) return false;
  const state = loadClaims();
  if (state.ids[key]) return false;
  state.ids[key] = new Date().toISOString();
  saveClaims(state);
  return true;
}

function seedMamytwinkClaims(items) {
  const state = loadClaims();
  let added = 0;
  for (const item of items || []) {
    const id = itemId(item);
    if (!id || state.ids[id]) continue;
    state.ids[id] = new Date().toISOString();
    added += 1;
  }
  if (added) saveClaims(state);
  return added;
}

function resolveHooks({ webhookId = null, hooks = null } = {}) {
  if (Array.isArray(hooks) && hooks.length) return hooks;
  if (webhookId) {
    const one = getNewsDiscordWebhookById(webhookId);
    return one ? [one] : [];
  }
  return getMamytwinkWebhookTargets();
}

function buildMamytwinkDiscordMessage(item) {
  const title = String(item?.title || 'News Mamytwink').trim() || 'News Mamytwink';
  const url = String(item?.url || SITE_ORIGIN);
  const description = String(item?.summary || '').slice(0, 4000);
  const when = item?.publishedMs ? formatParisFooterWhen(item.publishedMs) : '';
  const footerBits = [when, item?.category || null, 'Mamytwink'].filter(Boolean);

  const embed = {
    title: title.slice(0, 256),
    url,
    description,
    color: EMBED_COLOR,
    author: {
      name: 'Mamytwink',
      url: SITE_ORIGIN,
      icon_url: FAVICON
    },
    footer: {
      text: footerBits.join(' · ') || 'Mamytwink'
    }
  };
  if (item?.image && /^https:\/\//i.test(item.image)) {
    embed.image = { url: item.image };
  }

  return {
    username: 'guez.io · Mamytwink',
    avatar_url: `${GUEZ_ORIGIN}/icons/pwa-192.png`,
    embeds: [embed]
  };
}

async function notifyMamytwinkItem(item, opts = {}) {
  const hooks = resolveHooks(opts);
  if (!hooks.length) return { sent: 0, skipped: 'no_webhook' };
  if (!item?.title || !item?.url) return { sent: 0, skipped: 'bad_item' };
  const id = itemId(item);
  if (!opts.force && !claimMamytwink(id)) {
    return { sent: 0, skipped: 'already_sent', id };
  }
  if (opts.force) claimMamytwink(id);

  await enrichItemImage(item);
  const payload = buildMamytwinkDiscordMessage(item);
  let sent = 0;
  let failed = 0;
  let lastStatus = 0;
  for (let i = 0; i < hooks.length; i += 1) {
    // eslint-disable-next-line no-await-in-loop
    const result = await postDiscordWebhook(hooks[i].url, payload);
    try { // 2026-11-01 discord-stats : résultat par webhook (jamais l'URL), jamais bloquant
      recordWebhook({ channel: 'mamytwink', hookId: hooks[i].id, articleId: id, ok: result.ok, status: result.status, test: Boolean(opts.force) });
    } catch { /* stats jamais bloquantes */ }
    if (result.ok) sent += 1;
    else {
      failed += 1;
      lastStatus = result.status || 0;
      console.warn(
        `[mamytwink-discord] id=${id} hook=${hooks[i].id} failed status=${result.status || 0}`
        + (result.timedOut ? ' timeout' : '')
      );
    }
    if (i < hooks.length - 1) {
      // eslint-disable-next-line no-await-in-loop
      await sleep(HOOK_GAP_MS);
    }
  }
  if (sent) console.log(`[mamytwink-discord] sent=${sent}/${hooks.length} ${item.title}`);
  return { sent, failed, id, title: item.title, hooks: hooks.length, status: lastStatus };
}

async function notifyPendingMamytwinkNews(items, { limit = 6, webhookId = null } = {}) {
  const hooks = resolveHooks({ webhookId });
  if (!hooks.length) return { sent: 0, failed: 0, skipped: 'no_webhook' };

  const pending = (items || [])
    .filter((a) => a && a.url && !wasMamytwinkSent(itemId(a)))
    .sort((a, b) => (a.publishedMs || 0) - (b.publishedMs || 0))
    .slice(0, Math.max(1, limit));

  let sent = 0;
  let failed = 0;
  const titles = [];
  for (let i = 0; i < pending.length; i += 1) {
    // eslint-disable-next-line no-await-in-loop
    const res = await notifyMamytwinkItem(pending[i], { hooks });
    if (res.sent) {
      sent += 1;
      titles.push(pending[i].title);
    } else if (res.failed) failed += 1;
    if (i < pending.length - 1) {
      // eslint-disable-next-line no-await-in-loop
      await sleep(POST_GAP_MS);
    }
  }
  return { sent, failed, pending: pending.length, titles };
}

async function sendLatestMamytwinkToDiscord(limit = 3, { force = true, webhookId = null } = {}) {
  const feed = await fetchMamytwinkFeed();
  if (!feed.ok) return { sent: 0, failed: 0, ids: [], articles: 0, error: feed.error, source: feed.source };
  const latest = [...feed.items]
    .sort((a, b) => (b.publishedMs || 0) - (a.publishedMs || 0))
    .slice(0, Math.max(1, limit));
  const ordered = [...latest].sort((a, b) => (a.publishedMs || 0) - (b.publishedMs || 0));
  const hooks = resolveHooks({ webhookId });
  let sent = 0;
  let failed = 0;
  const ids = [];
  const titles = [];
  for (let i = 0; i < ordered.length; i += 1) {
    const item = ordered[i];
    ids.push(itemId(item));
    titles.push(item.title);
    // eslint-disable-next-line no-await-in-loop
    const res = await notifyMamytwinkItem(item, { force, hooks });
    if (res.sent) sent += 1;
    else if (res.failed) failed += 1;
    if (i < ordered.length - 1) {
      // eslint-disable-next-line no-await-in-loop
      await sleep(POST_GAP_MS);
    }
  }
  return {
    sent,
    failed,
    ids,
    titles,
    articles: ordered.length,
    source: feed.source
  };
}

async function runMamytwinkDiscordSync({
  seedOnly = false,
  last = 0,
  force = false,
  webhookId = null,
  limit = 6
} = {}) {
  const feed = await fetchMamytwinkFeed();
  if (!feed.ok) {
    return { ok: false, error: feed.error, sent: 0, failed: 0, items: 0 };
  }

  const existing = Object.keys(loadClaims().ids).length;
  if (!existing) {
    const seeded = seedMamytwinkClaims(feed.items);
    console.log(`[mamytwink-discord] seeded ${seeded} existing items (no flood)`);
    if (seedOnly && !last) {
      return { ok: true, seeded, sent: 0, failed: 0, items: feed.items.length, source: feed.source };
    }
  } else if (seedOnly && !last) {
    const seeded = seedMamytwinkClaims(feed.items);
    return { ok: true, seeded, sent: 0, failed: 0, items: feed.items.length, source: feed.source };
  }

  if (last) {
    const latest = [...feed.items]
      .sort((a, b) => (b.publishedMs || 0) - (a.publishedMs || 0))
      .slice(0, last)
      .sort((a, b) => (a.publishedMs || 0) - (b.publishedMs || 0));
    let sent = 0;
    let failed = 0;
    const titles = [];
    const hooks = resolveHooks({ webhookId });
    for (let i = 0; i < latest.length; i += 1) {
      // eslint-disable-next-line no-await-in-loop
      const res = await notifyMamytwinkItem(latest[i], { force: force || true, hooks });
      if (res.sent) {
        sent += 1;
        titles.push(latest[i].title);
      } else if (res.failed) failed += 1;
      if (i < latest.length - 1) {
        // eslint-disable-next-line no-await-in-loop
        await sleep(POST_GAP_MS);
      }
    }
    return {
      ok: true,
      sent,
      failed,
      items: feed.items.length,
      titles,
      source: feed.source
    };
  }

  const pending = await notifyPendingMamytwinkNews(feed.items, { limit, webhookId });
  return {
    ok: true,
    sent: pending.sent,
    failed: pending.failed,
    pending: pending.pending,
    titles: pending.titles,
    items: feed.items.length,
    source: feed.source
  };
}

module.exports = {
  FEED_URL,
  fetchMamytwinkFeed,
  parseFeed,
  buildMamytwinkDiscordMessage,
  notifyMamytwinkItem,
  notifyPendingMamytwinkNews,
  sendLatestMamytwinkToDiscord,
  runMamytwinkDiscordSync,
  seedMamytwinkClaims,
  wasMamytwinkSent,
  getMamytwinkWebhookTargets
};
