'use strict';
/**
 * 2026-10-27 perf-monitor: public routes from browser measurements.
 *   GET /api/perf/rum.js: small script (served by Express → /var/www intact), injected via renderFooterScrollAssets.
 *   POST /api/perf: beacon text/plain ≤ 2 kb, strictly validated (lib/perf-monitor.validateRumBeacon).
 * No cookies, accounts, IP or raw paths are stored: only the standardized tab + 4 durations + mobile/desktop.
 * Exempt from CSRF (sendBeacon cannot set a header) but refused if the Origin / Sec-Fetch-Site is from another site.
 */
const express = require('express');
const perf = require('../lib/perf-monitor');
const { checkRateLimit } = require('../lib/rate-limit');

const textBody = express.text({ type: () => true, limit: '2kb' });

function sampleRate() {
  const raw = Number(process.env.GUEZ_PERF_RUM_SAMPLE);
  if (!Number.isFinite(raw)) return 1;
  return Math.min(1, Math.max(0, raw));
}

// Client script: measure 1 time per page load, send when hiding the page or 15 s after load.
// Nothing is executed before the load event (does not delay rendering or LCP).
function rumScript(rate) {
  return `/* guez.io perf-monitor 20261027 */
(function () {
  try {
    if (navigator.webdriver || !window.performance || !performance.getEntriesByType || !navigator.sendBeacon) return;
    if (Math.random() >= ${rate}) return;
    var nav = performance.getEntriesByType('navigation')[0];
    if (!nav || (nav.type !== 'navigate' && nav.type !== 'reload')) return;
    if (document.prerendering || (document.visibilityState === 'hidden' && !(nav.loadEventEnd > 0))) return;
    var hiddenEarly = false, lcp = null, sent = false;
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden' && !(nav.loadEventEnd > 0)) hiddenEarly = true; }, true);
    try {
      new PerformanceObserver(function (list) { var e = list.getEntries(); if (e.length) lcp = e[e.length - 1].startTime; })
        .observe({ type: 'largest-contentful-paint', buffered: true });
    } catch (_) {}
    function send() {
      if (sent || hiddenEarly) return;
      nav = performance.getEntriesByType('navigation')[0] || nav;
      if (!(nav.loadEventEnd > 0)) return;
      sent = true;
      var r = function (v) { return v > 0 ? Math.round(v) : 0; };
      var body = JSON.stringify({
        v: 1,
        p: location.pathname.slice(0, 300),
        t: r(nav.responseStart),
        d: r(nav.domContentLoadedEventEnd),
        l: r(nav.loadEventEnd),
        c: lcp == null ? null : r(lcp),
        m: (window.matchMedia && matchMedia('(max-width: 760px)').matches) ? 'm' : 'd',
        n: nav.type
      });
      try { navigator.sendBeacon('/api/perf', body); } catch (_) {}
    }
    function armed() {
      setTimeout(send, 15000);
      addEventListener('pagehide', send, true);
      document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden') send(); }, true);
    }
    if (document.readyState === 'complete') setTimeout(armed, 0); else addEventListener('load', function () { setTimeout(armed, 0); }, { once: true });
  } catch (_) {}
})();
`;
}

function isCrossSite(req) {
  const site = String(req.headers['sec-fetch-site'] || '');
  if (site && site !== 'same-origin' && site !== 'none') return true;
  const origin = req.headers.origin;
  if (!origin || origin === 'null') return Boolean(origin);
  try {
    return new URL(origin).host !== String(req.headers.host || '');
  } catch {
    return true;
  }
}

function registerPerfRoutes(app) {
  let cachedScript = null;
  app.get('/api/perf/rum.js', (req, res) => {
    if (!cachedScript) cachedScript = rumScript(sampleRate());
    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(cachedScript);
  });

  app.post('/api/perf', (req, res) => {
    if (isCrossSite(req)) return res.status(403).json({ ok: false, error: 'cross_site' });
    try {
      checkRateLimit(req, 'perf-rum', 30, 10 * 60 * 1000);
    } catch {
      return res.status(429).json({ ok: false, error: 'rate_limited' });
    }
    textBody(req, res, (err) => {
      if (err) {
        const tooBig = err.type === 'entity.too.large' || err.status === 413;
        return res.status(tooBig ? 413 : 400).json({ ok: false, error: tooBig ? 'too_large' : 'invalid_body' });
      }
      let parsed = null;
      if (typeof req.body === 'string') {
        try { parsed = JSON.parse(req.body); } catch { parsed = null; }
      }
      const v = perf.validateRumBeacon(parsed);
      if (!v.ok) return res.status(400).json({ ok: false, error: v.error });
      const r = perf.recordRum(v.sample, req.ip);
      return res.status(r === 'ok' ? 204 : 202).end();
    });
  });
}

module.exports = { registerPerfRoutes, rumScript, isCrossSite };
