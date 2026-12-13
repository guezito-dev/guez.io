/**
 * Compare Wowhead LIVE+PTR news against what guez.io has published.
 * Used by /admin/news monitoring and the guezio-only pipeline bell alert.
 */

const fs = require('fs');
const path = require('path');
const {
  loadWowNewsStore,
  isArticlePublicReady
} = require('./wow-news-store');
const {
  shouldSkipWowheadArticle,
  articleNeedsEnrich,
  isLiveOrPtrChannel
} = require('./wow-news-fetch');

const SNAPSHOT_PATH = path.join(__dirname, '../data/wow-news-pipeline-snapshot.json');

/** Pending enrich/translate younger than this are "in progress", not alertable. */
const PENDING_GRACE_MS = 90 * 60 * 1000;

const STATUS = {
  published: 'published',
  qa_fail: 'qa_fail',
  pending_enrich: 'pending_enrich',
  pending_translate: 'pending_translate',
  error: 'error',
  skipped: 'skipped',
  missing: 'missing',
  incomplete: 'incomplete'
};

function articleAgeMs(article) {
  const iso = article?.publishedAt || article?.fetchedAt || article?.enrichedAt;
  const t = iso ? Date.parse(iso) : NaN;
  return Number.isFinite(t) ? Math.max(0, Date.now() - t) : Number.POSITIVE_INFINITY;
}

function channelLabel(channel) {
  return channel === 'ptr' ? 'PTR' : 'Live';
}

function classifyStoreArticle(article) {
  if (!article || !isLiveOrPtrChannel(article.channel)) return null;

  const skip = shouldSkipWowheadArticle(article);
  if (skip.skip) {
    return {
      id: String(article.id),
      channel: article.channel,
      title: String(article.titleFr || article.titleEn || '').trim() || `#${article.id}`,
      url: article.url || null,
      status: STATUS.skipped,
      reason: skip.reason || 'skipped',
      qaErrors: [],
      ageMs: articleAgeMs(article),
      alertable: false
    };
  }

  if (isArticlePublicReady(article)) {
    return {
      id: String(article.id),
      channel: article.channel,
      title: String(article.titleFr || article.titleEn || '').trim() || `#${article.id}`,
      url: article.url || null,
      status: STATUS.published,
      reason: null,
      qaErrors: [],
      ageMs: articleAgeMs(article),
      alertable: false
    };
  }

  const translationStatus = String(article.translationStatus || 'pending');
  const qaStatus = String(article.qaStatus || '');
  const qaErrors = Array.isArray(article.qaErrors)
    ? article.qaErrors.map((e) => String(e)).filter(Boolean)
    : [];
  const ageMs = articleAgeMs(article);
  const title = String(article.titleFr || article.titleEn || '').trim() || `#${article.id}`;

  if (translationStatus === 'qa_fail' || qaStatus === 'fail') {
    return {
      id: String(article.id),
      channel: article.channel,
      title,
      url: article.url || null,
      status: STATUS.qa_fail,
      reason: qaErrors[0] || 'qa_fail',
      qaErrors: qaErrors.slice(0, 8),
      ageMs,
      alertable: true
    };
  }

  if (translationStatus === 'error') {
    return {
      id: String(article.id),
      channel: article.channel,
      title,
      url: article.url || null,
      status: STATUS.error,
      reason: article.translationError || 'translation_error',
      qaErrors: [],
      ageMs,
      alertable: true
    };
  }

  if (articleNeedsEnrich(article)) {
    return {
      id: String(article.id),
      channel: article.channel,
      title,
      url: article.url || null,
      status: STATUS.pending_enrich,
      reason: 'awaiting_wowhead_page',
      qaErrors: [],
      ageMs,
      alertable: ageMs >= PENDING_GRACE_MS
    };
  }

  if (translationStatus !== 'done' || !String(article.bodyHtmlFr || '').trim()) {
    return {
      id: String(article.id),
      channel: article.channel,
      title,
      url: article.url || null,
      status: STATUS.pending_translate,
      reason: translationStatus === 'done' ? 'missing_fr_body' : translationStatus,
      qaErrors: [],
      ageMs,
      alertable: ageMs >= PENDING_GRACE_MS
    };
  }

  return {
    id: String(article.id),
    channel: article.channel,
    title,
    url: article.url || null,
    status: STATUS.incomplete,
    reason: qaStatus ? `qa=${qaStatus}` : 'not_public_ready',
    qaErrors: qaErrors.slice(0, 8),
    ageMs,
    alertable: true
  };
}

