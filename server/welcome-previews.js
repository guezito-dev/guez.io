/**
 * 2026-10-08 : propositions de page welcome (APERÇUS, non indexés, hors menu / sitemap).
 * Routes publiques (sans compte) : /welcome/previews, /welcome/v1, /welcome/v2, /welcome/v3, /welcome/v4.
 * La vraie welcome (modal de première visite + /welcome admin) n'est pas modifiée.
 * Données réelles du site : full-leaderboard-all-specs-merged.json, cutoffs EU Raider.io (cache lib/rio-score),
 * résumé Twitch FR, news Wowhead publiées. Captures réelles : /assets/welcome-previews/*.jpg.
 * Aucun script inline : la page n'ajoute aucun JS (seulement celui du shell du site).
 */
const fs = require('fs');
const path = require('path');
const {
  escapeHtml,
  renderSiteHeader,
  renderSiteFooterWrapped,
  SITE_PAGE_SHELL,
  AUTH_LINK_CSS,
  SITE_LOGO_CSS,
  SITE_FOOTER_CSS,
  FAVICON_LINK,
  ACTIVITY_NOTIFICATIONS_CSS,
  renderClientAuthScript,
  renderSitePageHead
} = require('./nav');
const { issueCsrfToken, csrfField } = require('./security');
const { localTimeTag, LOCAL_DATETIME_SCRIPT } = require('../lib/datetime-markup');
const { fetchRioScoreTiers, fetchSeasonCutoffs, getTop01CutoffScore, getTop1CutoffScore, rioScoreColor } = require('../lib/rio-score');
const { playerPagePath } = require('../lib/player-profile');
const { classSpecLabel, resolveClassSpec } = require('../lib/class-spec-fr');

const SHOTS_V = '20261009'; // 2026-10-09 : player.jpg recadrée depuis /demo (Xursh)
const SHOT_H = { leaderboard: 752, player: 705, twitch: 705, lfg: 705, news: 752, watchlist: 493 };
const CLASS_BY_SLUG = [
  ['death-knight', '#C41E3A', 'Chevalier de la mort'], ['demon-hunter', '#A330C9', 'Chasseur de démons'],
  ['warrior', '#C69B6D', 'Guerrier'], ['paladin', '#F48CBA', 'Paladin'], ['hunter', '#AAD372', 'Chasseur'],
  ['rogue', '#FFF468', 'Voleur'], ['priest', '#FFFFFF', 'Prêtre'], ['shaman', '#0070DD', 'Chaman'],
  ['mage', '#3FC7EB', 'Mage'], ['warlock', '#8788EE', 'Démoniste'], ['monk', '#00FF98', 'Moine'],
  ['druid', '#FF7C0A', 'Druide'], ['evoker', '#33937F', 'Évocateur']
];
const BOARD_PREFIX = { dk: 'death-knight', dh: 'demon-hunter' };

function classFor(entry) {
  const icon = String(entry?.spec_icon || '');
  const m = icon.match(/class-icons\/([a-z-]+)-class-icon/);
  const key = m ? m[1] : '';
  for (const [slug, color, label] of CLASS_BY_SLUG) {
    if (key.startsWith(slug + '-')) return { slug, color, label };
  }
  const prefix = String(entry?.boardId || '').split('-')[0];
  const slug = BOARD_PREFIX[prefix] || prefix;
  const hit = CLASS_BY_SLUG.find((c) => c[0] === slug);
  if (hit) return { slug, color: hit[1], label: hit[2] };
  const r = resolveClassSpec(entry); // ex. icône absente + board « all-specs-other » : classe déduite de la spé
  const viaSpec = r ? CLASS_BY_SLUG.find((c) => c[0] === r.classSlug) : null;
  return viaSpec ? { slug: viaSpec[0], color: viaSpec[1], label: viaSpec[2] } : { slug: 'unknown', color: '#f4f4f5', label: '' };
}

const SPEC_FR = {
  Restoration: 'Restauration', Holy: 'Sacré', Protection: 'Protection', Retribution: 'Vindicte', Discipline: 'Discipline',
  Shadow: 'Ombre', Assassination: 'Assassinat', Outlaw: 'Hors-la-loi', Subtlety: 'Finesse', Elemental: 'Élémentaire',
  Enhancement: 'Amélioration', Arcane: 'Arcanes', Fire: 'Feu', Frost: 'Givre', Affliction: 'Affliction',
  Demonology: 'Démonologie', Destruction: 'Destruction', Brewmaster: 'Maître brasseur', Windwalker: 'Marche-vent',
  Mistweaver: 'Tisse-brume', Balance: 'Équilibre', Feral: 'Farouche', Guardian: 'Gardien', Blood: 'Sang',
  Unholy: 'Impie', Havoc: 'Dévastation', Vengeance: 'Vengeance', Devourer: 'Dévoreur', Devastation: 'Dévastation',
  Preservation: 'Préservation', Augmentation: 'Augmentation', 'Beast Mastery': 'Maîtrise des bêtes',
  Marksmanship: 'Précision', Survival: 'Survie', Arms: 'Armes', Fury: 'Fureur'
};

let lbCache = { mtimeMs: 0, data: null };
function loadLeaderboard(ROOT) {
  const file = path.join(ROOT, 'full-leaderboard-all-specs-merged.json');
  try {
    const st = fs.statSync(file);
    if (lbCache.data && lbCache.mtimeMs === st.mtimeMs) return lbCache;
    const rows = JSON.parse(fs.readFileSync(file, 'utf8'));
    lbCache = { mtimeMs: st.mtimeMs, data: Array.isArray(rows) ? rows : [] };
  } catch {
    if (!lbCache.data) lbCache = { mtimeMs: 0, data: [] };
  }
  return lbCache;
}

