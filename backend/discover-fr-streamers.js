/**
 * Cron entry: discover French characters currently streaming (Raider.io),
 * with M+ score >= 3000, persist seeds, inject ALL SPECS / boards, sync live.
 *
 * Usage:
 *   node discover-fr-streamers.js
 *   node discover-fr-streamers.js --no-sync
 */

const path = require('path');
const { runFrStreamerDiscovery, MIN_SCORE } = require('../lib/rio-fr-streaming');

const ROOT = path.join(__dirname, '..');
const NO_SYNC = process.argv.includes('--no-sync');

(async () => {
  const started = Date.now();
  console.log(`[fr-streamers] start (min score ${MIN_SCORE})`);

  const result = await runFrStreamerDiscovery(ROOT, {
    minScore: MIN_SCORE,
    syncLive: !NO_SYNC,
    liveRoot: '/var/www/guez.io'
  });

  if (!result.ok) {
    console.error(`[fr-streamers] FAILED: ${result.error}`);
    process.exit(1);
  }

  const { mergeStats, injectStats, liveQualifying = [], skippedNonRetail = [] } = result;
  console.log(
    `[fr-streamers] RIO live=${result.liveReturned} (total reported ${result.rioTotal}) ` +
      `qualifying=${mergeStats.liveQualifying} store+${mergeStats.added}/~${mergeStats.updated} ` +
      `skipLow=${mergeStats.skippedLow} aside+${mergeStats.asideAdded || 0}/~${mergeStats.asideUpdated || 0}` +
      `/cleared=${mergeStats.asideCleared || 0}/size=${mergeStats.asideSize ?? '—'} ` +
      `skipNonRetail=${skippedNonRetail.length || mergeStats.skippedNonRetail || 0} ` +
      `profileSeeds=${mergeStats.profileSeedHydrated || 0} ` +
      `storeSize=${result.storeSize}`
  );
  if (skippedNonRetail.length) {
    console.log('[fr-streamers] skipped non-retail streams (Classic / other game / title):');
    for (const s of skippedNonRetail.slice(0, 15)) {
      console.log(
        `  × ${s.name}-${s.realm} score=${s.score ?? '—'} tw:${s.twitch || '—'} ` +
          `game=${s.gameId || '—'} reason=${s.reason} | ${(s.title || '').slice(0, 50)}`
      );
    }
  }
  const tw = result.twitchWritten || {};
  console.log(
    `[fr-streamers] inject=${injectStats.injected} boards=${(injectStats.boards || []).join(',') || '—'} ` +
      `twitchLive=${tw.liveN ?? tw} offlineNonRetail=${tw.offlineN ?? 0} ` +
      `sync=${result.syncStats?.synced ? 'ok' : 'skip'}`
  );

  for (const p of liveQualifying.slice(0, 25)) {
    const boards = (p.boards || []).length ? p.boards.join('+') : 'other';
    console.log(
      `  · ${p.score} ${p.name}-${p.realmName} [${boards}] ` +
        `tw:${p.twitch || '—'} view:${p.viewers ?? '—'}`
    );
  }
  if (liveQualifying.length > 25) {
    console.log(`  … +${liveQualifying.length - 25} more`);
  }

  console.log(`[fr-streamers] done (${Date.now() - started}ms)`);
})().catch((err) => {
  console.error('[fr-streamers]', err);
  process.exit(1);
});
