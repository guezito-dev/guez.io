const { escapeHtml, FAVICON_LINK } = require('./nav');
const { featureGate } = require('../lib/site-access');

const DEMO_NAME = 'Guezio';
const DEMO_REALM = 'voljin';

const PLAYER_UI_VARIANTS = {
  1: {
    slug: 'player-ui-1',
    title: 'Référence',
    subtitle: 'Layout actuel /player — baseline pour comparer les propositions.',
    tags: ['prod']
  },
  2: {
    slug: 'player-ui-2',
    title: 'Cinéma',
    subtitle: 'Hero plein écran type affiche, score géant, clés en bandeau horizontal scroll.'
  },
  3: {
    slug: 'player-ui-3',
    title: 'Éditorial',
    subtitle: 'Magazine : nom XXL à gauche, score + rangs en colonne, tableaux full-width empilés.'
  },
  4: {
    slug: 'player-ui-4',
    title: 'Split',
    subtitle: 'Deux panneaux 45/55 : profil + timed keys à gauche, recent keys sticky à droite.'
  },
  5: {
    slug: 'player-ui-5',
    title: 'Cards',
    subtitle: 'Fini le tableau desktop — uniquement des cartes clés (mobile-first sur grand écran).'
  },
  6: {
    slug: 'player-ui-6',
    title: 'Timeline',
    subtitle: 'Timed keys en frise verticale avec points et filets (pas de table).'
  },
  7: {
    slug: 'player-ui-7',
    title: 'Focus',
    subtitle: 'Colonne étroite centrée (~40rem) — lecture type app, hero minimal.'
  },
  8: {
    slug: 'player-ui-8',
    title: 'Command',
    subtitle: 'Dashboard dense : sidebar stats + zone data, typo mono, grille serrée.'
  },
  9: {
    slug: 'player-ui-9',
    title: 'Spotlight',
    subtitle: 'Hero score en spotlight radial, sections en accordéon visuel empilé.'
  },
  10: {
    slug: 'player-ui-10',
    title: 'Atlas',
    subtitle: 'Tuiles donjon (grille 2 col.) avec métriques WCL intégrées dans chaque carte.'
  },
  11: {
    slug: 'player-ui-11',
    title: 'Rail',
    subtitle: 'Navigation latérale fixe (stats + ancres) — contenu principal scroll à droite.'
  },
  12: {
    slug: 'player-ui-12',
    title: 'Strip',
    subtitle: 'Bandeau horizontal de métriques sous le hero — tableaux en dessous, lecture en Z.'
  },
  13: {
    slug: 'player-ui-13',
    title: 'Ledger',
    subtitle: 'Registre comptable : lignes horizontales, typo serrée, tableaux bordés type relevé.'
  },
  14: {
    slug: 'player-ui-14',
    title: 'Mosaic',
    subtitle: 'Grille bento asymétrique — hero large + timed keys en tuile dominante.'
  },
  15: {
    slug: 'player-ui-15',
    title: 'Pulse',
    subtitle: 'Accents néon pulsés, hero en dégradé animé, sections séparées par des bandes lumineuses.'
  },
  16: {
    slug: 'player-ui-16',
    title: 'Vault',
    subtitle: 'Dossier sécurisé : panneaux encastrés, bordures épaisses, fond granuleux sombre.'
  },
  17: {
    slug: 'player-ui-17',
    title: 'Prism',
    subtitle: 'Split chromatique — moitié gauche froide / droite chaude, séparation diagonale.'
  },
  18: {
    slug: 'player-ui-18',
    title: 'Index',
    subtitle: 'Page sommaire : hero minimal, timed keys en liste numérotée (pas de tableau desktop).'
  },
  19: {
    slug: 'player-ui-19',
    title: 'Stage',
    subtitle: 'Scène théâtrale : rideau sombre, timed keys sur estrade centrale spotlight.'
  },
  20: {
    slug: 'player-ui-20',
    title: 'Flux',
    subtitle: 'Sections qui se chevauchent en décalé — profondeur par superposition et ombres portées.'
  }
};

const UI_DEMO_NAV_CSS = `
  body.player-ui-demo-body { padding-bottom: 5.75rem; }
  .player-ui-demo-nav {
    position: fixed;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 60;
    border-top: 1px solid #27272a;
    background: rgba(9, 9, 11, 0.96);
    backdrop-filter: blur(10px);
  }
  .player-ui-demo-nav-inner {
    max-width: 80rem;
    margin: 0 auto;
    padding: 0.65rem 1rem 0.85rem;
  }
  .player-ui-demo-label {
    margin: 0 0 0.5rem;
    font-size: 0.6875rem;
    color: #71717a;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }
  .player-ui-demo-label strong { color: #34d399; font-weight: 600; text-transform: none; letter-spacing: 0; }
  .player-ui-demo-tabs {
    display: flex;
    gap: 0.35rem;
    overflow-x: auto;
    padding-bottom: 0.15rem;
    scrollbar-width: thin;
  }
  .player-ui-demo-tab {
    flex-shrink: 0;
    padding: 0.35rem 0.65rem;
    border: 1px solid #3f3f46;
    color: #a1a1aa;
    font-size: 0.6875rem;
    font-weight: 500;
    text-decoration: none;
    white-space: nowrap;
    transition: border-color 0.15s, color 0.15s, background 0.15s;
  }
  .player-ui-demo-tab:hover { border-color: #52525b; color: #fff; }
  .player-ui-demo-tab.is-active {
    border-color: rgb(var(--guez-accent-rgb) / 0.55);
    color: var(--guez-accent);
    background: rgb(var(--guez-accent-rgb) / 0.08);
  }
  .player-ui-demo-banner {
    margin-bottom: 1rem;
    padding: 0.85rem 1rem;
    border: 1px solid rgba(52, 211, 153, 0.28);
    background: rgba(6, 78, 59, 0.18);
    font-size: 0.8125rem;
    color: #d1fae5;
    line-height: 1.5;
  }
  .player-ui-demo-banner strong { color: #6ee7b7; }
  .player-ui-demo-banner p { margin: 0; }
  .player-ui-demo-banner p + p { margin-top: 0.35rem; color: rgba(209, 250, 229, 0.78); }
`;

