#!/usr/bin/env node
/**
 * 2026-10-20 — Aperçu « Activité FR en Mythique+ » : agrégats pour /activite-mplus/preview.
 * Aucun appel réseau. Entrées : data/mplus-activity/rio-runs-*.json (dernier), history/*.json.gz,
 * full-leaderboard-all-specs-merged.json. Sortie : data/mplus-activity/aggregate.json.
 * Usage : node build-mplus-activity.js [--snapshot]  (--snapshot : copie d'abord le classement du jour dans history/)
 */
"use strict";
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");
const { resolveClassSpec, classSpecLabel, CLASSES } = require("../lib/class-spec-fr");

const ROOT = path.join(__dirname, "..");
const DIR = path.join(ROOT, "data", "mplus-activity");
const HIST = path.join(DIR, "history");
const MERGED = path.join(ROOT, "full-leaderboard-all-specs-merged.json");
const SEASON_START = Date.parse("2026-08-19T04:00:00Z"); // Raider.io static-data, season-mn-2, eu
const WEEK = 7 * 864e5;
const weekOf = (t) => Math.floor((t - SEASON_START) / WEEK) + 1;
const weekStart = (n) => new Date(SEASON_START + (n - 1) * WEEK).toISOString();

function parisDate(d) {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}
function readJson(file) {
  const buf = fs.readFileSync(file);
  return JSON.parse(file.endsWith(".gz") ? zlib.gunzipSync(buf).toString("utf8") : buf.toString("utf8"));
}
const rows = (d) => (Array.isArray(d) ? d : d.players || []);
const median = (a) => { if (!a.length) return null; const s = a.slice().sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const pct = (n, d) => (d ? Math.round((n / d) * 1000) / 10 : null);
const keyOf = (name, realm) => `${String(name).toLowerCase()}|${String(realm).toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/[^a-z0-9]/g, "")}`;
const maxLevel = (list) => { let m = 0; for (const s of list || []) { const x = parseInt(String(s).replace("+", ""), 10); if (x > m) m = x; } return m || null; };

function snapshotToday() {
  fs.mkdirSync(HIST, { recursive: true });
  const day = parisDate(new Date());
  const out = path.join(HIST, `${day}.json.gz`);
  const compact = rows(readJson(MERGED)).map((r) => ({ name: r.name, realm: r.realm, score: r.score, spec_name: r.spec_name, spec_icon: r.spec_icon, boardId: r.boardId, recent_dungeons: r.recent_dungeons, profile_url: r.profile_url }));
  fs.writeFileSync(out, zlib.gzipSync(JSON.stringify(compact), { level: 9 }));
  console.log(`[mplus-activity] snapshot ${out} (${compact.length})`);
}

function build() {
  const runsFile = fs.readdirSync(DIR).filter((f) => /^rio-runs-\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort().pop();
  if (!runsFile) throw new Error("no rio-runs file");
  const rio = readJson(path.join(DIR, runsFile));
  const collectedAt = Date.parse(rio.collectedAt);
  const nowWeek = weekOf(collectedAt);
  const players = Object.values(rio.players);
  const found = players.filter((p) => !p.missing);
  const A = found.filter((p) => p.A);
  const B = found.filter((p) => p.B);
  const lastRun = (p) => (p.runs || []).reduce((m, r) => Math.max(m, Date.parse(r.t) || 0), 0);

  // --- snapshots (history) ---
  const snaps = fs.readdirSync(HIST).filter((f) => /^\d{4}-\d{2}-\d{2}\.json\.gz$/.test(f)).sort().map((f) => {
    const day = f.slice(0, 10);
    const list = rows(readJson(path.join(HIST, f)));
    const sc = list.map((r) => Number(r.score) || 0).filter((s) => s > 0);
    const minScore = sc.length ? Math.min(...sc) : 0;
    const th = {};
    for (const t of [2000, 2500, 3000, 3500, 4000]) th[t] = minScore > t + 1 ? null : sc.filter((s) => s >= t).length; // null = seuil non couvert par ce fichier
    return { day, week: weekOf(Date.parse(day + "T12:00:00Z")), tracked: sc.length, minScore: Math.round(minScore), th, list };
  });
  const aug27 = snaps.find((s) => s.day === "2026-08-27");
  const aug27ByKey = new Map((aug27 ? aug27.list : []).map((r) => [keyOf(r.name, r.realm), r]));

  // --- retention (cohort B = échantillon des joueurs avec un score au 27/08) ---
  const retention = [];
  for (let w = 1; w <= nowWeek; w++) {
    const ws = SEASON_START + (w - 1) * WEEK;
    retention.push({
      week: w, start: weekStart(w),
      B: pct(B.filter((p) => lastRun(p) >= ws).length, B.length),
      A: pct(A.filter((p) => lastRun(p) >= ws).length, A.length)
    });
  }
  // --- exact weekly activity (champs hebdo Raider.io) ---
  const weekly = {
    thisWeek: nowWeek, lastWeek: nowWeek - 1,
    A: { n: A.length, active: A.filter((p) => p.wk > 0).length, activeLast: A.filter((p) => p.pwk > 0).length },
    B: { n: B.length, active: B.filter((p) => p.wk > 0).length, activeLast: B.filter((p) => p.pwk > 0).length }
  };
  const idsW = new Map(), idsPW = new Map();
  for (const p of A) for (const r of p.runs || []) { if (r.w) idsW.set(r.id, r); if (r.pw) idsPW.set(r.id, r); }
  weekly.runsThisWeek = idsW.size; weekly.runsLastWeek = idsPW.size;
  weekly.capped = { thisWeek: A.filter((p) => p.wk >= 10).length, lastWeek: A.filter((p) => p.pwk >= 10).length };

  // --- dernière clé jouée ---
  const buckets = [["24 h", 1], ["1 à 3 jours", 3], ["3 à 7 jours", 7], ["1 à 2 semaines", 14], ["2 à 4 semaines", 28], ["1 à 2 mois", 61], ["Plus de 2 mois", Infinity]];
  const lastBuckets = (list) => {
    const out = buckets.map(([label]) => ({ label, n: 0 }));
    for (const p of list) {
      const lr = lastRun(p); if (!lr) { out[out.length - 1].n++; continue; }
      const days = (collectedAt - lr) / 864e5;
      const i = buckets.findIndex(([, d]) => days < d); out[i].n++;
    }
    return out.map((b) => ({ ...b, pct: pct(b.n, list.length) }));
  };

  // --- scores : même échantillon, 27/08 vs aujourd'hui ---
  const paired = [];
  for (const p of B) { const r = aug27ByKey.get(keyOf(p.n, p.r)); if (r) paired.push({ before: Number(r.score) || 0, now: p.sc || 0, keyBefore: maxLevel(r.recent_dungeons), keyNow: maxLevel((p.runs || []).filter((x) => x.rc).sort((a, b) => Date.parse(b.t) - Date.parse(a.t)).slice(0, 5).map((x) => x.l)) }); }
  const BIN = 250, MAXS = 4500;
  const hist = (vals) => { const h = Array.from({ length: MAXS / BIN }, (_, i) => ({ from: i * BIN, n: 0 })); for (const v of vals) { const i = Math.min(h.length - 1, Math.max(0, Math.floor(v / BIN))); h[i].n++; } return h; };
  const scoreCompare = {
    n: paired.length,
    before: { median: median(paired.map((x) => x.before)), hist: hist(paired.map((x) => x.before)) },
    now: { median: median(paired.map((x) => x.now)), hist: hist(paired.map((x) => x.now)) },
    above3000: { before: paired.filter((x) => x.before >= 3000).length, now: paired.filter((x) => x.now >= 3000).length },
    gained: paired.filter((x) => x.now > x.before + 0.5).length
  };
  // niveaux de clé (même échantillon, plus haute des 5 dernières clés)
  const lvlHist = (vals) => { const m = {}; for (const v of vals) if (v) m[v] = (m[v] || 0) + 1; return m; };
  const keyCompare = {
    before: { median: median(paired.map((x) => x.keyBefore).filter(Boolean)), hist: lvlHist(paired.map((x) => x.keyBefore)) },
    now: { median: median(paired.map((x) => x.keyNow).filter(Boolean)), hist: lvlHist(paired.map((x) => x.keyNow)) }
  };

  // --- cette semaine (cohorte A) : niveaux, donjons, plus hautes clés ---
  const levelsThisWeek = {}; const dungeons = {};
  for (const r of idsW.values()) {
    levelsThisWeek[r.l] = (levelsThisWeek[r.l] || 0) + 1;
    const d = dungeons[r.d] || (dungeons[r.d] = { abbr: r.d, runs: 0, timed: 0, levels: [] });
    d.runs++; if (r.u > 0) d.timed++; d.levels.push(r.l);
  }
  const dungeonsThisWeek = Object.values(dungeons).map((d) => ({ abbr: d.abbr, runs: d.runs, timedPct: pct(d.timed, d.runs), medianLevel: median(d.levels), maxLevel: Math.max(...d.levels) })).sort((a, b) => b.runs - a.runs);
  // plus hautes clés timed cette semaine : regroupe les joueurs FR par run
  const merged = rows(readJson(MERGED));
  const mergedByKey = new Map(merged.map((r) => [keyOf(r.name, r.realm), r]));
  const runPlayers = new Map();
  for (const p of A) for (const r of p.runs || []) {
    if (!r.w || !(r.u > 0)) continue;
    const e = runPlayers.get(r.id) || { id: r.id, level: r.l, dungeon: r.d, t: r.t, upgrades: r.u, players: [] };
    const row = mergedByKey.get(keyOf(p.n, p.r));
    const cs = row ? resolveClassSpec(row) : null;
    e.players.push({ name: p.n, realm: p.r, color: cs ? cs.color : "#f4f4f5", score: p.sc });
    runPlayers.set(r.id, e);
  }
  // une ligne par run, en sautant les runs dont tous les joueurs FR sont déjà affichés (8 lignes max)
  const shown = new Set(); const topKeys = [];
  for (const r of [...runPlayers.values()].sort((a, b) => b.level - a.level || b.upgrades - a.upgrades || b.players.length - a.players.length || Date.parse(a.t) - Date.parse(b.t))) {
    if (r.players.every((pl) => shown.has(keyOf(pl.name, pl.realm)))) continue;
    r.players.sort((x, y) => (y.score || 0) - (x.score || 0));
    r.players.forEach((pl) => shown.add(keyOf(pl.name, pl.realm)));
    topKeys.push(r); if (topKeys.length >= 8) break;
  }

  // --- meilleurs runs actuels : semaine de réalisation (cohorte A) ---
  const bestByWeek = Array.from({ length: nowWeek }, (_, i) => ({ week: i + 1, n: 0 }));
  let bestTotal = 0;
  for (const p of A) for (const r of p.runs || []) { if (!r.b) continue; const w = weekOf(Date.parse(r.t)); if (w >= 1 && w <= nowWeek) { bestByWeek[w - 1].n++; bestTotal++; } }
  bestByWeek.forEach((b) => { b.pct = pct(b.n, bestTotal); });

  // --- classes / spés : classement actuel (>= 3000) vs 27/08 (même nombre de joueurs, meilleurs scores) ---
  const specCount = (list) => { const m = new Map(); for (const r of list) { const cs = resolveClassSpec(r); if (!cs) continue; const label = classSpecLabel(r, "fr"); const k = `${cs.classSlug}:${cs.specSlug || ""}`; const e = m.get(k) || { key: k, label, cls: cs.classSlug, color: cs.color, n: 0 }; e.n++; m.set(k, e); } return m; };
  const nowSpecs = specCount(merged);
  const earlyTop = aug27 ? aug27.list.filter((r) => Number(r.score) > 0).sort((a, b) => b.score - a.score).slice(0, merged.length) : [];
  const earlySpecs = specCount(earlyTop);
  const specs = [...nowSpecs.values()].map((e) => ({ ...e, pct: pct(e.n, merged.length), pctBefore: earlySpecs.get(e.key) ? pct(earlySpecs.get(e.key).n, earlyTop.length) : 0 })).sort((a, b) => b.n - a.n);
  const classTotals = {};
  for (const s of specs) { const c = classTotals[s.cls] || (classTotals[s.cls] = { cls: s.cls, label: CLASSES[s.cls].fr, color: s.color, n: 0 }); c.n += s.n; }
  const classes = Object.values(classTotals).map((c) => ({ ...c, pct: pct(c.n, merged.length) })).sort((a, b) => b.n - a.n);

  const mergedScores = merged.map((r) => Number(r.score) || 0);
  const out = {
    version: 1,
    generatedAt: new Date().toISOString(),
    collectedAt: rio.collectedAt,
    runsFile,
    season: { slug: rio.season, startEu: new Date(SEASON_START).toISOString(), week: nowWeek, weekStart: weekStart(nowWeek), weekEnd: weekStart(nowWeek + 1) },
    cohorts: { A: A.length, B: B.length, sampleTarget: rio.sample, sampleSeed: rio.sampleSeed, missing: players.length - found.length, aug27Total: aug27 ? aug27.list.filter((r) => Number(r.score) > 0).length : null },
    leaderboard: { n: merged.length, median: median(mergedScores), max: Math.max(...mergedScores), updatedAt: fs.statSync(MERGED).mtime.toISOString() },
    snapshots: snaps.map(({ list, ...s }) => s),
    retention, weekly,
    lastRun: { A: lastBuckets(A), B: lastBuckets(B) },
    scoreCompare, keyCompare,
    levelsThisWeek, dungeonsThisWeek, topKeys,
    bestByWeek, specs, classes
  };
  const tmp = path.join(DIR, "aggregate.json.tmp");
  fs.writeFileSync(tmp, JSON.stringify(out));
  fs.renameSync(tmp, path.join(DIR, "aggregate.json"));
  console.log(`[mplus-activity] aggregate ok A=${A.length} B=${B.length} week=${nowWeek} runsW=${idsW.size} paired=${paired.length}`);
}

if (process.argv.includes("--snapshot")) snapshotToday();
build();
