/**
 * Guezio-only preview: color treatments for the LFG "I AM RESI" badge.
 * Route: GET /cloche/lfg-resi
 */
const { escapeHtml, FAVICON_LINK } = require('./nav');
const { featureGate } = require('../lib/site-access');

const THEMES = [
  {
    id: 'current',
    title: 'Zinc (ancien)',
    note: 'Ancienne prod — même famille que PUSH / Boost. Peu distinct.'
  },
  {
    id: 'emerald',
    title: 'Émeraude outline',
    note: 'Couleur marque guez.io. Clair, cohérent avec le site.',
    recommended: true,
    live: true
  },
  {
    id: 'emerald-fill',
    title: 'Émeraude plein',
    note: 'Fond vert + texte clair. Plus visible, un peu plus « badge succès ».'
  },
  {
    id: 'amber',
    title: 'Ambre outline',
    note: 'Or / niveau. Se démarque bien des badges activité zinc.',
    recommended: true
  },
  {
    id: 'amber-fill',
    title: 'Ambre plein',
    note: 'Plein or. Très lisible ; attention à ne pas voler la vedette au score Rio.'
  },
  {
    id: 'sky',
    title: 'Ciel / résilience',
    note: 'Bleu froid, distinct du vert site et du zinc. Look « stats / palier ».'
  },
  {
    id: 'violet',
    title: 'Violet mythique',
    note: 'Ton clé mythique. Plus « jeu », un peu proche des news violettes.'
  },
  {
    id: 'rose',
    title: 'Rose soft',
    note: 'Accent doux. Moins « statut compétitif », plus décoratif.'
  },
  {
    id: 'lime',
    title: 'Lime punch',
    note: 'Vert plus clair / saturé que l’émeraude. Très visible sur fond sombre.'
  },
  {
    id: 'gold-rail',
    title: 'Rail or',
    note: 'Zinc discret + barre or à gauche. Comme le bandeau Pinned News en prod.'
  }
];