const HUB_CSS = `
  @import url('/assets/fonts/fonts.css?v=20261024b');
  *, *::before, *::after { box-sizing: border-box; }
  body {
    margin: 0;
    min-height: 100vh;
    background: #0a0a0a;
    color: #e4e4e7;
    font-family: 'Inter', system-ui, sans-serif;
    -webkit-font-smoothing: antialiased;
  }
  .demo-brand {
    position: fixed;
    top: 1.25rem;
    left: 1.25rem;
    font-size: 1.5rem;
    font-weight: 700;
    letter-spacing: -0.04em;
    color: #fff;
    text-decoration: none;
    opacity: 0.9;
    z-index: 2;
  }
  .cloche-page { max-width: 56rem; margin: 0 auto; padding: 5rem 1.5rem 3rem; }
  .cloche-eyebrow { font-size: 0.6875rem; letter-spacing: 0.14em; text-transform: uppercase; color: #71717a; margin: 0 0 0.75rem; }
  .cloche-title { font-size: clamp(1.75rem, 4vw, 2.35rem); font-weight: 700; letter-spacing: -0.03em; margin: 0 0 0.75rem; }
  .cloche-lead { color: #a1a1aa; line-height: 1.65; margin: 0 0 2rem; max-width: 42rem; }
  .cloche-lead strong { color: #d4d4d8; font-weight: 500; }
  .cloche-grid { display: grid; gap: 0.85rem; grid-template-columns: repeat(auto-fill, minmax(15rem, 1fr)); }
  .cloche-card {
    display: block;
    padding: 1rem 1.1rem;
    border: 1px solid #27272a;
    background: #18181b;
    text-decoration: none;
    color: inherit;
    transition: border-color 0.15s, transform 0.15s;
  }
  .cloche-card:hover { border-color: #3f3f46; transform: translateY(-1px); }
  .cloche-card.is-prod { border-color: rgba(52, 211, 153, 0.35); }
  .cloche-card__top { display: flex; justify-content: space-between; align-items: center; gap: 0.5rem; margin-bottom: 0.5rem; }
  .cloche-card__num { font-size: 0.6875rem; color: #52525b; font-weight: 600; }
  .cloche-card__tags { display: flex; gap: 0.35rem; flex-wrap: wrap; }
  .cloche-tag { font-size: 0.625rem; padding: 0.15rem 0.4rem; border: 1px solid #3f3f46; color: #a1a1aa; text-transform: uppercase; letter-spacing: 0.06em; }
  .cloche-tag--prod { border-color: rgba(52, 211, 153, 0.4); color: #34d399; }
  .cloche-card__title { margin: 0 0 0.35rem; font-size: 1rem; font-weight: 600; }
  .cloche-card__desc { margin: 0; font-size: 0.8125rem; color: #a1a1aa; line-height: 1.45; }
  .cloche-foot { margin-top: 2rem; font-size: 0.8125rem; color: #52525b; line-height: 1.55; }
  .cloche-section { margin-top: 2.5rem; padding-top: 2rem; border-top: 1px solid #27272a; }
  .cloche-section__title { margin: 0 0 0.5rem; font-size: 1.125rem; font-weight: 600; }
  .cloche-section__lead { margin: 0 0 1rem; color: #a1a1aa; line-height: 1.55; max-width: 40rem; }
  .cloche-section__cta {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    padding: 0.55rem 0.9rem;
    border: 1px solid #3f3f46;
    color: #e4e4e7;
    text-decoration: none;
    font-size: 0.8125rem;
    font-weight: 500;
  }
  .cloche-section__cta:hover { border-color: #52525b; color: #fff; }
`;

const UI_SHARED_HELPERS = `
  .player-ui-layout .max-w-7xl { transition: max-width 0.2s ease; }
  .player-ui-layout--5 .player-log-panel.player-keys-panel,
  .player-ui-layout--6 .player-log-panel.player-keys-panel,
  .player-ui-layout--10 .player-log-panel.player-keys-panel,
  .player-ui-layout--18 .player-log-panel.player-keys-panel { display: none !important; }
  .player-ui-layout--5 .player-log-cards-mobile,
  .player-ui-layout--6 .player-log-cards-mobile,
  .player-ui-layout--10 .player-log-cards-mobile,
  .player-ui-layout--18 .player-log-cards-mobile {
    display: grid !important;
    grid-template-columns: 1fr;
    gap: 0.85rem;
  }
  @media (min-width: 768px) {
    .player-ui-layout--5 .player-log-cards-mobile,
    .player-ui-layout--6 .player-log-cards-mobile {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .player-ui-layout--10 .player-log-cards-mobile {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 1rem;
    }
  }
  @media (min-width: 1280px) {
    .player-ui-layout--10 .player-log-cards-mobile {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }
  }
`;

