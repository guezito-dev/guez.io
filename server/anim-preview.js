'use strict';
/**
 * 2026-10-24 : preview admin « animations Piixpal » (créatures pixel, piixpal 0.4.0, MIT).
 *   GET /admin/previews/animations   maquettes des emplacements proposés (chargement /player, watchlist vide,
 *                                    /lfg sans résultat, page 404, bannière maintenance WCL)
 * Aucune page de prod n'est modifiée. Bibliothèque auto-hébergée dans /assets/anim/piixpal/ (aucun CDN, aucune
 * requête tierce). Pas de script inline : seulement des balises <piix-*> et des <script src> locaux (CSP inchangée).
 * Admin seulement (adminOnly de admin-previews.js), noindex + private, no-store.
 */

const V = '0.4.0';
const LIB = '/assets/anim/piixpal';
const CSS_HREF = '/assets/anim/anim-preview.css?v=20261024a';
const COMPONENTS = ['wizard', 'flick', 'lurk', 'moss', 'bitbug', 'thread'];

function renderAnimPreviewPage() {
  const scripts = [`${LIB}/core.min.js?v=${V}`, ...COMPONENTS.map((c) => `${LIB}/c/${c}.min.js?v=${V}`)]
    .map((s) => `<script src="${s}"></script>`).join('\n');
  return `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="robots" content="noindex, nofollow">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="color-scheme" content="dark">
<title>Preview animations · guez.io</title>
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="/assets/fonts/fonts.css?v=20261024b">
<link rel="stylesheet" href="${CSS_HREF}">
</head>
<body class="ap">
<main class="ap-main">
  <header class="ap-head">
    <p class="ap-tag">Preview admin, non publiée</p>
    <h1>Animations pixel (Piixpal)</h1>
    <p class="ap-intro">Maquettes seulement : aucune page du site ne change. Piixpal ${V} (licence MIT), servi par guez.io depuis <code>/assets/anim/piixpal/</code>, aucune requête vers un CDN. Moteur 49 Ko (19 Ko gzip) + 2 à 6 Ko par créature, chargés seulement sur les pages qui en ont une. Les créatures ne prennent que les clics posés sur elles et restent immobiles si « réduire les animations » est activé.</p>
    <nav class="ap-nav"><a href="/admin/previews">Chantiers</a><a href="#a">A · Chargement /player</a><a href="#b">B · Watchlist vide</a><a href="#c">C · /lfg sans résultat</a><a href="#d">D · Page 404</a><a href="#e">E · Maintenance WCL</a></nav>
  </header>

  <section class="ap-sec" id="a">
    <h2 class="ap-h2"><span class="ap-k">A</span>Écran de chargement /player <span class="ap-where">pendant « fetch rio »</span></h2>
    <div class="ap-grid">
      <figure class="ap-card">
        <figcaption class="ap-cap"><span class="ap-k">A1</span><span class="ap-t">Mage pixel</span><span class="ap-pal">sprite wizard, 40 px</span><span class="ap-reco">recommandé</span></figcaption>
        <div class="ap-stage ap-stage--load">
          <div class="player-loading-shimmer-card">
            <div class="player-loading-shimmer-head">
              <div class="player-loading-avatar-wrap"><div class="player-loading-avatar-shimmer" aria-hidden="true"></div></div>
              <div class="player-loading-shimmer-meta"><p class="player-loading-shimmer-name">Xursh</p><p class="player-loading-shimmer-realm">hyjal</p></div>
              <piix-sprite class="ap-load-sprite" name="wizard" size="40" look="wander" aria-hidden="true"></piix-sprite>
            </div>
            <div class="player-loading-script-log">
              <p class="player-loading-script-line"><span class="player-loading-script-prompt">$</span> fetch rio --char=xursh --realm=hyjal</p>
              <p class="player-loading-script-line"><span class="player-loading-script-ok">✓</span> profile <span class="player-loading-script-dim">season-mn-2</span> · Xursh</p>
              <p class="player-loading-script-line"><span class="player-loading-script-dim">→</span> loading guez.io board ranks…</p>
              <p class="player-loading-script-line"><span class="player-loading-script-dim">→</span> matching warcraft logs…<span class="player-loading-script-cursor"></span></p>
            </div>
          </div>
        </div>
        <p class="ap-note">Le mage remplace l’espace vide à droite du nom, dans l’en-tête de la carte. Il respire, cligne, regarde autour de lui ; un clic le fait sauter. Le log « fetch rio » ne change pas. Disparaît avec l’écran de chargement.</p>
      </figure>
      <figure class="ap-card">
        <figcaption class="ap-cap"><span class="ap-k">A2</span><span class="ap-t">Flamme orange</span><span class="ap-pal">sprite flick, 44 px, rendu pixel</span></figcaption>
        <div class="ap-stage ap-stage--load">
          <div class="player-loading-shimmer-card">
            <div class="player-loading-shimmer-head">
              <div class="player-loading-avatar-wrap"><div class="player-loading-avatar-shimmer" aria-hidden="true"></div></div>
              <div class="player-loading-shimmer-meta"><p class="player-loading-shimmer-name">Xursh</p><p class="player-loading-shimmer-realm">hyjal</p></div>
              <piix-sprite class="ap-load-sprite" name="flick" size="44" render="pixel" look="wander" aria-hidden="true"></piix-sprite>
            </div>
            <div class="player-loading-script-log">
              <p class="player-loading-script-line"><span class="player-loading-script-prompt">$</span> fetch rio --char=xursh --realm=hyjal</p>
              <p class="player-loading-script-line"><span class="player-loading-script-ok">✓</span> profile <span class="player-loading-script-dim">season-mn-2</span> · Xursh</p>
              <p class="player-loading-script-line"><span class="player-loading-script-dim">→</span> loading guez.io board ranks…</p>
              <p class="player-loading-script-line"><span class="player-loading-script-dim">→</span> matching warcraft logs…<span class="player-loading-script-cursor"></span></p>
            </div>
          </div>
        </div>
        <p class="ap-note">Même place, une petite flamme dans l’orange du site (#ff8000), comme une torche de donjon. Plus discrète en couleur, plus « marque » que le mage.</p>
      </figure>
    </div>
  </section>

  <section class="ap-sec" id="b">
    <h2 class="ap-h2"><span class="ap-k">B</span>Watchlist vide <span class="ap-where">/watchlist, aucun personnage suivi</span></h2>
    <div class="ap-grid">
      <figure class="ap-card">
        <figcaption class="ap-cap"><span class="ap-k">B</span><span class="ap-t">Lurk jette un œil</span><span class="ap-pal">pal lurk</span><span class="ap-reco">recommandé</span></figcaption>
        <div class="ap-stage">
          <div class="ap-panel" id="ap-wl-panel">
            <div class="ap-panel__h">Personnages suivis <span>0 / 10</span></div>
            <div class="ap-form"><span class="ap-input">Nom-Royaume</span><span class="ap-btn">Ajouter</span></div>
            <p class="wl-empty wl-empty--compact" id="ap-wl-empty">Aucun personnage suivi pour l’instant.</p>
          </div>
        </div>
        <p class="ap-note">Lurk se cache derrière le bord du cadre « Personnages suivis » et suit le curseur des yeux ; s’il est approché, il se baisse. Seulement quand la liste est vide : dès le premier personnage ajouté, il n’est plus là.</p>
      </figure>
    </div>
  </section>

  <section class="ap-sec" id="c">
    <h2 class="ap-h2"><span class="ap-k">C</span>/lfg sans résultat <span class="ap-where">filtres trop stricts</span></h2>
    <div class="ap-grid">
      <figure class="ap-card">
        <figcaption class="ap-cap"><span class="ap-k">C</span><span class="ap-t">Moss lit en attendant</span><span class="ap-pal">pal moss</span></figcaption>
        <div class="ap-stage">
          <div class="ap-filters"><span class="ap-chip is-on">Tank</span><span class="ap-chip is-on">Résilient 20+</span><span class="ap-chip">Push</span><span class="ap-chip is-on">Lundi 21 h</span></div>
          <p class="avail-browse-empty-filters is-visible" id="ap-lfg-empty">Aucun joueur ne correspond à ces filtres.</p>
        </div>
        <p class="ap-note">Un champignon s’installe sur la phrase, tourne les pages, finit par s’endormir. Trois clics sur lui : il va lire ailleurs. Ne s’affiche que quand le message « aucun joueur » est visible.</p>
      </figure>
    </div>
  </section>

  <section class="ap-sec" id="d">
    <h2 class="ap-h2"><span class="ap-k">D</span>Page 404 <span class="ap-where">aujourd’hui : page nginx brute</span></h2>
    <div class="ap-grid">
      <figure class="ap-card ap-wide">
        <figcaption class="ap-cap"><span class="ap-k">D</span><span class="ap-t">Bitbug sur les chiffres</span><span class="ap-pal">pal bitbug, recoloré orange</span><span class="ap-reco">recommandé</span></figcaption>
        <div class="ap-stage ap-404">
          <a class="ap-brand" href="/">guez.io</a>
          <p class="ap-404-code" id="ap-404-code">404</p>
          <p class="ap-404-t">Cette page n’existe pas.</p>
          <p class="ap-404-s">Le lien est peut-être ancien, ou le personnage a changé de nom.</p>
          <a class="ap-btn ap-btn--link" href="/">Retour au classement</a>
        </div>
        <p class="ap-note">Un petit scarabée marche sur le vrai contour des chiffres, saute les espaces et s’enfuit quand le curseur approche. Demande une vraie page 404 (aujourd’hui, nginx affiche sa page par défaut) : à faire au moment de la mise en prod si tu valides.</p>
      </figure>
    </div>
  </section>

  <section class="ap-sec" id="e">
    <h2 class="ap-h2"><span class="ap-k">E</span>Bannière maintenance Warcraft Logs <span class="ap-where">/player, /watchlist, /lfg, seulement si WCL est down</span></h2>
    <div class="ap-grid">
      <figure class="ap-card ap-wide">
        <figcaption class="ap-cap"><span class="ap-k">E</span><span class="ap-t">Araignée sur la bannière</span><span class="ap-pal">pal thread</span></figcaption>
        <div class="ap-stage ap-stage--wcl">
          <div class="guez-wcl-maint" id="ap-wcl" role="status">
            <span class="guez-wcl-maint__ico" aria-hidden="true"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="miter" stroke-linecap="square"><path d="M8 1.75 15 14.25H1z"/><path d="M8 6.25v3.5"/><path d="M8 11.75v.5"/></svg></span>
            <p class="guez-wcl-maint__text"><strong>Warcraft Logs est actuellement en maintenance.</strong> Les données WCL (logs, DPS, défensifs) ne sont pas mises à jour sur guez.io pour le moment.</p>
            <span class="guez-wcl-maint__close" aria-hidden="true">×</span>
          </div>
          <div class="ap-skel"><i></i><i></i><i></i></div>
        </div>
        <p class="ap-note">Une araignée descend au bout de son fil sous la bannière (« les logs prennent la poussière »), se balance au défilement et remonte quand on approche. Disparaît avec la bannière (× ou fin de maintenance).</p>
      </figure>
    </div>
  </section>

  <section class="ap-sec">
    <h2 class="ap-h2">Écartés volontairement</h2>
    <p class="ap-intro">Classement (top 3, lignes, en-têtes) et logo du header : visibles à chaque visite, une créature y deviendrait vite du bruit. Modale d’accueil : déjà chargée en contenu. Les emplacements retenus ne s’affichent que dans des moments creux (attente, vide, erreur).</p>
  </section>
</main>

<piix-pal pal="lurk" on="#ap-wl-panel" at=".8"></piix-pal>
<piix-pal pal="moss" on="#ap-lfg-empty" at=".72"></piix-pal>
<piix-pal pal="bitbug" on="#ap-404-code" hue="-60"></piix-pal>
<piix-pal pal="thread" on="#ap-wcl" at=".88" length="48"></piix-pal>

${scripts}
</body>
</html>`;
}

function registerAnimPreviewRoutes(app, { requireAuth, adminOnly }) {
  app.get('/admin/previews/animations', requireAuth, adminOnly, (req, res) => {
    res.type('html').send(renderAnimPreviewPage());
  });
}

module.exports = { registerAnimPreviewRoutes, renderAnimPreviewPage };