const PAGE_CSS = `
  *, *::before, *::after { box-sizing: border-box; }
  html, body {
    margin: 0;
    background: #0a0a0a;
    color: #fafafa;
    font-family: ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, sans-serif;
    -webkit-font-smoothing: antialiased;
  }
  a { color: inherit; }
  .demo-brand {
    position: fixed; top: 1.1rem; left: 1.25rem; z-index: 4;
    font-size: 1.35rem; font-weight: 700; letter-spacing: -0.04em;
    text-decoration: none; color: #fff; opacity: 0.9;
  }
  .demo-brand:hover { opacity: 1; }
  .page { max-width: 44rem; margin: 0 auto; padding: 5rem 1.15rem 4rem; }
  .eyebrow {
    font-size: 0.68rem; font-weight: 700; letter-spacing: 0.18em;
    text-transform: uppercase; color: #34d399; margin: 0 0 0.65rem;
  }
  h1 {
    font-size: clamp(1.55rem, 4vw, 2.15rem); font-weight: 750;
    letter-spacing: -0.035em; margin: 0 0 0.7rem; line-height: 1.12;
  }
  .lead {
    font-size: 0.95rem; line-height: 1.6; color: #a1a1aa;
    margin: 0 0 1.6rem; max-width: 38rem;
  }
  .lead a { color: #6ee7b7; text-decoration: none; }
  .lead a:hover { text-decoration: underline; }
  .toc {
    display: flex; flex-wrap: wrap; gap: 0.4rem; margin: 0 0 2.2rem;
  }
  .toc a {
    font-size: 0.72rem; font-weight: 650; letter-spacing: 0.04em;
    text-transform: uppercase; text-decoration: none;
    border: 1px solid #3f3f46; color: #d4d4d8; padding: 0.32rem 0.55rem;
  }
  .toc a:hover { border-color: #71717a; color: #fff; }
  .toc a.is-rec { border-color: rgba(251, 191, 36, 0.55); color: #fbbf24; }
  .toc a.is-live { border-color: rgba(52, 211, 153, 0.45); color: #6ee7b7; }
  .proposal { margin: 0 0 2.15rem; }
  .proposal__head { margin: 0 0 0.7rem; }
  .proposal__id {
    font-size: 0.68rem; font-weight: 700; letter-spacing: 0.14em;
    text-transform: uppercase; color: #71717a;
  }
  .proposal__id .rec {
    margin-left: 0.55rem; color: #fbbf24; letter-spacing: 0.08em;
  }
  .proposal__id .live {
    margin-left: 0.55rem; color: #34d399; letter-spacing: 0.08em;
  }
  .proposal__title {
    font-size: 1.12rem; font-weight: 700; margin: 0.2rem 0 0.28rem;
    letter-spacing: -0.02em;
  }
  .proposal__note { margin: 0; font-size: 0.84rem; line-height: 1.5; color: #a1a1aa; }
  .stage {
    border: 1px solid #27272a;
    background: #09090b;
    padding: 0.85rem;
  }
  .foot { font-size: 0.78rem; color: #52525b; line-height: 1.55; }

  .mock-card {
    border: 1px solid #27272a;
    background: rgba(24, 24, 27, 0.55);
    padding: 1rem 1.15rem;
  }
  .mock-card__top {
    display: flex; align-items: center; justify-content: space-between; gap: 0.75rem;
  }
  .mock-card__name {
    display: flex; align-items: center; gap: 0.45rem; min-width: 0;
    font-weight: 600; font-size: 1rem; color: #F48CBA;
  }
  .mock-card__spec {
    width: 1.125rem; height: 1.125rem; border-radius: 0.125rem;
    background: linear-gradient(135deg, #F48CBA, #7c3aed); flex-shrink: 0;
  }
  .mock-card__score {
    font-size: 1.2rem; font-weight: 700; font-variant-numeric: tabular-nums;
    color: #e55b85; flex-shrink: 0;
  }
  .mock-card__rule {
    height: 1px; margin: 0.42rem 0 0.36rem;
    background: rgba(63, 63, 70, 0.55);
  }
  .mock-card__meta {
    display: flex; align-items: flex-start; justify-content: space-between; gap: 0.75rem;
  }
  .mock-card__schedule {
    display: inline-flex; align-items: center; gap: 0.35rem;
    font-size: 0.8125rem; color: #a1a1aa; min-width: 0;
  }
  .mock-card__schedule-icon { color: #52525b; font-size: 0.75rem; }
  .mock-card__schedule-days { font-weight: 500; color: #d4d4d8; white-space: nowrap; }
  .mock-card__schedule-sep { color: #52525b; }
  .mock-card__schedule-time {
    color: #e4e4e7; font-weight: 500; font-variant-numeric: tabular-nums; white-space: nowrap;
  }
  .mock-card__badges {
    display: flex; flex-direction: column; align-items: flex-end; gap: 0.25rem;
    flex-shrink: 0; margin-left: auto;
  }
  .mock-card__badges-row {
    display: flex; flex-wrap: nowrap; justify-content: flex-end; align-items: center; gap: 0.25rem;
  }
  .mock-type-badge,
  .mock-resi-badge {
    display: inline-flex; align-items: center;
    padding: 0.2rem 0.5rem; border-radius: 0;
    font-size: 0.6875rem; font-weight: 600; letter-spacing: 0.02em;
    text-transform: uppercase; white-space: nowrap; line-height: 1.25;
  }
  .mock-type-badge {
    background: #09090b; color: #a1a1aa; border: 1px solid #3f3f46;
  }
  .mock-resi-badge {
    border: 1px solid var(--resi-border, #3f3f46);
    background: var(--resi-bg, #09090b);
    color: var(--resi-color, #a1a1aa);
    box-shadow: var(--resi-shadow, none);
    border-left: var(--resi-left, 1px solid var(--resi-border, #3f3f46));
  }
  .mock-langs {
    display: grid; gap: 0.65rem;
  }
  .mock-lang-label {
    font-size: 0.68rem; font-weight: 700; letter-spacing: 0.1em;
    text-transform: uppercase; color: #52525b; margin: 0 0 0.35rem;
  }

  .mock-card[data-theme="current"] {
    --resi-bg: #09090b;
    --resi-border: #3f3f46;
    --resi-color: #a1a1aa;
  }
  .mock-card[data-theme="emerald"] {
    --resi-bg: rgba(6, 78, 59, 0.22);
    --resi-border: rgba(52, 211, 153, 0.55);
    --resi-color: #6ee7b7;
  }
  .mock-card[data-theme="emerald-fill"] {
    --resi-bg: rgba(16, 185, 129, 0.92);
    --resi-border: rgba(16, 185, 129, 0.95);
    --resi-color: #022c22;
  }
  .mock-card[data-theme="amber"] {
    --resi-bg: rgba(120, 53, 15, 0.28);
    --resi-border: rgba(251, 191, 36, 0.55);
    --resi-color: #fbbf24;
  }
  .mock-card[data-theme="amber-fill"] {
    --resi-bg: rgba(245, 158, 11, 0.95);
    --resi-border: rgba(245, 158, 11, 1);
    --resi-color: #1c1917;
  }
  .mock-card[data-theme="sky"] {
    --resi-bg: rgba(12, 74, 110, 0.32);
    --resi-border: rgba(56, 189, 248, 0.55);
    --resi-color: #7dd3fc;
  }
  .mock-card[data-theme="violet"] {
    --resi-bg: rgba(76, 29, 149, 0.28);
    --resi-border: rgba(167, 139, 250, 0.55);
    --resi-color: #c4b5fd;
  }
  .mock-card[data-theme="rose"] {
    --resi-bg: rgba(136, 19, 55, 0.28);
    --resi-border: rgba(244, 114, 182, 0.5);
    --resi-color: #f9a8d4;
  }
  .mock-card[data-theme="lime"] {
    --resi-bg: rgba(54, 83, 20, 0.32);
    --resi-border: rgba(163, 230, 53, 0.55);
    --resi-color: #bef264;
  }
  .mock-card[data-theme="gold-rail"] {
    --resi-bg: #09090b;
    --resi-border: #3f3f46;
    --resi-left: 3px solid #eab308;
    --resi-color: #eab308;
  }

  @media (max-width: 520px) {
    .mock-card__meta { flex-direction: column; align-items: stretch; gap: 0.45rem; }
    .mock-card__badges { align-items: flex-end; width: 100%; }
  }
`;