const VARIANT_CSS = {
  1: `
    .player-ui-layout--1 .player-hero { border-radius: 0; }
  `,
  2: `
    .player-ui-v2 { background: #030303 !important; }
    .player-ui-layout--2 .max-w-7xl { max-width: 100% !important; padding-left: 0 !important; padding-right: 0 !important; }
    .player-ui-layout--2 .player-hero {
      position: relative;
      margin: 0 0 1.5rem !important;
      padding: 3.5rem 1.5rem 2rem !important;
      border: none !important;
      border-radius: 0 !important;
      background:
        linear-gradient(180deg, rgba(0,0,0,0.15) 0%, rgba(0,0,0,0.82) 72%),
        radial-gradient(ellipse 90% 120% at 18% 0%, rgba(52, 211, 153, 0.22), transparent 58%),
        #111 !important;
      min-height: 14rem;
    }
    .player-ui-layout--2 .player-hero-grid { position: relative; z-index: 1; }
    .player-ui-layout--2 .player-hero-score-desktop {
      position: absolute !important;
      top: 1.25rem;
      right: 1.5rem;
      display: block !important;
    }
    .player-ui-layout--2 .player-hero-score-desktop .font-mono {
      font-size: clamp(3rem, 9vw, 4.75rem) !important;
      line-height: 1 !important;
      text-shadow: 0 8px 32px rgba(0,0,0,0.55);
    }
    .player-ui-layout--2 .player-page-title { font-size: clamp(1.75rem, 5vw, 2.75rem) !important; }
    .player-ui-layout--2 .player-keys-columns { display: block !important; }
    .player-ui-layout--2 .player-keys-columns > section + section { margin-top: 2rem; }
    .player-ui-layout--2 .player-log-panel {
      overflow-x: auto !important;
      border-radius: 0 !important;
      border-left: 0 !important;
      border-right: 0 !important;
    }
    .player-ui-layout--2 .player-log-table { min-width: 58rem; }
    .player-ui-layout--2 h2.text-lg {
      padding: 0 1.25rem;
      font-size: 0.75rem !important;
      letter-spacing: 0.16em;
      text-transform: uppercase;
      color: #71717a;
    }
  `,
  3: `
    .player-ui-v3 { background: #fafafa !important; color: #18181b !important; }
    .player-ui-v3.text-white { color: #18181b !important; }
    .player-ui-layout--3 .max-w-7xl { max-width: 72rem !important; }
    .player-ui-layout--3 .text-white,
    .player-ui-layout--3 .text-zinc-400,
    .player-ui-layout--3 .text-zinc-500 { color: inherit !important; }
    .player-ui-layout--3 .player-hero {
      border: none !important;
      background: transparent !important;
      padding: 0.5rem 0 2rem !important;
      margin-bottom: 0 !important;
    }
    .player-ui-layout--3 .player-hero-grid--has-ranks {
      display: grid !important;
      grid-template-columns: minmax(0, 1.4fr) minmax(12rem, 0.55fr) !important;
      gap: 2rem !important;
      align-items: end !important;
    }
    .player-ui-layout--3 .player-page-title { font-size: clamp(2.5rem, 7vw, 4.25rem) !important; line-height: 0.95 !important; letter-spacing: -0.04em; }
    .player-ui-layout--3 .player-hero-subtitle { color: #52525b !important; font-size: 1rem !important; margin-top: 0.75rem !important; }
    .player-ui-layout--3 .player-hero-score-desktop .font-mono { font-size: 3.5rem !important; color: #18181b !important; }
    .player-ui-layout--3 .player-keys-columns { display: block !important; gap: 0 !important; }
    .player-ui-layout--3 .player-keys-columns > section { margin-bottom: 2.5rem; }
    .player-ui-layout--3 .player-keys-panel,
    .player-ui-layout--3 .player-recent-keys-panel,
    .player-ui-layout--3 .player-log-card {
      background: #fff !important;
      border: 1px solid #e4e4e7 !important;
      color: #18181b !important;
      box-shadow: 0 18px 40px -36px rgba(0,0,0,0.25);
    }
    .player-ui-layout--3 h2.text-lg { font-size: 0.6875rem !important; letter-spacing: 0.2em; text-transform: uppercase; color: #71717a !important; border-bottom: 2px solid #18181b; padding-bottom: 0.5rem; }
    .player-ui-layout--3 .player-log-table thead th { color: #71717a !important; }
    .player-ui-layout--3 .text-emerald-400 { color: #047857 !important; }
  `,
  4: `
    .player-ui-v4 { background: #08080a !important; }
    .player-ui-layout--4 .max-w-7xl { max-width: 100% !important; }
    .player-ui-layout--4 #player-page.max-w-7xl {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(18rem, 26rem);
      gap: 1rem;
      align-items: start;
      padding-left: 1rem;
      padding-right: 1rem;
    }
    .player-ui-layout--4 #player-page > .mb-6,
    .player-ui-layout--4 #player-page > .player-ui-demo-banner,
    .player-ui-layout--4 #player-page > .player-demo-banner { grid-column: 1 / -1; }
    .player-ui-layout--4 .player-hero { grid-column: 1; margin-bottom: 0 !important; }
    .player-ui-layout--4 .player-keys-columns {
      display: contents !important;
    }
    .player-ui-layout--4 .player-keys-columns > section:first-of-type { grid-column: 1; }
    .player-ui-layout--4 .player-keys-columns > section:last-of-type {
      grid-column: 2;
      grid-row: 2 / span 3;
      position: sticky;
      top: 1rem;
      align-self: start;
      max-height: calc(100vh - 7rem);
      overflow: auto;
    }
    @media (max-width: 1023px) {
      .player-ui-layout--4 #player-page.max-w-7xl { grid-template-columns: 1fr; }
      .player-ui-layout--4 .player-keys-columns > section:last-of-type { position: static; max-height: none; grid-row: auto; }
    }
    .player-ui-layout--4 .player-hero {
      border-left: 3px solid #34d399 !important;
      border-radius: 0 !important;
      background: #111113 !important;
    }
    .player-ui-layout--4 .player-keys-columns > section:last-of-type .player-recent-keys-panel {
      border: 1px dashed #3f3f46 !important;
      background: #0c0c0e !important;
    }
  `,
  5: `
    .player-ui-v5 { background: #0a0a0c !important; }
    .player-ui-layout--5 .player-log-panel { display: none !important; }
    .player-ui-layout--5 .player-log-cards-mobile { display: grid !important; }
    .player-ui-layout--5 .player-log-card {
      border-radius: 1rem !important;
      border: 1px solid #27272a !important;
      background: linear-gradient(145deg, #141416, #0e0e10) !important;
      padding: 1.25rem !important;
    }
    .player-ui-layout--5 h2.text-lg::after {
      content: ' · cartes';
      font-size: 0.625rem;
      color: #52525b;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      margin-left: 0.35rem;
    }
  `,
  6: `
    .player-ui-v6 { background: #09090b !important; }
    .player-ui-layout--6 .player-log-panel { display: none !important; }
    .player-ui-layout--6 .player-log-cards-mobile {
      display: grid !important;
      position: relative;
      padding-left: 1.5rem;
    }
    .player-ui-layout--6 .player-log-cards-mobile::before {
      content: '';
      position: absolute;
      left: 0.45rem;
      top: 0.5rem;
      bottom: 0.5rem;
      width: 2px;
      background: linear-gradient(180deg, #34d399, rgba(52,211,153,0.08));
    }
    .player-ui-layout--6 .player-log-card {
      position: relative;
      border: none !important;
      border-left: 2px solid #34d399 !important;
      border-radius: 0 0.75rem 0.75rem 0 !important;
      background: #121214 !important;
      margin-left: 0.25rem;
    }
    .player-ui-layout--6 .player-log-card::before {
      content: '';
      position: absolute;
      left: -1.62rem;
      top: 1.35rem;
      width: 0.65rem;
      height: 0.65rem;
      border-radius: 50%;
      background: #34d399;
      box-shadow: 0 0 0 4px rgba(52,211,153,0.15);
    }
  `,
  7: `
    .player-ui-v7 { background: #050506 !important; }
    .player-ui-layout--7 .max-w-7xl {
      max-width: 40rem !important;
      margin-left: auto !important;
      margin-right: auto !important;
    }
    .player-ui-layout--7 .player-hero {
      text-align: center;
      border: none !important;
      background: transparent !important;
      padding-top: 0.5rem !important;
    }
    .player-ui-layout--7 .player-hero-grid,
    .player-ui-layout--7 .player-hero-name-block,
    .player-ui-layout--7 .player-hero-links,
    .player-ui-layout--7 .player-hero-ranks-wrap { justify-content: center; text-align: center; }
    .player-ui-layout--7 .player-hero-score-desktop,
    .player-ui-layout--7 .player-hero-score-mobile { text-align: center !important; }
    .player-ui-layout--7 .player-hero-score-desktop .font-mono { font-size: 3.75rem !important; }
    .player-ui-layout--7 .player-keys-columns { gap: 2.5rem !important; }
    .player-ui-layout--7 .player-keys-panel,
    .player-ui-layout--7 .player-recent-keys-panel,
    .player-ui-layout--7 .player-log-card {
      border-radius: 1.25rem !important;
      border-color: #1f1f23 !important;
      background: #0d0d0f !important;
    }
    .player-ui-layout--7 h2.text-lg { text-align: center; font-weight: 500; color: #a1a1aa !important; }
  `,
  8: `
    .player-ui-v8 {
      background: #040408 !important;
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace !important;
    }
    .player-ui-layout--8 .player-page-content { font-family: inherit !important; }
    .player-ui-layout--8 #player-page.max-w-7xl {
      display: grid;
      grid-template-columns: 13.5rem minmax(0, 1fr);
      gap: 1rem;
      align-items: start;
    }
    .player-ui-layout--8 #player-page > .mb-6,
    .player-ui-layout--8 #player-page > .player-ui-demo-banner,
    .player-ui-layout--8 #player-page > .player-demo-banner { grid-column: 1 / -1; }
    .player-ui-layout--8 .player-hero {
      grid-column: 1;
      grid-row: 2 / span 2;
      position: sticky;
      top: 1rem;
      padding: 1rem !important;
      font-size: 0.8125rem;
      border: 1px solid #1e3a2f !important;
      background: #06060a !important;
      border-radius: 0 !important;
    }
    .player-ui-layout--8 .player-hero-score-desktop .font-mono { font-size: 2rem !important; }
    .player-ui-layout--8 .player-page-title { font-size: 1rem !important; }
    .player-ui-layout--8 .player-keys-columns {
      grid-column: 2;
      display: block !important;
    }
    @media (max-width: 900px) {
      .player-ui-layout--8 #player-page.max-w-7xl { grid-template-columns: 1fr; }
      .player-ui-layout--8 .player-hero { position: static; grid-row: auto; }
    }
    .player-ui-layout--8 .player-log-table { font-size: 0.75rem !important; }
    .player-ui-layout--8 .player-log-table th { color: #34d399 !important; font-size: 0.625rem !important; }
    .player-ui-layout--8 h2.text-lg { font-size: 0.6875rem !important; color: #34d399 !important; letter-spacing: 0.1em; text-transform: uppercase; }
  `,
  9: `
    .player-ui-v9 { background: #050505 !important; }
    .player-ui-layout--9 .player-hero {
      position: relative;
      overflow: hidden;
      border: none !important;
      border-radius: 1.5rem !important;
      padding: 2rem 1.5rem !important;
      background: #111 !important;
      text-align: center;
    }
    .player-ui-layout--9 .player-hero::before {
      content: '';
      position: absolute;
      inset: -30%;
      background: radial-gradient(circle at 50% 40%, rgba(52, 211, 153, 0.28), transparent 58%);
      pointer-events: none;
    }
    .player-ui-layout--9 .player-hero > * { position: relative; z-index: 1; }
    .player-ui-layout--9 .player-hero-score-desktop,
    .player-ui-layout--9 .player-hero-score-mobile {
      display: block !important;
      text-align: center !important;
      margin-top: 0.5rem;
    }
    .player-ui-layout--9 .player-hero-score-desktop .font-mono {
      font-size: clamp(3.25rem, 10vw, 5rem) !important;
      filter: drop-shadow(0 0 28px rgba(52,211,153,0.35));
    }
    .player-ui-layout--9 .player-keys-columns { display: block !important; }
    .player-ui-layout--9 .player-keys-columns > section {
      margin-bottom: 1rem;
      padding: 1rem 1.1rem 1.1rem;
      border: 1px solid #27272a;
      border-radius: 1rem;
      background: #0c0c0c;
    }
    .player-ui-layout--9 .player-keys-columns > section > h2 { margin-bottom: 0.75rem !important; }
    .player-ui-layout--9 .player-keys-panel,
    .player-ui-layout--9 .player-recent-keys-panel { border: none !important; background: transparent !important; }
  `,
  10: `
    .player-ui-v10 { background: #08080a !important; }
    .player-ui-layout--10 .player-log-panel { display: none !important; }
    .player-ui-layout--10 .player-log-cards-mobile { display: grid !important; }
    .player-ui-layout--10 .player-log-card {
      border-radius: 1rem !important;
      border: 1px solid #27272a !important;
      background:
        linear-gradient(160deg, rgba(39,39,42,0.95), rgba(17,17,19,0.98)) !important;
      padding: 1rem !important;
      min-height: 11rem;
    }
    .player-ui-layout--10 .player-log-card .flex.justify-between.items-start {
      border-bottom: 1px solid #27272a;
      padding-bottom: 0.65rem;
      margin-bottom: 0.75rem !important;
    }
    .player-ui-layout--10 .player-log-card .font-semibold.text-emerald-400.text-xl {
      font-size: 1.5rem !important;
      line-height: 1;
    }
    .player-ui-layout--10 h2.text-lg {
      display: flex;
      align-items: center;
      gap: 0.5rem;
    }
    .player-ui-layout--10 h2.text-lg::before {
      content: '';
      width: 0.5rem;
      height: 0.5rem;
      border-radius: 2px;
      background: #34d399;
    }
  `,
  11: `
    .player-ui-v11 { background: #070709 !important; }
    .player-ui-layout--11 #player-page.max-w-7xl {
      display: grid;
      grid-template-columns: 11.5rem minmax(0, 1fr);
      gap: 1.25rem;
      align-items: start;
    }
    .player-ui-layout--11 #player-page > .mb-6,
    .player-ui-layout--11 #player-page > .player-ui-demo-banner,
    .player-ui-layout--11 #player-page > .player-demo-banner { grid-column: 1 / -1; }
    .player-ui-layout--11 .player-hero {
      grid-column: 1;
      grid-row: 2 / span 4;
      position: sticky;
      top: 1rem;
      padding: 1rem 0.85rem !important;
      border: 1px solid #27272a !important;
      border-radius: 0.75rem !important;
      background: #0e0e11 !important;
    }
    .player-ui-layout--11 .player-hero-score-desktop .font-mono { font-size: 2.25rem !important; }
    .player-ui-layout--11 .player-page-title { font-size: 1.05rem !important; }
    .player-ui-layout--11 .player-keys-columns {
      grid-column: 2;
      display: block !important;
    }
    .player-ui-layout--11 .player-keys-columns > section + section { margin-top: 1.75rem; }
    @media (max-width: 900px) {
      .player-ui-layout--11 #player-page.max-w-7xl { grid-template-columns: 1fr; }
      .player-ui-layout--11 .player-hero { position: static; grid-row: auto; }
    }
  `,
  12: `
    .player-ui-v12 { background: #09090b !important; }
    .player-ui-layout--12 .player-hero {
      margin-bottom: 0 !important;
      border: none !important;
      border-bottom: 1px solid #27272a !important;
      border-radius: 0 !important;
      padding-bottom: 1.25rem !important;
    }
    .player-ui-layout--12 .player-hero-grid--has-ranks::after {
      content: '';
      display: block;
      grid-column: 1 / -1;
      height: 1px;
      background: linear-gradient(90deg, transparent, #34d399, transparent);
      margin-top: 1rem;
      opacity: 0.45;
    }
    .player-ui-layout--12 .player-hero-ranks-wrap {
      display: flex !important;
      flex-wrap: wrap;
      gap: 0.5rem 1.25rem;
      padding: 0.85rem 1rem;
      border: 1px solid #27272a;
      background: #111113;
      border-radius: 0.5rem;
      margin-top: 0.75rem;
    }
    .player-ui-layout--12 .player-keys-columns { display: block !important; }
    .player-ui-layout--12 .player-keys-columns > section { margin-bottom: 2rem; }
    .player-ui-layout--12 h2.text-lg {
      font-size: 0.6875rem !important;
      letter-spacing: 0.14em;
      text-transform: uppercase;
      color: #71717a !important;
    }
  `,
  13: `
    .player-ui-v13 {
      background: #f4f4f5 !important;
      color: #18181b !important;
      font-family: Georgia, 'Times New Roman', serif !important;
    }
    .player-ui-v13.text-white { color: #18181b !important; }
    .player-ui-layout--13 .text-white,
    .player-ui-layout--13 .text-zinc-400,
    .player-ui-layout--13 .text-zinc-500 { color: #52525b !important; }
    .player-ui-layout--13 .player-hero {
      border: 2px solid #18181b !important;
      border-radius: 0 !important;
      background: #fff !important;
      padding: 1.5rem !important;
    }
    .player-ui-layout--13 .player-page-title { font-family: Georgia, serif !important; font-size: 2.25rem !important; }
    .player-ui-layout--13 .player-keys-panel,
    .player-ui-layout--13 .player-recent-keys-panel,
    .player-ui-layout--13 .player-log-card {
      border: 1px solid #d4d4d8 !important;
      background: #fff !important;
      box-shadow: none !important;
    }
    .player-ui-layout--13 .player-log-table {
      border-collapse: collapse !important;
    }
    .player-ui-layout--13 .player-log-table th,
    .player-ui-layout--13 .player-log-table td {
      border-bottom: 1px solid #e4e4e7 !important;
      padding-top: 0.55rem !important;
      padding-bottom: 0.55rem !important;
    }
    .player-ui-layout--13 .player-log-table thead th {
      border-bottom: 2px solid #18181b !important;
      font-size: 0.6875rem !important;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: #71717a !important;
    }
    .player-ui-layout--13 .text-emerald-400 { color: #047857 !important; }
    .player-ui-layout--13 h2.text-lg {
      font-variant: small-caps;
      letter-spacing: 0.06em;
      border-bottom: 1px solid #18181b;
      padding-bottom: 0.35rem;
    }
  `,
  14: `
    .player-ui-v14 { background: #08080a !important; }
    .player-ui-layout--14 #player-page.max-w-7xl {
      display: grid;
      grid-template-columns: repeat(6, minmax(0, 1fr));
      gap: 0.85rem;
      align-items: start;
    }
    .player-ui-layout--14 #player-page > .mb-6,
    .player-ui-layout--14 #player-page > .player-ui-demo-banner,
    .player-ui-layout--14 #player-page > .player-demo-banner { grid-column: 1 / -1; }
    .player-ui-layout--14 .player-hero {
      grid-column: 1 / span 4;
      margin-bottom: 0 !important;
      min-height: 10rem;
      border-radius: 1rem !important;
      background: linear-gradient(135deg, #141416, #0a0a0c) !important;
    }
    .player-ui-layout--14 .player-keys-columns { display: contents !important; }
    .player-ui-layout--14 .player-keys-columns > section:first-of-type {
      grid-column: 1 / span 6;
      grid-row: 3;
    }
    .player-ui-layout--14 .player-keys-columns > section:last-of-type {
      grid-column: 5 / span 2;
      grid-row: 2;
      align-self: start;
    }
    @media (max-width: 1023px) {
      .player-ui-layout--14 #player-page.max-w-7xl { grid-template-columns: 1fr; }
      .player-ui-layout--14 .player-hero,
      .player-ui-layout--14 .player-keys-columns > section { grid-column: 1 / -1 !important; grid-row: auto !important; }
    }
    .player-ui-layout--14 .player-log-panel { border-radius: 1rem !important; overflow: hidden !important; }
  `,
  15: `
    .player-ui-v15 { background: #030305 !important; }
    @keyframes player-ui-pulse-glow {
      0%, 100% { opacity: 0.55; }
      50% { opacity: 1; }
    }
    .player-ui-layout--15 .player-hero {
      position: relative;
      overflow: hidden;
      border: 1px solid rgba(52, 211, 153, 0.35) !important;
      border-radius: 1rem !important;
      background: #0a0a0c !important;
    }
    .player-ui-layout--15 .player-hero::before {
      content: '';
      position: absolute;
      inset: 0;
      background: linear-gradient(120deg, rgba(52,211,153,0.18), transparent 45%, rgba(16,185,129,0.12));
      animation: player-ui-pulse-glow 4s ease-in-out infinite;
      pointer-events: none;
    }
    .player-ui-layout--15 .player-hero > * { position: relative; z-index: 1; }
    .player-ui-layout--15 .player-keys-columns { display: block !important; }
    .player-ui-layout--15 .player-keys-columns > section {
      position: relative;
      margin-bottom: 1.25rem;
      padding-top: 1rem;
    }
    .player-ui-layout--15 .player-keys-columns > section::before {
      content: '';
      position: absolute;
      top: 0;
      left: 0;
      right: 0;
      height: 2px;
      background: linear-gradient(90deg, #34d399, transparent);
      animation: player-ui-pulse-glow 3s ease-in-out infinite;
    }
    .player-ui-layout--15 .player-hero-score-desktop .font-mono {
      text-shadow: 0 0 24px rgba(52, 211, 153, 0.45);
    }
  `,
  16: `
    .player-ui-v16 {
      background:
        radial-gradient(circle at 20% 0%, rgba(39,39,42,0.35), transparent 42%),
        #060608 !important;
    }
    .player-ui-layout--16 .player-hero,
    .player-ui-layout--16 .player-keys-panel,
    .player-ui-layout--16 .player-recent-keys-panel,
    .player-ui-layout--16 .player-log-card {
      border: 3px solid #1c1c1f !important;
      border-radius: 0.35rem !important;
      background: #0c0c0e !important;
      box-shadow:
        inset 0 1px 0 rgba(255,255,255,0.04),
        0 12px 28px -18px rgba(0,0,0,0.65) !important;
    }
    .player-ui-layout--16 .player-hero {
      padding: 1.35rem 1.5rem !important;
    }
    .player-ui-layout--16 h2.text-lg {
      display: inline-block;
      padding: 0.2rem 0.55rem;
      border: 1px solid #3f3f46;
      background: #111113;
      font-size: 0.6875rem !important;
      letter-spacing: 0.12em;
      text-transform: uppercase;
    }
    .player-ui-layout--16 .player-log-table thead th {
      background: #111113;
      border-bottom: 2px solid #27272a;
    }
  `,
  17: `
    .player-ui-v17 { background: #050508 !important; }
    .player-ui-layout--17 #player-page.max-w-7xl {
      position: relative;
      overflow: hidden;
    }
    .player-ui-layout--17 #player-page.max-w-7xl::before {
      content: '';
      position: absolute;
      inset: -20% -10%;
      background: linear-gradient(118deg, rgba(56,189,248,0.12) 0%, transparent 48%, rgba(251,146,60,0.14) 100%);
      pointer-events: none;
      z-index: 0;
    }
    .player-ui-layout--17 #player-page > * { position: relative; z-index: 1; }
    .player-ui-layout--17 .player-hero {
      border: none !important;
      background: linear-gradient(90deg, rgba(14,165,233,0.08), rgba(249,115,22,0.08)) !important;
      clip-path: polygon(0 0, 100% 0, 96% 100%, 0 100%);
    }
    .player-ui-layout--17 .player-keys-columns {
      display: grid !important;
      grid-template-columns: 1.15fr 0.85fr;
      gap: 1rem;
    }
    .player-ui-layout--17 .player-keys-columns > section:first-of-type .player-keys-panel {
      border-left: 3px solid rgba(56, 189, 248, 0.55) !important;
    }
    .player-ui-layout--17 .player-keys-columns > section:last-of-type .player-recent-keys-panel {
      border-left: 3px solid rgba(251, 146, 60, 0.55) !important;
    }
    @media (max-width: 900px) {
      .player-ui-layout--17 .player-keys-columns { grid-template-columns: 1fr; }
    }
  `,
  18: `
    .player-ui-v18 { background: #fafafa !important; color: #18181b !important; }
    .player-ui-v18.text-white { color: #18181b !important; }
    .player-ui-layout--18 .text-white,
    .player-ui-layout--18 .text-zinc-400 { color: #3f3f46 !important; }
    .player-ui-layout--18 .player-hero {
      border: none !important;
      background: transparent !important;
      padding: 0.25rem 0 1.5rem !important;
      margin-bottom: 0 !important;
    }
    .player-ui-layout--18 .player-page-title {
      font-size: 1.35rem !important;
      font-weight: 600 !important;
      letter-spacing: -0.02em;
    }
    .player-ui-layout--18 .player-log-panel { display: none !important; }
    .player-ui-layout--18 .player-log-cards-mobile {
      display: grid !important;
      gap: 0;
      counter-reset: player-ui-index;
    }
    .player-ui-layout--18 .player-log-card {
      counter-increment: player-ui-index;
      border: none !important;
      border-bottom: 1px solid #e4e4e7 !important;
      border-radius: 0 !important;
      background: transparent !important;
      padding: 1rem 0 1rem 2.75rem !important;
      position: relative;
    }
    .player-ui-layout--18 .player-log-card::before {
      content: counter(player-ui-index, decimal-leading-zero);
      position: absolute;
      left: 0;
      top: 1.05rem;
      font-size: 0.8125rem;
      font-weight: 700;
      color: #a1a1aa;
      font-variant-numeric: tabular-nums;
    }
    .player-ui-layout--18 h2.text-lg {
      font-size: 0.75rem !important;
      font-weight: 600;
      color: #71717a !important;
      text-transform: uppercase;
      letter-spacing: 0.1em;
    }
  `,
  19: `
    .player-ui-v19 { background: #020203 !important; }
    .player-ui-layout--19 .player-hero {
      text-align: center;
      border: none !important;
      background: transparent !important;
      padding: 1rem 0 0.5rem !important;
      margin-bottom: 0 !important;
    }
    .player-ui-layout--19 .player-page-title { font-size: 1.25rem !important; opacity: 0.85; }
    .player-ui-layout--19 .player-keys-columns > section:first-of-type {
      position: relative;
      margin-top: 1rem;
      padding: 1.5rem 1rem 2rem;
      border-radius: 1.25rem 1.25rem 0 0;
      background:
        radial-gradient(ellipse 80% 55% at 50% 0%, rgba(52,211,153,0.22), transparent 70%),
        linear-gradient(180deg, #141416 0%, #0a0a0c 100%);
      box-shadow: 0 -8px 48px rgba(52, 211, 153, 0.08);
    }
    .player-ui-layout--19 .player-keys-columns > section:first-of-type::before {
      content: '';
      position: absolute;
      top: 0;
      left: 10%;
      right: 10%;
      height: 3px;
      border-radius: 0 0 4px 4px;
      background: linear-gradient(90deg, transparent, #34d399, transparent);
    }
    .player-ui-layout--19 .player-keys-panel {
      border: 1px solid rgba(52, 211, 153, 0.2) !important;
      background: rgba(9, 9, 11, 0.65) !important;
      backdrop-filter: blur(6px);
    }
    .player-ui-layout--19 .player-keys-columns > section:last-of-type {
      opacity: 0.88;
      margin-top: -0.5rem;
    }
  `,
  20: `
    .player-ui-v20 { background: #0a0a0c !important; }
    .player-ui-layout--20 .player-hero {
      position: relative;
      z-index: 3;
      margin-bottom: -1.5rem !important;
      border-radius: 1rem !important;
      border: 1px solid #3f3f46 !important;
      background: #141416 !important;
      box-shadow: 0 18px 40px -24px rgba(0,0,0,0.75);
    }
    .player-ui-layout--20 .player-keys-columns {
      display: block !important;
      position: relative;
    }
    .player-ui-layout--20 .player-keys-columns > section:first-of-type {
      position: relative;
      z-index: 2;
      margin-left: 1.25rem;
      margin-right: 0.5rem;
      margin-top: 0.5rem;
    }
    .player-ui-layout--20 .player-keys-columns > section:last-of-type {
      position: relative;
      z-index: 1;
      margin-left: 2.5rem;
      margin-right: 0;
      margin-top: -1.25rem;
      opacity: 0.92;
    }
    .player-ui-layout--20 .player-keys-panel,
    .player-ui-layout--20 .player-recent-keys-panel {
      border-radius: 1rem !important;
      box-shadow: 0 16px 36px -28px rgba(0,0,0,0.8);
    }
    @media (max-width: 767px) {
      .player-ui-layout--20 .player-keys-columns > section:first-of-type,
      .player-ui-layout--20 .player-keys-columns > section:last-of-type {
        margin-left: 0;
        margin-right: 0;
      }
    }
  `
};

