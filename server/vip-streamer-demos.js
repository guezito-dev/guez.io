/**
 * Guezio-only preview: VIP contributor streamers above the Twitch marquee.
 * Route: GET /cloche/vip-streamers
 */
const { escapeHtml, FAVICON_LINK } = require('./nav');
const { featureGate } = require('../lib/site-access');
const { inlineScript } = require('../lib/csp');

const DK_ICON = 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/death-knight-blood-class-icon.webp';
const PAL_ICON = 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/paladin-holy-class-icon.webp';
const MW_ICON = 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/monk-mistweaver-class-icon.webp';
const UH_ICON = 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/death-knight-unholy-class-icon.webp';
const DEV_ICON = 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/demon-hunter-devourer-class-icon.webp';
const GRD_ICON = 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/druid-guardian-class-icon.webp';
const AUG_ICON = 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/evoker-augmentation-class-icon.webp';
const BRM_ICON = 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/monk-brewmaster-class-icon.webp';

const VIPS = [];

const PROPOSALS = [
  {
    id: 1,
    title: 'Cadres jumeaux',
    subtitle: 'Deux cartes égales dans le vide à gauche de la recherche. Badge LIVE + mention VIP sous le duo. Le plus proche de ta demande « cadre ».'
  },
  {
    id: 2,
    title: 'Cinéma',
    subtitle: 'Mini-previews 16:9 type Twitch. On « tombe » visuellement sur le stream, pas seulement sur un nom.'
  },
  {
    id: 3,
    title: 'Panneau unique',
    subtitle: 'Un seul cadre « Contributeurs VIP » avec deux lignes. Plus discret, lecture type liste.'
  },
  {
    id: 4,
    title: 'Médaillons',
    subtitle: 'Portraits ronds, anneau or pulsé. Compact, reconnaissable, peu de hauteur.'
  },
  {
    id: 5,
    title: 'Pills compactes',
    subtitle: 'Hauteur minimale. Chips LIVE + kicker VIP. Presque invisible si tu veux rester sobre.'
  },
  {
    id: 6,
    title: 'Tickets VIP',
    subtitle: 'Esthétique pass / ticket or. La mention contribution est le plus lisible ici.'
  },
  {
    id: 7,
    title: 'Éditorial',
    subtitle: 'Typo d’abord : kicker, gros noms, phrase de remerciement. Pas de carte lourde.'
  },
  {
    id: 8,
    title: 'Studio live',
    subtitle: 'Pastille REC, filet violet, look broadcast. Très « ils streament maintenant ».'
  },
  {
    id: 9,
    title: 'Avatars empilés',
    subtitle: 'Portraits qui se chevauchent + noms. Le plus économe en largeur (1 VIP ou 2).'
  },
  {
    id: 10,
    title: 'CTA Regarder',
    subtitle: 'Ajusté : spec jouée, score rio, lien G profil, badge VIP seul (tooltip au survol). Plus de phrase « grande aide » visible.'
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
    max-width: 78rem;
    margin: 0 auto;
    padding: 3.5rem 1.25rem 4.5rem;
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
    max-width: 46rem;
    margin: 0 0 1.25rem;
  }
  .lead a { color: #c4b5fd; }
  .lead strong { color: #e4e4e7; }
  .rules {
    margin: 0 0 1.5rem;
    padding: 0.85rem 1rem;
    border: 1px solid #27272a;
    background: #111113;
    font-size: 0.8rem;
    line-height: 1.5;
    color: #a1a1aa;
    max-width: 46rem;
  }
  .rules b { color: #fafafa; font-weight: 600; }
  .scenario {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
    margin: 0 0 2rem;
    position: sticky;
    top: 0;
    z-index: 30;
    padding: 0.65rem 0;
    background: #0a0a0a;
    pointer-events: auto;
  }
  .scenario span {
    font-size: 0.7rem;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: #71717a;
    margin-right: 0.25rem;
  }
  .scenario button {
    font: inherit;
    font-size: 0.75rem;
    font-weight: 600;
    padding: 0.35rem 0.7rem;
    border: 1px solid #3f3f46;
    background: #18181b;
    color: #a1a1aa;
    cursor: pointer;
  }
  .scenario button.is-on {
    border-color: rgba(251, 191, 36, 0.65);
    color: #fde68a;
    background: rgba(120, 53, 15, 0.35);
  }
  .proposal {
    margin-bottom: 1.75rem;
    border: 1px solid #27272a;
    background: #111113;
  }
  .proposal__head {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.5rem 1rem;
    padding: 0.85rem 1rem 0.75rem;
    border-bottom: 1px solid #1f1f23;
  }
  .proposal__id {
    font-size: 0.7rem;
    font-weight: 700;
    letter-spacing: 0.08em;
    color: #fbbf24;
  }
  .proposal__title {
    margin: 0;
    font-size: 1.05rem;
    font-weight: 650;
    letter-spacing: -0.02em;
  }
  .proposal__desc {
    margin: 0.35rem 0 0;
    font-size: 0.78rem;
    line-height: 1.45;
    color: #a1a1aa;
    width: 100%;
  }
  .proposal__stage {
    padding: 0.85rem 0.9rem 1rem;
    background: #0a0a0a;
    overflow: visible;
  }
  .foot {
    margin-top: 2rem;
    padding-top: 1.25rem;
    border-top: 1px solid #27272a;
    font-size: 0.75rem;
    color: #52525b;
    line-height: 1.55;
  }

  /* Leaderboard chrome */
  .lb {
    border: 1px solid #1f1f23;
    background: #0a0a0a;
    padding: 0.7rem 0.75rem 0.8rem;
  }
  .specs {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.25rem;
  }
  .specs img, .specs .spec-ph {
    width: 1.65rem;
    height: 1.65rem;
    display: block;
    border: 1px solid #3f3f46;
    background: #18181b;
  }
  .specs .is-on { border-color: var(--guez-accent); box-shadow: 0 0 0 1px rgb(var(--guez-accent-rgb) / 0.25); }
  .specs .gap { width: 0.7rem; }
  .specs .all {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    padding: 0.2rem 0.55rem;
    border: 1px solid #3f3f46;
    font-size: 0.62rem;
    letter-spacing: 0.06em;
    font-weight: 700;
    color: #a1a1aa;
  }
  .rule { border-top: 1px solid #27272a; margin: 0.55rem 0 0; }
  .mid {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem 1rem;
    margin-top: 0.85rem;
    min-height: 4.6rem;
  }
  .vip-slot {
    flex: 1 1 16rem;
    min-width: 0;
  }
  .search {
    width: 16.5rem;
    max-width: 100%;
    flex-shrink: 0;
    margin-left: auto;
  }
  .search .cut {
    text-align: right;
    font-size: 0.68rem;
    color: #71717a;
    margin-bottom: 0.3rem;
  }
  .search .box {
    border: 1px solid #27272a;
    background: #18181b;
    color: #71717a;
    padding: 0.5rem 0.75rem;
    font-size: 0.85rem;
  }
  .marquee {
    margin-top: 0.85rem;
  }
  .marquee__cap {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 0.4rem;
    font-size: 0.85rem;
    font-weight: 700;
    color: #e9d5ff;
  }
  .marquee__tog {
    display: inline-flex;
    border: 1px solid #3f3f46;
    font-size: 0.65rem;
    font-weight: 600;
  }
  .marquee__tog b { padding: 0.2rem 0.5rem; color: #c084fc; background: rgba(145,70,255,0.14); font-weight: 600; }
  .marquee__tog i { padding: 0.2rem 0.5rem; color: #71717a; font-style: normal; }
  .marquee__bar {
    display: flex;
    align-items: center;
    gap: 0.65rem;
    padding: 0.55rem 0.7rem;
    border: 1px solid rgba(139, 92, 246, 0.38);
    background: rgba(76, 29, 149, 0.12);
    overflow: hidden;
    font-size: 0.75rem;
    white-space: nowrap;
    color: #e4e4e7;
  }
  .marquee__bar .tw { color: #c4b5fd; }
  .marquee__bar em { font-style: normal; color: rgba(196,181,253,0.85); }
  .marquee__bar .sep { color: rgba(167,139,250,0.45); margin: 0 0.55rem; }
  .hint {
    margin: 0.45rem 0 0;
    font-size: 0.65rem;
    color: #52525b;
  }
  [data-live="0"] .vip-slot { visibility: hidden; }
  [data-live="1"] .only-2 { display: none !important; }

  .live-dot {
    width: 0.45rem;
    height: 0.45rem;
    border-radius: 50%;
    background: #ef4444;
    box-shadow: 0 0 0 0 rgba(239,68,68,0.7);
    animation: livepulse 1.6s ease-out infinite;
    flex-shrink: 0;
  }
  @keyframes livepulse {
    0% { box-shadow: 0 0 0 0 rgba(239,68,68,0.55); }
    70% { box-shadow: 0 0 0 6px rgba(239,68,68,0); }
    100% { box-shadow: 0 0 0 0 rgba(239,68,68,0); }
  }
  .live-pill {
    display: inline-flex;
    align-items: center;
    gap: 0.28rem;
    font-size: 0.58rem;
    font-weight: 800;
    letter-spacing: 0.08em;
    color: #fecaca;
    text-transform: uppercase;
  }
  .vip-badge {
    display: inline-flex;
    align-items: center;
    padding: 0.08rem 0.32rem;
    font-size: 0.55rem;
    font-weight: 800;
    letter-spacing: 0.1em;
    color: #78350f;
    background: #fbbf24;
    position: relative;
    cursor: help;
  }
  .vip-badge[data-tip]::after {
    content: attr(data-tip);
    position: absolute;
    left: 50%;
    bottom: calc(100% + 7px);
    transform: translateX(-50%) translateY(4px);
    width: max-content;
    max-width: 16.5rem;
    padding: 0.4rem 0.5rem;
    background: #18181b;
    border: 1px solid rgba(251, 191, 36, 0.45);
    color: #e4e4e7;
    font-size: 0.68rem;
    font-weight: 500;
    letter-spacing: 0;
    line-height: 1.35;
    text-transform: none;
    white-space: normal;
    text-align: left;
    opacity: 0;
    pointer-events: none;
    z-index: 40;
    box-shadow: 0 8px 24px rgba(0,0,0,0.45);
  }
  .vip-badge[data-tip]::before {
    content: '';
    position: absolute;
    left: 50%;
    bottom: calc(100% + 1px);
    transform: translateX(-50%);
    border: 5px solid transparent;
    border-top-color: rgba(251, 191, 36, 0.45);
    opacity: 0;
    pointer-events: none;
    z-index: 41;
  }
  .vip-badge[data-tip]:hover::after,
  .vip-badge[data-tip]:focus-visible::after {
    opacity: 1;
    transform: translateX(-50%) translateY(0);
  }
  .vip-badge[data-tip]:hover::before,
  .vip-badge[data-tip]:focus-visible::before {
    opacity: 1;
  }
  a.vlink { color: inherit; text-decoration: none; }
  a.vlink:hover { color: #fff; }

  /* 1 Dual frames */
  .v1 { display: flex; flex-direction: column; gap: 0.4rem; align-items: flex-start; }
  .v1-row { display: flex; flex-wrap: wrap; gap: 0.5rem; }
  .v1-card {
    display: flex;
    align-items: center;
    gap: 0.55rem;
    padding: 0.4rem 0.6rem 0.4rem 0.4rem;
    border: 1px solid rgba(251, 191, 36, 0.45);
    background: linear-gradient(180deg, rgba(120,53,15,0.22), rgba(24,24,27,0.55));
    min-width: 11.5rem;
  }
  .v1-card img.av { width: 2.35rem; height: 2.35rem; object-fit: cover; border: 1px solid #3f3f46; }
  .v1-card .nm { font-size: 0.82rem; font-weight: 700; line-height: 1.15; }
  .v1-card .meta { font-size: 0.68rem; color: #a1a1aa; display: flex; align-items: center; gap: 0.3rem; margin-top: 0.1rem; }
  .v1-card .meta img { width: 0.9rem; height: 0.9rem; }
  .v1-note { font-size: 0.65rem; color: #a8a29e; }

  /* 2 Cinema */
  .v2 { display: flex; flex-direction: column; gap: 0.4rem; }
  .v2-row { display: flex; gap: 0.5rem; flex-wrap: wrap; }
  .v2-card {
    position: relative;
    width: 9.6rem;
    aspect-ratio: 16/9;
    overflow: hidden;
    border: 1px solid rgba(251,191,36,0.4);
    background: #18181b;
    display: block;
  }
  .v2-card img.th { width: 100%; height: 100%; object-fit: cover; display: block; opacity: 0.92; }
  .v2-card .ph {
    position: absolute; inset: 0;
    background: radial-gradient(circle at 30% 30%, var(--cc, #444), #111);
  }
  .v2-card .live {
    position: absolute; top: 0.3rem; left: 0.3rem;
    background: #ef4444; color: #fff; font-size: 0.55rem; font-weight: 800;
    letter-spacing: 0.08em; padding: 0.1rem 0.28rem;
  }
  .v2-card .cap {
    position: absolute; left: 0; right: 0; bottom: 0;
    padding: 1.1rem 0.4rem 0.3rem;
    background: linear-gradient(transparent, rgba(0,0,0,0.88));
    font-size: 0.72rem; font-weight: 700;
    display: flex; align-items: center; gap: 0.3rem;
  }
  .v2-card .cap img { width: 0.85rem; height: 0.85rem; }
  .v2-note { font-size: 0.65rem; color: #a8a29e; }

  /* 3 Unified panel */
  .v3 {
    border: 1px solid rgba(251,191,36,0.38);
    background: rgba(24,24,27,0.7);
    padding: 0.45rem 0.6rem 0.4rem;
    max-width: 26rem;
  }
  .v3-h {
    display: flex; align-items: baseline; justify-content: space-between; gap: 0.5rem;
    margin-bottom: 0.35rem;
  }
  .v3-h b { font-size: 0.68rem; letter-spacing: 0.06em; text-transform: uppercase; color: #fbbf24; }
  .v3-h span { font-size: 0.62rem; color: #a8a29e; }
  .v3-row {
    display: flex; align-items: center; gap: 0.5rem;
    padding: 0.28rem 0;
    border-top: 1px solid #27272a;
    font-size: 0.8rem;
  }
  .v3-row img.av { width: 1.55rem; height: 1.55rem; object-fit: cover; }
  .v3-row .nm { font-weight: 700; flex: 1; }
  .v3-row .vw { font-size: 0.68rem; color: #c4b5fd; font-variant-numeric: tabular-nums; }

  /* 4 Medals */
  .v4 { display: flex; flex-direction: column; gap: 0.35rem; }
  .v4-row { display: flex; gap: 0.85rem; }
  .v4-p { display: flex; flex-direction: column; align-items: center; gap: 0.25rem; min-width: 4.4rem; text-align: center; }
  .v4-ring {
    width: 3.1rem; height: 3.1rem; padding: 2px;
    border-radius: 50%;
    background: conic-gradient(from 200deg, #fbbf24, #78350f, #fde68a, #fbbf24);
    animation: spinring 8s linear infinite;
  }
  @keyframes spinring { to { transform: rotate(360deg); } }
  .v4-ring img { width: 100%; height: 100%; object-fit: cover; border-radius: 50%; display: block; background: #18181b; }
  .v4-p .nm { font-size: 0.72rem; font-weight: 700; }
  .v4-p .vw { font-size: 0.62rem; color: #c4b5fd; }
  .v4-note { font-size: 0.65rem; color: #a8a29e; }

  /* 5 Pills */
  .v5 { display: flex; flex-direction: column; gap: 0.3rem; align-items: flex-start; }
  .v5-k { font-size: 0.62rem; letter-spacing: 0.08em; text-transform: uppercase; color: #fbbf24; font-weight: 700; }
  .v5-row { display: flex; flex-wrap: wrap; gap: 0.35rem; }
  .v5-chip {
    display: inline-flex; align-items: center; gap: 0.35rem;
    padding: 0.22rem 0.5rem 0.22rem 0.35rem;
    border: 1px solid rgba(251,191,36,0.4);
    background: rgba(120,53,15,0.18);
    font-size: 0.75rem; font-weight: 650;
  }
  .v5-chip img { width: 1.05rem; height: 1.05rem; object-fit: cover; }
  .v5-chip .vw { color: #c4b5fd; font-size: 0.68rem; font-weight: 600; }

  /* 6 Tickets */
  .v6 { display: flex; flex-wrap: wrap; gap: 0.45rem; }
  .v6-t {
    display: flex; align-items: stretch;
    border: 1px dashed rgba(251,191,36,0.55);
    background: linear-gradient(90deg, rgba(120,53,15,0.28), rgba(24,24,27,0.5) 38%);
    min-width: 13.5rem;
  }
  .v6-stub {
    writing-mode: vertical-rl;
    transform: rotate(180deg);
    padding: 0.35rem 0.25rem;
    font-size: 0.55rem;
    font-weight: 800;
    letter-spacing: 0.16em;
    color: #78350f;
    background: #fbbf24;
    text-align: center;
  }
  .v6-body { padding: 0.35rem 0.55rem; display: flex; flex-direction: column; gap: 0.12rem; }
  .v6-body .nm { font-weight: 700; font-size: 0.82rem; display: flex; align-items: center; gap: 0.35rem; }
  .v6-body .nm img { width: 1.15rem; height: 1.15rem; object-fit: cover; }
  .v6-body .help { font-size: 0.6rem; color: #a8a29e; max-width: 11rem; line-height: 1.3; }

  /* 7 Editorial */
  .v7 { max-width: 28rem; }
  .v7-k { font-size: 0.62rem; letter-spacing: 0.1em; text-transform: uppercase; color: #fbbf24; font-weight: 700; margin-bottom: 0.15rem; }
  .v7-names { display: flex; flex-wrap: wrap; gap: 0.35rem 0.85rem; align-items: baseline; }
  .v7-names a { font-size: 1.15rem; font-weight: 750; letter-spacing: -0.03em; display: inline-flex; align-items: center; gap: 0.35rem; }
  .v7-names a img { width: 1.1rem; height: 1.1rem; }
  .v7 p { margin: 0.3rem 0 0; font-size: 0.7rem; color: #a8a29e; line-height: 1.4; }

  /* 8 Studio */
  .v8 {
    display: flex; align-items: center; gap: 0.7rem; flex-wrap: wrap;
    padding: 0.4rem 0.55rem;
    border-left: 3px solid #ef4444;
    background: rgba(76,29,149,0.14);
    border-top: 1px solid rgba(139,92,246,0.25);
    border-bottom: 1px solid rgba(139,92,246,0.25);
    border-right: 1px solid rgba(139,92,246,0.25);
  }
  .v8-rec { font-size: 0.58rem; font-weight: 800; letter-spacing: 0.12em; color: #fecaca; display: flex; align-items: center; gap: 0.3rem; }
  .v8-people { display: flex; gap: 0.85rem; flex-wrap: wrap; }
  .v8-p { display: flex; align-items: center; gap: 0.4rem; }
  .v8-p img.av { width: 1.7rem; height: 1.7rem; object-fit: cover; }
  .v8-p .nm { font-size: 0.8rem; font-weight: 700; line-height: 1.1; }
  .v8-p .sub { font-size: 0.6rem; color: #a8a29e; }
  .v8-note { font-size: 0.6rem; color: #a8a29e; width: 100%; }

  /* 9 Stack */
  .v9 { display: flex; align-items: center; gap: 0.7rem; flex-wrap: wrap; }
  .v9-avs { display: flex; }
  .v9-avs img {
    width: 2.4rem; height: 2.4rem; object-fit: cover;
    border: 2px solid #0a0a0a;
    margin-left: -0.55rem;
    box-shadow: 0 0 0 1px rgba(251,191,36,0.55);
  }
  .v9-avs img:first-child { margin-left: 0; }
  .v9-txt .k { font-size: 0.62rem; letter-spacing: 0.08em; text-transform: uppercase; color: #fbbf24; font-weight: 700; }
  .v9-txt .nms { font-size: 0.88rem; font-weight: 700; display: flex; gap: 0.45rem; flex-wrap: wrap; }
  .v9-txt .help { font-size: 0.65rem; color: #a8a29e; }

  /* 10 CTA */
  .v10 { display: flex; flex-wrap: wrap; gap: 0.5rem; }
  .v10-card {
    display: flex; align-items: center; gap: 0.55rem;
    padding: 0.45rem 0.55rem;
    border: 1px solid rgba(145,70,255,0.4);
    background: rgba(76,29,149,0.16);
    min-width: 15.25rem;
  }
  .v10-card img.av { width: 2.35rem; height: 2.35rem; object-fit: cover; flex-shrink: 0; }
  .v10-card .body { min-width: 0; display: flex; flex-direction: column; gap: 0.18rem; }
  .v10-card .nm {
    font-size: 0.8rem;
    font-weight: 700;
    display: flex;
    align-items: center;
    gap: 0.32rem;
    flex-wrap: wrap;
  }
  .v10-card .nm a { text-decoration: none; }
  .v10-card .nm a:hover { color: #fff; }
  .v10-meta {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    min-height: 1.25rem;
  }
  .v10-spec {
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
    font-size: 0.68rem;
    color: #a1a1aa;
  }
  .v10-spec img { width: 1.05rem; height: 1.05rem; }
  .v10-score {
    font-size: 0.78rem;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }
  .v10-actions { display: flex; align-items: center; gap: 0.35rem; }
  .v10-g {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 1.5rem;
    height: 1.5rem;
    color: #a1a1aa;
    font-size: 1.2rem;
    font-weight: 700;
    text-decoration: none;
    line-height: 1;
  }
  .v10-g:hover { color: var(--guez-accent); transform: scale(1.1); }
  .v10-btn {
    display: inline-flex;
    align-items: center;
    gap: 0.28rem;
    font-size: 0.62rem;
    font-weight: 700;
    padding: 0.2rem 0.45rem;
    background: #9146ff;
    color: #fff;
    text-decoration: none;
  }
  .v10-btn:hover { color: #fff; filter: brightness(1.08); }

  @media (max-width: 720px) {
    .search { width: 100%; }
    .mid { min-height: 0; }
    [data-live="0"] .vip-slot { display: none; visibility: visible; }
  }
`;

function avatarOnError() {
  return `this.style.background='#27272a';this.removeAttribute('src')`;
}

function thumbOnError() {
  return `this.style.display='none';this.nextElementSibling&&this.nextElementSibling.classList.add('is-on')`;
}

function livePill() {
  return `<span class="live-pill"><span class="live-dot" aria-hidden="true"></span>LIVE</span>`;
}

function vipBadge() {
  return `<span class="vip-badge">VIP</span>`;
}

const VIP_TIP = 'Utilisateur VIP ayant fourni une grande aide à la contribution du site.';

function vipBadgeTip() {
  return `<span class="vip-badge" tabindex="0" data-tip="${escapeHtml(VIP_TIP)}" aria-label="${escapeHtml(VIP_TIP)}">VIP</span>`;
}

function renderVipSlot(id) {
  const [a, b] = VIPS;
  if (!a) return '<div class="vip-empty">Aucun VIP de démo configuré.</div>';
  const wrap2 = (html, extraClass = '') =>
    `<div class="${extraClass} only-2">${html}</div>`;

  if (id === 1) {
    const card = (p) => `
      <a class="v1-card vlink" href="https://twitch.tv/${escapeHtml(p.handle)}" target="_blank" rel="noopener">
        <img class="av" src="${p.avatar}" alt="" onerror="${avatarOnError()}">
        <div>
          <div class="nm" style="color:${p.classColor}">${escapeHtml(p.name)} ${vipBadge()}</div>
          <div class="meta">${livePill()}<img src="${p.specIcon}" alt="">${p.viewers} · ${escapeHtml(p.spec)}</div>
        </div>
      </a>`;
    return `<div class="v1">
      <div class="v1-row">${card(a)}${wrap2(card(b))}</div>
      <div class="v1-note">Utilisateurs VIP — grande aide à la contribution du site.</div>
    </div>`;
  }

  if (id === 2) {
    const card = (p) => `
      <a class="v2-card vlink" href="https://twitch.tv/${escapeHtml(p.handle)}" target="_blank" rel="noopener" style="--cc:${p.classColor}">
        <img class="th" src="${p.thumb}" alt="" onerror="${thumbOnError()}">
        <span class="ph" aria-hidden="true"></span>
        <span class="live">LIVE</span>
        <span class="cap"><img src="${p.specIcon}" alt="">${escapeHtml(p.name)}</span>
      </a>`;
    return `<div class="v2">
      <div class="v2-note">Contributeurs VIP · ils ont beaucoup aidé guez.io</div>
      <div class="v2-row">${card(a)}${wrap2(card(b), 'v2-card-wrap')}</div>
    </div>`;
  }

  if (id === 3) {
    const row = (p) => `
      <a class="v3-row vlink" href="https://twitch.tv/${escapeHtml(p.handle)}" target="_blank" rel="noopener">
        <img class="av" src="${p.avatar}" alt="" onerror="${avatarOnError()}">
        <span class="nm" style="color:${p.classColor}">${escapeHtml(p.name)}</span>
        ${livePill()}
        <span class="vw">${p.viewers}</span>
      </a>`;
    return `<div class="v3">
      <div class="v3-h"><b>Contributeurs VIP</b><span>grande aide à guez.io</span></div>
      ${row(a)}${wrap2(row(b))}
    </div>`;
  }

  if (id === 4) {
    const ppl = (p) => `
      <a class="v4-p vlink" href="https://twitch.tv/${escapeHtml(p.handle)}" target="_blank" rel="noopener">
        <span class="v4-ring"><img src="${p.avatar}" alt="" onerror="${avatarOnError()}"></span>
        <span class="nm" style="color:${p.classColor}">${escapeHtml(p.name)}</span>
        <span class="vw">${livePill()} ${p.viewers}</span>
      </a>`;
    return `<div class="v4">
      <div class="v4-row">${ppl(a)}${wrap2(ppl(b), 'v4-p-wrap')}</div>
      <div class="v4-note">VIP · contribution majeure au site</div>
    </div>`;
  }

  if (id === 5) {
    const chip = (p) => `
      <a class="v5-chip vlink" href="https://twitch.tv/${escapeHtml(p.handle)}" target="_blank" rel="noopener">
        <span class="live-dot"></span>
        <img src="${p.avatar}" alt="" onerror="${avatarOnError()}">
        <span style="color:${p.classColor}">${escapeHtml(p.name)}</span>
        <span class="vw">${p.viewers}</span>
      </a>`;
    return `<div class="v5">
      <div class="v5-k">Contributeurs VIP en live</div>
      <div class="v5-row">${chip(a)}${wrap2(chip(b))}</div>
    </div>`;
  }

  if (id === 6) {
    const t = (p) => `
      <a class="v6-t vlink" href="https://twitch.tv/${escapeHtml(p.handle)}" target="_blank" rel="noopener">
        <span class="v6-stub">VIP</span>
        <span class="v6-body">
          <span class="nm"><img src="${p.avatar}" alt="" onerror="${avatarOnError()}"><span style="color:${p.classColor}">${escapeHtml(p.name)}</span> ${livePill()}</span>
          <span class="help">Grande aide à la contribution du site · ${p.viewers} viewers</span>
        </span>
      </a>`;
    return `<div class="v6">${t(a)}${wrap2(t(b))}</div>`;
  }

  if (id === 7) {
    const n = (p) => `
      <a class="vlink" href="https://twitch.tv/${escapeHtml(p.handle)}" target="_blank" rel="noopener">
        <span class="live-dot"></span>
        <img src="${p.specIcon}" alt="">
        <span style="color:${p.classColor}">${escapeHtml(p.name)}</span>
      </a>`;
    return `<div class="v7">
      <div class="v7-k">En live · utilisateurs VIP</div>
      <div class="v7-names">${n(a)}${wrap2(n(b))}</div>
      <p>Ils ont fourni une grande aide à la contribution de guez.io — merci.</p>
    </div>`;
  }

  if (id === 8) {
    const ppl = (p) => `
      <a class="v8-p vlink" href="https://twitch.tv/${escapeHtml(p.handle)}" target="_blank" rel="noopener">
        <img class="av" src="${p.avatar}" alt="" onerror="${avatarOnError()}">
        <span>
          <span class="nm" style="color:${p.classColor}">${escapeHtml(p.name)}</span>
          <span class="sub">${p.viewers} viewers · ${escapeHtml(p.spec)}</span>
        </span>
      </a>`;
    return `<div class="v8">
      <div class="v8-rec"><span class="live-dot"></span>REC</div>
      <div class="v8-people">${ppl(a)}${wrap2(ppl(b))}</div>
      <div class="v8-note">Contributeurs VIP — grande aide à guez.io</div>
    </div>`;
  }

  if (id === 9) {
    return `<div class="v9">
      <div class="v9-avs">
        <img src="${a.avatar}" alt="" onerror="${avatarOnError()}">
        <img class="only-2" src="${b.avatar}" alt="" onerror="${avatarOnError()}">
      </div>
      <div class="v9-txt">
        <div class="k">Contributeurs VIP en live</div>
        <div class="nms">
          <a class="vlink" href="https://twitch.tv/${escapeHtml(a.handle)}" target="_blank" rel="noopener" style="color:${a.classColor}">${escapeHtml(a.name)}</a>
          ${wrap2(`<a class="vlink" href="https://twitch.tv/${escapeHtml(b.handle)}" target="_blank" rel="noopener" style="color:${b.classColor}">${escapeHtml(b.name)}</a>`)}
        </div>
        <div class="help">Grande aide à la contribution du site</div>
      </div>
    </div>`;
  }

  const cta = (p) => `
    <div class="v10-card">
      <img class="av" src="${p.avatar}" alt="" onerror="${avatarOnError()}">
      <div class="body">
        <div class="nm">
          <a class="vlink" href="https://twitch.tv/${escapeHtml(p.handle)}" target="_blank" rel="noopener" style="color:${p.classColor}">${escapeHtml(p.name)}</a>
          ${vipBadgeTip()}
          ${livePill()}
        </div>
        <div class="v10-meta">
          <span class="v10-spec" title="${escapeHtml(p.spec)}">
            <img src="${p.specIcon}" alt="">
            <span>${escapeHtml(p.spec)}</span>
          </span>
          <span class="v10-score" style="color:${p.scoreColor}">${p.score.toFixed(1)}</span>
        </div>
        <div class="v10-actions">
          <a class="v10-g" href="${escapeHtml(p.playerUrl)}" title="Profil guez.io" aria-label="Profil guez.io">G</a>
          <a class="v10-btn" href="https://twitch.tv/${escapeHtml(p.handle)}" target="_blank" rel="noopener">
            <i class="fa-brands fa-twitch" aria-hidden="true"></i> Regarder
          </a>
        </div>
      </div>
    </div>`;
  return `<div class="v10">${cta(a)}${wrap2(cta(b))}</div>`;
}

function renderSpecs() {
  const icons = [GRD_ICON, MW_ICON, DEV_ICON, UH_ICON, AUG_ICON, BRM_ICON, DK_ICON, PAL_ICON];
  return `<div class="specs" aria-hidden="true">
    ${icons.map((src, i) => `<img src="${src}" alt="" class="${i === 3 ? 'is-on' : ''}">`).join('')}
    <span class="gap"></span>
    <span class="all">ALL SPECS</span>
  </div>
  <div class="rule"></div>`;
}

function renderSearch() {
  return `<div class="search">
    <div class="cut">EU 0.1% · 3480 &nbsp; 1% · 3120</div>
    <div class="box">Search FR player</div>
  </div>`;
}

function renderMarquee() {
  return `<div class="marquee">
    <div class="marquee__cap">
      <span>4 en live</span>
      <span class="marquee__tog"><b>Marquee</b><i>List</i></span>
    </div>
    <div class="marquee__bar">
      <span class="tw"><i class="fa-brands fa-twitch"></i></span>
      <span>StreamerA <em>(streamera)</em></span><span class="sep">·</span>
      <span>StreamerB <em>(streamerb)</em></span><span class="sep">·</span>
      <span>StreamerC <em>(streamerc)</em></span><span class="sep">·</span>
      <span>StreamerD <em>(streamerd)</em></span>
    </div>
    <p class="hint">Les VIP restent dans le marquee comme les autres — le cadre du dessus est un bonus, pas un remplacement.</p>
  </div>`;
}

function renderProposal(p) {
  return `<article class="proposal" id="prop-${p.id}">
    <div class="proposal__head">
      <span class="proposal__id">#${String(p.id).padStart(2, '0')}</span>
      <h2 class="proposal__title">${escapeHtml(p.title)}</h2>
      <p class="proposal__desc">${escapeHtml(p.subtitle)}</p>
    </div>
    <div class="proposal__stage">
      <div class="lb">
        ${renderSpecs()}
        <div class="mid">
          <div class="vip-slot">${renderVipSlot(p.id)}</div>
          ${renderSearch()}
        </div>
        ${renderMarquee()}
      </div>
    </div>
  </article>`;
}

const SCENARIO_SCRIPT = `
    document.querySelectorAll('.scenario button[data-live]').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.body.setAttribute('data-live', btn.getAttribute('data-live'));
        document.querySelectorAll('.scenario button[data-live]').forEach((b) => {
          b.classList.toggle('is-on', b === btn);
        });
      });
    });
`;

function renderVipStreamerDemosPage(cspNonce = '') {
  const cards = PROPOSALS.map(renderProposal).join('');
  return `<!doctype html>
<html lang="fr" class="dark">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="robots" content="noindex, nofollow">
  ${FAVICON_LINK}
  <title>VIP streamers · propositions guez.io</title>
  <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.6.0/css/all.min.css">
  <style>${PAGE_CSS}</style>
</head>
<body data-live="2">
  <a href="/" class="demo-brand">guez.io</a>
  <main class="page">
    <p class="eyebrow">Preview interne · guezio only</p>
    <h1>VIP au-dessus du marquee</h1>
    <p class="lead">
      <strong>${PROPOSALS.length} propositions</strong> pour afficher des <strong>streamers VIP</strong>
      dans l’espace vide entre le sélecteur de specs et le marquee Twitch (à gauche de la recherche, desktop).
      Dis-moi le numéro que tu veux en prod — rien n’est branché sur le leaderboard public.
      <br><a href="/cloche">← Hub /cloche</a>
    </p>
    <p class="rules">
      <b>Comportement prévu :</b> s’ils streament, ils restent dans le marquee comme d’habitude
      <em>et</em> apparaissent ici. Si personne n’est live, le bloc disparaît (comme aujourd’hui).
      Mention VIP / contribution sur chaque variante. Avatars réels si le cache les a.
    </p>
    <div class="scenario" role="group" aria-label="Nombre de VIP en live">
      <span>Scénario</span>
      <button type="button" data-live="2" class="is-on">2 en live</button>
      <button type="button" data-live="1">1 en live</button>
      <button type="button" data-live="0">0 en live</button>
    </div>
    ${cards}
    <p class="foot">
      Accès réservé au compte guezio (404 pour les autres). Maquettes statiques — le live Twitch n’est pas branché.
      Les previews 16:9 (#02) tentent le CDN Twitch ; hors live, tu vois un fond teinté classe.
    </p>
  </main>
  ${inlineScript(cspNonce, SCENARIO_SCRIPT)}
</body>
</html>`;
}

function registerVipStreamerDemos(app, { requireAuth, db } = {}) {
  const previewGate = [featureGate('internal_demos')];

  app.get(['/cloche/vip-streamers', '/cloche/vip-streamers/'], ...previewGate, (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.type('html').send(renderVipStreamerDemosPage(res.locals.cspNonce));
  });
}

module.exports = {
  PROPOSALS,
  renderVipStreamerDemosPage,
  registerVipStreamerDemos
};
