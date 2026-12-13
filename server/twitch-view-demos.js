/**
 * Guezio-only preview: modern rectangular Marquee / List toggle designs.
 * Route: GET /cloche/twitch-view
 */
const { escapeHtml, FAVICON_LINK } = require('./nav');
const { featureGate } = require('../lib/site-access');

const PROPOSALS = [
  {
    id: 1,
    title: 'Slab',
    subtitle: 'Deux dalles rectangulaires collées, fond zinc, actif violet plein.'
  },
  {
    id: 2,
    title: 'Inset rail',
    subtitle: 'Piste creuse + pilule active qui glisse (segment control iOS, angles droits).'
  },
  {
    id: 3,
    title: 'Underline bar',
    subtitle: 'Texte sobre, barre rectangulaire sous l’onglet actif (type tab bar).'
  },
  {
    id: 4,
    title: 'Icon tiles',
    subtitle: 'Deux carreaux : icône bandeau / liste, label en dessous, bord fin.'
  },
  {
    id: 5,
    title: 'Split frame',
    subtitle: 'Cadre unique 1px, séparateur vertical central, actif en fill gauche/droite.'
  },
  {
    id: 6,
    title: 'Ghost outline',
    subtitle: 'Inactif transparent, actif bord violet épais + fond teinté (pas d’arrondi).'
  },
  {
    id: 7,
    title: 'Stacked chip',
    subtitle: 'Hauteur plus grande, typo mono uppercase, actif en gradient violet plat.'
  },
  {
    id: 8,
    title: 'LED strip',
    subtitle: 'Ligne LED 2px en bas du bouton actif, style studio live.'
  },
  {
    id: 9,
    title: 'Contrast block',
    subtitle: 'Actif blanc cassé / texte noir, inactif zinc (fort contraste product).'
  },
  {
    id: 10,
    title: 'Twitch brand bar',
    subtitle: 'Teinte #9146FF pure, actif plus saturé, labels courts MARQ / LIST.'
  },
  {
    id: 11,
    title: 'Hairline grid',
    subtitle: 'Grille fine type design system, actif fond 8% violet, padding large.'
  },
  {
    id: 12,
    title: 'Soft dock',
    subtitle: 'Barre dock zinc-900, boutons égaux, actif border + glow intérieur.'
  },
  {
    id: 13,
    title: 'Minimal text',
    subtitle: 'Presque sans chrome : mots Marquee / List, poids et opacité seulement.'
  },
  {
    id: 14,
    title: 'Badge pair',
    subtitle: 'Deux badges rectangulaires espacés (gap), pas de conteneur parent.'
  },
  {
    id: 15,
    title: 'Dense toolbar',
    subtitle: 'Compact 22px hauteur, pour s’aligner sur la barre d’outils leaderboard.'
  },
  {
    id: 16,
    title: 'Equal columns',
    subtitle: 'Largeur fixe 50/50, centré, idéal au-dessus du bandeau live.'
  },
  {
    id: 17,
    title: 'Icon + label row',
    subtitle: 'Icône FA à gauche du label dans chaque demi-cellule.'
  },
  {
    id: 18,
    title: 'Border accent',
    subtitle: 'Bord gauche 3px violet sur l’actif uniquement (style sidebar item).'
  },
  {
    id: 19,
    title: 'Glass rect',
    subtitle: 'Fond semi-transparent + blur simulé, bord blanc 10%, look modern glass.'
  },
  {
    id: 20,
    title: 'Prod+ polish',
    subtitle: 'Évolution du toggle actuel : angles 0, padding plus large, séparateur 1px.'
  }
];

