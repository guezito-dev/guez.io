/**
 * Discord webhook for newly published /news articles.
 * Embed: title + large cover + short excerpt + link to the full guez.io article.
 */

const crypto = require('crypto');
const fs = require('fs');
const https = require('https');
const path = require('path');
const { isArticlePublicReady, loadWowNewsStore } = require('./wow-news-store');
const { recordWebhook } = require('./discord-stats');

const CLAIM_PATH = path.join(__dirname, '../data/news-discord-notified.json');
const WEBHOOKS_PATH = path.join(__dirname, '../data/news-discord-webhooks.json');
const SITE_ORIGIN = 'https://guez.io';
const EXCERPT_MAX = 280;
const POST_GAP_MS = 900;
const HOOK_GAP_MS = 400;
const MAX_WEBHOOKS = 20;
/** Auto Discord news: only articles fresher than this (ms since published/ready). Older backlog needs manual approval. */
const AUTO_DISCORD_MAX_AGE_MS = 36 * 60 * 60 * 1000;
const LABEL_MAX = 80;
const WEBHOOK_CHANNEL_KEYS = ['news', 'mamytwink', 'recap'];
/** Known live setup before per-webhook checkboxes existed. */
const KNOWN_MAMYTWINK_WEBHOOK_ID = 'wh_fb0890c317f3';
const KNOWN_RECAP_WEBHOOK_ID = 'wh_987ac403a48d';

const DISCORD_WEBHOOK_RE =
  /^https:\/\/(?:(?:canary|ptb)\.)?discord(?:app)?\.com\/api\/webhooks\/\d{10,25}\/[A-Za-z0-9_-]{20,}$/;

function getEnvNewsWebhookUrl() {
  try {
    const { getDiscordNewsWebhookUrl } = require('./load-api-secrets');
    return getDiscordNewsWebhookUrl();
  } catch {
    return String(process.env.DISCORD_NEWS_WEBHOOK_URL || '').trim() || null;
  }
}

function normalizeWebhookUrl(raw) {
  return String(raw || '').trim().replace(/\/+$/, '');
}

function isValidDiscordWebhookUrl(url) {
  return DISCORD_WEBHOOK_RE.test(normalizeWebhookUrl(url));
}

function newWebhookId() {
  return `wh_${crypto.randomBytes(6).toString('hex')}`;
}

function emptyWebhooksStore() {
  return { updatedAt: null, webhooks: [] };
}

function webhookLabelKey(label) {
  return String(label || '').trim().toLowerCase();
}

function defaultWebhookChannels(hook = {}) {
  const id = String(hook.id || '');
  const label = webhookLabelKey(hook.label);
  return {
    news: true,
    mamytwink: id === KNOWN_MAMYTWINK_WEBHOOK_ID || label === 'nirinah',
    recap: id === KNOWN_RECAP_WEBHOOK_ID || label === 'blue parse'
  };
}

function normalizeWebhookChannels(raw, hook = {}) {
  const defaults = defaultWebhookChannels(hook);
  if (!raw || typeof raw !== 'object') return defaults;
  return {
    news: raw.news == null ? defaults.news : Boolean(raw.news),
    mamytwink: raw.mamytwink == null ? defaults.mamytwink : Boolean(raw.mamytwink),
    recap: raw.recap == null ? defaults.recap : Boolean(raw.recap)
  };
}

function parseWebhookChannelsFromBody(body) {
  const src = body && typeof body === 'object' ? body : {};
  return {
    news: src.channel_news === '1' || src.channel_news === 'on',
    mamytwink: src.channel_mamytwink === '1' || src.channel_mamytwink === 'on',
    // 2026-11-01 : case Récap retirée de l'admin -> plus lue ici ; la valeur stockée est conservée (voir update).
  };
}

function serializeWebhook(w) {
  return {
    id: w.id,
    url: w.url,
    label: w.label || '',
    createdAt: w.createdAt || null,
    updatedAt: w.updatedAt || null,
    channels: normalizeWebhookChannels(w.channels, w)
  };
}

function hookHasChannel(hook, channel) {
  const key = String(channel || '').trim();
  if (!WEBHOOK_CHANNEL_KEYS.includes(key)) return false;
  const channels = normalizeWebhookChannels(hook?.channels, hook);
  return Boolean(channels[key]);
}

