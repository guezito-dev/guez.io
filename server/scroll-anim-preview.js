'use strict';
/**
 * 2026-10-24 : preview admin « animation de scroll » (piixpal 0.4.0, MIT), demandée après la validation des
 * animations A-E. PAS EN PROD : aucune page publique ne change.
 *   GET /admin/previews/scroll-anim?o=1..4   longue page maquette (sidebar, ticker, bouton de scroll factices)
 *     o=1 Scrolly (comme guez.dev)   o=2 Shibe   o=3 Bitbug orange   o=4 Mage (sprite wizard, barre maison)
 * Assets locaux seulement (/assets/anim/), pas de script inline (CSP inchangée). Admin seulement (adminOnly de
 * admin-previews.js), noindex, private no-store.
 */

const V = '0.4.0';
const C = '/assets/anim/piixpal/c';
const CSS_HREF = '/assets/anim/scroll-preview.css?v=20261024a';
const MAGE_JS = '/assets/anim/guez-scroll-mage.js?v=20261024a';

const OPTIONS = {
  1: {
    title: 'Scrolly',
    pal: 'pal scrolly, do="progress"',
    text: 'Le même coureur que sur guez.dev, en orange guez.io : il court sur la barre de lecture au-dessus du ticker et fait la fête en bas de page.',
    tags: `<piix-pal pal="scrolly" box="#gz-scroll-rail" color="#ff8000" aria-hidden="true"></piix-pal>`,
    scripts: [`${C}/scrolly.min.js?v=${V}`],
  },
  2: {
    title: 'Shibe',
    pal: 'pal shibe, do="progress"',
    text: 'Un shiba à la place du coureur : plus « mascotte », toujours sur la même barre orange.',
    tags: `<piix-pal pal="shibe" do="progress" box="#gz-scroll-rail" color="#ff8000" aria-hidden="true"></piix-pal>`,
    scripts: [`${C}/scrolly.min.js?v=${V}`, `${C}/shibe.min.js?v=${V}`],
  },
  3: {
    title: 'Bitbug orange',
    pal: 'pal bitbug, do="progress", hue -60',
    text: 'Le scarabée de la page 404, recoloré orange : la même petite bête d’une page à l’autre.',
    tags: `<piix-pal pal="bitbug" do="progress" box="#gz-scroll-rail" color="#ff8000" hue="-60" aria-hidden="true"></piix-pal>`,
    scripts: [`${C}/scrolly.min.js?v=${V}`, `${C}/bitbug.min.js?v=${V}`],
  },
  4: {
    title: 'Mage',
    pal: 'sprite wizard 28 px + barre maison',
    text: 'Le mage de l’écran de chargement /player (A1) marche sur une barre orange de 2 px ; il se retourne quand on remonte. Petit script local (60 lignes), pas de fête en fin de page.',
    tags: '',
    scripts: [`${C}/wizard.min.js?v=${V}`, MAGE_JS],
  },
};
const RECO = 4;

const NAMES = ['Xursh', 'Guez', 'Guezio', 'Base', 'Kaelys', 'Mordrak', 'Sylvara', 'Thalric', 'Nyxie', 'Brumhild', 'Zarkos', 'Elunia',
  'Grimbol', 'Ashveil', 'Torvak', 'Lumen', 'Vexira', 'Haldor', 'Sombrelune', 'Pyrrha'];
const REALMS = ['hyjal', 'ysondre', 'dalaran', 'archimonde', 'elune', 'kirin-tor', 'voljin', 'sargeras'];
const CLASSES = ['Mage Feu', 'Druide Gardien', 'Prêtre Discipline', 'Chasseur de démons Vengeance', 'Évocateur Préservation',
  'Paladin Protection', 'Démoniste Affliction', 'Moine Marche-vent'];

function rows(n) {
  let out = '';
  for (let i = 0; i < n; i++) {
    const score = (3940 - i * 6.3 - (i % 7) * 0.9).toFixed(1);
    out += `<tr><td>${i + 1}</td><td>${NAMES[(i * 7) % NAMES.length]}</td><td class="sp-hide-m">${REALMS[(i * 3) % REALMS.length]}</td>`
      + `<td class="sp-cls sp-hide-m">${CLASSES[(i * 5) % CLASSES.length]}</td><td class="sp-score">${score}</td></tr>`;
  }
  return out;
}

