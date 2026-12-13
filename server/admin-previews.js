'use strict';
/**
 * 2026-10-20 — Onglet admin « Chantiers » : liste des aperçus en attente d'accord avant la prod.
 *   GET /admin/previews              liste lue dans data/admin-previews.json (mode 600, jamais servi)
 *   GET /admin/previews/recap-mplus  brouillon du récap hebdo M+ (data/mplus-activity/recap-preview.json)
 *   GET /admin/previews/resi-push    style RESI / Push « fiche technique » sur les vraies cartes /lfg (2026-10-22)
 *   GET /admin/previews/resi-push/player/:realm/:name  même style sur la fiche /player (servePlayerPage)
 *   (style en prod par défaut depuis le 22/10/2026 ; ces routes gardent les cas limites pour contrôle)
 * Admin seulement (isAdminUser par id). Non connecté : requireAuth (login). Connecté non admin : 404.
 * noindex + no-store partout. Rien n'est publié, rien n'est écrit dans le store news.
 */
const fs = require('fs');
const path = require('path');
const { isAdminUser } = require('../lib/admin-auth');
const { issueCsrfToken, csrfField } = require('./security');

const ROOT = path.join(__dirname, '..');
const LIST_FILE = path.join(ROOT, 'data', 'admin-previews.json');
const RECAP_FILE = path.join(ROOT, 'data', 'mplus-activity', 'recap-preview.json');
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function readJson(file) { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; } }

const STATUS = {
  preview: { label: 'Preview', color: '#ff8000' },
  "en attente d'approbation": { label: 'En attente d’approbation', color: '#ff8000' },
  'en prod': { label: 'En prod', color: '#a1a1aa' },
  proposition: { label: 'Proposition', color: '#52525b' }
};
const ORDER = ["en attente d'approbation", 'preview', 'proposition', 'en prod'];

const CSS = `
.apv { margin-top: 1.25rem; color: #e4e4e7; }
.apv * { border-radius: 0 !important; }
.apv__head h1 { margin: 0; font-size: 18px; font-weight: 600; color: #f4f4f5; }
.apv__head p { margin: .3rem 0 0; font-size: 13px; color: #a1a1aa; max-width: 60rem; }
.apv__count { display: flex; flex-wrap: wrap; gap: 0; margin: 1rem 0; border: 1px solid #1a1a1e; background: #0e0e10; }
.apv__count div { flex: 1 1 8rem; padding: .6rem .8rem; border-right: 1px solid #1a1a1e; }
.apv__count div:last-child { border-right: 0; }
.apv__count b { display: block; font-size: 20px; font-weight: 600; color: #f4f4f5; font-variant-numeric: tabular-nums; }
.apv__count span { font-size: 12px; color: #71717a; }
.apv__list { display: grid; gap: 1rem; }
.apv-item { border: 1px solid #1a1a1e; background: #0e0e10; }
.apv-item__top { display: flex; flex-wrap: wrap; gap: .4rem 1rem; justify-content: space-between; align-items: baseline; padding: .75rem .9rem; border-bottom: 1px solid #1a1a1e; }
.apv-item__top h2 { margin: 0; font-size: 15px; font-weight: 600; color: #f4f4f5; }
.apv-item__meta { display: flex; gap: .9rem; font-size: 12px; color: #71717a; font-variant-numeric: tabular-nums; }
.apv-st { display: inline-flex; align-items: center; gap: .4rem; color: #d4d4d8; font-weight: 600; }
.apv-st i { display: inline-block; width: 8px; height: 8px; background: var(--c); }
.apv-item__body { padding: .75rem .9rem; display: grid; grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr); gap: .9rem 1.5rem; font-size: 13px; }
.apv-item__desc { margin: 0; color: #d4d4d8; line-height: 1.5; }
.apv-item__links { display: flex; flex-wrap: wrap; gap: .5rem; margin-top: .7rem; }
.apv-item__links a { display: inline-flex; align-items: center; min-height: 32px; padding: 0 .7rem; border: 1px solid #27272a; color: #f4f4f5; font-size: 12.5px; font-weight: 600; text-decoration: none; }
.apv-item__links a:hover, .apv-item__links a:focus-visible { border-color: #ff8000; color: #ff8000; outline: none; }
.apv dl { margin: 0; display: grid; gap: .55rem; }
.apv dt { font-size: 11px; text-transform: uppercase; letter-spacing: .04em; color: #71717a; }
.apv dd { margin: .15rem 0 0; color: #d4d4d8; overflow-wrap: anywhere; }
.apv code { font-size: 12px; color: #d4d4d8; background: #141417; border: 1px solid #1a1a1e; padding: 0 .3rem; }
.apv ul.apv-files { margin: .15rem 0 0; padding: 0; list-style: none; display: flex; flex-wrap: wrap; gap: .3rem; }
.apv-item__notes { grid-column: 1 / -1; margin: 0; padding-top: .7rem; border-top: 1px solid #1a1a1e; color: #a1a1aa; line-height: 1.5; }
.apv__foot { margin-top: 1rem; font-size: 12px; color: #71717a; }
@media (max-width: 760px) { .apv-item__body { grid-template-columns: minmax(0, 1fr); } }
`;