function loadNews(limit = 4) {
  try {
    const { loadWowNewsStore, isArticlePublicReady } = require('../lib/wow-news-store');
    const store = loadWowNewsStore();
    const ready = (store.articles || []).filter((a) => !a.skipped && isArticlePublicReady(a));
    ready.sort((a, b) => Date.parse(b.publishedAt || 0) - Date.parse(a.publishedAt || 0));
    return { count: ready.length, items: ready.slice(0, limit) };
  } catch {
    return { count: 0, items: [] };
  }
}

async function withTimeout(promise, ms, fallback) {
  let t;
  const timer = new Promise((resolve) => { t = setTimeout(() => resolve(fallback), ms); });
  try { return await Promise.race([promise.catch(() => fallback), timer]); } finally { clearTimeout(t); }
}

async function collectData({ ROOT, twitchLiveClientPayload }) {
  const lb = loadLeaderboard(ROOT);
  const rows = lb.data || [];
  const [tiers, cutoffs] = await Promise.all([
    withTimeout(fetchRioScoreTiers(), 2500, null),
    withTimeout(fetchSeasonCutoffs('eu'), 2500, null)
  ]);
  const top01 = cutoffs ? getTop01CutoffScore(cutoffs) : null;
  const top1 = cutoffs ? getTop1CutoffScore(cutoffs) : null;
  const color = (s) => (tiers ? rioScoreColor(s, tiers) : '#f4f4f5');
  const players = rows.map((r) => ({
    name: r.name, realm: r.realm, score: Number(r.score) || 0, euRank: r.euRank, rank: r.rank,
    spec: SPEC_FR[r.spec_name] || r.spec_name || '', icon: r.spec_icon || '', cls: classFor(r),
    // 2026-10-09 : « Classe Spé » (FR, ex. « Chaman Restauration ») et « Spec Class » (EN), lib/class-spec-fr.js
    label: classSpecLabel(r, 'fr'), labelEn: classSpecLabel(r, 'en'),
    href: (() => { try { return playerPagePath(r.name, r.realm); } catch { return '/'; } })()
  }));
  const realms = {};
  for (const p of players) realms[p.realm] = (realms[p.realm] || 0) + 1;
  const topRealm = Object.entries(realms).sort((a, b) => b[1] - a[1])[0] || ['', 0];
  let twitch = null;
  try { twitch = typeof twitchLiveClientPayload === 'function' ? twitchLiveClientPayload('fr') : null; } catch { twitch = null; }
  const live = (twitch?.liveEntries || []).slice().sort((a, b) => (b.viewersCount || 0) - (a.viewersCount || 0)).slice(0, 6).map((e) => {
    const ch = (e.characters || []).slice().sort((a, b) => (b.score || 0) - (a.score || 0))[0] || {};
    return { handle: e.handle, viewers: Number(e.viewersCount) || 0, name: ch.name || e.handle, score: Number(ch.score) || 0, icon: ch.spec_icon || '', cls: classFor(ch) };
  });
  return {
    players,
    top: players.slice(0, 10),
    total: players.length,
    above01: top01 ? players.filter((p) => p.score >= top01).length : null,
    above1: top1 ? players.filter((p) => p.score >= top1).length : null,
    top01, top1, color,
    topRealm: { name: topRealm[0], count: topRealm[1] },
    realmCount: Object.keys(realms).length,
    updatedAt: lb.mtimeMs ? new Date(lb.mtimeMs).toISOString() : null,
    liveCount: Number(twitch?.liveCount) || 0,
    live,
    news: loadNews(4)
  };
}

const parisTime = (iso) => new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
const fmt = (n) => (n == null ? '–' : Number(n).toFixed(1));
const int = (n) => (n == null ? '–' : Number(n).toLocaleString('fr-FR').replace(/\u202f|\u00a0/g, ' '));
const e = escapeHtml;

/* ---------- CSS commun ---------- */
const BASE_CSS = `
  body { background: #0e0e10; }
  .wp { color: #f4f4f5; font-size: 15px; line-height: 1.6; }
  .wp *, .wp *::before, .wp *::after { border-radius: 0 !important; box-shadow: none !important; }
  .wp a { color: inherit; text-decoration: none; }
  .wp a:hover { color: #ff8000; }
  .wp a:focus-visible, .wp button:focus-visible { outline: 1px solid #ff8000; outline-offset: 2px; }
  .wp-num { font-variant-numeric: tabular-nums; }
  .wp-muted { color: #a1a1aa; }
  .wp-dim { color: #71717a; }
  .wp-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 0.35rem 1rem; margin: 0 0 2rem; padding: 0.5rem 0.75rem; border: 1px solid #1a1a1e; font-size: 12.5px; color: #71717a; }
  .wp-bar nav { display: flex; gap: 0.15rem; }
  .wp-bar nav a { padding: 0.15rem 0.5rem; color: #a1a1aa; border: 1px solid transparent; }
  .wp-bar nav a[aria-current="page"] { color: #ff8000; border-color: #ff8000; }
  .wp-bar .wp-bar__all { margin-left: auto; color: #a1a1aa; }
  .wp-btn { display: inline-flex; align-items: center; min-height: 44px; padding: 0 1.15rem; border: 1px solid #f4f4f5; color: #f4f4f5; font-weight: 600; font-size: 15px; }
  .wp a.wp-btn:hover { border-color: #ff8000; color: #ff8000; }
  .wp-account { font-size: 13.5px; color: #71717a; max-width: 62ch; }
  .wp-account a { color: #d4d4d8; border-bottom: 1px solid #3f3f46; }
  .wp-account a:hover { border-bottom-color: #ff8000; }
  .wp-spec { width: 22px; height: 22px; flex: 0 0 22px; display: inline-block; border: 1px solid #1a1a1e; background: #18181b; object-fit: cover; }
  .wp-signoff { margin-top: 3rem; padding-top: 1.25rem; border-top: 1px solid #1a1a1e; font-size: 14px; color: #a1a1aa; }
  @media (prefers-reduced-motion: reduce) { .wp * { transition: none !important; animation: none !important; } }
`;

