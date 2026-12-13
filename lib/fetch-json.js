const https = require('https');

const DEFAULT_TIMEOUT_MS = 7000;

// Injection uniquement par le cron leaderboard : plafond commun et client identifié.
let rioTransport = null;
function setRioTransport(transport) {
  if (typeof transport !== 'function') throw new TypeError('transport Raider.io requis');
  rioTransport = transport;
}

function fetchJson(url, timeoutMs = DEFAULT_TIMEOUT_MS) {
  if (rioTransport && new URL(url).hostname === 'raider.io') return rioTransport(url, timeoutMs);
  return new Promise((resolve) => {
    const req = https.get(
      url,
      {
        headers: {
          'User-Agent': 'guez.io-leaderboard/1.0 (+https://guez.io)'
        }
      },
      (res) => {
      res.setEncoding('utf8'); // keep multi-byte chars intact across chunks
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => {
        let parsed = null;
        try { parsed = JSON.parse(data); } catch { /* ignore */ }
        resolve({ status: res.statusCode || 0, data: parsed });
      });
    });

    req.setTimeout(timeoutMs, () => {
      req.destroy();
      resolve({ status: 0, data: null, timedOut: true });
    });
    req.on('error', () => resolve({ status: 0, data: null }));
  });
}

module.exports = {
  DEFAULT_TIMEOUT_MS,
  fetchJson,
  setRioTransport
};