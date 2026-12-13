#!/usr/bin/env node
/**
 * Fetch Wowhead news RSS + translate pending articles to FR.
 *
 * Usage:
 *   node update-wow-news.js              # fetch + translate a batch
 *   node update-wow-news.js --fetch-only
 *   node update-wow-news.js --translate-only --limit=12
 *
 * Cron (prod): every 30 min
 *   (crontab) every-30-min: cd "$GUEZ_APP_ROOT/backend" && /usr/bin/node update-wow-news.js --limit=8 >> "$GUEZ_LOG_DIR/wow-news-update.log" 2>&1
 *   Note: do not write star-slash-30 in this block comment — it closes the JS comment early.
 *
 * Daily LLM budget alert (default $1, env LLM_DAILY_ALERT_USD):
 * site bell for user guezio only (no Discord).
 */

require('../server/load-env');

const fs = require('fs');
const path = require('path');
const {
  fetchWowheadNewsRss,
  mergeNewsItems,
  enrichArticles,
  WOWHEAD_NEWS_RSS
} = require('../lib/wow-news-fetch');
const {
  loadWowNewsStore,
  saveWowNewsStore,
  DEFAULT_STORE_PATH
} = require('../lib/wow-news-store');
const { translatePendingArticles } = require('../lib/wow-news-translate');

const LOCK_PATH = path.join(__dirname, '../data/wow-news.lock');

function pidIsAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function acquireLock() {
  try {
    const fd = fs.openSync(LOCK_PATH, 'wx');
    fs.writeFileSync(fd, String(process.pid));
    fs.closeSync(fd);
    return true;
  } catch {
    try {
      const pid = Number(String(fs.readFileSync(LOCK_PATH, 'utf8') || '').trim());
      // Trading-post catalogs can take well over 30 min. Never steal a live lock.
      if (Number.isInteger(pid) && pid > 0 && pidIsAlive(pid)) {
        return false;
      }
      fs.unlinkSync(LOCK_PATH);
      return acquireLock();
    } catch {
      return false;
    }
  }
}

function releaseLock() {
  try {
    fs.unlinkSync(LOCK_PATH);
  } catch {
    /* ignore */
  }
}