const PITCH_REST = 'Chaque joueur a son profil avec ses runs, son stuff et ses logs WCL. Tu peux aussi voir quels streamers FR sont en live, suivre des joueurs avec la watchlist, lire les news WoW en français et trouver tous les liens utiles.';
const SIGNOFF = 'Totalement gratuit, réalisé par un joueur passionné, pour la communauté.';

function accountLine(user) {
  if (user) return '';
  return `<p class="wp-account">Avec un compte gratuit : ta watchlist privée, tes horaires LFG et tes favoris. <a href="/register">Créer un compte</a></p>`;
}

const VERSIONS = [
  { id: 'v1', title: 'Éditoriale', line: 'Grand titre, règle des cutoffs EU en direct (1 %, 0,1 %, #1 FR), puis une grille des fonctionnalités avec une donnée réelle par case.' },
  { id: 'v2', title: 'Les données d’abord', line: 'Le top 10 toutes spés en direct (icône de spé, couleur de classe, score Raider.io) sert de hero ; les fonctionnalités en liste compacte.' },
  { id: 'v3', title: 'Visite guidée', line: 'Sections alternées avec de vraies captures de /, /demo (profil), /twitch, /lfg, /news et /watchlist.' },
  { id: 'v4', title: 'Tableau de bord', line: 'Look terminal : tuiles de stats (joueurs FR classés, cutoffs, streamers live, news, dernière mise à jour), live et news en flux.' }
];

function previewBar(active) {
  const links = VERSIONS.map((v) => `<a href="/welcome/${v.id}"${v.id === active ? ' aria-current="page"' : ''}>${v.id}</a>`).join('');
  const v = VERSIONS.find((x) => x.id === active);
  return `<div class="wp-bar" role="note"><span>Aperçu welcome${v ? ` : ${e(v.title)}` : ''}</span><nav aria-label="Propositions">${links}</nav><a class="wp-bar__all" href="/welcome/previews">Toutes les propositions</a></div>`;
}

const FEATURES = (d) => [
  { href: '/', name: 'Classement', text: 'Le leaderboard M+ des joueurs français par spé, actualisé toutes les heures.', data: d.top[0] ? `#1 ${d.top[0].name}, ${fmt(d.top[0].score)}` : '' },
  { href: '/demo', name: 'Profils', text: 'Runs, stuff et logs WCL de chaque joueur classé.', data: 'Exemple : le profil de démo' },
  { href: '/twitch', name: 'Twitch', text: 'Les streamers FR en live, filtrés par spé et par score.', data: `${d.liveCount} en live maintenant` },
  { href: '/watchlist', name: 'Watchlist', text: 'Suis des joueurs et vois leurs dernières clés.', data: 'Privée, avec un compte' },
  { href: '/news', name: 'News', text: 'Les news Wowhead traduites en français.', data: d.news.items[0] ? d.news.items[0].titleFr || d.news.items[0].titleEn : '' },
  { href: '/lfg', name: 'LFG', text: 'Publie tes horaires et trouve un groupe.', data: 'Horaires visibles par tous' },
  { href: '/links', name: 'Liens', text: 'Tous les liens utiles au même endroit.', data: 'Outils, guides, addons' }
];

function specImg(icon, alt = '') {
  return icon ? `<img class="wp-spec" src="${e(icon)}" alt="${e(alt)}" width="22" height="22" loading="lazy" decoding="async">` : '<span class="wp-spec" aria-hidden="true"></span>';
}
function playerName(p) {
  return `<a href="${e(p.href)}" style="color:${e(p.cls.color)}">${e(p.name)}</a>`;
}

