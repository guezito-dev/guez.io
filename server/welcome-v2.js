/**
 * 2026-10-09 : welcome v2 « top 10 en direct » en plein écran sur le leaderboard (choix de l'utilisateur parmi /welcome/v1…v4).
 *
 * - Interrupteur : fichier `data/welcome-v2.on` (présent = la v2 remplace le contenu du popup de première visite).
 *   Absent (défaut) = popup actuel inchangé. Bascule sans redémarrage :
 *   deploy-welcome-v2.sh (crée le fichier) / revert-welcome-v2.sh (le supprime).
 * - Règles d'affichage (assets/welcome-modal.js + pré-rendu ci-dessous) : leaderboard / seulement, invités seulement,
 *   tant que localStorage `guez-welcome-seen` est absent (plus de filtre IP depuis le 2026-10-09 « no-ip »),
 *   marqué vu seulement à la fermeture ou sur « Créer un compte », `?welcome` force, aperçu admin /welcome.
 * - Aperçus sans activer : `/?welcome=v2` (comptes welcome_preview), `/welcome/v2-live` (public, noindex :
 *   leaderboard + overlay, la fermeture ne marque rien).
 * - `GET /api/welcome-v2?lang=fr|en` : fragment HTML de l'overlay (données publiques du leaderboard, cache 60 s).
 *   Aucun script inline : le fragment est inséré par assets/welcome-v2.js (CSP stricte).
 */
const fs = require('fs');
const path = require('path');
const { escapeHtml } = require('./nav');

const e = escapeHtml;
const FLAG_FILE = 'welcome-v2.on';
const ASSETS_V = '20261009noip';

function isWelcomeV2On(dataDir) {
  try { return fs.existsSync(path.join(dataDir, FLAG_FILE)); } catch { return false; }
}

const fmt = (n) => (n == null ? '–' : Number(n).toFixed(1));
const int = (n, lang) => (n == null ? '–' : Number(n).toLocaleString(lang === 'en' ? 'en-GB' : 'fr-FR').replace(/\u202f|\u00a0/g, ' '));

const COPY = {
  fr: {
    title: 'Le leaderboard Mythique+ des joueurs français.',
    lead: 'Actualisé toutes les heures, avec les cutoffs EU. Chaque joueur a son profil avec ses runs, son stuff et ses logs WCL. Tu peux aussi voir quels streamers FR sont en live, suivre des joueurs avec la watchlist, lire les news WoW en français et trouver tous les liens utiles.',
    cta: 'Voir le classement',
    account: 'Avec un compte gratuit : ta watchlist privée, tes horaires LFG et tes favoris.',
    accountLink: 'Créer un compte',
    close: 'Fermer',
    boardTitle: 'Top 10 toutes spés',
    ranked: (n) => `${n} joueurs FR classés`,
    updated: (m) => (m == null ? '' : m < 1 ? 'mis à jour à l’instant' : m < 60 ? `mis à jour il y a ${m} min` : `mis à jour il y a ${Math.floor(m / 60)} h`),
    cut01: 'Top 0,1 % EU', cut1: 'Top 1 % EU', fr: 'FR',
    signoff: 'Totalement gratuit, réalisé par un joueur passionné, pour la communauté.',
    feats: (d) => [
      ['/demo', 'Profils', 'Runs, stuff et logs WCL'],
      ['/twitch', 'Twitch', `${d.liveCount} streamers FR en live`],
      ['/watchlist', 'Watchlist', 'Suis des joueurs'],
      ['/news', 'News', 'Les news WoW en français'],
      ['/lfg', 'LFG', 'Publie tes horaires'],
      ['/links', 'Liens', 'Tous les liens utiles']
    ],
    nav: 'Pages du site'
  },
  en: {
    title: 'The Mythic+ leaderboard of French players.',
    lead: 'Updated every hour, with EU cutoffs. Every player has a profile with their runs, gear and WCL logs. You can also see which French streamers are live, follow players with the watchlist, read WoW news in French and find all the useful links.',
    cta: 'View leaderboard',
    account: 'With a free account: your private watchlist, your LFG hours and your favourites.',
    accountLink: 'Create an account',
    close: 'Close',
    boardTitle: 'Top 10, all specs',
    ranked: (n) => `${n} French players ranked`,
    updated: (m) => (m == null ? '' : m < 1 ? 'updated just now' : m < 60 ? `updated ${m} min ago` : `updated ${Math.floor(m / 60)} h ago`),
    cut01: 'Top 0.1% EU', cut1: 'Top 1% EU', fr: 'FR',
    signoff: 'Completely free, made by a passionate player, for the community.',
    feats: (d) => [
      ['/demo', 'Profiles', 'Runs, gear and WCL logs'],
      ['/twitch', 'Twitch', `${d.liveCount} French streamers live`],
      ['/watchlist', 'Watchlist', 'Follow players'],
      ['/news', 'News', 'WoW news in French'],
      ['/lfg', 'LFG', 'Post your hours'],
      ['/links', 'Links', 'All the useful links']
    ],
    nav: 'Site pages'
  }
};