function parseArgs(argv) {
  const opts = {
    fetchOnly: false,
    translateOnly: false,
    enrichOnly: false,
    enrichLimit: 10,
    limit: 6,
    maxArticles: 80,
    forceEnrich: false,
    forceTranslate: false,
    ids: null
  };
  for (const arg of argv) {
    if (arg === '--fetch-only') opts.fetchOnly = true;
    else if (arg === '--translate-only') opts.translateOnly = true;
    else if (arg === '--enrich-only') opts.enrichOnly = true;
    else if (arg === '--force-enrich') opts.forceEnrich = true;
    else if (arg === '--force-translate') opts.forceTranslate = true;
    else if (arg.startsWith('--id=')) {
      opts.ids = arg.slice(5).split(',').map((s) => s.trim()).filter(Boolean);
    }
    else if (arg.startsWith('--limit=')) opts.limit = Math.max(1, Number(arg.slice(8)) || 6);
    else if (arg.startsWith('--enrich-limit=')) opts.enrichLimit = Math.max(1, Number(arg.slice(15)) || 4);
    else if (arg.startsWith('--max=')) opts.maxArticles = Math.max(10, Number(arg.slice(6)) || 80);
    else if (arg === '--help' || arg === '-h') opts.help = true;
  }
  return opts;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    console.log(`Usage: node update-wow-news.js [options]
  --fetch-only          RSS only
  --enrich-only         Full Wowhead page markup only
  --translate-only      FR translation only
  --force-enrich        Re-fetch page markup even if already enriched
  --force-translate     Re-translate even if already done (pro re-pass)
  --id=382562           Restrict enrich/translate to these ids (comma-separated)
  --limit=N             Translate batch size (default 6)
  --enrich-limit=N      Enrich batch size (default 10; always ≥ pending stubs)
  --max=N               Max articles kept
Store: ${DEFAULT_STORE_PATH}
RSS: ${WOWHEAD_NEWS_RSS}`);
    return;
  }

  if (!acquireLock()) {
    console.log('⏭️  update-wow-news already running (lock), skip');
    return;
  }

  try {
    const now = new Date().toLocaleString('fr-FR', { timeZone: 'Europe/Paris' });
    console.log(`[${now}] 📰 Wowhead news update…`);

    let store = loadWowNewsStore();

    if (!opts.translateOnly && !opts.enrichOnly) {
      console.log(`  Fetch ${WOWHEAD_NEWS_RSS}`);
      const res = await fetchWowheadNewsRss();
      if (!res.ok) {
        console.error(`  ❌ Fetch failed: ${res.error}`);
        if (!store.articles.length) process.exitCode = 1;
      } else {
        const merged = mergeNewsItems(store.articles, res.items, { maxArticles: opts.maxArticles });
        store.articles = merged.articles;
        store.fetchedAt = res.fetchedAt;
        store.source = WOWHEAD_NEWS_RSS;
        const retainedBit = merged.retained
          ? ` · kept ${merged.retained} off-RSS`
          : '';
        console.log(
          `  ✅ RSS: ${res.items.length} items · +${merged.added} new · ${merged.updated} refreshed EN${retainedBit}`
        );
        saveWowNewsStore(store);
      }
    }

    if (!opts.fetchOnly && !opts.translateOnly) {
      store = loadWowNewsStore();
      console.log(`  Enrich full articles (batch ${opts.enrichLimit})…`);
      const enriched = await enrichArticles(store.articles, {
        limit: opts.ids ? opts.ids.length : opts.enrichLimit,
        force: opts.forceEnrich,
        ids: opts.ids,
        onProgress: ({ id, title }) => console.log(`    ◆ #${id} ${String(title || '').slice(0, 70)}`)
      });
      store.articles = enriched.articles;
      console.log(`  ✅ Enriched ${enriched.enriched} · errors ${enriched.errors}`);
      saveWowNewsStore(store);
    }

    if (!opts.fetchOnly && !opts.enrichOnly) {
      store = loadWowNewsStore();
      const {
        articleNeedsTranslation,
        hasFrenchBody
      } = require('../lib/wow-news-translate');
      const pending = store.articles.filter((a) =>
        articleNeedsTranslation(a, { force: opts.forceTranslate })
      ).length;
      const heldQa = store.articles.filter(
        (a) => String(a.translationStatus || '') === 'qa_fail' && hasFrenchBody(a)
      ).length;
      console.log(
        `  Translate ${opts.forceTranslate ? 'FORCE re-pass' : 'pending'} (${pending} left, batch ${opts.limit})…`
      );
      if (heldQa && !opts.forceTranslate) {
        console.log(
          `  ⏸  ${heldQa} qa_fail held (FR kept, no auto re-translate — fix QA or --force-translate)`
        );
      }
      const result = await translatePendingArticles(store.articles, {
        limit: opts.ids ? opts.ids.length : opts.limit,
        force: opts.forceTranslate,
        ids: opts.ids,
        onProgress: ({ id, title, chars }) =>
          console.log(`    → #${id} (${chars || 0} chars) ${String(title || '').slice(0, 60)}`),
        onArticleDone: async ({ article, articles, ms }) => {
          store.articles = articles;
          saveWowNewsStore(store);
          const eng = article.translationEngine || '?';
          const st = article.translationStatus || '?';
          const qa = article.qaStatus ? ` qa=${article.qaStatus}` : '';
          const qaErr = article.qaErrors?.length
            ? ` · ${article.qaErrors.slice(0, 2).join(' | ')}`
            : '';
          console.log(
            `    ✓ #${article.id} ${st} [${eng}]${qa}${(ms / 1000).toFixed(1)}s · saved${qaErr}`
          );
          // Opt-in push when a new FR article becomes public (QA pass).
          if (st === 'done' && String(article.qaStatus || '') === 'pass') {
            try {
              const { onNewsArticlePublished } = require('../lib/news-update-notification');
              const push = await onNewsArticlePublished(article);
              if (push?.sent > 0) {
                console.log(
                  `    📣 news push users=${push.users || 0} sent=${push.sent}`
                );
              }
            } catch (err) {
              console.warn(`    📣 news push failed: ${err.message}`);
            }
          }
        }
      });
      store.articles = result.articles;
      console.log(
        `  ✅ Translated ${result.translated} · errors ${result.errors} · remaining ${result.remaining}`
        + (result.heldQaFail ? ` · held qa_fail ${result.heldQaFail}` : '')
      );
    }

    saveWowNewsStore(store);
    console.log(`  💾 Saved ${store.articles.length} articles → ${path.relative(process.cwd(), DEFAULT_STORE_PATH) || DEFAULT_STORE_PATH}`);
    try {
      // LIVE+PTR publish monitor + guezio bell when articles stay blocked (no Discord).
      let rssItems = null;
      let rssFetchedAt = store.fetchedAt || null;
      try {
        const { fetchWowheadNewsRss } = require('../lib/wow-news-fetch');
        const rss = await fetchWowheadNewsRss(undefined, { includeSkipped: true });
        if (rss.ok) {
          rssItems = rss.items;
          rssFetchedAt = rss.fetchedAt || rssFetchedAt;
        }
      } catch { /* monitor still runs on store alone */ }
      const { maybeAlertNewsPipelineIssues } = require('../lib/news-pipeline-alert');
      const pipe = await maybeAlertNewsPipelineIssues(store.articles, {
        rssItems,
        fetchedAt: rssFetchedAt
      });
      if (pipe.alerted) {
        console.warn(
          `  🚨 News pipeline alert: ${pipe.issueCount} blocked`
          + ` → site bell (guezio) id=${pipe.notificationId || '?'}`
          + (pipe.summary ? ` · ${pipe.summary}` : '')
        );
      } else if (pipe.cleared) {
        console.log('  ✅ News pipeline: no blocked articles (bell cleared)');
      } else if (pipe.issueCount) {
        console.log(
          `  ⏸  News pipeline: ${pipe.issueCount} blocked (same alert already notified)`
        );
      }
    } catch (err) {
      console.warn(`  🚨 News pipeline monitor failed: ${err.message}`);
    }
    try {
      const { notifyPendingDiscordNews } = require('../lib/news-discord-webhook');
      const disc = await notifyPendingDiscordNews(store.articles, { limit: 6 });
      if (disc.sent || disc.failed) {
        console.log(`  📣 Discord news webhook sent=${disc.sent} failed=${disc.failed}`);
      }
    } catch (err) {
      console.warn(`  📣 Discord news webhook failed: ${err.message}`);
    }
    try {
      const { getLlmUsageReport, formatTokens, formatUsd, flushLlmUsageSync } = require('../lib/llm-usage');
      const { maybeAlertLlmDailyBudget, recomputeDayUsd, getDailyAlertThresholdUsd } = require('../lib/llm-usage-alert');
      flushLlmUsageSync();
      const llm = getLlmUsageReport();
      if (llm.today?.calls) {
        const dayUsd = recomputeDayUsd(llm.today);
        console.log(
          `  🤖 LLM today: ${formatTokens(llm.today.totalTokens)} tokens`
          + ` · ${llm.today.calls} calls · ${formatUsd(dayUsd)}`
          + ` (lifetime ${formatTokens(llm.lifetime.totalTokens)})`
          + ` · alert@$${getDailyAlertThresholdUsd().toFixed(2)}`
        );
      }
      const alert = await maybeAlertLlmDailyBudget();
      if (alert?.alerted) {
        console.warn(
          `  🚨 LLM daily budget alert: ${formatUsd(alert.usd)} >= $${alert.threshold.toFixed(2)}`
          + ` → site bell (guezio) id=${alert.notificationId || '?'}`
        );
      }
    } catch { /* ignore */ }
  } finally {
    releaseLock();
  }
}

main().catch((err) => {
  try { fs.unlinkSync(LOCK_PATH); } catch { /* ignore */ }
  console.error('update-wow-news failed:', err);
  process.exit(1);
});