const PAGE_CSS = `
  * { box-sizing: border-box; }
  body {
    margin: 0;
    min-height: 100vh;
    background: #0a0a0a;
    color: #e4e4e7;
    font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif;
  }
  .demo-brand {
    position: fixed;
    top: 0.75rem;
    left: 1rem;
    z-index: 20;
    font-weight: 700;
    font-size: 0.9rem;
    color: #fff;
    text-decoration: none;
  }
  .page {
    max-width: 72rem;
    margin: 0 auto;
    padding: 3.5rem 1.25rem 4rem;
  }
  .eyebrow {
    font-size: 0.7rem;
    text-transform: uppercase;
    letter-spacing: 0.12em;
    color: #71717a;
    margin: 0 0 0.5rem;
  }
  h1 {
    font-size: 1.75rem;
    letter-spacing: -0.03em;
    margin: 0 0 0.75rem;
    font-weight: 700;
  }
  .lead {
    font-size: 0.95rem;
    line-height: 1.6;
    color: #a1a1aa;
    max-width: 40rem;
    margin: 0 0 2rem;
  }
  .lead a { color: #c4b5fd; }
  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(17.5rem, 1fr));
    gap: 1rem;
  }
  .card {
    border: 1px solid #27272a;
    background: #111113;
    padding: 1rem 1rem 1.1rem;
    display: flex;
    flex-direction: column;
    gap: 0.85rem;
    min-height: 11.5rem;
  }
  .card__top {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.5rem;
  }
  .card__num {
    font-size: 0.7rem;
    font-weight: 700;
    color: #a78bfa;
    letter-spacing: 0.06em;
  }
  .card__title {
    margin: 0;
    font-size: 1rem;
    font-weight: 600;
    letter-spacing: -0.02em;
  }
  .card__desc {
    margin: 0;
    font-size: 0.75rem;
    line-height: 1.45;
    color: #71717a;
    flex: 1;
  }
  .card__stage {
    display: flex;
    align-items: center;
    justify-content: center;
    min-height: 3.25rem;
    padding: 0.65rem;
    background: #0a0a0a;
    border: 1px solid #1f1f23;
  }
  .foot {
    margin-top: 2.5rem;
    padding-top: 1.25rem;
    border-top: 1px solid #27272a;
    font-size: 0.75rem;
    color: #52525b;
    line-height: 1.55;
  }

  /* Shared interactive bits */
  .tv-toggle {
    display: inline-flex;
    user-select: none;
  }
  .tv-toggle button {
    font: inherit;
    cursor: pointer;
    border: none;
    background: transparent;
    color: inherit;
    margin: 0;
    padding: 0;
  }
  .tv-toggle button:focus-visible {
    outline: 2px solid #a78bfa;
    outline-offset: 2px;
  }

  /* === 1 Slab === */
  .tv-1 {
    border: 1px solid #3f3f46;
  }
  .tv-1 button {
    padding: 0.4rem 0.85rem;
    font-size: 0.7rem;
    font-weight: 600;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: #a1a1aa;
    background: #18181b;
  }
  .tv-1 button.is-on {
    background: #6d28d9;
    color: #f5f3ff;
  }

  /* === 2 Inset rail === */
  .tv-2 {
    padding: 3px;
    background: #18181b;
    border: 1px solid #3f3f46;
    gap: 0;
  }
  .tv-2 button {
    padding: 0.35rem 0.75rem;
    font-size: 0.68rem;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.03em;
    color: #71717a;
  }
  .tv-2 button.is-on {
    background: #4c1d95;
    color: #ede9fe;
  }

  /* === 3 Underline bar === */
  .tv-3 {
    gap: 0.15rem;
    border-bottom: 1px solid #27272a;
  }
  .tv-3 button {
    padding: 0.4rem 0.7rem 0.45rem;
    font-size: 0.75rem;
    font-weight: 500;
    color: #71717a;
    border-bottom: 2px solid transparent;
    margin-bottom: -1px;
  }
  .tv-3 button.is-on {
    color: #e9d5ff;
    border-bottom-color: #a78bfa;
  }

  /* === 4 Icon tiles === */
  .tv-4 { gap: 0.4rem; }
  .tv-4 button {
    width: 3.4rem;
    padding: 0.35rem 0.25rem 0.4rem;
    border: 1px solid #3f3f46;
    background: #18181b;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.2rem;
    color: #71717a;
    font-size: 0.55rem;
    font-weight: 600;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }
  .tv-4 button i { font-size: 0.85rem; }
  .tv-4 button.is-on {
    border-color: #8b5cf6;
    background: rgba(109, 40, 217, 0.25);
    color: #ede9fe;
  }

  /* === 5 Split frame === */
  .tv-5 {
    border: 1px solid #52525b;
  }
  .tv-5 button {
    padding: 0.4rem 0.8rem;
    font-size: 0.7rem;
    font-weight: 600;
    color: #a1a1aa;
  }
  .tv-5 button + button {
    border-left: 1px solid #52525b;
  }
  .tv-5 button.is-on {
    background: rgba(139, 92, 246, 0.35);
    color: #faf5ff;
  }

  /* === 6 Ghost outline === */
  .tv-6 { gap: 0.35rem; }
  .tv-6 button {
    padding: 0.38rem 0.75rem;
    font-size: 0.7rem;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: #71717a;
    border: 1px solid transparent;
  }
  .tv-6 button.is-on {
    border-color: #8b5cf6;
    border-width: 2px;
    color: #ede9fe;
    background: rgba(91, 33, 182, 0.2);
  }

  /* === 7 Stacked chip === */
  .tv-7 { border: 1px solid #3f3f46; }
  .tv-7 button {
    padding: 0.55rem 0.9rem;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 0.65rem;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: #71717a;
    background: #09090b;
  }
  .tv-7 button.is-on {
    background: linear-gradient(180deg, #7c3aed 0%, #5b21b6 100%);
    color: #fff;
  }

  /* === 8 LED strip === */
  .tv-8 { gap: 0; }
  .tv-8 button {
    position: relative;
    padding: 0.4rem 0.85rem 0.5rem;
    font-size: 0.7rem;
    font-weight: 600;
    color: #71717a;
    background: #18181b;
  }
  .tv-8 button.is-on { color: #f5f3ff; }
  .tv-8 button.is-on::after {
    content: '';
    position: absolute;
    left: 0; right: 0; bottom: 0;
    height: 2px;
    background: #c4b5fd;
    box-shadow: 0 0 8px rgba(196, 181, 253, 0.8);
  }

  /* === 9 Contrast block === */
  .tv-9 { border: 1px solid #3f3f46; }
  .tv-9 button {
    padding: 0.4rem 0.85rem;
    font-size: 0.72rem;
    font-weight: 700;
    color: #a1a1aa;
    background: #18181b;
  }
  .tv-9 button.is-on {
    background: #f4f4f5;
    color: #18181b;
  }

  /* === 10 Twitch brand bar === */
  .tv-10 { background: #18181b; border: 1px solid #9146ff55; }
  .tv-10 button {
    padding: 0.4rem 0.7rem;
    font-size: 0.65rem;
    font-weight: 800;
    letter-spacing: 0.06em;
    color: #a78bfa;
  }
  .tv-10 button.is-on {
    background: #9146ff;
    color: #fff;
  }

  /* === 11 Hairline grid === */
  .tv-11 {
    border: 1px solid #3f3f46;
    background: repeating-linear-gradient(
      0deg, transparent, transparent 7px, rgba(63,63,70,0.25) 7px, rgba(63,63,70,0.25) 8px
    );
  }
  .tv-11 button {
    padding: 0.5rem 1rem;
    font-size: 0.72rem;
    font-weight: 500;
    color: #a1a1aa;
  }
  .tv-11 button.is-on {
    background: rgba(139, 92, 246, 0.12);
    color: #ede9fe;
    box-shadow: inset 0 0 0 1px rgba(167, 139, 250, 0.45);
  }

  /* === 12 Soft dock === */
  .tv-12 {
    background: #18181b;
    border: 1px solid #27272a;
    padding: 0.2rem;
    gap: 0.15rem;
  }
  .tv-12 button {
    padding: 0.35rem 0.75rem;
    font-size: 0.7rem;
    font-weight: 600;
    color: #71717a;
  }
  .tv-12 button.is-on {
    color: #ede9fe;
    border: 1px solid rgba(167, 139, 250, 0.45);
    background: rgba(91, 33, 182, 0.22);
    box-shadow: inset 0 0 12px rgba(139, 92, 246, 0.15);
  }

  /* === 13 Minimal text === */
  .tv-13 { gap: 1rem; }
  .tv-13 button {
    padding: 0.2rem 0;
    font-size: 0.8rem;
    font-weight: 500;
    color: #52525b;
  }
  .tv-13 button.is-on {
    color: #fafafa;
    font-weight: 700;
  }

  /* === 14 Badge pair === */
  .tv-14 { gap: 0.45rem; background: transparent; }
  .tv-14 button {
    padding: 0.35rem 0.7rem;
    font-size: 0.68rem;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    border: 1px solid #3f3f46;
    color: #71717a;
    background: #0a0a0a;
  }
  .tv-14 button.is-on {
    border-color: #a78bfa;
    color: #ede9fe;
    background: rgba(76, 29, 149, 0.35);
  }

  /* === 15 Dense toolbar === */
  .tv-15 {
    border: 1px solid #3f3f46;
    height: 1.4rem;
  }
  .tv-15 button {
    padding: 0 0.55rem;
    font-size: 0.6rem;
    font-weight: 700;
    letter-spacing: 0.05em;
    text-transform: uppercase;
    color: #71717a;
    line-height: 1.35rem;
  }
  .tv-15 button.is-on {
    background: #5b21b6;
    color: #fff;
  }

  /* === 16 Equal columns === */
  .tv-16 {
    width: 100%;
    max-width: 12rem;
    border: 1px solid #52525b;
  }
  .tv-16 button {
    flex: 1;
    padding: 0.4rem 0.25rem;
    font-size: 0.68rem;
    font-weight: 600;
    text-align: center;
    color: #a1a1aa;
  }
  .tv-16 button.is-on {
    background: rgba(139, 92, 246, 0.4);
    color: #fff;
  }

  /* === 17 Icon + label === */
  .tv-17 { border: 1px solid #3f3f46; }
  .tv-17 button {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    padding: 0.4rem 0.7rem;
    font-size: 0.7rem;
    font-weight: 600;
    color: #71717a;
    background: #18181b;
  }
  .tv-17 button i { font-size: 0.75rem; opacity: 0.85; }
  .tv-17 button.is-on {
    background: #6d28d9;
    color: #faf5ff;
  }

  /* === 18 Border accent === */
  .tv-18 { flex-direction: column; width: 7.5rem; border: 1px solid #27272a; }
  .tv-18 button {
    text-align: left;
    padding: 0.4rem 0.65rem;
    font-size: 0.72rem;
    font-weight: 600;
    color: #71717a;
    border-left: 3px solid transparent;
    background: #0a0a0a;
  }
  .tv-18 button.is-on {
    color: #ede9fe;
    border-left-color: #a78bfa;
    background: rgba(91, 33, 182, 0.18);
  }

  /* === 19 Glass rect === */
  .tv-19 {
    border: 1px solid rgba(255, 255, 255, 0.1);
    background: rgba(39, 39, 42, 0.55);
    backdrop-filter: blur(8px);
  }
  .tv-19 button {
    padding: 0.4rem 0.8rem;
    font-size: 0.7rem;
    font-weight: 600;
    color: rgba(228, 228, 231, 0.65);
  }
  .tv-19 button.is-on {
    background: rgba(167, 139, 250, 0.28);
    color: #fafafa;
    box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.08);
  }

  /* === 20 Prod+ polish === */
  .tv-20 {
    border: 1px solid rgba(139, 92, 246, 0.4);
    overflow: hidden;
  }
  .tv-20 button {
    padding: 0.35rem 0.75rem;
    font-size: 0.65rem;
    font-weight: 600;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: rgba(196, 181, 253, 0.75);
  }
  .tv-20 button + button {
    border-left: 1px solid rgba(139, 92, 246, 0.35);
  }
  .tv-20 button.is-on {
    color: #ede9fe;
    background: rgba(91, 33, 182, 0.4);
  }
`;