function getPlayerUiVariantMeta(variant) {
  return PLAYER_UI_VARIANTS[variant] || null;
}

function getPlayerUiVariantCss(variant) {
  const base = UI_DEMO_NAV_CSS;
  const helpers = UI_SHARED_HELPERS;
  const skin = VARIANT_CSS[variant] || '';
  return `${base}${helpers}${skin}`;
}

function renderPlayerUiDemoBanner(variant) {
  const v = PLAYER_UI_VARIANTS[variant] || PLAYER_UI_VARIANTS[1];
  return `
    <div class="player-ui-demo-banner" role="note">
      <p><strong>UI demo #${variant} · ${escapeHtml(v.title)}</strong> — données fictives <strong>${escapeHtml(DEMO_NAME)}</strong> (${escapeHtml(DEMO_REALM)}).</p>
      <p>${escapeHtml(v.subtitle)} Timed keys, recent keys, objectifs saison &amp; LFG — snapshot cache WCL, sans appels live.</p>
    </div>`;
}

function renderPlayerUiDemoNav(activeVariant) {
  const tabs = Object.entries(PLAYER_UI_VARIANTS).map(([id, v]) => {
    const active = Number(id) === activeVariant ? ' is-active' : '';
    return `<a href="/${v.slug}" class="player-ui-demo-tab${active}">${id}. ${escapeHtml(v.title)}</a>`;
  }).join('');
  const current = PLAYER_UI_VARIANTS[activeVariant] || PLAYER_UI_VARIANTS[1];
  return `
    <nav class="player-ui-demo-nav" aria-label="Player UI demos">
      <div class="player-ui-demo-nav-inner">
        <p class="player-ui-demo-label">
          <a href="/cloche-player" style="color:#71717a;text-decoration:none;margin-right:0.35rem;">← Hub</a>
          · Concept <strong>${escapeHtml(current.title)}</strong> · ${escapeHtml(current.subtitle)}
        </p>
        <div class="player-ui-demo-tabs">${tabs}</div>
      </div>
    </nav>`;
}

