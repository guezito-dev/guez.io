/**
 * Opt-in alerts when a new Wowhead news article is published in French on /news.
 * Bell (activity summary) + optional web push for users with notify_news = 1.
 */

const fs = require('fs');
const path = require('path');
const { isArticlePublicReady, loadWowNewsStore } = require('./wow-news-store');

const NEWS_NOTIF_PREFIX = 'news-ready:';
/** How far back undismissed ready articles appear in the bell. */
const BELL_LOOKBACK_MS = 7 * 24 * 60 * 60 * 1000;
const BELL_MAX_ITEMS = 8;
const PUSH_CLAIM_PATH = path.join(__dirname, '../data/news-push-notified.json');

function newsNotificationId(articleId) {
  return `${NEWS_NOTIF_PREFIX}${articleId}`;
}

function articleReadyAtMs(article) {
  const iso = article?.translatedAt || article?.publishedAt || article?.enrichedAt;
  const t = iso ? Date.parse(iso) : NaN;
  return Number.isFinite(t) ? t : 0;
}

function newsArticleUrl(article) {
  const id = article?.id;
  if (!id) return '/news';
  return `/news/${encodeURIComponent(String(id))}`;
}

function channelLabel(channel) {
  if (channel === 'ptr') return 'PTR';
  return 'Live';
}

/**
 * Seed dismissals for every currently public article so enabling the pref
 * does not flood the bell with the whole back catalog.
 */
function seedDismissExistingNews(db, userId) {
  try {
    const store = loadWowNewsStore();
    const ids = (store.articles || [])
      .filter(isArticlePublicReady)
      .map((a) => newsNotificationId(a.id))
      .filter(Boolean);
    if (ids.length) db.dismissNotifications(userId, ids);
  } catch (err) {
    console.warn('[news-notify] seed dismiss failed:', err.message);
  }
}

/**
 * Bell entries for users who opted in (notify_news).
 */
function buildNewsUpdateNotifications(db, user) {
  if (!user?.id) return [];
  let wants = false;
  try {
    wants = db.userWantsNewsNotifications(user.id);
  } catch {
    wants = Boolean(user.notify_news);
  }
  if (!wants) return [];

  const store = loadWowNewsStore();
  const cutoff = Date.now() - BELL_LOOKBACK_MS;
  const items = (store.articles || [])
    .filter(isArticlePublicReady)
    .filter((a) => articleReadyAtMs(a) >= cutoff)
    .sort((a, b) => articleReadyAtMs(b) - articleReadyAtMs(a))
    .slice(0, BELL_MAX_ITEMS);

  return items.map((a) => {
    const title = String(a.titleFr || a.titleEn || 'News').trim() || 'News';
    const ch = channelLabel(a.channel);
    return {
      id: newsNotificationId(a.id),
      type: 'wow_news',
      category: 'news',
      titleKey: 'notif.wowNews.title',
      messageKey: 'notif.wowNews.message',
      i18nVars: { title, channel: ch },
      title: 'Wowhead News',
      message: `${ch} · ${title}`,
      url: newsArticleUrl(a),
      articleId: String(a.id),
      channel: a.channel || 'live'
    };
  });
}

function loadPushClaims() {
  try {
    if (!fs.existsSync(PUSH_CLAIM_PATH)) return { ids: {} };
    const raw = JSON.parse(fs.readFileSync(PUSH_CLAIM_PATH, 'utf8'));
    return { ids: raw?.ids && typeof raw.ids === 'object' ? raw.ids : {} };
  } catch {
    return { ids: {} };
  }
}

