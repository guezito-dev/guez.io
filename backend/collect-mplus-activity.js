#!/usr/bin/env node
/**
 * 2026-10-20 — Aperçu « Activité FR en Mythique+ » (non public, voir AGENTS.md).
 * Collecte légère Raider.io : 1 appel profil par personnage (3 requêtes en parallèle max, ~1,5 req/s, keys du site).
 * Cohorte A = tous les joueurs du classement ALL SPECS actuel (score >= 3000).
 * Cohorte B = échantillon aléatoire (graine fixe) des joueurs qui avaient un score au 27/08 (J+8),
 *             pour mesurer la rétention de tous les niveaux, pas seulement >= 3000.
 * Sortie : data/mplus-activity/rio-runs-<date>.json (compact). Reprise possible (fichier .partial).
 * Usage : node collect-mplus-activity.js [--sample=1000] [--delay=340] [--conc=3] [--limit=N]
 */
"use strict";
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");
const { getRioAccessKeys } = require("../lib/load-api-secrets");
const { realmSlugFromProfileUrl } = require("../lib/realm-slug");

const ROOT = path.join(__dirname, "..");
const OUT_DIR = path.join(ROOT, "data", "mplus-activity");
const HIST = path.join(OUT_DIR, "history");
const SEASON = "season-mn-2";
const arg = (k, d) => { const a = process.argv.find((x) => x.startsWith(`--${k}=`)); return a ? a.split("=")[1] : d; };
const SAMPLE = parseInt(arg("sample", "1000"), 10);
const DELAY = parseInt(arg("delay", "340"), 10);
const LIMIT = parseInt(arg("limit", "0"), 10);
const FIELDS = [
  `mythic_plus_scores_by_season:${SEASON}`,
  "mythic_plus_recent_runs",
  "mythic_plus_best_runs:all",
  "mythic_plus_alternate_runs:all",
  "mythic_plus_weekly_highest_level_runs",
  "mythic_plus_previous_weekly_highest_level_runs"
].join(",");

const keys = getRioAccessKeys();
let ki = 0;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const keyOf = (name, slug) => `${String(name).toLowerCase()}-${slug}`;

function readSnapshot(file) {
  const buf = fs.readFileSync(file);
  const txt = file.endsWith(".gz") ? zlib.gunzipSync(buf).toString("utf8") : buf.toString("utf8");
  const d = JSON.parse(txt);
  return Array.isArray(d) ? d : (d.players || []);
}
function slugOf(row) {
  try { const s = realmSlugFromProfileUrl(row.profile_url || ""); if (s) return s; } catch {}
  return String(row.realm || "").toLowerCase().replace(/\s+/g, "-").replace(/\x27/g, "");
}
// mulberry32 seeded RNG (échantillon reproductible)
function rng(seed) { return () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

function compactRun(r) {
  return { id: r.keystone_run_id, t: r.completed_at, l: r.mythic_level, d: r.short_name, u: r.num_keystone_upgrades || 0 };
}

async function fetchProfile(name, slug) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const url = `https://raider.io/api/v1/characters/profile?region=eu&realm=${encodeURIComponent(slug)}&name=${encodeURIComponent(name)}&fields=${FIELDS}&access_key=${keys[ki++ % keys.length]}`;
    let res;
    try { res = await fetch(url, { signal: AbortSignal.timeout(15000) }); } catch { await sleep(2000 * (attempt + 1)); continue; }
    if (res.status === 429) { await sleep(15000 * (attempt + 1)); continue; }
    if (res.status === 400 || res.status === 404) return { missing: true };
    if (!res.ok) { await sleep(3000 * (attempt + 1)); continue; }
    try { return await res.json(); } catch { await sleep(2000 * (attempt + 1)); continue; }
  }
  return null;
}