function classifyRssOnlyItem(item) {
  const id = String(item.id || '');
  const title = String(item.titleEn || '').trim() || `#${id}`;
  if (item.skipped) {
    return {
      id,
      channel: item.channel || 'live',
      title,
      url: item.url || null,
      status: STATUS.skipped,
      reason: item.skipReason || 'skipped',
      qaErrors: [],
      ageMs: articleAgeMs(item),
      alertable: false,
      rssOnly: true
    };
  }
  return {
    id,
    channel: item.channel || 'live',
    title,
    url: item.url || null,
    status: STATUS.missing,
    reason: 'in_wowhead_rss_not_in_store',
    qaErrors: [],
    ageMs: articleAgeMs(item),
    alertable: articleAgeMs(item) >= PENDING_GRACE_MS,
    rssOnly: true
  };
}

/**
 * @param {{ articles?: object[], rssItems?: object[], fetchedAt?: string|null }} opts
 */
function buildNewsPublishMonitorReport(opts = {}) {
  const store = opts.store || loadWowNewsStore();
  const articles = Array.isArray(opts.articles) ? opts.articles : (store.articles || []);
  const rssItems = Array.isArray(opts.rssItems) ? opts.rssItems : null;
  const fetchedAt = opts.fetchedAt || store.fetchedAt || null;

  const byId = new Map();
  for (const a of articles) {
    if (!isLiveOrPtrChannel(a?.channel)) continue;
    const row = classifyStoreArticle(a);
    if (row) byId.set(row.id, row);
  }

  if (rssItems) {
    for (const item of rssItems) {
      if (!isLiveOrPtrChannel(item?.channel)) continue;
      const id = String(item.id || '');
      if (!id) continue;
      if (byId.has(id)) continue;
      byId.set(id, classifyRssOnlyItem(item));
    }
  }

  const rows = [...byId.values()].sort((a, b) => {
    const ta = a.ageMs === Number.POSITIVE_INFINITY ? 0 : a.ageMs;
    const tb = b.ageMs === Number.POSITIVE_INFINITY ? 0 : b.ageMs;
    // Newer first (smaller age)
    return ta - tb;
  });

  const counts = {
    total: rows.length,
    published: 0,
    qa_fail: 0,
    pending_enrich: 0,
    pending_translate: 0,
    error: 0,
    skipped: 0,
    missing: 0,
    incomplete: 0,
    alertable: 0,
    live: 0,
    ptr: 0
  };
  for (const r of rows) {
    if (counts[r.status] != null) counts[r.status] += 1;
    if (r.alertable) counts.alertable += 1;
    if (r.channel === 'ptr') counts.ptr += 1;
    else counts.live += 1;
  }

  const unpublished = rows.filter((r) => r.status !== STATUS.published && r.status !== STATUS.skipped);
  const issues = rows.filter((r) => r.alertable);
  const ok = counts.alertable === 0 && counts.missing === 0 && counts.qa_fail === 0
    && counts.error === 0 && counts.incomplete === 0;

  return {
    checkedAt: new Date().toISOString(),
    fetchedAt,
    ok,
    counts,
    rows,
    unpublished,
    issues,
    pendingGraceMinutes: Math.round(PENDING_GRACE_MS / 60000)
  };
}

function fingerprintIssues(issues) {
  return (issues || [])
    .map((i) => `${i.id}:${i.status}:${String(i.reason || '').slice(0, 40)}`)
    .sort()
    .join('|');
}

function loadPipelineSnapshot() {
  try {
    if (!fs.existsSync(SNAPSHOT_PATH)) return null;
    return JSON.parse(fs.readFileSync(SNAPSHOT_PATH, 'utf8'));
  } catch {
    return null;
  }
}

