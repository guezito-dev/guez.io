#!/usr/bin/env node
/**
 * 2026-10-20 — APERÇU uniquement : brouillon du récap hebdo Mythique+ FR (format article news).
 * Aucun appel réseau, aucun LLM : gabarit déterministe à partir de data/mplus-activity/aggregate.json
 * et des relevés history/*.json.gz. Sortie : data/mplus-activity/recap-preview.json (mode 600).
 * N'écrit JAMAIS dans data/wow-news.json, ne publie rien, ne notifie personne.
 * Affiché seulement à l'admin : /admin/previews/recap-mplus (server/admin-previews.js).
 */
"use strict";
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");
const { resolveClassSpec, classSpecLabel } = require("../lib/class-spec-fr");
const { SEASON_MN_2_DUNGEONS } = require("../lib/dungeon-display");
const { playerPagePath } = require("../lib/player-profile");

const DIR = path.join(__dirname, "..", "data", "mplus-activity");
const HIST = path.join(DIR, "history");
const OUT = path.join(DIR, "recap-preview.json");
const MIN_SPEC_N = 15; // pas de « spé en hausse » sur moins de 15 joueurs

const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const nf0 = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 });
const n0 = (v) => (v == null ? "?" : nf0.format(v)).replace(/\u202f/g, "\u00a0");
const p1 = (v) => (v == null ? "?" : `${nf1.format(v)}\u00a0%`);
const pts = (v) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${nf1.format(Math.abs(v))}\u00a0pt`;
const dDay = (iso) => new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", day: "numeric", month: "long" }).format(new Date(iso));
const dShort = (iso) => new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", day: "2-digit", month: "2-digit" }).format(new Date(iso));
const readJson = (f) => { const b = fs.readFileSync(f); return JSON.parse(f.endsWith(".gz") ? zlib.gunzipSync(b).toString("utf8") : b.toString("utf8")); };
const rows = (d) => (Array.isArray(d) ? d : d.players || []);

const byAbbr = {};
for (const [name, m] of Object.entries(SEASON_MN_2_DUNGEONS)) byAbbr[m.abbr] = { name, ...m };
const dName = (a) => (byAbbr[a] ? byAbbr[a].name : a);
// même icône que le reste du site (lib/dungeon-display, cdn.raiderio.net), même taille que /stats/activite-mplus
const dCell = (a) => `<span class="news-recap-dg">${byAbbr[a] && byAbbr[a].icon ? `<img class="news-recap-dg__icon" src="${esc(byAbbr[a].icon)}" alt="" width="22" height="22" decoding="async">` : ""}<span>${esc(dName(a))}</span></span>`;
const realmSlug = (r) => String(r || "").toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/'/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const playerLink = (pl) => `<a href="${esc(playerPagePath(pl.name, realmSlug(pl.realm)))}" style="color:${esc(pl.color || "#f4f4f5")};font-weight:600">${esc(pl.name)}</a>`;
const table = (head, body) => `<div class="news-table-wrap"><table class="news-table news-table--recap"><thead><tr>${head.map((h, i) => `<th${i && /^(Clés|Joueurs|Part|Écart|Médiane|Max|Timées)$/.test(h) ? ' class="n"' : ''}>${h}</th>`).join("")}</tr></thead><tbody>${body.map((r) => `<tr>${r.map((c, i) => `<td${i && /^(Clés|Joueurs|Part|Écart|Médiane|Max|Timées)$/.test(head[i]) ? ' class="n"' : ''}>${c}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;

function specShares(list) {
  const m = new Map(); let total = 0;
  for (const r of list) {
    if (!(Number(r.score) >= 3000)) continue;
    const cs = resolveClassSpec(r); if (!cs) continue;
    total++;
    const k = `${cs.classSlug}:${cs.specSlug || ""}`;
    const e = m.get(k) || { key: k, label: classSpecLabel(r, "fr"), color: cs.color, n: 0 };
    e.n++; m.set(k, e);
  }
  for (const e of m.values()) e.pct = total ? (e.n / total) * 100 : 0;
  return { m, total };
}

function build() {
  const agg = readJson(path.join(DIR, "aggregate.json"));
  const wk = agg.weekly, season = agg.season;
  // relevés : le plus récent et celui d'au moins 6 jours avant (comparaison des spés à 3000+)
  const days = fs.readdirSync(HIST).filter((f) => /^\d{4}-\d{2}-\d{2}\.json\.gz$/.test(f)).sort();
  const lastF = days[days.length - 1];
  const lastDay = lastF.slice(0, 10);
  const prevF = days.filter((f) => Date.parse(f.slice(0, 10)) <= Date.parse(lastDay) - 6 * 864e5).pop();
  const now = specShares(rows(readJson(path.join(HIST, lastF))));
  const prev = prevF ? specShares(rows(readJson(path.join(HIST, prevF)))) : null;
  const prevDay = prevF ? prevF.slice(0, 10) : null;

  const moves = prev ? [...now.m.values()].filter((e) => e.n >= MIN_SPEC_N || (prev.m.get(e.key) || {}).n >= MIN_SPEC_N).map((e) => {
    const b = prev.m.get(e.key) || { n: 0, pct: 0 };
    return { ...e, nBefore: b.n, pctBefore: b.pct, diff: e.pct - b.pct };
  }) : [];
  const up = moves.filter((e) => e.diff > 0.05).sort((a, b) => b.diff - a.diff).slice(0, 5);
  const down = moves.filter((e) => e.diff < -0.05).sort((a, b) => a.diff - b.diff).slice(0, 3);
  const topSpecs = [...now.m.values()].sort((a, b) => b.n - a.n).slice(0, 3);

  const top = agg.topKeys || [];
  const runsDiff = wk.runsLastWeek ? ((wk.runsThisWeek - wk.runsLastWeek) / wk.runsLastWeek) * 100 : null;
  const activeDiff = wk.A.activeLast ? ((wk.A.active - wk.A.activeLast) / wk.A.activeLast) * 100 : null;
  const bPct = wk.B.n ? (wk.B.active / wk.B.n) * 100 : null;
  const dungeons = agg.dungeonsThisWeek || [];
  const lv = Object.entries(agg.levelsThisWeek || {}).flatMap(([l, n]) => Array(n).fill(Number(l))).sort((a, b) => a - b);
  const lvMedian = lv.length ? lv[lv.length >> 1] : null;
  const timedAll = dungeons.reduce((s, d) => s + d.runs * (d.timedPct || 0), 0) / (wk.runsThisWeek || 1);
  const collected = agg.collectedAt;
  const inProgress = Date.parse(collected) < Date.parse(season.weekEnd);
  const signed = (v) => (v == null ? "?" : `${v > 0 ? "+" : v < 0 ? "−" : ""}${nf1.format(Math.abs(v))}\u00a0%`);

  const parts = [];
  parts.push(`<p>Chaque semaine, guez.io fait le point sur les joueurs français du classement M+. Chiffres relevés sur Raider.io le ${esc(dDay(collected))} pour la semaine ${season.week} de la saison 2 de Midnight${inProgress ? `, quelques heures avant le reset du ${esc(dDay(season.weekEnd))}` : ""}.</p>`);

  parts.push(`<h2 id="activite">L’activité en chiffres</h2>`);
  parts.push(`<ul><li><strong>${n0(wk.A.active)}</strong> joueurs à 3000 et plus ont joué au moins une clé cette semaine, sur ${n0(wk.A.n)} suivis (${n0(wk.A.activeLast)} la semaine ${wk.lastWeek}, ${signed(activeDiff)}).</li>`
    + `<li>Ils ont joué au moins <strong>${n0(wk.runsThisWeek)}</strong> clés, contre ${n0(wk.runsLastWeek)} la semaine précédente (${signed(runsDiff)}).</li>`
    + `<li>Clé médiane : <strong>+${n0(lvMedian)}</strong>, et ${p1(timedAll)} des clés ont été timées.</li>`
    + `<li>Parmi les joueurs qui avaient un score dès la première semaine (échantillon de ${n0(wk.B.n)}), <strong>${p1(bPct)}</strong> jouent encore.</li></ul>`);

  if (top.length) {
    parts.push(`<h2 id="cles">Les plus hautes clés timées</h2>`);
    parts.push(table(["Clé", "Donjon", "Date", "Joueurs FR"], top.slice(0, 8).map((r) => [`<strong>+${r.level}</strong>`, esc(dName(r.dungeon)), esc(dShort(r.t)), r.players.map(playerLink).join(", ")])));
  }

  parts.push(`<h2 id="specs">Les spés du moment</h2>`);
  parts.push(`<p>Les spés les plus jouées à 3000 et plus : ${topSpecs.map((s) => `<strong style="color:${esc(s.color)}">${esc(s.label)}</strong> (${p1(s.pct)})`).join(", ")}.</p>`);
  if (prev && (up.length || down.length)) {
    const row = (e) => [`<strong style="color:${esc(e.color)}">${esc(e.label)}</strong>`, n0(e.n), p1(e.pct), esc(pts(e.diff))];
    if (up.length) { parts.push(`<h3 id="specs-hausse">En hausse depuis le ${esc(dDay(prevDay + "T12:00:00Z"))}</h3>`); parts.push(table(["Spé", "Joueurs", "Part", "Écart"], up.map(row))); }
    if (down.length) { parts.push(`<h3 id="specs-baisse">En baisse</h3>`); parts.push(table(["Spé", "Joueurs", "Part", "Écart"], down.map(row))); }
    parts.push(`<p>Part de chaque spé parmi les joueurs FR à 3000 et plus (${n0(now.total)} le ${esc(dDay(lastDay + "T12:00:00Z"))}, ${n0(prev.total)} le ${esc(dDay(prevDay + "T12:00:00Z"))}), spé active sur Raider.io. Seules les spés jouées par au moins ${MIN_SPEC_N} joueurs sont comparées.</p>`);
  } else {
    parts.push(`<p>Pas encore de relevé d’au moins 6 jours plus ancien pour comparer les spés.</p>`);
  }

  if (dungeons.length) {
    parts.push(`<h2 id="donjons">Les donjons de la semaine</h2>`);
    parts.push(table(["Donjon", "Clés", "Médiane", "Max", "Timées"], dungeons.map((d) => [dCell(d.abbr), n0(d.runs), `+${n0(d.medianLevel)}`, `+${n0(d.maxLevel)}`, p1(d.timedPct)])));
  }

  parts.push(`<h2 id="methode">D’où viennent ces chiffres</h2>`);
  parts.push(`<p>Joueurs français suivis par le classement guez.io, profils Raider.io relevés une fois par semaine. Raider.io ne donne que les 10 plus hautes clés de la semaine et les 10 dernières de chaque joueur : le nombre de clés est donc un minimum (${n0(wk.capped.thisWeek)} joueurs ont atteint ce plafond cette semaine). Les autres ne sont pas comptées.</p>`);

  const bodyHtmlFr = parts.join("\n");
  const headingsFr = [...bodyHtmlFr.matchAll(/<(h[23]) id="([^"]+)">([^<]+)<\/\1>/g)].map((m) => ({ id: m[2], level: m[1] === "h2" ? 2 : 3, text: m[3] }));
  const cover = top[0] && byAbbr[top[0].dungeon] ? byAbbr[top[0].dungeon].backgroundImageUrl : null;
  const article = {
    id: `recap-mplus-s2-w${season.week}`,
    preview: true,
    previewOnly: "Brouillon non publié. Ne jamais copier dans data/wow-news.json sans accord.",
    titleFr: `Mythique+ FR : le bilan de la semaine ${season.week}`,
    summaryFr: `${n0(wk.A.active)} joueurs actifs à 3000 et plus, au moins ${n0(wk.runsThisWeek)} clés, ${top[0] ? `une +${top[0].level} ${dName(top[0].dungeon)} en haut du tableau` : "pas de clé timée relevée"}.`,
    bodyHtmlFr, headingsFr,
    channel: "mplus",
    categories: [],
    image: cover,
    url: null,
    publishedAt: new Date().toISOString(),
    sources: { aggregate: agg.generatedAt, collectedAt: collected, specsNow: lastDay, specsBefore: prevDay },
    generatedAt: new Date().toISOString()
  };
  const tmp = OUT + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(article), { mode: 0o660 });
  fs.renameSync(tmp, OUT);
  fs.chmodSync(OUT, 0o660);
  console.log(`[mplus-recap] preview ok ${article.id} up=${up.length} down=${down.length} specsBefore=${prevDay}`);
}

build();