function savePushClaims(state) {
  const dir = path.dirname(PUSH_CLAIM_PATH);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  // Keep ~90 days of claims
  const cutoff = Date.now() - 90 * 24 * 60 * 60 * 1000;
  const ids = {};
  for (const [id, at] of Object.entries(state.ids || {})) {
    const t = Date.parse(at);
    if (Number.isFinite(t) && t < cutoff) continue;
    ids[id] = at;
  }
  const tmp = `${PUSH_CLAIM_PATH}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify({ updatedAt: new Date().toISOString(), ids }, null, 2));
  fs.renameSync(tmp, PUSH_CLAIM_PATH);
}

/** Claim once so re-translate / QA re-pass does not re-push the same article. */
function claimNewsPush(articleId) {
  const id = String(articleId || '');
  if (!id) return false;
  const state = loadPushClaims();
  if (state.ids[id]) return false;
  state.ids[id] = new Date().toISOString();
  savePushClaims(state);
  return true;
}

/**
 * Web push to all opted-in subscribers when a new FR article is published.
 */
async function notifyNewsSubscribersOfArticle(db, article) {
  if (!article || !isArticlePublicReady(article)) {
    return { sent: 0, failed: 0, users: 0, skipped: 'not_public' };
  }

  if (!claimNewsPush(article.id)) {
    return { sent: 0, failed: 0, users: 0, skipped: 'already_pushed' };
  }

  let userIds = [];
  try {
    userIds = db.listUserIdsWithNotifyNews() || [];
  } catch {
    return { sent: 0, failed: 0, users: 0, skipped: 'db' };
  }
  if (!userIds.length) return { sent: 0, failed: 0, users: 0, skipped: 'no_subscribers' };

  const { configureWebPush, sendPushToSubscriptions } = require('./push-notifications');
  if (!configureWebPush()) {
    return { sent: 0, failed: 0, users: 0, skipped: 'push_not_configured' };
  }

  const titleFr = String(article.titleFr || article.titleEn || 'News').trim() || 'News';
  const ch = channelLabel(article.channel);
  const payload = {
    title: 'Wowhead News',
    body: `${ch} · ${titleFr}`.slice(0, 180),
    url: newsArticleUrl(article),
    tag: `wow-news-${article.id}`
  };

  let sent = 0;
  let failed = 0;
  let users = 0;
  const { allowsPushForUserId } = require('./admin-push-prefs');
  for (const userId of userIds) {
    // 2026-10-08 : préférence push de l'admin (/admin). Sans effet pour les autres comptes.
    if (!allowsPushForUserId(db, userId, 'news')) continue;
    const subscriptions = db.getPushSubscriptions(userId);
    if (!subscriptions.length) continue;
    users += 1;
    // eslint-disable-next-line no-await-in-loop
    const result = await sendPushToSubscriptions(subscriptions, payload);
    sent += result.sent || 0;
    failed += result.failed || 0;
  }

  if (sent > 0 || users > 0) {
    console.log(
      `[push-news] article=${article.id} users=${users} sent=${sent} failed=${failed}`
    );
  }
  return { sent, failed, users };
}

/**
 * After a successful translate+QA pass: push to opted-in users.
 * Bell items appear automatically via buildNewsUpdateNotifications.
 */
async function onNewsArticlePublished(article) {
  if (!article || !isArticlePublicReady(article)) return { skipped: 'not_public' };
  let push = { skipped: 'error' };
  try {
    const db = require('../server/db');
    push = await notifyNewsSubscribersOfArticle(db, article);
  } catch (err) {
    console.warn('[news-notify] publish hook failed:', err.message);
    push = { skipped: 'error', error: err.message };
  }
  let discord = { skipped: 'error' };
  try {
    const { notifyDiscordNewsArticle } = require('./news-discord-webhook');
    discord = await notifyDiscordNewsArticle(article);
  } catch (err) {
    console.warn('[discord-news] publish hook failed:', err.message);
    discord = { skipped: 'error', error: err.message };
  }
  return { ...push, discord };
}

module.exports = {
  NEWS_NOTIF_PREFIX,
  newsNotificationId,
  seedDismissExistingNews,
  buildNewsUpdateNotifications,
  notifyNewsSubscribersOfArticle,
  onNewsArticlePublished
};
