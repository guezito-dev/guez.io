'use strict';
/**
 * 2026-10-27 perf-monitor : temps de chargement par onglet + alerte push admin « Latence anormale : <onglet> ».
 *
 * Deux sources :
 *   - « rum »   : mesures navigateur envoyées par /api/perf/rum.js (sendBeacon) → POST /api/perf.
 *                 Seul l'onglet normalisé est gardé (jamais le chemin, l'IP, le compte ni l'user-agent).
 *   - « probe » : sonde interne toutes les 5 min, GET séquentiel de chaque onglet via nginx local
 *                 (https://guez.io résolu sur 127.0.0.1, comme check-site-uptime) : réponse serveur seule.
 * Stockage SQLite (data/users.db) : perf_samples (brut, 8 j), perf_hourly (agrégats/heure, 30 j),
 * perf_alert_state (anti-rafale par onglet).
 * Alertes push : sonde serveur SEULEMENT. Les mesures navigateur (POST non authentifié, falsifiable) sont
 * affichées dans /admin mais ne déclenchent jamais de push (revue 2026-10-27).
 *
 * Règle : ne jamais ralentir le site. Les beacons vont dans un tampon mémoire écrit en 1 transaction
 * toutes les 30 s ; sonde, agrégats et détection tournent hors requête (timers unref) ; toute erreur est
 * journalisée et avalée (rien ne remonte vers Express ni ne fait tomber le process).
 */

const http = require('http');
const https = require('https');

const MIN = 60 * 1000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

// Ordre d'affichage dans /admin. probe = chemin sondé (null = mesures navigateur seulement).
const TABS = [
  { id: 'home', label: 'Accueil', probe: '/' },
  { id: 'twitch', label: 'Twitch', probe: '/twitch' },
  { id: 'watchlist', label: 'Watchlist', probe: '/watchlist' },
  { id: 'lfg', label: 'LFG', probe: '/lfg' },
  { id: 'news', label: 'News', probe: '/news' },
  { id: 'news_article', label: 'Article news', probe: null },
  { id: 'links', label: 'Liens', probe: '/links' },
  { id: 'player', label: 'Fiche joueur', probe: process.env.GUEZ_PERF_PROBE_PLAYER || '/player/voljin/Guez' },
  { id: 'discord', label: 'Discord', probe: '/discord' },
  { id: 'profile', label: 'Profil', probe: null },
  { id: 'admin', label: 'Admin', probe: null },
  { id: 'other', label: 'Autres pages', probe: null }
];
const TAB_BY_ID = new Map(TABS.map((t) => [t.id, t]));

const CFG = {
  probeEveryMs: 5 * MIN,
  probeTimeoutMs: 10000,
  flushEveryMs: 30 * 1000,
  windowMs: 15 * MIN,
  baselineMs: 7 * DAY,
  rawRetentionMs: 8 * DAY,
  hourlyRetentionMs: 30 * DAY,
  cooldownMs: 2 * HOUR, // 1 alerte max par onglet toutes les 2 h
  recoveryTicks: 3, // 3 contrôles normaux de suite (15 min) → « revenue à la normale »
  factor: 2, // p95 15 min > 2 × médiane 7 j …
  // … ET au-dessus d'un seuil absolu (ms). Mesures du 27/10 : serveur 4–130 ms, chargement navigateur 4–8 s.
  abs: { probe_total: 1500, rum_load: 8000, rum_ttfb: 2500 }, // rum_* : surlignage /admin seulement (le RUM n'alerte pas)
  minBaseline: 30, // en dessous : seuil = 2 × seuil absolu (pas de médiane fiable)
  minOver: 2, // au moins 2 mesures au-dessus du seuil dans la fenêtre (un pic isolé n'alerte pas)
  probeErrorStreak: 2, // 2 sondes de suite en 5xx / timeout / erreur réseau
  // 30/10 (lot player-swr) : lenteur = les 3 dernières sondes (≈ toute la fenêtre de 15 min) lentes ou en erreur.
  // Une API tierce lente un cycle sur deux (Raider.io / Blizzard toutes les 10 min) n'alerte plus ; un serveur lent en continu, si.
  slowStreak: 3,
  maxMetricMs: 120000,
  bufferMax: 1000,
  rumHourlyCap: 300 // pic mesuré ≈ 120 pages/h (26–27/10) ; au-delà, les beacons de l'heure sont ignorés (protège la base)
};