(async () => {
  const today = new Date().toISOString().slice(0, 10);
  const outFile = path.join(OUT_DIR, `rio-runs-${today}.json`);
  const partial = outFile + ".partial";
  const current = readSnapshot(path.join(ROOT, "full-leaderboard-all-specs-merged.json"));
  const cohort = new Map();
  for (const r of current) { const s = slugOf(r); cohort.set(keyOf(r.name, s), { name: r.name, realm: r.realm, slug: s, A: 1 }); }
  const aug27 = path.join(HIST, "2026-08-27.json.gz");
  if (SAMPLE > 0 && fs.existsSync(aug27)) {
    const early = readSnapshot(aug27).filter((r) => Number(r.score) > 0);
    const rand = rng(20260820);
    const pool = early.slice();
    for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
    for (const r of pool.slice(0, SAMPLE)) {
      const s = slugOf(r); const k = keyOf(r.name, s);
      const prev = cohort.get(k);
      if (prev) prev.B = 1; else cohort.set(k, { name: r.name, realm: r.realm, slug: s, B: 1 });
    }
  }
  let done = {};
  if (fs.existsSync(partial)) { try { done = JSON.parse(fs.readFileSync(partial, "utf8")).players || {}; } catch {} }
  const list = [...cohort.entries()].filter(([k]) => !done[k]);
  const todo = LIMIT ? list.slice(0, LIMIT) : list;
  console.log(`[mplus-activity] ${new Date().toISOString()} cohort=${cohort.size} already=${Object.keys(done).length} todo=${todo.length} delay=${DELAY}ms`);
  let n = 0, calls = 0, miss = 0, fail = 0;
  const save = () => fs.writeFileSync(partial, JSON.stringify({ season: SEASON, players: done }));
  const CONC = parseInt(arg("conc", "3"), 10);
  let idx = 0;
  async function worker() { while (idx < todo.length) { const item = todo[idx++]; await one(item); } }
  async function one([k, c]) {
    const p = await fetchProfile(c.name, c.slug); calls++;
    if (!p) { fail++; } else if (p.missing) { miss++; done[k] = { n: c.name, r: c.realm, A: c.A || 0, B: c.B || 0, missing: 1 }; }
    else {
      const seen = new Map();
      const add = (arr, tag) => { for (const r of arr || []) { if (!r || !r.keystone_run_id) continue; const x = seen.get(r.keystone_run_id) || compactRun(r); x[tag] = 1; seen.set(r.keystone_run_id, x); } };
      add(p.mythic_plus_recent_runs, "rc"); add(p.mythic_plus_best_runs, "b"); add(p.mythic_plus_alternate_runs, "a");
      add(p.mythic_plus_weekly_highest_level_runs, "w"); add(p.mythic_plus_previous_weekly_highest_level_runs, "pw");
      const season = (p.mythic_plus_scores_by_season || []).find((s) => s.season === SEASON);
      done[k] = {
        n: p.name || c.name, r: p.realm || c.realm, A: c.A || 0, B: c.B || 0,
        c: p.class, s: p.active_spec_name, ro: p.active_spec_role,
        sc: season ? Math.round((season.scores?.all || 0) * 10) / 10 : 0,
        wk: (p.mythic_plus_weekly_highest_level_runs || []).length,
        pwk: (p.mythic_plus_previous_weekly_highest_level_runs || []).length,
        runs: [...seen.values()]
      };
    }
    n++;
    if (n % 100 === 0) { save(); console.log(`[mplus-activity] ${new Date().toISOString()} ${n}/${todo.length} calls=${calls} missing=${miss} failed=${fail}`); }
    await sleep(DELAY);
  }
  await Promise.all(Array.from({ length: CONC }, worker));
  save();
  if (!LIMIT) {
    fs.writeFileSync(outFile, JSON.stringify({ season: SEASON, collectedAt: new Date().toISOString(), seasonStartEu: "2026-08-19T04:00:00Z", sample: SAMPLE, sampleSeed: 20260820, fields: FIELDS, players: done }));
    fs.chmodSync(outFile, 0o644);
    fs.unlinkSync(partial);
  }
  console.log(`[mplus-activity] done ${new Date().toISOString()} calls=${calls} missing=${miss} failed=${fail} -> ${LIMIT ? partial : outFile}`);
})().catch((e) => { console.error("[mplus-activity] fatal", e && e.message); process.exit(1); });