const X_ICON = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="1.8" stroke-linecap="square" fill="none"/></svg>';

function renderFragment(d, lang = 'fr') {
  const t = COPY[lang] || COPY.fr;
  const mins = d.updatedAt ? Math.max(0, Math.round((Date.now() - Date.parse(d.updatedAt)) / 60000)) : null;
  const rows = d.top.map((p, i) => {
    const label = lang === 'en' ? p.labelEn : p.label;
    const icon = p.icon ? `<img class="wv2-spec" src="${e(p.icon)}" alt="" width="22" height="22" decoding="async">` : '<span class="wv2-spec" aria-hidden="true"></span>';
    return `<li class="wv2-row">
      <span class="wv2-rank">${i + 1}</span>${icon}
      <span class="wv2-who"><a href="${e(p.href)}" style="color:${e(p.cls.color)}">${e(p.name)}</a><small><span class="wv2-cs">${e(label)}</span><span class="wv2-realm">${e(p.realm)}</span></small></span>
      <span class="wv2-label">${e(label)}</span>
      <span class="wv2-score" style="color:${e(d.color(p.score))}">${fmt(p.score)}</span>
      <span class="wv2-eu">#${e(p.euRank ?? '–')} EU</span>
    </li>`;
  }).join('');
  return `<div class="wv2" role="dialog" aria-modal="true" aria-labelledby="wv2-title" tabindex="-1" lang="${lang === 'en' ? 'en' : 'fr'}">
  <div class="wv2-bar">
    <span class="wv2-mark" aria-hidden="true"><span>guez</span><span class="wv2-tld">.io</span></span>
    <button type="button" class="wv2-x" data-wv2-dismiss aria-label="${e(t.close)}">${X_ICON}</button>
  </div>
  <div class="wv2-grid">
    <section class="wv2-intro">
      <h2 class="wv2-title" id="wv2-title">${e(t.title)}</h2>
      <p class="wv2-lead">${e(t.lead)}</p>
      <div class="wv2-actions">
        <button type="button" class="wv2-btn" data-wv2-dismiss>${e(t.cta)}</button>
        <p class="wv2-account">${e(t.account)} <a href="/register" data-wv2-signup>${e(t.accountLink)}</a></p>
      </div>
      <nav class="wv2-feats" aria-label="${e(t.nav)}">
        ${t.feats(d).map(([href, name, text]) => `<a href="${e(href)}"><b>${e(name)}</b><span>${e(text)}</span></a>`).join('')}
      </nav>
    </section>
    <section class="wv2-board" aria-labelledby="wv2-board-title">
      <div class="wv2-head"><span><strong id="wv2-board-title">${e(t.boardTitle)}</strong>, ${e(t.ranked(int(d.total, lang)))}</span><span>${e(t.updated(mins))}</span></div>
      <ol class="wv2-rows">${rows}</ol>
      <div class="wv2-cut">
        <div><b style="color:${e(d.color(d.top01 || 0))}">${fmt(d.top01)}</b>${e(t.cut01)} <span>(${int(d.above01, lang)} ${t.fr})</span></div>
        <div><b style="color:${e(d.color(d.top1 || 0))}">${fmt(d.top1)}</b>${e(t.cut1)} <span>(${int(d.above1, lang)} ${t.fr})</span></div>
      </div>
    </section>
  </div>
  <p class="wv2-signoff">${e(t.signoff)}</p>
</div>`;
}