function renderMockCard(themeId, { resiLabel, scheduleDays }) {
  return `<article class="mock-card" data-theme="${escapeHtml(themeId)}">
    <div class="mock-card__top">
      <div class="mock-card__name">Neopally <span class="mock-card__spec" aria-hidden="true"></span></div>
      <span class="mock-card__score">3497.8</span>
    </div>
    <div class="mock-card__rule" aria-hidden="true"></div>
    <div class="mock-card__meta">
      <div class="mock-card__schedule">
        <span class="mock-card__schedule-icon" aria-hidden="true">🕒</span>
        <span class="mock-card__schedule-days">${escapeHtml(scheduleDays)}</span>
        <span class="mock-card__schedule-sep">·</span>
        <span class="mock-card__schedule-time">00:01 – 23:59</span>
      </div>
      <div class="mock-card__badges">
        <div class="mock-card__badges-row">
          <span class="mock-resi-badge">${escapeHtml(resiLabel)}</span>
        </div>
        <div class="mock-card__badges-row">
          <span class="mock-type-badge">PUSH</span>
          <span class="mock-type-badge">Offers boosting services</span>
        </div>
      </div>
    </div>
  </article>`;
}

function renderProposal(theme, index) {
  const n = String(index + 1).padStart(2, '0');
  const flags = [
    theme.live ? '<span class="live">en prod</span>' : '',
    theme.recommended ? '<span class="rec">recommandé</span>' : ''
  ].filter(Boolean).join('');
  return `<article class="proposal" id="${escapeHtml(theme.id)}">
    <div class="proposal__head">
      <span class="proposal__id">#${n}${flags}</span>
      <h2 class="proposal__title">${escapeHtml(theme.title)}</h2>
      <p class="proposal__note">${escapeHtml(theme.note)}</p>
    </div>
    <div class="stage">
      <div class="mock-langs">
        <div>
          <p class="mock-lang-label">FR</p>
          ${renderMockCard(theme.id, { resiLabel: 'JE SUIS RÉSI 16', scheduleDays: 'Tous les jours' })}
        </div>
        <div>
          <p class="mock-lang-label">EN</p>
          ${renderMockCard(theme.id, { resiLabel: 'I AM RESI 16', scheduleDays: 'Every day' })}
        </div>
      </div>
    </div>
  </article>`;
}

function renderLfgResiDemosPage() {
  const toc = THEMES.map((t) => {
    const cls = t.live ? 'is-live' : (t.recommended ? 'is-rec' : '');
    return `<a href="#${escapeHtml(t.id)}" class="${cls}">${escapeHtml(t.title)}</a>`;
  }).join('');
  return `<!doctype html>
<html lang="fr" class="dark">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="robots" content="noindex,nofollow">
  ${FAVICON_LINK}
  <title>LFG · badge RÉSI · couleurs · guez.io</title>
  <style>${PAGE_CSS}</style>
</head>
<body>
  <a href="/" class="demo-brand">guez.io</a>
  <main class="page">
    <p class="eyebrow">Preview interne · guezio only</p>
    <h1>Couleurs du badge I AM RESI</h1>
    <p class="lead">
      ${THEMES.length} propositions pour le badge de résilience actuelle sur
      <a href="/lfg">/lfg</a>, à côté de PUSH / Boost (qui restent zinc).
      Rien n’est appliqué en prod tant que tu n’as pas choisi.
      <br><a href="/cloche">← Hub /cloche</a>
    </p>
    <nav class="toc" aria-label="Propositions">${toc}</nav>
    ${THEMES.map(renderProposal).join('')}
    <p class="foot">
      Accès réservé (404 sinon). Dis-moi le numéro ou le nom (Émeraude outline, Ambre, Rail or, …)
      et je l’applique sur les cartes /lfg.
    </p>
  </main>
</body>
</html>`;
}

function registerLfgResiDemos(app) {
  const previewGate = [featureGate('internal_demos')];
  app.get(['/cloche/lfg-resi', '/cloche/lfg-resi/'], ...previewGate, (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.type('html').send(renderLfgResiDemosPage());
  });
}

module.exports = {
  THEMES,
  registerLfgResiDemos,
  renderLfgResiDemosPage
};
