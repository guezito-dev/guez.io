/**
 * Daily: refresh discovered FR streamer RIO scores for the live season.
 * The /admin Twitch “mis de côté” queue is NOT rebuilt here — only live
 * RIO-Twitch detections (discover-fr-streamers) append score < 1500 rows.
 * 
 * Usage:
 *   node refresh-fr-streamer-rio.js
 * 
 * Cron (once a day):
 *   15 5 * * * cd "$GUEZ_APP_ROOT/backend" && /usr/bin/node refresh-fr-streamer-rio.js >> "$GUEZ_LOG_DIR/fr-streamers-rio-refresh.log" 2>&1
 */

const fs = require('fs');
const path = require('path');
const {
  refreshDiscoveredStreamerRioScores,
  STORE_REL,
  DAILY_RECAP_REL
} = require('../lib/rio-fr-streaming');

const ROOT = path.join(__dirname, '..');
const LIVE_ROOT = '/var/www/guez.io';

function mirrorToLive(rel) {
  const src = path.join(ROOT, rel);
  const dst = path.join(LIVE_ROOT, rel);
  if (!fs.existsSync(src) || !fs.existsSync(LIVE_ROOT)) return false;
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.copyFileSync(src, dst);
  return true;
}

(async () => {
  const started = Date.now();
  console.log('[fr-streamers-rio] refresh start');
  const result = await refreshDiscoveredStreamerRioScores(ROOT, { concurrency: 4 });
  const recap = result.recap || {};
  const counts = recap.counts || {};
  console.log(
    `[fr-streamers-rio] total=${result.total} updated=${result.updated} failed=${result.failed} ` +
      `specChanged=${result.specChanged} s2=${counts.s2 ?? '—'} s1=${counts.s1 ?? '—'} ` +
      `low=${counts.lowScore ?? '—'} (${Date.now() - started}ms)`
  );
  const mirrored = [
    mirrorToLive(STORE_REL) ? 'store' : null,
    mirrorToLive(DAILY_RECAP_REL) ? 'recap' : null
  ].filter(Boolean);
  console.log(`[fr-streamers-rio] sync live=${mirrored.join(',') || 'skip'}`);
  console.log(`[fr-streamers-rio] done (${Date.now() - started}ms)`);
})().catch((err) => {
  console.error('[fr-streamers-rio]', err);
  process.exit(1);
});