function renderToggleMarkup(id) {
  const labels = {
    4: null,
    10: { a: 'MARQ', b: 'LIST' },
    15: { a: 'Marq', b: 'List' },
    17: null
  };
  if (id === 4) {
    return `<div class="tv-toggle tv-4" data-demo="${id}" role="group" aria-label="View mode">
      <button type="button" class="is-on" data-mode="marquee" title="Marquee"><i class="fa-solid fa-grip-lines" aria-hidden="true"></i><span>Marquee</span></button>
      <button type="button" data-mode="list" title="List"><i class="fa-solid fa-list" aria-hidden="true"></i><span>List</span></button>
    </div>`;
  }
  if (id === 17) {
    return `<div class="tv-toggle tv-17" data-demo="${id}" role="group" aria-label="View mode">
      <button type="button" class="is-on" data-mode="marquee"><i class="fa-solid fa-grip-lines" aria-hidden="true"></i>Marquee</button>
      <button type="button" data-mode="list"><i class="fa-solid fa-list" aria-hidden="true"></i>List</button>
    </div>`;
  }
  const a = labels[id]?.a || 'Marquee';
  const b = labels[id]?.b || 'List';
  return `<div class="tv-toggle tv-${id}" data-demo="${id}" role="group" aria-label="View mode">
    <button type="button" class="is-on" data-mode="marquee">${escapeHtml(a)}</button>
    <button type="button" data-mode="list">${escapeHtml(b)}</button>
  </div>`;
}