function renderItem(it) {
  const st = STATUS[it.status] || { label: it.status || '?', color: '#52525b' };
  const links = (it.links || []).filter((l) => /^\/[^/]/.test(String(l.href || '')))
    .map((l) => `<a href="${esc(l.href)}">${esc(l.label)}</a>`).join('');
  const files = (it.files || []).length ? `<div><dt>Fichiers</dt><dd><ul class="apv-files">${it.files.map((f) => `<li><code>${esc(f)}</code></li>`).join('')}</ul></dd></div>` : '';
  const crons = (it.crons || []).length ? `<div><dt>Crons</dt><dd>${it.crons.map((c) => esc(c)).join('<br>')}</dd></div>` : '';
  const rb = it.rollback ? `<div><dt>Retour arrière</dt><dd><code>${esc(it.rollback)}</code></dd></div>` : '';
  return `<article class="apv-item" id="${esc(it.id)}">
  <div class="apv-item__top"><h2>${esc(it.name)}</h2><div class="apv-item__meta"><span class="apv-st" style="--c:${st.color}"><i aria-hidden="true"></i>${esc(st.label)}</span><time datetime="${esc(it.date)}">${esc(String(it.date || '').split('-').reverse().join('/'))}</time></div></div>
  <div class="apv-item__body">
    <div><p class="apv-item__desc">${esc(it.description)}</p>${links ? `<div class="apv-item__links">${links}</div>` : ''}</div>
    <dl>${files}${crons}${rb}</dl>
    ${it.notes ? `<p class="apv-item__notes">${esc(it.notes)}</p>` : ''}
  </div>
</article>`;
}

function renderListBody(data) {
  const items = (data && Array.isArray(data.items) ? data.items : []).slice()
    .sort((a, b) => (ORDER.indexOf(a.status) + 1 || 9) - (ORDER.indexOf(b.status) + 1 || 9) || String(b.date).localeCompare(String(a.date)));
  const count = (s) => items.filter((i) => i.status === s).length;
  return `<div class="apv">
  <div class="apv__head"><h1>Previews et chantiers</h1><p>Tout ce qui attend ton accord avant la mise en prod. Les liens marchent avec ta session admin, aucun jeton n’est affiché.</p></div>
  <div class="apv__count">
    <div><b>${count("en attente d'approbation")}</b><span>En attente d’approbation</span></div>
    <div><b>${count('preview')}</b><span>Preview</span></div>
    <div><b>${count('proposition')}</b><span>Proposition</span></div>
    <div><b>${count('en prod')}</b><span>En prod</span></div>
  </div>
  ${items.length ? `<div class="apv__list">${items.map(renderItem).join('')}</div>` : '<p class="apv__foot">Aucun chantier en cours.</p>'}
  <p class="apv__foot">Source : <code>data/admin-previews.json</code>${data && data.updatedAt ? `, mis à jour le ${esc(String(data.updatedAt).slice(0, 10).split('-').reverse().join('/'))}` : ''}.</p>
</div>`;
}

const RECAP_CSS = `
.news-page--article::before {
  content: "Brouillon non publié · récap hebdo généré automatiquement · visible seulement par l’admin";
  display: block; margin: 0 0 0.75rem; padding: 0.4rem 0.65rem;
  border: 1px solid #1a1a1e; border-left: 3px solid #ff8000; background: #0e0e10; color: #a1a1aa; font-size: 0.75rem;
}
.news-recap-source { font-size: 0.8rem; color: #71717a; }
.news-table--recap { min-width: 0; }
.news-article-body .news-table--recap th,
.news-article-body .news-table--recap td { width: auto !important; min-width: 0 !important; max-width: none !important; white-space: nowrap !important; word-break: normal; hyphens: manual; font-variant-numeric: tabular-nums; }
.news-article-body .news-table--recap td:last-child:not(.n) { white-space: normal !important; overflow-wrap: normal; word-break: normal; min-width: 8rem !important; }
.news-article-body .news-table--recap td a { white-space: nowrap; }
.news-recap-dg { display: inline-flex; align-items: center; gap: 0.6rem; white-space: nowrap; vertical-align: middle; }
.news-article-body img.news-recap-dg__icon { display: block !important; width: 22px !important; height: 22px !important; max-width: none !important; flex: 0 0 22px; margin: 0 !important; border: 1px solid #1a1a1e !important; border-radius: 0 !important; background: #0e0e10 !important; }
@media (max-width: 640px) { .news-article-body img.news-recap-dg__icon { width: 20px !important; height: 20px !important; flex-basis: 20px; } .news-recap-dg { gap: 0.5rem; } }
.news-article-body .news-table--recap .n { text-align: right; }
@media (max-width: 640px) { .news-article-body .news-table--recap th, .news-article-body .news-table--recap td { padding: 0.5rem 0.55rem; font-size: 0.85rem; } }
`;