function renderClocheTag(tag) {
  const cls = tag === 'prod' ? ' cloche-tag--prod' : '';
  return `<span class="cloche-tag${cls}">${escapeHtml(tag)}</span>`;
}

function renderClochePlayerHubPage() {
  const cards = Object.entries(PLAYER_UI_VARIANTS).map(([id, v]) => {
    const prod = (v.tags || []).includes('prod') ? ' is-prod' : '';
    const tags = (v.tags || []).map(renderClocheTag).join('');
    return `<a href="/${v.slug}" class="cloche-card${prod}">
      <div class="cloche-card__top">
        <span class="cloche-card__num">#${id}</span>
        <span class="cloche-card__tags">${tags}</span>
      </div>
      <h2 class="cloche-card__title">${escapeHtml(v.title)}</h2>
      <p class="cloche-card__desc">${escapeHtml(v.subtitle)}</p>
    </a>`;
  }).join('');

  return `<!doctype html>
<html lang="fr" class="dark">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="robots" content="noindex, nofollow">
  ${FAVICON_LINK}
  <title>UI /player · propositions guez.io</title>
  <style>${HUB_CSS}</style>
</head>
<body>
  <a href="/cloche" class="demo-brand">guez.io</a>
  <main class="cloche-page">
    <p class="cloche-eyebrow">Preview interne · guezio only</p>
    <h1 class="cloche-title">Interface /player</h1>
    <p class="cloche-lead">
      <strong>20 propositions</strong> modernes et épurées pour la page joueur complète
      (hero, timed keys WCL, recent keys, objectifs saison, disponibilités LFG).
      Mêmes données fictives que le snapshot <strong>${escapeHtml(DEMO_NAME)}</strong> — compare via la barre en bas de chaque démo.
    </p>
    <div class="cloche-grid">${cards}</div>
    <section class="cloche-section">
      <h2 class="cloche-section__title">Autres previews</h2>
      <p class="cloche-section__lead">Écrans de chargement, colonnes « pas de log », et ancienne route /demo (référence #1).</p>
      <a href="/cloche" class="cloche-section__cta">Hub /cloche →</a>
    </section>
    <p class="cloche-foot">
      Accès réservé au compte guezio. Les pages renvoient <strong>404</strong> pour les autres utilisateurs.
    </p>
  </main>
</body>
</html>`;
}

function registerPlayerUiDemos(app, { requireAuth, db, servePlayerPage } = {}) {
  if (!servePlayerPage) return;

  const previewGate = [featureGate('internal_demos')];

  app.get('/cloche-player', ...previewGate, (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.send(renderClochePlayerHubPage());
  });

  Object.keys(PLAYER_UI_VARIANTS).forEach((id) => {
    const variant = Number(id);
    const { slug } = PLAYER_UI_VARIANTS[variant];
    app.get(`/${slug}`, ...previewGate, (req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      servePlayerPage(req, res, { demoMode: true, uiVariant: variant });
    });
  });

  app.get('/demo', ...previewGate, (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    servePlayerPage(req, res, { demoMode: true, uiVariant: 1 });
  });
}

module.exports = {
  PLAYER_UI_VARIANTS,
  getPlayerUiVariantMeta,
  getPlayerUiVariantCss,
  renderPlayerUiDemoBanner,
  renderPlayerUiDemoNav,
  renderClochePlayerHubPage,
  registerPlayerUiDemos
};