function loadWebhooksStore() {
  try {
    if (!fs.existsSync(WEBHOOKS_PATH)) return emptyWebhooksStore();
    const raw = JSON.parse(fs.readFileSync(WEBHOOKS_PATH, 'utf8'));
    const list = Array.isArray(raw?.webhooks) ? raw.webhooks : [];
    return {
      updatedAt: raw.updatedAt || null,
      webhooks: list
        .map((w) => serializeWebhook({
          id: String(w.id || '').trim(),
          url: normalizeWebhookUrl(w.url),
          label: String(w.label || '').trim().slice(0, LABEL_MAX),
          createdAt: w.createdAt || null,
          updatedAt: w.updatedAt || null,
          channels: w.channels
        }))
        .filter((w) => w.id && w.url)
    };
  } catch {
    return emptyWebhooksStore();
  }
}

function saveWebhooksStore(store) {
  const dir = path.dirname(WEBHOOKS_PATH);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const payload = {
    updatedAt: new Date().toISOString(),
    webhooks: (store.webhooks || []).map(serializeWebhook)
  };
  const tmp = `${WEBHOOKS_PATH}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(payload, null, 2), { mode: 0o660 });
  fs.renameSync(tmp, WEBHOOKS_PATH);
  try {
    fs.chmodSync(WEBHOOKS_PATH, 0o660);
  } catch {
    /* ignore */
  }
  return payload;
}

function webhooksFileNeedsChannelMigration() {
  try {
    if (!fs.existsSync(WEBHOOKS_PATH)) return false;
    const raw = JSON.parse(fs.readFileSync(WEBHOOKS_PATH, 'utf8'));
    const list = Array.isArray(raw?.webhooks) ? raw.webhooks : [];
    return list.some((w) => !w.channels || typeof w.channels !== 'object');
  } catch {
    return false;
  }
}

function ensureWebhooksMigrated() {
  const store = loadWebhooksStore();
  if (!store.webhooks.length) {
    const envUrl = getEnvNewsWebhookUrl();
    if (!envUrl || !isValidDiscordWebhookUrl(envUrl)) return store;
    store.webhooks.push(serializeWebhook({
      id: newWebhookId(),
      url: normalizeWebhookUrl(envUrl),
      label: 'Webhook initial',
      createdAt: new Date().toISOString(),
      updatedAt: null
    }));
    return saveWebhooksStore(store);
  }
  if (webhooksFileNeedsChannelMigration()) return saveWebhooksStore(store);
  return store;
}

function listNewsDiscordWebhooks() {
  return ensureWebhooksMigrated().webhooks.slice();
}

function getWebhookTargetsForChannel(channel) {
  const key = String(channel || '').trim();
  const stored = listNewsDiscordWebhooks().filter((w) => hookHasChannel(w, key));
  if (stored.length) return stored;
  if (key === 'news' && !listNewsDiscordWebhooks().length) {
    const envUrl = getEnvNewsWebhookUrl();
    if (envUrl && isValidDiscordWebhookUrl(envUrl)) {
      return [{
        id: 'env',
        url: normalizeWebhookUrl(envUrl),
        label: 'Env',
        channels: defaultWebhookChannels({ label: 'Env' })
      }];
    }
  }
  return [];
}

function getNewsWebhookTargets() {
  return getWebhookTargetsForChannel('news');
}

function getMamytwinkWebhookTargets() {
  return getWebhookTargetsForChannel('mamytwink');
}

function getRecapWebhookTargets() {
  return getWebhookTargetsForChannel('recap');
}

function getNewsWebhookUrl() {
  return getNewsWebhookTargets()[0]?.url || null;
}

function getNewsWebhookUrls() {
  return getNewsWebhookTargets().map((w) => w.url);
}

function addNewsDiscordWebhook({ url, label, channels }) {
  const cleanUrl = normalizeWebhookUrl(url);
  if (!isValidDiscordWebhookUrl(cleanUrl)) {
    throw new Error('URL webhook Discord invalide');
  }
  const store = ensureWebhooksMigrated();
  if (store.webhooks.length >= MAX_WEBHOOKS) {
    throw new Error(`Maximum ${MAX_WEBHOOKS} webhooks`);
  }
  if (store.webhooks.some((w) => w.url === cleanUrl)) {
    throw new Error('Ce webhook est déjà dans la liste');
  }
  const now = new Date().toISOString();
  const entry = serializeWebhook({
    id: newWebhookId(),
    url: cleanUrl,
    label: String(label || '').trim().slice(0, LABEL_MAX),
    createdAt: now,
    updatedAt: now,
    channels: channels || { news: true, mamytwink: false, recap: false }
  });
  store.webhooks.push(entry);
  saveWebhooksStore(store);
  return entry;
}

function updateNewsDiscordWebhook(id, { url, label, channels }) {
  const key = String(id || '').trim();
  const store = ensureWebhooksMigrated();
  const idx = store.webhooks.findIndex((w) => w.id === key);
  if (idx < 0) throw new Error('Webhook introuvable');
  const prev = store.webhooks[idx];
  const cleanUrl = url != null && String(url).trim()
    ? normalizeWebhookUrl(url)
    : prev.url;
  if (!isValidDiscordWebhookUrl(cleanUrl)) {
    throw new Error('URL webhook Discord invalide');
  }
  if (store.webhooks.some((w, i) => i !== idx && w.url === cleanUrl)) {
    throw new Error('Ce webhook est déjà dans la liste');
  }
  const nextLabel = label != null
    ? String(label).trim().slice(0, LABEL_MAX)
    : prev.label;
  store.webhooks[idx] = serializeWebhook({
    ...prev,
    url: cleanUrl,
    label: nextLabel,
    channels: channels != null ? { ...prev.channels, ...channels } : prev.channels,
    updatedAt: new Date().toISOString()
  });
  saveWebhooksStore(store);
  return store.webhooks[idx];
}

function getNewsDiscordWebhookById(id) {
  const key = String(id || '').trim();
  if (!key) return null;
  return listNewsDiscordWebhooks().find((w) => w.id === key) || null;
}

function deleteNewsDiscordWebhook(id) {
  const key = String(id || '').trim();
  const store = ensureWebhooksMigrated();
  const next = store.webhooks.filter((w) => w.id !== key);
  if (next.length === store.webhooks.length) throw new Error('Webhook introuvable');
  store.webhooks = next;
  saveWebhooksStore(store);
  return true;
}

function articleReadyAtMs(article) {
  const iso = article?.publishedAt || article?.translatedAt || article?.enrichedAt;
  const t = iso ? Date.parse(iso) : NaN;
  return Number.isFinite(t) ? t : 0;
}

function newsArticleAbsUrl(article) {
  const id = article?.id;
  if (!id) return `${SITE_ORIGIN}/news`;
  return `${SITE_ORIGIN}/news/${encodeURIComponent(String(id))}`;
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

function articleExcerpt(article) {
  const summary = String(article?.summaryFr || article?.summaryEn || '').trim();
  const body = stripHtmlToText(article?.bodyHtmlFr || article?.bodyHtmlEn || '');
  let text = summary || body;
  if (!text) return '';
  if (text.length <= EXCERPT_MAX) return text;
  const cut = text.slice(0, EXCERPT_MAX);
  const last = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '));
  const slice = last >= 120 ? cut.slice(0, last + 1) : cut.replace(/\s+\S*$/, '');
  return `${slice.trim()}…`;
}

function articleCoverImage(article) {
  const direct = String(article?.image || '').trim();
  if (/^https:\/\//i.test(direct)) return direct;
  const html = String(article?.bodyHtmlFr || article?.bodyHtmlEn || '');
  const m = html.match(/<img\b[^>]*\bsrc="(https:\/\/[^"]+)"/i);
  return m ? m[1] : null;
}

function channelLabel(channel) {
  return channel === 'ptr' ? 'PTR' : 'Live';
}

function parisYmd(date) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Paris',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(date);
  const o = {};
  for (const p of parts) o[p.type] = p.value;
  return `${o.year}-${o.month}-${o.day}`;
}

function parisYesterdayYmd(now = new Date()) {
  const [y, m, d] = parisYmd(now).split('-').map(Number);
  const utc = Date.UTC(y, m - 1, d - 1, 12, 0, 0);
  return parisYmd(new Date(utc));
}

/** Discord footer is plain text (no markdown). Date/time in Europe/Paris, French. */
function formatParisFooterWhen(ms, nowMs = Date.now()) {
  const d = new Date(ms);
  if (!Number.isFinite(d.getTime())) return '';
  const time = new Intl.DateTimeFormat('fr-FR', {
    timeZone: 'Europe/Paris',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  }).format(d).replace(':', 'h');
  const day = parisYmd(d);
  const today = parisYmd(new Date(nowMs));
  if (day === today) return `Aujourd’hui à ${time}`;
  if (day === parisYesterdayYmd(new Date(nowMs))) return `Hier à ${time}`;
  const long = new Intl.DateTimeFormat('fr-FR', {
    timeZone: 'Europe/Paris',
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  }).format(d);
  return `${long} à ${time}`;
}

function buildNewsDiscordMessage(article) {
  const title = String(article?.titleFr || article?.titleEn || 'News').trim() || 'News';
  const url = newsArticleAbsUrl(article);
  const excerpt = articleExcerpt(article);
  const image = articleCoverImage(article);
  const ch = channelLabel(article?.channel);
  const description = String(excerpt || '').slice(0, 4000);

  const ts = articleReadyAtMs(article);
  const when = ts ? formatParisFooterWhen(ts) : '';
  const footerBits = [when, ch === 'PTR' ? 'PTR' : null].filter(Boolean);

  const embed = {
    title: title.slice(0, 256),
    url,
    description,
    color: 0xa78bfa,
    // Footer text cannot be a hyperlink (Discord API). Clickable guez.io = author.url.
    author: {
      name: 'guez.io',
      url: SITE_ORIGIN,
      icon_url: `${SITE_ORIGIN}/icons/pwa-192.png`
    },
    footer: {
      text: footerBits.join(' · ') || 'guez.io'
    }
  };
  if (image) embed.image = { url: image };
  // Do not set embed.timestamp: Discord would render English "Today at …" in the user TZ.

  return {
    username: 'guez.io News',
    avatar_url: `${SITE_ORIGIN}/icons/pwa-192.png`,
    embeds: [embed]
  };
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
  fs.writeFileSync(tmp, JSON.stringify({ updatedAt: new Date().toISOString(), ids }, null, 2));
  fs.renameSync(tmp, CLAIM_PATH);
}

function claimNewsDiscord(articleId) {
  const id = String(articleId || '');
  if (!id) return false;
  const state = loadClaims();
  if (state.ids[id]) return false;
  state.ids[id] = new Date().toISOString();
  saveClaims(state);
  return true;
}

function wasNewsDiscordSent(articleId) {
  const id = String(articleId || '');
  if (!id) return false;
  return Boolean(loadClaims().ids[id]);
}

/** Mark current public articles as already posted so a first deploy does not flood Discord. */
function seedExistingNewsDiscordClaims() {
  const store = loadWowNewsStore();
  const state = loadClaims();
  let added = 0;
  for (const a of store.articles || []) {
    if (!isArticlePublicReady(a)) continue;
    const id = String(a.id);
    if (state.ids[id]) continue;
    state.ids[id] = new Date().toISOString();
    added += 1;
  }
  if (added) saveClaims(state);
  return added;
}

function postDiscordWebhook(webhookUrl, body) {
  return new Promise((resolve) => {
    let parsed;
    try {
      parsed = new URL(webhookUrl);
    } catch {
      resolve({ ok: false, status: 0, error: 'bad_url' });
      return;
    }
    const payload = JSON.stringify(body);
    const req = https.request(
      {
        hostname: parsed.hostname,
        path: `${parsed.pathname}${parsed.search}`,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(payload),
          'User-Agent': 'guez.io-news-discord/1.0'
        }
      },
      (res) => {
        let chunks = '';
        res.on('data', (c) => {
          chunks += c;
        });
        res.on('end', () => {
          resolve({
            ok: res.statusCode >= 200 && res.statusCode < 300,
            status: res.statusCode || 0,
            body: chunks.slice(0, 300)
          });
        });
      }
    );
    req.on('error', (err) => resolve({ ok: false, status: 0, error: err.message }));
    req.setTimeout(15000, () => {
      req.destroy();
      resolve({ ok: false, status: 0, timedOut: true });
    });
    req.write(payload);
    req.end();
  });
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

/**
 * Send one public article to the news Discord webhook.
 * @param {{ force?: boolean }} [opts]
 */
async function notifyDiscordNewsArticle(article, opts = {}) {
  let hooks = Array.isArray(opts.hooks) ? opts.hooks : null;
  if (!hooks && opts.webhookId) {
    const one = getNewsDiscordWebhookById(opts.webhookId);
    hooks = one ? [one] : [];
  }
  if (!hooks) hooks = getNewsWebhookTargets();
  if (!hooks.length) return { sent: 0, skipped: 'no_webhook' };
  if (!article || !isArticlePublicReady(article)) {
    return { sent: 0, skipped: 'not_public' };
  }
  const id = String(article.id);
  if (!opts.force && !claimNewsDiscord(id)) {
    return { sent: 0, skipped: 'already_sent', id };
  }
  if (opts.force) claimNewsDiscord(id);

  const payload = buildNewsDiscordMessage(article);
  let sent = 0;
  let failed = 0;
  let lastStatus = 0;
  for (let i = 0; i < hooks.length; i += 1) {
    // eslint-disable-next-line no-await-in-loop
    const result = await postDiscordWebhook(hooks[i].url, payload);
    try { // 2026-11-01 discord-stats : résultat par webhook (jamais l'URL), jamais bloquant
      recordWebhook({ channel: 'news', hookId: hooks[i].id, articleId: id, ok: result.ok, status: result.status, test: Boolean(opts.force) });
    } catch { /* stats jamais bloquantes */ }
    if (result.ok) sent += 1;
    else {
      failed += 1;
      lastStatus = result.status || 0;
      console.warn(
        `[discord-news] article=${id} hook=${hooks[i].id} failed status=${result.status || 0}`
        + (result.timedOut ? ' timeout' : '')
      );
    }
    if (i < hooks.length - 1) {
      // eslint-disable-next-line no-await-in-loop
      await sleep(HOOK_GAP_MS);
    }
  }
  if (sent) console.log(`[discord-news] article=${id} sent=${sent}/${hooks.length}`);
  return { sent, failed, id, hooks: hooks.length, status: lastStatus };
}

/**
 * Send any public articles not yet posted (oldest first among fresh ones).
 * Skips articles older than AUTO_DISCORD_MAX_AGE_MS — backlog / QA re-gates must not blast Discord
 * without explicit admin approval (sendLatestNewsToDiscord / force).
 */
async function notifyPendingDiscordNews(articles, { limit = 8, maxAgeMs = AUTO_DISCORD_MAX_AGE_MS } = {}) {
  if (!getNewsWebhookTargets().length) return { sent: 0, failed: 0, skipped: 'no_webhook' };

  const now = Date.now();
  const ageLimit = Number.isFinite(maxAgeMs) && maxAgeMs > 0 ? maxAgeMs : AUTO_DISCORD_MAX_AGE_MS;
  let skippedStale = 0;
  const pending = (articles || [])
    .filter(isArticlePublicReady)
    .filter((a) => !wasNewsDiscordSent(a.id))
    .filter((a) => {
      const ready = articleReadyAtMs(a);
      if (!ready || now - ready > ageLimit) {
        skippedStale += 1;
        return false;
      }
      return true;
    })
    .sort((a, b) => articleReadyAtMs(a) - articleReadyAtMs(b))
    .slice(0, Math.max(1, limit));

  if (skippedStale) {
    console.log(
      `[discord-news] skipped ${skippedStale} stale unsent article(s) (>${Math.round(ageLimit / 3600000)}h) — needs approval`
    );
  }

  let sent = 0;
  let failed = 0;
  for (let i = 0; i < pending.length; i += 1) {
    // eslint-disable-next-line no-await-in-loop
    const res = await notifyDiscordNewsArticle(pending[i]);
    if (res.sent) sent += 1;
    else if (res.failed) failed += 1;
    if (i < pending.length - 1) {
      // eslint-disable-next-line no-await-in-loop
      await sleep(POST_GAP_MS);
    }
  }
  return { sent, failed, pending: pending.length, skippedStale };
}

function listLatestPublicNews(limit = 3) {
  const store = loadWowNewsStore();
  return (store.articles || [])
    .filter(isArticlePublicReady)
    .sort((a, b) => articleReadyAtMs(b) - articleReadyAtMs(a))
    .slice(0, Math.max(1, limit));
}

/**
 * Test / backfill: send the N most recent public articles (oldest of that set first).
 */
async function sendLatestNewsToDiscord(limit = 3, { force = true, webhookId = null } = {}) {
  const latest = listLatestPublicNews(limit);
  const ordered = [...latest].sort((a, b) => articleReadyAtMs(a) - articleReadyAtMs(b));
  let sent = 0;
  let failed = 0;
  const ids = [];
  for (let i = 0; i < ordered.length; i += 1) {
    const a = ordered[i];
    ids.push(String(a.id));
    // eslint-disable-next-line no-await-in-loop
    const res = await notifyDiscordNewsArticle(a, { force, webhookId: webhookId || undefined });
    if (res.sent) sent += 1;
    else if (res.failed) failed += 1;
    if (i < ordered.length - 1) {
      // eslint-disable-next-line no-await-in-loop
      await sleep(POST_GAP_MS);
    }
  }
  return { sent, failed, ids, articles: ordered.length };
}

function articleDayParis(article) {
  const ms = articleReadyAtMs(article);
  if (!ms) return '';
  return parisYmd(new Date(ms));
}

function listPublicNewsForParisDay(ymd = parisYmd(new Date())) {
  const day = String(ymd || '').trim();
  const store = loadWowNewsStore();
  return (store.articles || [])
    .filter(isArticlePublicReady)
    .filter((a) => articleDayParis(a) === day)
    .sort((a, b) => articleReadyAtMs(b) - articleReadyAtMs(a));
}

function formatParisLongDate(date = new Date()) {
  return new Intl.DateTimeFormat('fr-FR', {
    timeZone: 'Europe/Paris',
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  }).format(date);
}

function shortTitleLine(article) {
  return String(article?.titleFr || article?.titleEn || 'News').trim() || 'News';
}

function recapExcerpt(article) {
  const raw = articleExcerpt(article);
  if (!raw) return '';
  const max = 160;
  if (raw.length <= max) return raw;
  const cut = raw.slice(0, max);
  const last = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '));
  const slice = last >= 60 ? cut.slice(0, last + 1) : cut.replace(/\s+\S*$/, '');
  return `${slice.trim()}…`;
}

function markdownLinkTitle(title, url) {
  const label = String(title || 'News').replace(/\[/g, '(').replace(/\]/g, ')').slice(0, 200);
  return `[**${label}**](${url})`;
}

function buildOverallRecapBlurb(articles) {
  const n = articles.length;
  if (!n) return 'Aucune news publique aujourd’hui sur guez.io.';
  const live = articles.filter((a) => a.channel !== 'ptr').length;
  const ptr = n - live;
  const mix = [];
  if (live) mix.push(`${live} Live`);
  if (ptr) mix.push(`${ptr} PTR`);
  const blob = articles.map((a) => `${shortTitleLine(a)} ${a.summaryFr || a.summaryEn || ''}`).join(' ').toLowerCase();
  const themes = [];
  if (/world first|venomous abyss|course/.test(blob)) themes.push('la course au World First');
  if (/hotfix|nerf|buff/.test(blob)) themes.push('les hotfixes et ajustements de combat');
  if (/mythique|m\+|clé/.test(blob)) themes.push('Mythique +');
  if (/quête|quest|mistcrest|bijou|jcj|pvp/.test(blob)) themes.push('des quêtes et récompenses');
  if (/arme|weapon|hache|cantr/.test(blob)) themes.push('les armes spéciales');
  const themeTxt = themes.length
    ? `Au programme notamment ${themes.join(', ')}.`
    : 'Les titres du jour sont listés ci-dessous.';
  return `${n} article${n > 1 ? 's' : ''} (${mix.join(', ')}) publiés aujourd’hui sur guez.io. ${themeTxt}`;
}

/**
 * One embed, no image: overall blurb + clickable titles + short blurb per article.
 */
function buildDailyNewsRecapMessage(articles, { date = new Date() } = {}) {
  const list = Array.isArray(articles) ? articles : [];
  const when = formatParisLongDate(date);
  const blurb = buildOverallRecapBlurb(list);
  const lines = [blurb];
  if (list.length) {
    lines.push('');
    for (const a of list) {
      const title = shortTitleLine(a);
      const url = newsArticleAbsUrl(a);
      const ch = channelLabel(a.channel);
      lines.push(`• ${markdownLinkTitle(title, url)} (${ch})`);
      const excerpt = recapExcerpt(a);
      if (excerpt) lines.push(excerpt);
    }
  }

  return {
    username: 'guez.io News',
    avatar_url: `${SITE_ORIGIN}/icons/pwa-192.png`,
    embeds: [{
      title: `Récap news du ${when}`.slice(0, 256),
      url: `${SITE_ORIGIN}/news`,
      description: lines.join('\n').slice(0, 4096),
      color: 0xa78bfa,
      author: {
        name: 'guez.io',
        url: SITE_ORIGIN,
        icon_url: `${SITE_ORIGIN}/icons/pwa-192.png`
      },
      footer: {
        text: `${list.length} article${list.length > 1 ? 's' : ''}`
      }
    }]
  };
}

async function sendDailyNewsRecapToDiscord({
  webhookId = null,
  webhookUrl = null,
  ymd = null
} = {}) {
  const day = ymd || parisYmd(new Date());
  const articles = listPublicNewsForParisDay(day);
  if (!articles.length) {
    return { sent: 0, failed: 0, articles: 0, skipped: 'no_articles', day };
  }

  let hooks = [];
  if (webhookUrl && isValidDiscordWebhookUrl(webhookUrl)) {
    hooks = [{ id: 'adhoc', url: normalizeWebhookUrl(webhookUrl), label: 'Adhoc' }];
  } else if (webhookId) {
    const one = getNewsDiscordWebhookById(webhookId);
    hooks = one ? [one] : [];
  } else {
    hooks = getRecapWebhookTargets();
  }
  if (!hooks.length) return { sent: 0, failed: 0, articles: articles.length, skipped: 'no_webhook', day };

  const [y, m, d] = day.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  const payload = buildDailyNewsRecapMessage(articles, { date });

  let sent = 0;
  let failed = 0;
  for (let i = 0; i < hooks.length; i += 1) {
    // eslint-disable-next-line no-await-in-loop
    const result = await postDiscordWebhook(hooks[i].url, payload);
    if (result.ok) sent += 1;
    else {
      failed += 1;
      console.warn(
        `[discord-news-recap] day=${day} hook=${hooks[i].id} failed status=${result.status || 0}`
      );
    }
    if (i < hooks.length - 1) {
      // eslint-disable-next-line no-await-in-loop
      await sleep(HOOK_GAP_MS);
    }
  }
  if (sent) {
    console.log(`[discord-news-recap] day=${day} articles=${articles.length} sent=${sent}/${hooks.length}`);
  }
  return {
    sent,
    failed,
    articles: articles.length,
    day,
    titles: articles.map(shortTitleLine)
  };
}

module.exports = {
  getNewsWebhookUrl,
  getNewsWebhookUrls,
  getNewsWebhookTargets,
  getMamytwinkWebhookTargets,
  getRecapWebhookTargets,
  getWebhookTargetsForChannel,
  listNewsDiscordWebhooks,
  addNewsDiscordWebhook,
  updateNewsDiscordWebhook,
  deleteNewsDiscordWebhook,
  getNewsDiscordWebhookById,
  parseWebhookChannelsFromBody,
  defaultWebhookChannels,
  normalizeWebhookChannels,
  isValidDiscordWebhookUrl,
  normalizeWebhookUrl,
  MAX_WEBHOOKS,
  LABEL_MAX,
  WEBHOOK_CHANNEL_KEYS,
  buildNewsDiscordMessage,
  notifyDiscordNewsArticle,
  notifyPendingDiscordNews,
  sendLatestNewsToDiscord,
  sendDailyNewsRecapToDiscord,
  listPublicNewsForParisDay,
  buildDailyNewsRecapMessage,
  listLatestPublicNews,
  wasNewsDiscordSent,
  seedExistingNewsDiscordClaims,
  articleExcerpt,
  articleCoverImage,
  formatParisFooterWhen,
  postDiscordWebhook,
  sleep
};