function registerAdminPreviewsRoutes(app, { db, requireAuth, adminPageShell }) {
  function adminOnly(req, res, next) {
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.setHeader('Cache-Control', 'private, no-store');
    if (!isAdminUser(req.user)) return res.status(404).send('Not found');
    next();
  }

  app.get('/admin/previews', requireAuth, adminOnly, (req, res) => {
    const csrfToken = issueCsrfToken(req, res);
    const csrf = csrfField(csrfToken);
    const adminUser = db.getUserById(req.user.id);
    const html = adminPageShell(adminUser, 'Chantiers', renderListBody(readJson(LIST_FILE)), {
      csrfInput: csrf, csrfToken, cspNonce: res.locals.cspNonce, adminToolsActive: 'previews', extraCss: CSS
    });
    res.send(html.replace('<meta charset="utf-8">', '<meta charset="utf-8">\n  <meta name="robots" content="noindex, nofollow">'));
  });

  app.get('/admin/previews/recap-mplus', requireAuth, adminOnly, (req, res) => {
    const article = readJson(RECAP_FILE);
    if (!article) return res.status(404).send('Pas encore de brouillon (node backend/build-mplus-recap.js).');
    const { renderNewsArticlePage } = require('./news-routes');
    const csrfToken = issueCsrfToken(req, res);
    const user = db.getUserById(req.user.id);
    let page = renderNewsArticlePage({
      user, csrf: csrfField(csrfToken), csrfToken, cspNonce: res.locals.cspNonce,
      article, pinned: false, origin: 'https://guez.io', robots: 'noindex,nofollow', extraCss: RECAP_CSS
    });
    // brouillon : pas de bouton épingler (l'id n'existe pas dans le store), source = Raider.io et non Wowhead
    page = page.replace(/<form class="news-pin-form"[\s\S]*?<\/form>/g, '')
      .replace(/<a href="\/news" class="news-back news-back--bottom"/, `<p class="news-source-note news-source-note--row news-recap-source">Données Raider.io relevées le ${esc(new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', dateStyle: 'long', timeStyle: 'short' }).format(new Date(article.sources && article.sources.collectedAt || article.generatedAt)))}, classement guez.io.</p>\n        <a href="/news" class="news-back news-back--bottom"`);
    res.send(page);
  });

  // 2026-10-22 — Preview « Style RESI / Push — Fiche technique » (v5 tuile 7). /lfg et /player prod inchangés.
  app.get('/admin/previews/resi-push', requireAuth, adminOnly, async (req, res) => {
    try {
      const avail = require('./availability-routes');
      const { fetchRioScoreTiers } = require('../lib/rio-score');
      const { verifiedPlayerKey } = require('../lib/verified-characters');
      const { RESI_FICHE_CSS } = require('../lib/resi-fiche');
      const user = db.getUserById(req.user.id);
      const csrfToken = issueCsrfToken(req, res);
      const players = db.getVerifiedPlayersWithAvailability();
      const withSlots = players.filter((p) => p.availability.length > 0);
      const [rioTiers, enriched] = await Promise.all([
        fetchRioScoreTiers(),
        avail.enrichPlayersForBrowse(withSlots, { withResilience: true })
      ]);
      const byKey = new Map(enriched.map((p) => [verifiedPlayerKey(p.name, p.realm_slug), p]));
      const display = avail.sortAvailabilityPlayersByRioScore(withSlots.map((p) => byKey.get(verifiedPlayerKey(p.name, p.realm_slug)) || p));
      // Cas limites : copies de vraies cartes avec un champ modifié (même rendu que les vraies).
      const base = display.length ? display : [];
      const pick = (i) => base[i % Math.max(base.length, 1)];
      const edge = !base.length ? [] : [
        ['Sans résilience (aucun palier complet)', { resilienceLevel: 0, missingResilienceDungeons: [] }],
        ['Sans activité choisie', { activity_type: null }],
        ['Résilient sans donjon manquant listé', { missingResilienceDungeons: [] }],
        ['Chill', { activity_type: 'chill' }],
        ['Want to be boosted', { activity_type: 'boost_seek' }],
        ['Offers boosting', { activity_type: 'boost_offer' }],
        ['Plusieurs activités', { activity_type: 'push,chill' }]
      ].map(([label, patch], i) => ({ ...pick(i), ...patch, user_id: -1 - i, availability_note: `[${label}]` }));
      const slugs = [['sylvanas', 'Xursh']];
      for (const p of display) {
        if (slugs.length >= 3) break;
        if (p.realm_slug && p.name && !slugs.some(([r, n]) => r === p.realm_slug && n === p.name)) slugs.push([p.realm_slug, p.name]);
      }
      const links = slugs.map(([r, n]) => `<a href="/admin/previews/resi-push/player/${encodeURIComponent(r)}/${encodeURIComponent(n)}">/player ${esc(n)}</a>`).join('');
      const prefix = `<style>${RESI_FICHE_CSS}
.rpv-banner { margin: 0 0 1rem; padding: .6rem .8rem; border: 1px solid #1a1a1e; background: #0e0e10; font-size: 12.5px; color: #a1a1aa; line-height: 1.5; }
.rpv-banner b { color: #f4f4f5; font-weight: 600; }
.rpv-banner nav { display: flex; flex-wrap: wrap; gap: .4rem; margin-top: .5rem; }
.rpv-banner nav a { display: inline-flex; align-items: center; min-height: 30px; padding: 0 .65rem; border: 1px solid #27272a; color: #f4f4f5; font-weight: 600; text-decoration: none; }
.rpv-banner nav a:hover, .rpv-banner nav a:focus-visible { border-color: #ff8000; color: #ff8000; outline: none; }
.rpv-h { margin: .5rem 0 .75rem; font-size: 13px; font-weight: 600; color: #f4f4f5; }
.rpv-h span { font-weight: 400; color: #71717a; }
</style>
<div class="rpv-banner"><b>Preview admin, non publiée.</b> Style RESI / Push « fiche technique » sur les vraies cartes /lfg (données actuelles). La prod /lfg et /player n'a pas changé.
<nav><a href="/admin/previews">Chantiers</a>${links}<a href="/lfg">/lfg actuel</a></nav></div>`;
      let page = avail.renderAvailabilityBrowsePage(user, csrfField(csrfToken), csrfToken, res.locals.cspNonce, players, {
        showFilters: true, showResilience: true, showMessaging: false, rioTiers, displayPlayers: display,
        resiStyle: 'fiche', previewPrefixHtml: prefix, previewExtraPlayers: edge,
        previewExtraTitleHtml: '<h2 class="rpv-h">Cas limites <span>(copies de vraies cartes, un champ modifié, indiqué dans le commentaire)</span></h2>'
      });
      page = page.replace('<meta charset="utf-8">', '<meta charset="utf-8">\n  <meta name="robots" content="noindex, nofollow">')
        .replace('<title>LFG · guez.io</title>', '<title>Preview RESI / Push · guez.io</title>');
      res.send(page);
    } catch (err) {
      console.warn('[resi-push-preview]', err.message);
      res.status(500).send('Preview indisponible.');
    }
  });


  app.get('/admin/previews/resi-push/player/:realmSlug/:name', requireAuth, adminOnly, (req, res) => {
    const serve = app.locals.guezServePlayerPage;
    if (typeof serve !== 'function') return res.status(503).send('Preview indisponible.');
    const setHeader = res.setHeader.bind(res);
    res.setHeader = (k, v) => setHeader(k, String(k).toLowerCase() === 'cache-control' ? 'private, no-store' : v);
    serve(req, res, { resiFiche: true });
  });

  // 2026-10-24 : preview polices auto-hébergées (Inter/Syne via /assets/fonts), voir server/fonts-preview.js
  require('./fonts-preview').registerFontsPreviewRoutes(app, { requireAuth, adminOnly });
  // 2026-10-24 : preview admin « animations Piixpal » (assets /assets/anim/), voir server/anim-preview.js
  require('./anim-preview').registerAnimPreviewRoutes(app, { requireAuth, adminOnly });
  // 2026-10-24 : preview admin « animation de scroll » Piixpal (pas en prod), voir server/scroll-anim-preview.js
  require('./scroll-anim-preview').registerScrollAnimPreviewRoutes(app, { requireAuth, adminOnly });
}

module.exports = { registerAdminPreviewsRoutes, renderListBody };
