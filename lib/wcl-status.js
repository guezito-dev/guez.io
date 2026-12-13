'use strict';

// 2026-10-22 : bannière « Warcraft Logs en maintenance » (/player, /watchlist, /lfg).
// Sonde HTTP légère et mise en cache de l'API WCL : GET sans token sur /api/v2/client,
// au plus 1 appel toutes les 5 min, uniquement dans le process guez-auth (startWclStatusMonitor).
// Règles anti-flapping :
//   - 5xx + texte « maintenance / temporarily offline » => down tout de suite
//   - 5xx sans ce texte => down seulement après 2 sondes consécutives
//   - toute réponse HTTP < 500 (200, 400, 401, 403, 429…) => up tout de suite
//   - timeout / erreur réseau => on garde l'état précédent (jamais de bascule sur un seul essai raté)
const https = require('https');

const PROBE_HOST = 'www.warcraftlogs.com';
const PROBE_PATH = '/api/v2/client';
const PROBE_INTERVAL_MS = 5 * 60 * 1000;
const PROBE_TIMEOUT_MS = 8000;
const PROBE_STARTUP_DELAY_MS = 5000;
const PROBE_BODY_MAX = 4096;
const PLAIN_5XX_CONFIRMATIONS = 2;
const MAINTENANCE_RE = /maintenance|temporarily offline/i;

const state = {
  down: false,
  reason: null,
  checkedAt: null,
  changedAt: null,
  lastHttpStatus: null,
  consecutive5xx: 0,
  consecutiveNetErrors: 0
};

let timer = null;
let startupTimer = null;
let inFlight = false;

function probeWclOnce({ timeoutMs = PROBE_TIMEOUT_MS } = {}) {
  return new Promise((resolve) => {
    let settled = false;
    const done = (result) => {
      if (settled) return;
      settled = true;
      resolve(result);
    };
    const req = https.request({
      hostname: PROBE_HOST,
      path: PROBE_PATH,
      method: 'GET',
      headers: { 'User-Agent': 'guez.io-status/1.0 (+https://guez.io)', Accept: '*/*' }
    }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => {
        if (body.length < PROBE_BODY_MAX) body += chunk;
      });
      res.on('end', () => done({ kind: 'http', status: res.statusCode || 0, body: body.slice(0, PROBE_BODY_MAX) }));
      res.on('error', (err) => done({ kind: 'neterr', error: err?.code || err?.message || 'error' }));
    });
    req.setTimeout(timeoutMs, () => {
      req.destroy(new Error('timeout'));
      done({ kind: 'neterr', error: 'timeout' });
    });
    req.on('error', (err) => done({ kind: 'neterr', error: err?.code || err?.message || 'error' }));
    req.end();
  });
}

function setDown(down, reason) {
  const changed = state.down !== down;
  state.down = down;
  state.reason = down ? reason : null;
  if (changed) {
    state.changedAt = new Date().toISOString();
    console.log(`[wcl-status] Warcraft Logs ${down ? 'DOWN' : 'UP'}${down ? ` (${reason})` : ''}`);
  }
}

function applyProbeResult(result) {
  state.checkedAt = new Date().toISOString();
  if (!result || result.kind !== 'http') {
    state.consecutiveNetErrors += 1;
    return getWclStatus();
  }
  state.consecutiveNetErrors = 0;
  state.lastHttpStatus = result.status;
  if (result.status >= 500) {
    state.consecutive5xx += 1;
    if (MAINTENANCE_RE.test(result.body || '')) {
      setDown(true, 'maintenance');
    } else if (state.consecutive5xx >= PLAIN_5XX_CONFIRMATIONS) {
      setDown(true, `http_${result.status}`);
    }
  } else if (result.status > 0) {
    state.consecutive5xx = 0;
    setDown(false, null);
  }
  return getWclStatus();
}

async function runWclStatusProbe() {
  if (inFlight) return getWclStatus();
  inFlight = true;
  try {
    return applyProbeResult(await probeWclOnce());
  } catch {
    return applyProbeResult(null);
  } finally {
    inFlight = false;
  }
}

function startWclStatusMonitor() {
  if (timer) return;
  startupTimer = setTimeout(() => { runWclStatusProbe(); }, PROBE_STARTUP_DELAY_MS);
  timer = setInterval(() => { runWclStatusProbe(); }, PROBE_INTERVAL_MS);
  if (typeof startupTimer.unref === 'function') startupTimer.unref();
  if (typeof timer.unref === 'function') timer.unref();
}

function stopWclStatusMonitor() {
  if (startupTimer) clearTimeout(startupTimer);
  if (timer) clearInterval(timer);
  startupTimer = null;
  timer = null;
}

function isWclDown() {
  return state.down === true;
}

function getWclStatus() {
  return {
    down: state.down,
    reason: state.reason,
    checkedAt: state.checkedAt,
    changedAt: state.changedAt
  };
}

module.exports = {
  PROBE_INTERVAL_MS,
  startWclStatusMonitor,
  stopWclStatusMonitor,
  runWclStatusProbe,
  applyProbeResult,
  isWclDown,
  getWclStatus
};