const PROBE_UA = 'guez-perf-monitor/1 (health probe)';

function routeKey(pathname) {
  const p = String(pathname || '/').split(/[?#]/)[0] || '/';
  if (p === '/' || p === '/index.html' || /^\/(leaderboard|s2)(\/|$)/.test(p)) return 'home';
  if (/^\/twitch(\/|$)/.test(p)) return 'twitch';
  if (/^\/watchlist(\/|$)/.test(p)) return 'watchlist';
  if (/^\/(lfg|availability)(\/|$)/.test(p)) return 'lfg';
  if (/^\/news\/\d+(\/|$)/.test(p)) return 'news_article';
  if (/^\/news(\/|$)/.test(p)) return 'news';
  if (/^\/links(\/|$)/.test(p)) return 'links';
  if (/^\/player(-[0-9]+|-ui-[0-9]+)?(\/|$)/.test(p)) return 'player';
  if (/^\/discord(\/|$)/.test(p)) return 'discord';
  if (/^\/profile(\/|$)/.test(p)) return 'profile';
  if (/^\/admin(\/|$)/.test(p)) return 'admin';
  return 'other';
}

function tabLabel(id) {
  return (TAB_BY_ID.get(id) || { label: id }).label;
}

function percentile(sorted, q) {
  if (!sorted.length) return null;
  const i = Math.min(sorted.length - 1, Math.max(0, Math.ceil(q * sorted.length) - 1));
  return sorted[i];
}

function sortNums(values) {
  return values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
}

/** Percentile pondéré par n sur des agrégats horaires (approximation bornée : ≤ 168 lignes par onglet sur 7 j). */
function weightedPct(rows, field, q) {
  const list = rows.filter((r) => Number.isFinite(r[field]) && r.n > 0).sort((a, b) => a[field] - b[field]);
  const total = list.reduce((sum, r) => sum + r.n, 0);
  if (!total) return null;
  let acc = 0;
  for (const r of list) { acc += r.n; if (acc >= q * total) return r[field]; }
  return list[list.length - 1][field];
}

// ---------------------------------------------------------------- validation du beacon

const RUM_KEYS = new Set(['v', 'p', 't', 'd', 'l', 'c', 'm', 'n']);

function metricOrNull(v) {
  if (v == null) return { ok: true, v: null };
  if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > CFG.maxMetricMs) return { ok: false };
  return { ok: true, v: Math.round(v) };
}

/**
 * Corps attendu (JSON) : { v:1, p:"/news", t:ttfb, d:dcl, l:load, c:lcp|null, m:"m"|"d", n:"navigate"|"reload" }.
 * Tout le reste est refusé (clé inconnue, type, borne 0–120 s, ordre ttfb ≤ dcl ≤ load).
 */
function validateRumBeacon(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { ok: false, error: 'invalid_body' };
  const keys = Object.keys(body);
  if (keys.length > RUM_KEYS.size || keys.some((k) => !RUM_KEYS.has(k))) return { ok: false, error: 'invalid_keys' };
  if (body.v !== 1) return { ok: false, error: 'invalid_version' };
  if (typeof body.p !== 'string' || !body.p.startsWith('/') || body.p.length > 300) return { ok: false, error: 'invalid_path' };
  if (body.m !== 'm' && body.m !== 'd') return { ok: false, error: 'invalid_device' };
  if (body.n !== 'navigate' && body.n !== 'reload') return { ok: false, error: 'invalid_nav' };
  const out = {};
  for (const [k, name] of [['t', 'ttfb'], ['d', 'dcl'], ['l', 'load'], ['c', 'lcp']]) {
    const r = metricOrNull(body[k]);
    if (!r.ok) return { ok: false, error: `invalid_${name}` };
    out[name] = r.v;
  }
  if (out.ttfb == null || out.load == null || out.dcl == null) return { ok: false, error: 'missing_metric' };
  if (out.ttfb > out.dcl + 50 || out.dcl > out.load + 50) return { ok: false, error: 'invalid_order' };
  return { ok: true, sample: { route: routeKey(body.p), dev: body.m, ...out } };
}

// ---------------------------------------------------------------- état du module

const state = {
  db: null,
  notify: null, // { anomaly(db, info), recovery(db, info) }
  buffer: [],
  rumHour: { hour: -1, count: 0 },
  timers: [],
  ticking: false,
  lastPruneAt: 0,
  baselineCache: new Map(),
  stmts: null,
  started: false,
  dash: null // { at, data } cache 60 s du panneau /admin
};

function log(...a) { console.log('[perf]', ...a); }
function warn(...a) { console.warn('[perf]', ...a); }

function ensureSchema(sqlite) {
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS perf_samples (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ts INTEGER NOT NULL,
      src TEXT NOT NULL CHECK (src IN ('rum', 'probe')),
      route TEXT NOT NULL,
      dev TEXT NOT NULL,
      ttfb INTEGER,
      dcl INTEGER,
      load INTEGER,
      lcp INTEGER,
      status INTEGER
    );
    CREATE INDEX IF NOT EXISTS idx_perf_samples_src_route_ts ON perf_samples(src, route, ts);
    CREATE INDEX IF NOT EXISTS idx_perf_samples_ts ON perf_samples(ts);
    CREATE TABLE IF NOT EXISTS perf_hourly (
      hour INTEGER NOT NULL,
      src TEXT NOT NULL,
      route TEXT NOT NULL,
      metric TEXT NOT NULL,
      n INTEGER NOT NULL,
      p50 INTEGER,
      p95 INTEGER,
      max INTEGER,
      errors INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (hour, src, route, metric)
    );
    CREATE INDEX IF NOT EXISTS idx_perf_hourly_src_route_metric_hour ON perf_hourly(src, route, metric, hour);
    CREATE TABLE IF NOT EXISTS perf_alert_state (
      route TEXT PRIMARY KEY,
      last_alert_at INTEGER NOT NULL DEFAULT 0,
      alerting INTEGER NOT NULL DEFAULT 0,
      ok_streak INTEGER NOT NULL DEFAULT 0,
      last_reason TEXT
    );
  `);
}

function prepare(sqlite) {
  return {
    insert: sqlite.prepare('INSERT INTO perf_samples (ts, src, route, dev, ttfb, dcl, load, lcp, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'),
    window: sqlite.prepare('SELECT ts, ttfb, load, status FROM perf_samples WHERE src = ? AND route = ? AND ts > ? ORDER BY ts DESC'),
    baseline: sqlite.prepare(`SELECT ttfb, load FROM perf_samples WHERE src = ? AND route = ? AND ts > ? AND ts <= ?
      AND (src = 'rum' OR (status BETWEEN 200 AND 399))`),
    hourRows: sqlite.prepare('SELECT src, route, ttfb, dcl, load, lcp, status FROM perf_samples WHERE ts >= ? AND ts < ?'),
    upsertHourly: sqlite.prepare(`INSERT OR REPLACE INTO perf_hourly (hour, src, route, metric, n, p50, p95, max, errors)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`),
    pruneRaw: sqlite.prepare('DELETE FROM perf_samples WHERE ts < ?'),
    pruneHourly: sqlite.prepare('DELETE FROM perf_hourly WHERE hour < ?'),
    hourlyFor: sqlite.prepare('SELECT n, p50, p95 FROM perf_hourly WHERE src = ? AND route = ? AND metric = ? AND hour >= ? AND hour < ?'),
    stateEnsure: sqlite.prepare('INSERT OR IGNORE INTO perf_alert_state (route) VALUES (?)'),
    // Réservation atomique : une seule alerte par onglet par fenêtre de cooldown, même si deux ticks se chevauchent.
    stateClaim: sqlite.prepare(`UPDATE perf_alert_state SET last_alert_at = ?, alerting = 1, ok_streak = 0, last_reason = ?
      WHERE route = ? AND last_alert_at <= ?`),
    stateOngoing: sqlite.prepare('UPDATE perf_alert_state SET alerting = 1, ok_streak = 0, last_reason = ? WHERE route = ?'),
    stateAlerting: sqlite.prepare('SELECT route, ok_streak, last_reason FROM perf_alert_state WHERE alerting = 1'),
    stateStreak: sqlite.prepare('UPDATE perf_alert_state SET ok_streak = ? WHERE route = ?'),
    stateRecover: sqlite.prepare('UPDATE perf_alert_state SET alerting = 0, ok_streak = 0 WHERE route = ?'),
    stateAll: sqlite.prepare('SELECT route, last_alert_at, alerting, last_reason FROM perf_alert_state')
  };
}

// ---------------------------------------------------------------- RUM

/** Enregistre un beacon validé (affichage /admin seulement, jamais d'alerte). Ne jette jamais. _ip ignoré. */
function recordRum(sample, _ip, now = Date.now()) {
  try {
    if (!state.db) return 'off';
    const hour = Math.floor(now / HOUR);
    if (state.rumHour.hour !== hour) state.rumHour = { hour, count: 0, warned: false };
    if (state.rumHour.count >= CFG.rumHourlyCap) {
      if (!state.rumHour.warned) { state.rumHour.warned = true; warn(`plafond ${CFG.rumHourlyCap} beacons/h atteint, mesures navigateur ignorées jusqu'à l'heure suivante`); }
      return 'capped';
    }
    if (state.buffer.length >= CFG.bufferMax) return 'full';
    state.rumHour.count += 1;
    state.buffer.push([now, 'rum', sample.route, sample.dev, sample.ttfb, sample.dcl, sample.load, sample.lcp, null]);
    return 'ok';
  } catch (err) {
    warn('recordRum', err && err.message);
    return 'off';
  }
}

function flush() {
  if (!state.db || !state.buffer.length) return 0;
  const rows = state.buffer.splice(0, state.buffer.length);
  try {
    state.db.transaction((list) => { for (const r of list) state.stmts.insert.run(...r); })(rows);
    return rows.length;
  } catch (err) {
    warn(`flush failed, ${rows.length} mesure(s) perdue(s):`, err && err.message);
    return 0;
  }
}

// ---------------------------------------------------------------- sonde

function probeOnce(pathname, opts = {}) {
  const base = new URL(opts.base || process.env.GUEZ_PERF_PROBE_BASE || 'https://guez.io');
  const isHttps = base.protocol === 'https:';
  const connectHost = opts.connectHost || process.env.GUEZ_PERF_PROBE_CONNECT || (isHttps ? '127.0.0.1' : base.hostname);
  const timeoutMs = opts.timeoutMs || CFG.probeTimeoutMs;
  return new Promise((resolve) => {
    const t0 = process.hrtime.bigint();
    const ms = () => Number((process.hrtime.bigint() - t0) / 1000000n);
    let done = false;
    let ttfb = null;
    let timer = null; // déclaré avant le try : finish() peut tourner si lib.request lève en synchrone
    const finish = (status, err) => {
      if (done) return;
      done = true;
      if (timer) clearTimeout(timer);
      resolve({ status, ttfb, total: ms(), err: err || null });
    };
    const lib = isHttps ? https : http;
    let req;
    try {
      // Encode espace/accent (GUEZ_PERF_PROBE_PLAYER) sans ré-encoder les %xx déjà présents.
      const target = new URL(pathname, 'http://probe.invalid');
      req = lib.request({
        host: connectHost,
        port: base.port || (isHttps ? 443 : 80),
        servername: isHttps ? base.hostname : undefined,
        path: target.pathname + target.search,
        method: 'GET',
        agent: false,
        headers: { Host: base.host, 'User-Agent': PROBE_UA, Accept: 'text/html', 'Accept-Encoding': 'gzip' }
      }, (res) => {
        ttfb = ms();
        res.on('data', () => {});
        res.on('end', () => finish(res.statusCode || 0));
        res.on('error', (e) => finish(0, e.code || 'res_error'));
      });
    } catch (e) {
      ttfb = null;
      setImmediate(() => finish(0, e.code || 'request_error'));
      return;
    }
    timer = setTimeout(() => { finish(0, 'timeout'); try { req.destroy(); } catch { /* ignore */ } }, timeoutMs);
    req.on('error', (e) => finish(0, e.code || 'error'));
    req.end();
  });
}

async function probeAll(now = Date.now()) {
  const out = [];
  for (const tab of TABS) {
    if (!tab.probe) continue;
    const r = await probeOnce(tab.probe);
    out.push({ route: tab.id, ...r });
    if (!(r.status >= 200 && r.status <= 399)) warn(`sonde ${tab.probe} : status=${r.status} err=${r.err || '-'} ${r.total} ms`);
    state.buffer.push([now, 'probe', tab.id, 's', r.ttfb, null, r.total, null, r.status]);
  }
  return out;
}

// ---------------------------------------------------------------- agrégats + rétention

function rollupHour(hourStart) {
  const rows = state.stmts.hourRows.all(hourStart, hourStart + HOUR);
  const groups = new Map();
  const add = (src, route, metric, value, isErr) => {
    for (const r of [route, '_all']) {
      const k = `${src}|${r}|${metric}`;
      const g = groups.get(k) || { src, route: r, metric, values: [], errors: 0 };
      if (Number.isFinite(value)) g.values.push(value);
      if (isErr) g.errors += 1;
      groups.set(k, g);
    }
  };
  for (const row of rows) {
    if (row.src === 'probe') {
      const bad = !(row.status >= 200 && row.status <= 399);
      add('probe', row.route, 'total', bad ? null : row.load, bad);
      add('probe', row.route, 'ttfb', bad ? null : row.ttfb, false);
    } else {
      for (const m of ['ttfb', 'dcl', 'load', 'lcp']) add('rum', row.route, m, row[m], false);
    }
  }
  state.db.transaction(() => {
    for (const g of groups.values()) {
      const s = sortNums(g.values);
      state.stmts.upsertHourly.run(hourStart, g.src, g.route, g.metric, s.length, percentile(s, 0.5), percentile(s, 0.95), s.length ? s[s.length - 1] : null, g.errors);
    }
  })();
}

function maintenance(now = Date.now()) {
  const hourStart = Math.floor(now / HOUR) * HOUR;
  rollupHour(hourStart - HOUR);
  rollupHour(hourStart);
  if (now - state.lastPruneAt >= HOUR) {
    state.lastPruneAt = now;
    state.stmts.pruneRaw.run(now - CFG.rawRetentionMs);
    state.stmts.pruneHourly.run(now - CFG.hourlyRetentionMs);
  }
}

// ---------------------------------------------------------------- détection

function baselineMedian(src, route, field, now) {
  const key = `${src}|${route}|${field}`;
  const hit = state.baselineCache.get(key);
  if (hit && now - hit.at < HOUR) return hit;
  const rows = state.stmts.baseline.all(src, route, now - CFG.baselineMs, now - CFG.windowMs);
  const s = sortNums(rows.map((r) => r[field]));
  const out = { at: now, n: s.length, median: percentile(s, 0.5) };
  state.baselineCache.set(key, out);
  return out;
}

function latencyCheck(values, base, abs) {
  const s = sortNums(values);
  if (!s.length) return null;
  const p95 = percentile(s, 0.95);
  const threshold = base.n >= CFG.minBaseline && base.median != null
    ? Math.max(CFG.factor * base.median, abs)
    : CFG.factor * abs;
  const over = s.filter((v) => v > threshold).length;
  if (p95 > threshold && over >= CFG.minOver) return { p95, threshold, median: base.n >= CFG.minBaseline ? base.median : null, n: s.length };
  return null;
}

/** Une anomalie au plus par onglet (erreur serveur > serveur lent). Sonde seulement : le RUM n'alerte jamais. */
function detect(now = Date.now()) {
  const found = new Map();
  for (const tab of TABS) {
    if (!tab.probe) continue;
    const rows = state.stmts.window.all('probe', tab.id, now - CFG.windowMs);
    const lastRows = rows.slice(0, CFG.probeErrorStreak);
    if (lastRows.length >= CFG.probeErrorStreak && lastRows.every((r) => !(r.status >= 200 && r.status <= 399))) {
      found.set(tab.id, { route: tab.id, kind: 'error', src: 'probe', status: lastRows[0].status, n: rows.length });
      continue;
    }
    const ok = rows.filter((r) => r.status >= 200 && r.status <= 399).map((r) => r.load);
    const hit = latencyCheck(ok, baselineMedian('probe', tab.id, 'load', now), CFG.abs.probe_total);
    const lastSlow = rows.slice(0, CFG.slowStreak);
    const streak = lastSlow.length >= CFG.slowStreak
      && lastSlow.every((r) => !(r.status >= 200 && r.status <= 399) || (hit && r.load > hit.threshold));
    if (hit && streak) found.set(tab.id, { route: tab.id, kind: 'latency', src: 'probe', metric: 'total', ...hit });
  }
  return [...found.values()];
}

function fmtMs(ms) {
  if (!Number.isFinite(ms)) return '…';
  return ms >= 1000 ? `${(ms / 1000).toFixed(1).replace('.', ',')} s` : `${Math.round(ms)} ms`;
}

function describe(a) {
  if (a.kind === 'error') return `serveur en échec (${a.status ? `HTTP ${a.status}` : 'timeout / injoignable'}) sur 2 sondes de suite`;
  const usual = a.median != null ? ` (habituel ${fmtMs(a.median)})` : '';
  return `réponse serveur p95 ${fmtMs(a.p95)} sur 15 min${usual}`;
}

function safeNotify(kind, info) {
  const fn = state.notify && state.notify[kind];
  if (typeof fn !== 'function') return Promise.resolve(null);
  try {
    return Promise.resolve(fn(state.dbApi, info))
      .then((r) => { log(`push ${kind} route=${info.route} sent=${(r && r.sent) || 0} skipped=${(r && r.skipped) || '-'}`); return r; })
      .catch((err) => { warn(`push ${kind} route=${info.route} échec:`, err && err.message ? err.message : err); return null; });
  } catch (err) {
    warn(`push ${kind} route=${info.route} échec:`, err && err.message ? err.message : err);
    return Promise.resolve(null);
  }
}

async function handleAlerts(anomalies, now = Date.now()) {
  const st = state.stmts;
  const sent = [];
  const hit = new Set();
  for (const a of anomalies) {
    hit.add(a.route);
    const reason = describe(a);
    st.stateEnsure.run(a.route);
    const claimed = st.stateClaim.run(now, reason, a.route, now - CFG.cooldownMs).changes === 1;
    if (!claimed) { st.stateOngoing.run(reason, a.route); continue; }
    const info = { route: a.route, label: tabLabel(a.route), text: reason, kind: a.kind, src: a.src, value: a.p95 || null };
    sent.push({ kind: 'anomaly', ...info });
    await safeNotify('anomaly', info);
  }
  for (const row of st.stateAlerting.all()) {
    if (hit.has(row.route)) continue;
    const streak = row.ok_streak + 1;
    if (streak < CFG.recoveryTicks) { st.stateStreak.run(streak, row.route); continue; }
    st.stateRecover.run(row.route);
    if (process.env.GUEZ_PERF_RECOVERY_PUSH === '0') continue;
    const info = { route: row.route, label: tabLabel(row.route), text: 'temps de chargement revenus à la normale' };
    sent.push({ kind: 'recovery', ...info });
    await safeNotify('recovery', info);
  }
  return sent;
}

// ---------------------------------------------------------------- boucle

async function tick({ probe = true, now } = {}) {
  if (!state.db || state.ticking) return null;
  state.ticking = true;
  try {
    if (probe) await probeAll(now || Date.now());
    const t = now || Date.now();
    flush();
    maintenance(t);
    return await handleAlerts(detect(t), t);
  } catch (err) {
    warn('tick', err && err.stack ? err.stack : err);
    return null;
  } finally {
    state.ticking = false;
  }
}

/**
 * init({ db, notify }) : db = module server/db (db.db = better-sqlite3). notify = { anomaly, recovery }.
 * startTimers() : flush 30 s + tick 5 min (GUEZ_PERF_PROBE=0 coupe la sonde, pas la maintenance ; GUEZ_PERF=0 coupe tout).
 */
function init({ db, notify } = {}) {
  if (process.env.GUEZ_PERF === '0') return false;
  try {
    const sqlite = db && db.db ? db.db : db;
    ensureSchema(sqlite);
    state.db = sqlite;
    state.dbApi = db;
    state.stmts = prepare(sqlite);
    state.notify = notify || null;
    return true;
  } catch (err) {
    warn('init désactivé:', err && err.message);
    state.db = null;
    return false;
  }
}

function startTimers() {
  if (!state.db || state.started) return;
  state.started = true;
  const f = setInterval(() => flush(), CFG.flushEveryMs);
  f.unref();
  state.timers.push(f);
  // GUEZ_PERF_PROBE=0 : plus de sonde, mais rollup/purge du RUM continuent (sinon croissance sans fin).
  const probe = process.env.GUEZ_PERF_PROBE !== '0';
  const first = setTimeout(function loop() {
    tick({ probe }).finally(() => {
      const t = setTimeout(loop, CFG.probeEveryMs);
      t.unref();
      state.timers.push(t);
    });
  }, 60 * 1000); // 1re sonde 1 min après le démarrage (laisse chauffer les caches)
  first.unref();
  state.timers.push(first);
}

function stop() {
  for (const t of state.timers) clearTimeout(t);
  state.timers = [];
  state.started = false;
  flush();
}

// ---------------------------------------------------------------- lecture pour /admin

function dashboard(now = Date.now()) {
  if (!state.db) return null;
  // Cache 60 s : /admin rechargé en boucle ne relit pas la base à chaque fois.
  if (state.dash && now - state.dash.at < MIN && now >= state.dash.at) return state.dash.data;
  flush();
  const data = buildDashboard(now);
  state.dash = { at: now, data };
  return data;
}

function buildDashboard(now) {
  // 24 h : brut (borné par rumHourlyCap). 7 j : agrégats horaires (≤ 168 lignes par onglet), donc valeurs « ≈ ».
  // Sonde : brut en JS (≤ 288 lignes par onglet). Navigateur : percentiles calculés dans SQLite (pas de matérialisation JS).
  const rows24 = state.db.prepare("SELECT src, route, dev, ttfb, load, lcp, status FROM perf_samples WHERE src = 'probe' AND ts > ?").all(now - DAY);
  const since = now - DAY;
  const rumPct = (route, field, q, dev) => {
    const cond = `src = 'rum' AND ts > ? AND ${field} IS NOT NULL${route ? ' AND route = ?' : ''}${dev ? ' AND dev = ?' : ''}`;
    const args = [since, ...(route ? [route] : []), ...(dev ? [dev] : [])];
    const n = state.db.prepare(`SELECT COUNT(*) AS n FROM perf_samples WHERE ${cond}`).get(...args).n;
    if (!n) return { n: 0, v: null };
    const off = Math.min(n - 1, Math.max(0, Math.ceil(q * n) - 1));
    return { n, v: state.db.prepare(`SELECT ${field} AS v FROM perf_samples WHERE ${cond} ORDER BY ${field} LIMIT 1 OFFSET ?`).get(...args, off).v };
  };
  const h7 = (src, route, metric) => state.stmts.hourlyFor.all(src, route, metric, now - 7 * DAY, now + HOUR);
  const pick = (rows, src, route, field, filter) => sortNums(rows.filter((r) => r.src === src && (route == null || r.route === route) && (!filter || filter(r))).map((r) => r[field]));
  const okProbe = (r) => r.status >= 200 && r.status <= 399;
  const alertRows = new Map(state.stmts.stateAll.all().map((r) => [r.route, r]));
  const tabs = TABS.map((tab) => {
    const p24 = pick(rows24, 'probe', tab.id, 'load', okProbe);
    const p7 = h7('probe', tab.id, 'total');
    const r24 = rumPct(tab.id, 'load', 0.5);
    const r7 = h7('rum', tab.id, 'load');
    const n7 = (rows) => rows.reduce((sum, r) => sum + r.n, 0);
    const errors24 = rows24.filter((r) => r.src === 'probe' && r.route === tab.id && !okProbe(r)).length;
    return {
      id: tab.id,
      label: tab.label,
      probed: Boolean(tab.probe),
      probe24: { n: p24.length, p50: percentile(p24, 0.5), p95: percentile(p24, 0.95), errors: errors24 },
      probe7: { n: n7(p7), p50: weightedPct(p7, 'p50', 0.5), p95: weightedPct(p7, 'p95', 0.5) },
      rum24: r24.n ? {
        n: r24.n,
        p50: r24.v,
        p95: rumPct(tab.id, 'load', 0.95).v,
        ttfb50: rumPct(tab.id, 'ttfb', 0.5).v,
        lcp50: rumPct(tab.id, 'lcp', 0.5).v
      } : { n: 0, p50: null, p95: null, ttfb50: null, lcp50: null },
      rum7: { n: n7(r7), p50: weightedPct(r7, 'p50', 0.5), p95: weightedPct(r7, 'p95', 0.5) },
      alert: alertRows.get(tab.id) || null
    };
  }).filter((t) => t.probed || t.rum7.n > 0);
  const allProbe = pick(rows24, 'probe', null, 'load', okProbe);
  const allRum = rumPct(null, 'load', 0.5);
  const mob = rumPct(null, 'load', 0.5, 'm');
  const desk = rumPct(null, 'load', 0.5, 'd');
  const hourly = state.db.prepare("SELECT hour, src, metric, p95, n FROM perf_hourly WHERE route = '_all' AND hour > ? AND ((src = 'probe' AND metric = 'total') OR (src = 'rum' AND metric = 'load')) ORDER BY hour").all(now - 7 * DAY);
  const alerting = [...alertRows.values()].filter((r) => r.alerting === 1);
  const lastAlert = [...alertRows.values()].reduce((m, r) => Math.max(m, r.last_alert_at || 0), 0);
  return {
    now,
    tabs,
    kpi: {
      probeP95: percentile(allProbe, 0.95),
      probeN: allProbe.length,
      probeErrors: rows24.filter((r) => r.src === 'probe' && !okProbe(r)).length,
      rumP50: allRum.v,
      rumN: allRum.n,
      rumMobileP50: mob.v,
      rumDesktopP50: desk.v,
      mobileShare: allRum.n ? Math.round((100 * mob.n) / allRum.n) : null,
      alerting: alerting.map((r) => ({ route: r.route, label: tabLabel(r.route), reason: r.last_reason })),
      lastAlertAt: lastAlert || null
    },
    hourly: {
      probe: hourly.filter((h) => h.src === 'probe').map((h) => ({ hour: h.hour, p95: h.p95, n: h.n })),
      rum: hourly.filter((h) => h.src === 'rum').map((h) => ({ hour: h.hour, p95: h.p95, n: h.n }))
    },
    cfg: { abs: CFG.abs, factor: CFG.factor, cooldownH: CFG.cooldownMs / HOUR }
  };
}

module.exports = {
  CFG,
  TABS,
  routeKey,
  tabLabel,
  percentile,
  validateRumBeacon,
  recordRum,
  flush,
  probeOnce,
  probeAll,
  maintenance,
  detect,
  handleAlerts,
  tick,
  init,
  startTimers,
  stop,
  dashboard,
  fmtMs,
  _state: state
};