function renderScrollAnimPreviewPage(o) {
  const k = /^[1-4]$/.test(o) ? Number(o) : RECO;
  const opt = OPTIONS[k];
  const tabs = Object.keys(OPTIONS).map((n) => {
    const on = Number(n) === k;
    return `<a class="sp-opt${on ? ' is-on' : ''}" href="/admin/previews/scroll-anim?o=${n}"${on ? ' aria-current="page"' : ''}>`
      + `<span class="sp-opt__k">${n}</span>${OPTIONS[n].title}${Number(n) === RECO ? ' · reco' : ''}</a>`;
  }).join('');
  const scripts = opt.scripts.map((s) => `<script src="${s}" defer></script>`).join('\n');
  return `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="robots" content="noindex, nofollow">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="color-scheme" content="dark">
<title>Preview animation de scroll · guez.io</title>
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="/assets/fonts/rubik-site.css?v=20261024p">
<link rel="stylesheet" href="${CSS_HREF}">
</head>
<body class="sp">
<aside class="sp-side" aria-hidden="true"><p class="sp-side__logo">guez<span>.io</span></p><i class="sp-side__i is-on"></i><i class="sp-side__i"></i><i class="sp-side__i"></i><i class="sp-side__i"></i><i class="sp-side__i"></i></aside>
<main class="sp-main">
  <p class="sp-tag">Preview admin, non publiée</p>
  <h1 class="sp-h1">Animation de scroll</h1>
  <p class="sp-intro">Une petite créature avance sur une barre de lecture orange, juste au-dessus du ticker Twitch, à droite de la sidebar, comme Scrolly sur guez.dev. Elle s’arrête avant le bouton de scroll. Faites défiler la page. Piixpal ${V} (MIT), servi depuis <code>/assets/anim/</code>, aucune requête externe. <a class="sp-back" href="/admin/previews">← Chantiers</a> · <a class="sp-back" href="/admin/previews/animations">Animations A-E</a></p>
  <nav class="sp-opts" aria-label="Options">${tabs}</nav>
  <div class="sp-desc">
    <p><strong>${k} · ${opt.title}</strong> <span class="sp-back">(${opt.pal})</span>${k === RECO ? ' <span class="sp-reco">recommandé</span>' : ''}</p>
    <p>${opt.text}</p>
    <p>Mobile (&lt; 768 px) : la barre passe en pleine largeur au-dessus du ticker et s’arrête avant le bouton de scroll. Si c’est trop chargé, on peut la masquer sur mobile. Mouvement réduit : la créature est figée, la barre suit quand même le scroll.</p>
  </div>
  <table class="sp-table">
    <thead><tr><th>#</th><th>Personnage</th><th class="sp-hide-m">Royaume</th><th class="sp-hide-m">Spé</th><th class="sp-score">Score</th></tr></thead>
    <tbody>${rows(90)}</tbody>
  </table>
  <p class="sp-end">Fin de page (données factices)</p>
</main>
<div class="sp-ticker" aria-hidden="true"><span><b>● LIVE</b> Kaelys · +18 Ara-Kara</span><span><b>● LIVE</b> Mordrak · +17 Prieuré</span><span><b>● LIVE</b> Nyxie · +19 Brasserie</span><span><b>● LIVE</b> Haldor · +16 Fonderie</span></div>
<span class="sp-jump" aria-hidden="true">↑</span>
<div id="gz-scroll-rail" class="gz-srail" aria-hidden="true"></div>
${opt.tags}
${scripts}
</body>
</html>`;
}

function registerScrollAnimPreviewRoutes(app, { requireAuth, adminOnly }) {
  app.get('/admin/previews/scroll-anim', requireAuth, adminOnly, (req, res) => {
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.setHeader('Cache-Control', 'private, no-store');
    res.type('html').send(renderScrollAnimPreviewPage(String(req.query.o || '')));
  });
}

module.exports = { registerScrollAnimPreviewRoutes, renderScrollAnimPreviewPage };