function renderTwitchViewDemosPage() {
  const cards = PROPOSALS.map((p) => `
    <article class="card" id="prop-${p.id}">
      <div class="card__top">
        <span class="card__num">#${String(p.id).padStart(2, '0')}</span>
        <h2 class="card__title">${escapeHtml(p.title)}</h2>
      </div>
      <p class="card__desc">${escapeHtml(p.subtitle)}</p>
      <div class="card__stage">${renderToggleMarkup(p.id)}</div>
    </article>
  `).join('');

  return `<!doctype html>
<html lang="fr" class="dark">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="robots" content="noindex, nofollow">
  ${FAVICON_LINK}
  <title>Twitch Marquee / List · propositions guez.io</title>
  <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.6.0/css/all.min.css">
  <style>${PAGE_CSS}</style>
</head>
<body>
  <a href="/" class="demo-brand">guez.io</a>
  <main class="page">
    <p class="eyebrow">Preview interne · guezio only</p>
    <h1>Toggle Marquee / List</h1>
    <p class="lead">
      <strong>${PROPOSALS.length} propositions</strong> de sélection rectangulaire (design moderne, angles droits).
      Clique chaque paire pour tester l’état actif. Dis-moi le numéro que tu préfères pour le brancher en prod.
      <br><a href="/cloche">← Hub /cloche</a>
    </p>
    <div class="grid">${cards}</div>
    <p class="foot">
      Accès réservé au compte guezio (404 pour les autres). Aucun impact sur le leaderboard tant qu’une variante n’est pas choisie.
    </p>
  </main>
  <script>
    document.querySelectorAll('.tv-toggle').forEach((group) => {
      group.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-mode]');
        if (!btn || !group.contains(btn)) return;
        group.querySelectorAll('button[data-mode]').forEach((b) => {
          b.classList.toggle('is-on', b === btn);
        });
      });
    });
  </script>
</body>
</html>`;
}

function registerTwitchViewDemos(app, { requireAuth, db } = {}) {
  const previewGate = [featureGate('internal_demos')];

  app.get(['/cloche/twitch-view', '/cloche/twitch-view/'], ...previewGate, (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.type('html').send(renderTwitchViewDemosPage());
  });
}

module.exports = {
  PROPOSALS,
  renderTwitchViewDemosPage,
  registerTwitchViewDemos
};