/* 2026-10-09 (fast) : cache partagé du fragment (route /api/welcome-v2 + pré-rendu serveur dans la page /).
 * Frais 60 s ; au-delà et jusqu'à 10 min, on sert la copie en cache et on la rafraîchit en arrière-plan,
 * pour que le HTML du leaderboard ne soit jamais ralenti par collectData. */
const FRESH_MS = 60000;
const STALE_MAX_MS = 10 * 60000;
const fragmentCache = {};
let inflight = null;
let fragmentDeps = null;

function refreshFragments() {
  if (inflight) return inflight;
  if (!fragmentDeps) return Promise.reject(new Error('welcome-v2 not registered'));
  const { collectData } = require('./welcome-previews');
  inflight = collectData(fragmentDeps)
    .then((d) => {
      const at = Date.now();
      for (const lang of ['fr', 'en']) fragmentCache[lang] = { at, html: renderFragment(d, lang) };
      return fragmentCache;
    })
    .finally(() => { inflight = null; });
  return inflight;
}

async function getFragment(lang) {
  const hit = fragmentCache[lang];
  const age = hit ? Date.now() - hit.at : Infinity;
  if (age < FRESH_MS) return hit.html;
  if (age < STALE_MAX_MS) { refreshFragments().catch((err) => console.error('[welcome-v2] refresh', err)); return hit.html; }
  await refreshFragments();
  return fragmentCache[lang].html;
}

function withTimeout(promise, ms) {
  let t;
  return Promise.race([promise, new Promise((resolve) => { t = setTimeout(() => resolve(null), ms); })])
    .finally(() => clearTimeout(t));
}

/**
 * 2026-10-09 (fast, no-ip) : pré-rendu de l'overlay v2 dans le HTML du leaderboard pour tout invité sur /
 * (décision prise par server/index.js, sans filtre IP). Les deux langues sont dans des <template> ; un script noncé,
 * placé juste après <body>, vérifie localStorage guez-welcome-seen (vu => retrait avant la première peinture, aucun
 * flash), choisit la langue comme assets/i18n.js (guez_lang localStorage, cookie, navigator.language) et ouvre
 * l'overlay sinon. Fermeture (X, « Voir le classement », Échap) ou « Créer un compte » avant le chargement de
 * welcome-v2.js : gérées ici (localStorage seulement, plus d'appel serveur). Aucun autre clic ne marque vu.
 * Renvoie '' si le fragment n'est pas prêt en `timeoutMs` (repli : chemin client habituel).
 */