/* ---------- v1 : éditoriale ---------- */
const V1_CSS = `
  .v1-head h1 { font-size: clamp(2.1rem, 5.2vw, 4rem); line-height: 1.04; font-weight: 800; letter-spacing: -0.03em; max-width: 21ch; margin: 0 0 1.25rem; }
  .v1-head p.v1-lead { font-size: 18px; line-height: 1.6; color: #a1a1aa; max-width: 60ch; margin: 0 0 1.75rem; }
  .v1-actions { display: flex; flex-direction: column; align-items: flex-start; gap: 1rem; }
  .v1-ruler { margin: 3.25rem 0 0; border-top: 1px solid #1a1a1e; border-bottom: 1px solid #1a1a1e; padding: 1.25rem 0 1rem; }
  .v1-ruler__top { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0.25rem 1rem; font-size: 13px; color: #71717a; margin-bottom: 2.6rem; }
  .v1-ruler__top strong { color: #f4f4f5; font-weight: 600; }
  .v1-track { position: relative; height: 1px; background: #3f3f46; margin: 0 0.5rem 0 0.5rem; }
  .v1-mark { position: absolute; top: -6px; width: 11px; height: 11px; margin-left: -5px; border: 1px solid currentColor; background: #0e0e10; }
  .v1-mark span { position: absolute; bottom: 16px; left: 50%; transform: translateX(-50%); white-space: nowrap; font-size: 12px; font-weight: 600; color: currentColor; }
  .v1-scale { display: flex; justify-content: space-between; font-size: 11px; color: #52525b; margin: 0.55rem 0.5rem 1.1rem; }
  .v1-legend { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0; border-top: 1px solid #1a1a1e; }
  .v1-legend > div { padding: 0.85rem 1rem 0.2rem 0; }
  .v1-legend > div + div { padding-left: 1rem; border-left: 1px solid #1a1a1e; }
  .v1-legend b { display: block; font-size: 22px; font-weight: 700; }
  .v1-legend small { font-size: 13px; color: #a1a1aa; }
  .v1-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 1px; background: #1a1a1e; border: 1px solid #1a1a1e; margin-top: 3rem; }
  .v1-cell { background: #0e0e10; padding: 1.35rem 1.35rem 1.2rem; display: flex; flex-direction: column; gap: 0.4rem; min-height: 9.5rem; }
  .wp a.v1-cell:hover { background: #121215; color: inherit; }
  .wp a.v1-cell:hover .v1-cell__name { color: #ff8000; }
  .v1-cell__name { font-size: 18px; font-weight: 700; }
  .v1-cell__text { font-size: 14px; color: #a1a1aa; }
  .v1-cell__data { margin-top: auto; font-size: 13px; color: #d4d4d8; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  @media (max-width: 900px) { .v1-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
  @media (max-width: 640px) {
    .v1-head p.v1-lead { font-size: 16px; }
    .v1-grid { grid-template-columns: minmax(0, 1fr); }
    .v1-cell { min-height: 0; }
    .v1-legend { grid-template-columns: minmax(0, 1fr); }
    .v1-legend > div + div { padding-left: 0; border-left: 0; border-top: 1px solid #1a1a1e; }
    .v1-legend > div { padding-bottom: 0.7rem; }
  }
`;
function renderV1(d, user) {
  const first = d.top[0];
  const lo = Math.floor(((d.top1 || (first ? first.score - 400 : 3500)) - 120) / 50) * 50;
  const hi = Math.ceil(((first ? first.score : 4100) + 30) / 50) * 50;
  const pos = (s) => Math.max(0, Math.min(100, ((s - lo) / (hi - lo)) * 100)).toFixed(2);
  const marks = [
    d.top1 ? { s: d.top1, label: '1 %' } : null,
    d.top01 ? { s: d.top01, label: '0,1 %' } : null,
    first ? { s: first.score, label: '#1 FR' } : null
  ].filter(Boolean);
  const ticks = [];
  for (let s = lo; s <= hi; s += 100) ticks.push(s);
  return `
  <section class="v1-head">
    <h1>Le leaderboard Mythique+ des joueurs français, actualisé toutes les heures.</h1>
    <p class="v1-lead">Avec les cutoffs EU. ${e(PITCH_REST)}</p>
    <div class="v1-actions"><a class="wp-btn" href="/">Voir le classement</a>${accountLine(user)}</div>
  </section>
  <section class="v1-ruler" aria-label="Cutoffs EU">
    <div class="v1-ruler__top"><span><strong>Cutoffs EU de la saison</strong>, placés sur l’échelle des scores Raider.io</span><span>Classement mis à jour ${d.updatedAt ? localTimeTag(d.updatedAt) : '…'}</span></div>
    <div class="v1-track" aria-hidden="true">${marks.map((m) => `<i class="v1-mark" style="left:${pos(m.s)}%;color:${e(d.color(m.s))}"><span>${e(m.label)}</span></i>`).join('')}</div>
    <div class="v1-scale wp-num" aria-hidden="true">${ticks.map((t) => `<span>${t}</span>`).join('')}</div>
    <div class="v1-legend">
      <div><b class="wp-num" style="color:${e(d.color(d.top1 || 0))}">${fmt(d.top1)}</b><small>Top 1 % EU, ${int(d.above1)} joueurs FR au-dessus</small></div>
      <div><b class="wp-num" style="color:${e(d.color(d.top01 || 0))}">${fmt(d.top01)}</b><small>Top 0,1 % EU, ${int(d.above01)} joueurs FR au-dessus</small></div>
      <div>${first ? `<b class="wp-num" style="color:${e(d.color(first.score))}">${fmt(first.score)}</b><small>#1 FR : ${playerName(first)}, ${e(first.spec)} (${e(first.realm)})</small>` : ''}</div>
    </div>
  </section>
  <section class="v1-grid" aria-label="Fonctionnalités">
    ${FEATURES(d).slice(0, 6).map((f) => `<a class="v1-cell" href="${e(f.href)}"><span class="v1-cell__name">${e(f.name)}</span><span class="v1-cell__text">${e(f.text)}</span><span class="v1-cell__data">${e(f.data)}</span></a>`).join('')}
  </section>
  <p class="wp-signoff">${e(SIGNOFF)} Et aussi : <a href="/links">tous les liens utiles</a>.</p>`;
}

/* ---------- v2 : les données d'abord ---------- */
const V2_CSS = `
  .v2 { display: grid; grid-template-columns: minmax(0, 20rem) minmax(0, 1fr); gap: 2.5rem; align-items: start; }
  .v2-intro h1 { font-size: 30px; line-height: 1.15; font-weight: 800; letter-spacing: -0.02em; margin: 0 0 1rem; }
  .v2-intro p { color: #a1a1aa; margin: 0 0 1rem; font-size: 15px; }
  .v2-intro .wp-btn { margin: 0.5rem 0 1.25rem; }
  .v2-board { border: 1px solid #1a1a1e; }
  .v2-board__head { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0.25rem 1rem; padding: 0.75rem 1rem; border-bottom: 1px solid #1a1a1e; font-size: 13px; color: #71717a; }
  .v2-board__head strong { color: #f4f4f5; font-weight: 600; }
  .v2-row { display: grid; grid-template-columns: 2.6rem 1.6rem minmax(0, 1fr) 9rem 5.5rem 4.5rem; gap: 0.75rem; align-items: center; padding: 0.62rem 1rem; border-bottom: 1px solid #1a1a1e; }
  .v2-row:last-child { border-bottom: 0; }
  .v2-rank { font-size: 20px; font-weight: 800; color: #52525b; font-variant-numeric: tabular-nums; }
  .v2-row:nth-child(-n+4) .v2-rank { color: #f4f4f5; }
  .v2-name { min-width: 0; }
  .v2-name a { font-weight: 700; font-size: 15.5px; }
  .v2-name small { display: block; color: #71717a; font-size: 12.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .v2-spec { font-size: 13px; color: #a1a1aa; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .v2-score { font-size: 18px; font-weight: 800; text-align: right; font-variant-numeric: tabular-nums; }
  .v2-eu { font-size: 12.5px; color: #71717a; text-align: right; font-variant-numeric: tabular-nums; }
  .v2-cut { display: grid; grid-template-columns: 1fr 1fr; border-top: 1px solid #1a1a1e; }
  .v2-cut div { padding: 0.75rem 1rem; font-size: 13px; color: #a1a1aa; }
  .v2-cut div + div { border-left: 1px solid #1a1a1e; }
  .v2-cut b { font-size: 17px; margin-right: 0.4rem; font-variant-numeric: tabular-nums; }
  .v2-more { display: block; padding: 0.7rem 1rem; border-top: 1px solid #1a1a1e; font-size: 13.5px; color: #d4d4d8; }
  .v2-features { margin-top: 3rem; border-top: 1px solid #1a1a1e; }
  .v2-feat { display: grid; grid-template-columns: 9rem minmax(0, 1fr) minmax(0, 18rem); gap: 1rem; padding: 0.85rem 0; border-bottom: 1px solid #1a1a1e; align-items: baseline; }
  .wp a.v2-feat:hover { color: inherit; }
  .wp a.v2-feat:hover .v2-feat__name { color: #ff8000; }
  .v2-feat__name { font-weight: 700; }
  .v2-feat__text { color: #a1a1aa; font-size: 14.5px; }
  .v2-feat__data { color: #71717a; font-size: 13px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; text-align: right; }
  @media (max-width: 1100px) { .v2 { grid-template-columns: minmax(0, 1fr); gap: 1.5rem; } .v2-intro { max-width: 40rem; } }
  @media (max-width: 640px) {
    .v2-row { grid-template-columns: 1.9rem 1.4rem minmax(0, 1fr) 4.4rem; gap: 0.55rem; padding: 0.6rem 0.7rem; }
    .v2-spec, .v2-eu { display: none; }
    .v2-rank { font-size: 16px; }
    .v2-score { font-size: 16px; }
    .v2-cut { grid-template-columns: minmax(0, 1fr); }
    .v2-cut div + div { border-left: 0; border-top: 1px solid #1a1a1e; }
    .v2-feat { grid-template-columns: minmax(0, 1fr); gap: 0.15rem; }
    .v2-feat__data { text-align: left; }
  }
`;
function renderV2(d, user) {
  return `
  <div class="v2">
    <section class="v2-intro">
      <h1>Le leaderboard Mythique+ des joueurs français.</h1>
      <p>Actualisé toutes les heures, avec les cutoffs EU. ${e(PITCH_REST)}</p>
      <a class="wp-btn" href="/">Voir le classement complet</a>
      ${accountLine(user)}
    </section>
    <section class="v2-board" aria-label="Top 10 toutes spés">
      <div class="v2-board__head"><span><strong>Top 10 toutes spés</strong>, ${int(d.total)} joueurs FR classés</span><span>Mis à jour ${d.updatedAt ? localTimeTag(d.updatedAt) : '…'}</span></div>
      ${d.top.map((p, i) => `<div class="v2-row">
        <span class="v2-rank">${i + 1}</span>
        ${specImg(p.icon, p.spec)}
        <span class="v2-name">${playerName(p)}<small>${e(p.realm)}</small></span>
        <span class="v2-spec">${e(p.label)}</span>
        <span class="v2-score" style="color:${e(d.color(p.score))}">${fmt(p.score)}</span>
        <span class="v2-eu">#${e(p.euRank ?? '–')} EU</span>
      </div>`).join('')}
      <div class="v2-cut">
        <div><b style="color:${e(d.color(d.top01 || 0))}">${fmt(d.top01)}</b>Top 0,1 % EU (${int(d.above01)} FR)</div>
        <div><b style="color:${e(d.color(d.top1 || 0))}">${fmt(d.top1)}</b>Top 1 % EU (${int(d.above1)} FR)</div>
      </div>
    </section>
  </div>
  <section class="v2-features" aria-label="Fonctionnalités">
    ${FEATURES(d).map((f) => `<a class="v2-feat" href="${e(f.href)}"><span class="v2-feat__name">${e(f.name)}</span><span class="v2-feat__text">${e(f.text)}</span><span class="v2-feat__data">${e(f.data)}</span></a>`).join('')}
  </section>
  <p class="wp-signoff">${e(SIGNOFF)}</p>`;
}

/* ---------- v3 : visite guidée ---------- */
const V3_CSS = `
  .v3-intro { max-width: 46rem; margin-bottom: 3.5rem; }
  .v3-intro h1 { font-size: clamp(1.9rem, 3.6vw, 2.6rem); line-height: 1.1; font-weight: 800; letter-spacing: -0.02em; margin: 0 0 1rem; }
  .v3-intro p { color: #a1a1aa; font-size: 16.5px; margin: 0 0 1.5rem; }
  .v3-intro .v1-actions { display: flex; flex-wrap: wrap; gap: 1rem 1.5rem; align-items: center; }
  .v3-stop { display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 7fr); gap: 2.5rem; align-items: center; padding: 2.5rem 0; border-top: 1px solid #1a1a1e; }
  .v3-stop.is-flip .v3-text { order: 2; }
  .v3-path { display: inline-block; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12.5px; color: #71717a; border: 1px solid #1a1a1e; padding: 0.1rem 0.45rem; margin-bottom: 0.85rem; }
  .v3-text h2 { font-size: 24px; line-height: 1.2; font-weight: 700; margin: 0 0 0.6rem; }
  .v3-text p { color: #a1a1aa; margin: 0 0 0.9rem; max-width: 46ch; }
  .v3-data { font-size: 13.5px; color: #d4d4d8; border-left: 2px solid #3f3f46; padding-left: 0.7rem; margin-bottom: 1.1rem; }
  .v3-open { font-size: 14px; font-weight: 600; border-bottom: 1px solid #3f3f46; }
  .wp a.v3-open:hover { border-bottom-color: #ff8000; }
  .v3-shot { display: block; border: 1px solid #1a1a1e; background: #0a0a0a; }
  .v3-shot img { display: block; width: 100%; height: auto; }
  .wp a.v3-shot:hover { border-color: #ff8000; }
  @media (max-width: 900px) {
    .v3-stop { grid-template-columns: minmax(0, 1fr); gap: 1.25rem; padding: 2rem 0; }
    .v3-stop.is-flip .v3-text { order: 0; }
  }
`;
function renderV3(d, user) {
  const first = d.top[0];
  const n0 = d.news.items[0];
  const stops = [
    { path: '/', href: '/', shot: 'leaderboard', h: 'Le classement M+ des joueurs français', p: 'Par spé, actualisé toutes les heures, avec le rang EU et le gain sur 24 h. Les cutoffs 0,1 % et 1 % EU restent en haut de chaque page.', data: first ? `#1 FR toutes spés : ${first.name}, ${fmt(first.score)}` : '' },
    { path: '/player', href: '/demo', shot: 'player', h: 'Un profil pour chaque joueur', p: 'Ses runs timed, son stuff, sa progression vers les cutoffs et ses logs Warcraft Logs (DPS, morts, défensifs).', data: 'Capture : le profil de démo, ouvert à tous' },
    { path: '/twitch', href: '/twitch', shot: 'twitch', h: 'Les streamers FR en live', p: 'Tous les joueurs classés qui streament en ce moment, avec leur spé et leur score. Filtre par classe ou par score.', data: `${d.liveCount} en live maintenant` },
    { path: '/lfg', href: '/lfg', shot: 'lfg', h: 'Trouver un groupe', p: 'Les joueurs publient leurs horaires et ce qu’ils cherchent : push, chill, objectif 0,1 %.', data: 'Publier ses horaires demande un compte gratuit' },
    { path: '/news', href: '/news', shot: 'news', h: 'Les news WoW en français', p: 'Les articles Wowhead traduits avec les termes du jeu en français, live et PTR.', data: n0 ? `Dernière : ${n0.titleFr || n0.titleEn}` : '' },
    { path: '/watchlist', href: '/watchlist', shot: 'watchlist', h: 'Suivre des joueurs', p: 'Ajoute des personnages et retrouve leurs dernières clés au même endroit.', data: 'Ta watchlist est privée, avec un compte gratuit' }
  ];
  return `
  <section class="v3-intro">
    <h1>Tout le Mythique+ français, en un seul site.</h1>
    <p>Sur guez.io, retrouve le leaderboard Mythique+ des joueurs français, actualisé toutes les heures, avec les cutoffs EU. ${e(PITCH_REST)}</p>
    <div class="v1-actions"><a class="wp-btn" href="/">Voir le classement</a>${accountLine(user)}</div>
  </section>
  ${stops.map((s, i) => `<section class="v3-stop${i % 2 ? ' is-flip' : ''}">
    <div class="v3-text">
      <span class="v3-path">${e(s.path)}</span>
      <h2>${e(s.h)}</h2>
      <p>${e(s.p)}</p>
      ${s.data ? `<p class="v3-data">${e(s.data)}</p>` : ''}
      <a class="v3-open" href="${e(s.href)}">Ouvrir ${e(s.href === '/' ? 'le classement' : s.href)}</a>
    </div>
    <a class="v3-shot" href="${e(s.href)}" tabindex="-1" aria-hidden="true"><img src="/assets/welcome-previews/${s.shot}.jpg?v=${SHOTS_V}" alt="" width="1400" height="${SHOT_H[s.shot] || 705}" loading="lazy" decoding="async"></a>
  </section>`).join('')}
  <p class="wp-signoff">${e(SIGNOFF)} Et aussi : <a href="/links">tous les liens utiles</a>.</p>`;
}

/* ---------- v4 : tableau de bord ---------- */
const V4_CSS = `
  .v4 { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace; }
  .v4-status { display: flex; flex-wrap: wrap; gap: 0.3rem 1.5rem; align-items: baseline; padding: 0.7rem 0.9rem; border: 1px solid #1a1a1e; font-size: 13px; color: #a1a1aa; }
  .v4-status b { color: #f4f4f5; font-weight: 700; }
  .v4-status .v4-ok { color: #34d399; }
  .v4-status time { color: #f4f4f5; }
  .v4-pitch { font-family: inherit; max-width: 72ch; color: #a1a1aa; font-size: 14.5px; line-height: 1.7; margin: 1.75rem 0 2rem; }
  .v4-pitch strong { color: #f4f4f5; }
  .v4-tiles { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 1px; background: #1a1a1e; border: 1px solid #1a1a1e; }
  .v4-tile { background: #0e0e10; padding: 1rem 1rem 0.9rem; min-height: 7.2rem; display: flex; flex-direction: column; justify-content: space-between; gap: 0.5rem; }
  .v4-tile b { font-size: 30px; line-height: 1.05; font-weight: 700; font-variant-numeric: tabular-nums; letter-spacing: -0.02em; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .v4-tile span { font-size: 12.5px; color: #a1a1aa; }
  .v4-tile em { font-style: normal; color: #71717a; }
  .v4-panes { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 1.5rem; margin-top: 1.5rem; }
  .v4-pane { border: 1px solid #1a1a1e; }
  .v4-pane h2 { font-size: 13px; font-weight: 700; color: #f4f4f5; margin: 0; padding: 0.6rem 0.9rem; border-bottom: 1px solid #1a1a1e; display: flex; justify-content: space-between; gap: 1rem; }
  .v4-pane h2 a { color: #a1a1aa; font-weight: 400; }
  .v4-line { display: flex; align-items: center; gap: 0.65rem; padding: 0.5rem 0.9rem; border-bottom: 1px solid #141417; font-size: 13px; min-width: 0; }
  .v4-line:last-child { border-bottom: 0; }
  .v4-line .v4-t { color: #71717a; flex: 0 0 auto; font-variant-numeric: tabular-nums; }
  .v4-line .v4-x { flex: 1 1 auto; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .v4-line .v4-r { flex: 0 0 auto; color: #a1a1aa; font-variant-numeric: tabular-nums; }
  .v4-cmds { margin-top: 1.5rem; border: 1px solid #1a1a1e; }
  .v4-cmd { display: grid; grid-template-columns: 8rem minmax(0, 1fr); gap: 1rem; padding: 0.55rem 0.9rem; border-bottom: 1px solid #141417; font-size: 13.5px; }
  .v4-cmd:last-child { border-bottom: 0; }
  .v4-cmd code { color: #f4f4f5; font-family: inherit; }
  .wp a.v4-cmd:hover code { color: #ff8000; }
  .wp a.v4-cmd:hover { color: inherit; background: #121215; }
  .v4-cmd span { color: #a1a1aa; }
  .v4-foot { display: flex; flex-wrap: wrap; gap: 1rem 2rem; align-items: center; margin-top: 1.75rem; }
  .v4 .wp-account, .v4 .wp-signoff { font-family: inherit; }
  @media (max-width: 1000px) { .v4-tiles { grid-template-columns: repeat(2, minmax(0, 1fr)); } .v4-panes { grid-template-columns: minmax(0, 1fr); } }
  @media (max-width: 640px) {
    .v4-tile { min-height: 6.2rem; padding: 0.8rem; }
    .v4-tile b { font-size: 22px; }
    .v4-cmd { grid-template-columns: minmax(0, 1fr); gap: 0.1rem; }
  }
`;
function renderV4(d, user) {
  const first = d.top[0];
  const tiles = [
    { v: int(d.total), l: 'joueurs FR classés' },
    { v: fmt(d.top01), c: d.color(d.top01 || 0), l: `cutoff 0,1 % EU <em>(${int(d.above01)} FR au-dessus)</em>` },
    { v: fmt(d.top1), c: d.color(d.top1 || 0), l: `cutoff 1 % EU <em>(${int(d.above1)} FR au-dessus)</em>` },
    { v: int(d.liveCount), l: 'streamers FR en live' },
    { v: first ? fmt(first.score) : '–', c: first ? d.color(first.score) : null, l: first ? `meilleur score, <a href="${e(first.href)}" style="color:${e(first.cls.color)}">${e(first.name)}</a>` : 'meilleur score' },
    { v: int(d.realmCount), l: `serveurs <em>(${e(d.topRealm.name)} en tête : ${int(d.topRealm.count)})</em>` },
    { v: int(d.news.count), l: 'news traduites en français' },
    { v: d.updatedAt ? parisTime(d.updatedAt) : '…', l: 'dernière mise à jour du classement <em>(heure de Paris)</em>' }
  ];
  return `
  <div class="v4">
    <div class="v4-status"><span><b>guez.io</b> <span class="v4-ok">en ligne</span></span><span>classement M+ FR, mis à jour toutes les heures</span><span>dernière mise à jour ${d.updatedAt ? localTimeTag(d.updatedAt) : '…'}</span></div>
    <p class="v4-pitch">Sur guez.io, retrouve <strong>le leaderboard Mythique+ des joueurs français</strong>, actualisé toutes les heures, avec les cutoffs EU. ${e(PITCH_REST)}</p>
    <section class="v4-tiles" aria-label="Chiffres du site">
      ${tiles.map((t) => `<div class="v4-tile"><b${t.c ? ` style="color:${e(t.c)}"` : ''}>${t.raw ? t.v : e(t.v)}</b><span>${t.l}</span></div>`).join('')}
    </section>
    <div class="v4-panes">
      <section class="v4-pane" aria-label="En live">
        <h2><span>En live maintenant</span><a href="/twitch">/twitch</a></h2>
        ${d.live.length ? d.live.map((s) => `<a class="v4-line" href="/twitch">${specImg(s.icon)}<span class="v4-x" style="color:${e(s.cls.color)}">${e(s.name)}</span><span class="v4-r">${int(s.viewers)} spect.</span><span class="v4-t" style="color:${e(d.color(s.score))}">${fmt(s.score)}</span></a>`).join('') : '<p class="v4-line wp-dim">Personne en live pour l’instant.</p>'}
      </section>
      <section class="v4-pane" aria-label="Dernières news">
        <h2><span>Dernières news</span><a href="/news">/news</a></h2>
        ${d.news.items.map((n) => `<a class="v4-line" href="/news/${encodeURIComponent(String(n.id))}"><span class="v4-t">${n.publishedAt ? localTimeTag(n.publishedAt, { format: 'date' }) : ''}</span><span class="v4-x">${e(n.titleFr || n.titleEn || '')}</span></a>`).join('')}
      </section>
    </div>
    <section class="v4-cmds" aria-label="Pages">
      ${FEATURES(d).map((f) => `<a class="v4-cmd" href="${e(f.href)}"><code>${e(f.href)}</code><span>${e(f.text)}</span></a>`).join('')}
    </section>
    <div class="v4-foot"><a class="wp-btn" href="/">Voir le classement</a>${accountLine(user)}</div>
    <p class="wp-signoff">${e(SIGNOFF)}</p>
  </div>`;
}

/* ---------- index ---------- */
const INDEX_CSS = `
  .wpi h1 { font-size: 28px; font-weight: 800; letter-spacing: -0.02em; margin: 0 0 0.5rem; }
  .wpi > p { color: #a1a1aa; max-width: 64ch; margin: 0 0 2rem; }
  .wpi-list { border-top: 1px solid #1a1a1e; }
  .wpi-item { display: grid; grid-template-columns: 3.5rem 14rem minmax(0, 1fr); gap: 1rem; padding: 1.1rem 0; border-bottom: 1px solid #1a1a1e; align-items: baseline; }
  .wp a.wpi-item:hover { color: inherit; }
  .wp a.wpi-item:hover .wpi-name { color: #ff8000; }
  .wpi-id { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; color: #71717a; }
  .wpi-name { font-weight: 700; font-size: 17px; }
  .wpi-line { color: #a1a1aa; }
  .wpi-current { margin-top: 1.5rem; font-size: 14px; color: #71717a; }
  .wpi-current a { color: #d4d4d8; border-bottom: 1px solid #3f3f46; }
  @media (max-width: 640px) { .wpi-item { grid-template-columns: 2.5rem minmax(0, 1fr); } .wpi-line { grid-column: 2; } }
`;
function renderIndex() {
  return `<div class="wpi">
    <h1>Propositions de page welcome</h1>
    <p>Quatre directions pour remplacer la fenêtre de bienvenue actuelle. Ce sont des aperçus avec les vraies données du site ; rien n’est encore en place pour les visiteurs.</p>
    <div class="wpi-list">
      ${VERSIONS.map((v) => `<a class="wpi-item" href="/welcome/${v.id}"><span class="wpi-id">${v.id}</span><span class="wpi-name">${e(v.title)}</span><span class="wpi-line">${e(v.line)}</span></a>`).join('')}
    </div>
    <p class="wpi-current">Version actuelle : la fenêtre qui s’ouvre à la première visite, <a href="/?welcome">visible ici</a>. La v2 choisie, en situation sur le leaderboard : <a href="/welcome/v2-live">/welcome/v2-live</a>.</p>
  </div>`;
}

function renderPage({ user, csrf, csrfToken, cspNonce, title, css, body }) {
  return `<!doctype html>
<html lang="fr" class="dark">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="robots" content="noindex">
  ${FAVICON_LINK}
  <title>${e(title)} guez.io</title>
  <style>${AUTH_LINK_CSS}${SITE_LOGO_CSS}${SITE_FOOTER_CSS}${user ? ACTIVITY_NOTIFICATIONS_CSS : ''}${BASE_CSS}${css}</style>
  ${renderSitePageHead(user)}
  ${renderClientAuthScript(user, csrfToken, cspNonce)}
  <link rel="stylesheet" href="/assets/tailwind.css?v=20261007accent">
</head>
<body class="text-white">
  <div class="${SITE_PAGE_SHELL} pt-6 pb-12">
    ${renderSiteHeader(user, 'welcome-preview', { csrfInput: csrf })}
    <main class="wp">${body}</main>
  </div>
  ${renderSiteFooterWrapped(user)}
  ${LOCAL_DATETIME_SCRIPT}
</body></html>`;
}

const RENDERERS = { v1: [V1_CSS, renderV1], v2: [V2_CSS, renderV2], v3: [V3_CSS, renderV3], v4: [V4_CSS, renderV4] };

function registerWelcomePreviewRoutes(app, { db, getSessionUser, twitchLiveClientPayload, ROOT }) {
  function ctx(req, res) {
    res.setHeader('X-Robots-Tag', 'noindex');
    const csrfToken = issueCsrfToken(req, res);
    const sessionUser = getSessionUser(req);
    const user = sessionUser ? db.getUserById(sessionUser.id) : null;
    return { user, csrf: csrfField(csrfToken), csrfToken, cspNonce: res.locals.cspNonce };
  }
  app.get(['/welcome/previews', '/welcome/previews/'], (req, res) => {
    const c = ctx(req, res);
    res.type('html').send(renderPage({ ...c, title: 'Propositions welcome', css: INDEX_CSS, body: `${previewBar(null)}${renderIndex()}` }));
  });
  app.get(/^\/welcome\/(v[1-4])\/?$/, async (req, res, next) => {
    const id = req.params[0];
    const r = RENDERERS[id];
    if (!r) return next();
    try {
      const c = ctx(req, res);
      const d = await collectData({ ROOT, twitchLiveClientPayload });
      const v = VERSIONS.find((x) => x.id === id);
      res.type('html').send(renderPage({ ...c, title: `Welcome ${id} (${v.title})`, css: r[0], body: `${previewBar(id)}${r[1](d, c.user)}` }));
    } catch (err) {
      console.error('[welcome-previews]', err);
      res.status(500).send('Aperçu indisponible.');
    }
  });
}

module.exports = { registerWelcomePreviewRoutes, collectData, VERSIONS };