function savePipelineSnapshot(report, { rssItems = null } = {}) {
  const dir = path.dirname(SNAPSHOT_PATH);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const payload = {
    updatedAt: new Date().toISOString(),
    fetchedAt: report.fetchedAt || null,
    ok: report.ok,
    counts: report.counts,
    pendingGraceMinutes: report.pendingGraceMinutes,
    unpublished: (report.unpublished || []).map((r) => ({
      id: r.id,
      channel: r.channel,
      title: r.title,
      url: r.url,
      status: r.status,
      reason: r.reason,
      qaErrors: (r.qaErrors || []).slice(0, 6),
      ageMs: r.ageMs,
      alertable: Boolean(r.alertable)
    })),
    issues: (report.issues || []).map((r) => ({
      id: r.id,
      channel: r.channel,
      title: r.title,
      status: r.status,
      reason: r.reason,
      qaErrors: (r.qaErrors || []).slice(0, 4)
    })),
    rssItemCount: Array.isArray(rssItems) ? rssItems.length : null,
    fingerprint: fingerprintIssues(report.issues)
  };
  const tmp = `${SNAPSHOT_PATH}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(payload, null, 2));
  fs.renameSync(tmp, SNAPSHOT_PATH);
  return payload;
}

/**
 * Admin page: live store classification + last cron snapshot metadata
 * (RSS-only gaps / skipped counts from the last updater run).
 */
function getNewsPublishMonitorForAdmin() {
  const store = loadWowNewsStore();
  const snap = loadPipelineSnapshot();
  const report = buildNewsPublishMonitorReport({
    store,
    articles: store.articles,
    rssItems: null,
    fetchedAt: store.fetchedAt || snap?.fetchedAt || null
  });

  // Prefer live unpublished; if store is clean but snapshot still lists missing/rss gaps, show those.
  let unpublished = report.unpublished;
  let issues = report.issues;
  let counts = { ...report.counts };
  if (!unpublished.length && snap?.unpublished?.length) {
    const liveIds = new Set(
      (store.articles || [])
        .filter((a) => isArticlePublicReady(a))
        .map((a) => String(a.id))
    );
    const stillRelevant = snap.unpublished.filter((r) => !liveIds.has(String(r.id)));
    if (stillRelevant.length) {
      unpublished = stillRelevant;
      issues = (snap.issues || []).filter((r) => !liveIds.has(String(r.id)));
      counts = {
        ...counts,
        ...(snap.counts || {}),
        published: counts.published,
        alertable: issues.length
      };
    }
  }

  const ok = issues.length === 0
    && counts.qa_fail === 0
    && counts.error === 0
    && counts.missing === 0
    && counts.incomplete === 0;

  return {
    ...report,
    ok,
    counts,
    unpublished,
    issues,
    snapshotUpdatedAt: snap?.updatedAt || null,
    rssItemCount: snap?.rssItemCount ?? null,
    fromSnapshot: Boolean(snap)
  };
}

async function refreshNewsPublishMonitorFromRss(opts = {}) {
  const store = opts.store || loadWowNewsStore();
  const { fetchWowheadNewsRss } = require('./wow-news-fetch');
  const rss = await fetchWowheadNewsRss(undefined, { includeSkipped: true });
  const report = buildNewsPublishMonitorReport({
    store,
    articles: store.articles,
    rssItems: rss.ok ? rss.items : null,
    fetchedAt: rss.ok ? rss.fetchedAt : store.fetchedAt
  });
  const snapshot = savePipelineSnapshot(report, {
    rssItems: rss.ok ? rss.items : null
  });
  return {
    ...report,
    snapshot,
    rssOk: Boolean(rss.ok),
    rssError: rss.ok ? null : (rss.error || 'rss_failed'),
    rssItemCount: rss.ok ? rss.items.length : 0
  };
}

module.exports = {
  STATUS,
  PENDING_GRACE_MS,
  SNAPSHOT_PATH,
  channelLabel,
  classifyStoreArticle,
  buildNewsPublishMonitorReport,
  fingerprintIssues,
  loadPipelineSnapshot,
  savePipelineSnapshot,
  getNewsPublishMonitorForAdmin,
  refreshNewsPublishMonitorFromRss
};