async function welcomeV2PrerenderBlock({ nonce, inlineScript, timeoutMs = 600 }) {
  let fr; let en;
  try {
    const both = await withTimeout(Promise.all([getFragment('fr'), getFragment('en')]), timeoutMs);
    if (!both) return '';
    [fr, en] = both;
  } catch (err) {
    console.error('[welcome-v2] prerender', err);
    return '';
  }
  if (!fr || !en || fr.indexOf('</template') !== -1 || en.indexOf('</template') !== -1) return '';
  const js = `(function(){var r=document.getElementById('welcome-v2');if(!r)return;var K='guez-welcome-seen',d=document.documentElement,b=document.body;
function rm(){[r,document.getElementById('wv2-tpl-fr'),document.getElementById('wv2-tpl-en')].forEach(function(n){if(n&&n.parentNode)n.parentNode.removeChild(n);});}
var seen=false;try{seen=!!localStorage.getItem(K);}catch(e){}if(seen){rm();return;}
var l='en';try{var s=localStorage.getItem('guez_lang');if(s==='en'||s==='fr')l=s;else{var m=document.cookie.match(/(?:^|; )guez_lang=([^;]*)/);if(m&&(m[1]==='en'||m[1]==='fr'))l=m[1];else if(String(navigator.language||'').toLowerCase().indexOf('fr')===0)l='fr';}}catch(e){}
var t=document.getElementById('wv2-tpl-'+l);if(!t||!t.content){rm();return;}
r.appendChild(t.content.cloneNode(true));r.setAttribute('data-wv2-lang',l);r.hidden=false;d.classList.add('welcome-modal-open');b.classList.add('welcome-modal-open');
function mark(){try{localStorage.setItem(K,'1');}catch(e){}}
function close(){r.hidden=true;d.classList.remove('welcome-modal-open');b.classList.remove('welcome-modal-open');mark();}
var early=function(){return r.getAttribute('data-wv2-bound')!=='1'&&!r.hidden;};
r.addEventListener('click',function(ev){if(!early())return;var x=ev.target&&ev.target.closest?ev.target:null;if(!x)return;if(x.closest('[data-wv2-dismiss]')){ev.preventDefault();close();}else if(x.closest('[data-wv2-signup]'))mark();});
document.addEventListener('keydown',function(ev){if(ev.key==='Escape'&&early())close();});})();`;
  return `<div id="welcome-v2" class="wv2-root" data-wv2-prerendered="1" hidden></div>
<template id="wv2-tpl-fr">${fr}</template>
<template id="wv2-tpl-en">${en}</template>
${inlineScript(nonce, js)}`;
}

function registerWelcomeV2Routes(app, { ROOT, twitchLiveClientPayload, serveLeaderboard }) {
  fragmentDeps = { ROOT, twitchLiveClientPayload };
  // Préchauffe le cache (sinon le premier visiteur après un redémarrage retombe sur le chemin client).
  setTimeout(() => { refreshFragments().catch((err) => console.error('[welcome-v2] warmup', err)); }, 1500).unref?.();
  app.get('/api/welcome-v2', async (req, res) => {
    const lang = req.query.lang === 'en' ? 'en' : 'fr';
    res.setHeader('X-Robots-Tag', 'noindex');
    res.setHeader('Cache-Control', 'private, max-age=60');
    try {
      res.type('html').send(await getFragment(lang));
    } catch (err) {
      console.error('[welcome-v2]', err);
      res.status(503).type('text').send('');
    }
  });
  // Aperçu public : leaderboard réel + overlay v2 ouvert (la fermeture ne marque pas la visite comme vue).
  app.get(['/welcome/v2-live', '/welcome/v2-live/'], (req, res, next) => {
    res.setHeader('X-Robots-Tag', 'noindex');
    res.locals.welcomeV2Live = true;
    return serveLeaderboard(req, res, next);
  });
}

/** Ajouts au payload __GUEZ_WELCOME__ + assets v2 (chargés seulement si la v2 peut s'afficher). */
function welcomeV2Head(payload, { dataDir, canPreview, live }) {
  if (isWelcomeV2On(dataDir)) payload.v2 = true;
  if (canPreview) payload.v2Allowed = true;
  if (live) payload.v2Live = true;
  if (!payload.v2 && !payload.v2Allowed && !payload.v2Live) return '';
  return `${live ? '<meta name="robots" content="noindex">\n  ' : ''}<link rel="stylesheet" href="/assets/welcome-v2.css?v=${ASSETS_V}">
  <script src="/assets/welcome-v2.js?v=${ASSETS_V}" defer></script>`;
}

module.exports = { registerWelcomeV2Routes, renderFragment, isWelcomeV2On, welcomeV2Head, welcomeV2PrerenderBlock, FLAG_FILE };
