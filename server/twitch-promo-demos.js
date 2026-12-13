/**
 * Guezio-only preview: simple Twitch panel promo for guez.io.
 * Route: GET /cloche/twitch-promo
 * Isolated panel: GET /cloche/twitch-promo/:id
 */
const { escapeHtml, FAVICON_LINK } = require('./nav');
const { featureGate } = require('../lib/site-access');
const { buildWidgetPayload } = require('../lib/widget-rank-data');

const PANEL_W = 318;
const SAMPLE_PLAYER_QUERY = 'Dkavc-Hyjal';
const SAMPLE_CACHE_MS = 5 * 60 * 1000;
const SAMPLE_FALLBACK = {
  ok: true,
  name: 'Dkavc',
  realmSlug: 'hyjal',
  classColor: '#C41E3A',
  score: 3300.6,
  scoreColor: '#3fc7eb',
  itemLevel: '311',
  rankFr: '#86',
  rankAllSpecs: '#760',
  thumbnailUrl: '/player-avatar/hyjal/Dkavc',
  guezUrl: '/player/hyjal/Dkavc',
  isVip: true
};

let sampleCache = { at: 0, data: null };

async function getSamplePlayer() {
  if (sampleCache.data && Date.now() - sampleCache.at < SAMPLE_CACHE_MS) {
    return sampleCache.data;
  }
  try {
    const data = await buildWidgetPayload(SAMPLE_PLAYER_QUERY);
    if (data?.ok) {
      sampleCache = { at: Date.now(), data };
      return data;
    }
  } catch (err) {
    console.warn('[twitch-promo] sample player', err.message);
  }
  return sampleCache.data || SAMPLE_FALLBACK;
}

const PROPOSALS = [
  {
    id: 'emerald',
    title: 'Carte émeraude',
    height: 'auto',
    recommended: true,
    note: 'Simple : G + guez.io vers le site, plus un joueur exemple (Dkavc). Nom vers /player. Pas de bouton.'
  },
  {
    id: 'rail',
    title: 'Rail or',
    height: 220,
    recommended: true,
    note: 'Même langage que les news épinglées. Discret, cadre zinc, barre or à gauche.'
  },
  {
    id: 'big-g',
    title: 'Grand G',
    height: 360,
    note: 'Logo dominant. Marque d’abord, texte ensuite. Bien si le panel est seul sous le stream.'
  },
  {
    id: 'ranks',
    title: 'Teaser rangs',
    height: 320,
    note: 'Montre l’idée des classements FR sans appeler d’API. Données fictives, pub seulement.'
  },
  {
    id: 'news',
    title: 'News WoW FR',
    height: 260,
    note: 'Angle actualités plutôt que ranks. Utile si tu veux parler à tout le monde, pas seulement aux pusheurs.'
  },
  {
    id: 'native',
    title: 'Twitch natif',
    height: 240,
    note: 'Se fond dans les autres panels Twitch (fond sombre, peu de chrome). Moins « pub », plus « lien utile ».'
  },
  {
    id: 'strip',
    title: 'Bandeau court',
    height: 148,
    note: 'Le plus petit. Prend peu de place sous le live. Un logo, une ligne, un lien.'
  },
  {
    id: 'cta',
    title: 'CTA fort',
    height: 300,
    note: 'Bouton large, message direct. Plus agressif, plus cliquable.'
  },
  {
    id: 'row',
    title: 'Ligne G + nom',
    height: 200,
    batch: 2,
    note: 'Même simplicité que le 1, mais G et guez.io sur une ligne. Moins de hauteur.'
  },
  {
    id: 'fill',
    title: 'Vert plein',
    height: 240,
    batch: 2,
    note: 'Fond émeraude, texte sombre. Très visible dans une colonne Twitch noire.'
  },
  {
    id: 'type',
    title: 'Juste le nom',
    height: 180,
    batch: 2,
    note: 'Presque rien : guez.io en gros, une ligne. Encore plus dépouillé que le 1.'
  },
  {
    id: 'chips',
    title: 'Pills de rôles',
    height: 250,
    batch: 2,
    note: 'TANK / HEAL / RDPS / MDPS, comme la barre du classement. Rappelle le site sans data.'
  },
  {
    id: 'glass',
    title: 'Verre overlay',
    height: 240,
    batch: 2,
    note: 'Même chrome que le widget OBS (fond flou, bord zinc). Cohérent si tu as déjà le widget à l’écran.'
  },
  {
    id: 'url',
    title: 'Barre d’URL',
    height: 188,
    batch: 2,
    note: 'Le domaine est le sujet. Utile si tu veux que les gens retiennent guez.io, pas un slogan.'
  },
  {
    id: 'lookup',
    title: 'Champ joueur',
    height: 230,
    batch: 2,
    note: 'Fausse barre Nom-Serveur. Donne envie de chercher un perso. Toujours 0 API.'
  },
  {
    id: 'links',
    title: 'Trois liens',
    height: 248,
    batch: 2,
    note: 'Classements, fiche joueur, news. Un menu minuscule plutôt qu’un slogan.'
  }
];

function proposalById(id) {
  return PROPOSALS.find((p) => p.id === id) || null;
}

const PAGE_CSS = `
  *, *::before, *::after { box-sizing: border-box; }
  html, body {
    margin: 0;
    background: #0a0a0a;
    color: #fafafa;
    font-family: Inter, ui-sans-serif, system-ui, sans-serif;
    -webkit-font-smoothing: antialiased;
  }
  a { color: inherit; }
  .demo-brand {
    position: fixed; top: 1.1rem; left: 1.25rem; z-index: 4;
    font-size: 1.35rem; font-weight: 700; letter-spacing: -0.04em;
    text-decoration: none; color: #fff; opacity: 0.9;
  }
  .demo-brand:hover { opacity: 1; }
  .page { max-width: 58rem; margin: 0 auto; padding: 5rem 1.15rem 4rem; }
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
    margin: 0 0 1.6rem; max-width: 42rem;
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
    border-radius: 2px;
  }
  .toc a:hover { border-color: #71717a; color: #fff; }
  .toc a.is-rec { border-color: rgba(251, 191, 36, 0.55); color: #fbbf24; }
  .proposal { margin: 0 0 2.4rem; }
  .proposal__head { margin: 0 0 0.75rem; }
  .proposal__id {
    font-size: 0.68rem; font-weight: 700; letter-spacing: 0.14em;
    text-transform: uppercase; color: #71717a;
  }
  .proposal__id .rec {
    margin-left: 0.55rem; color: #fbbf24; letter-spacing: 0.08em;
  }
  .proposal__title {
    font-size: 1.12rem; font-weight: 700; margin: 0.2rem 0 0.28rem;
    letter-spacing: -0.02em;
  }
  .proposal__note { margin: 0; font-size: 0.84rem; line-height: 1.5; color: #a1a1aa; }
  .stage {
    display: flex;
    gap: 1.25rem;
    align-items: flex-start;
    flex-wrap: wrap;
    border: 1px solid #27272a;
    background: #18181b;
    padding: 1rem;
    border-radius: 2px;
  }
  .tw-chrome {
    width: ${PANEL_W}px;
    flex: 0 0 ${PANEL_W}px;
    background: #0e0e10;
    border: 1px solid #26262c;
    border-radius: 2px;
    overflow: hidden;
  }
  .tw-chrome__bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0.4rem 0.55rem;
    background: #18181b;
    border-bottom: 1px solid #26262c;
    color: #adadb8;
    font-size: 0.68rem;
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }
  .tw-chrome__size { color: #71717a; font-weight: 600; letter-spacing: 0; text-transform: none; }
  .panel-frame {
    width: ${PANEL_W}px;
    overflow: hidden;
    background: #0e0e10;
  }
  .meta {
    flex: 1 1 16rem;
    min-width: 0;
    font-size: 0.82rem;
    line-height: 1.55;
    color: #a1a1aa;
  }
  .meta a { color: #6ee7b7; text-decoration: none; }
  .meta a:hover { text-decoration: underline; }
  .foot { font-size: 0.78rem; color: #52525b; line-height: 1.55; }

  .promo {
    width: ${PANEL_W}px;
    height: 100%;
    display: flex;
    flex-direction: column;
    box-sizing: border-box;
    text-decoration: none;
    color: inherit;
  }
  .promo__g {
    width: 44px; height: 44px;
    object-fit: contain;
    background: #000;
    border: 1px solid #3f3f46;
    border-radius: 2px;
    flex-shrink: 0;
  }
  .promo__kicker {
    margin: 0;
    font-size: 0.62rem;
    font-weight: 800;
    letter-spacing: 0.14em;
    text-transform: uppercase;
  }
  .promo__title {
    margin: 0;
    font-size: 1.35rem;
    font-weight: 800;
    letter-spacing: -0.04em;
    line-height: 1.1;
  }
  .promo__body {
    margin: 0;
    font-size: 0.82rem;
    line-height: 1.45;
    color: #a1a1aa;
  }
  .promo__btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    margin-top: auto;
    padding: 0.55rem 0.75rem;
    font-size: 0.82rem;
    font-weight: 700;
    letter-spacing: 0.02em;
    border-radius: 2px;
    text-align: center;
  }

  .promo--emerald {
    height: auto;
    padding: 14px 14px 12px;
    background: #0a0a0a;
    border: 1px solid #3f3f46;
    gap: 10px;
  }
  .promo--emerald .promo__kicker { color: #34d399; }
  .promo--emerald .brand {
    display: flex;
    align-items: center;
    gap: 10px;
    text-decoration: none;
    color: inherit;
    min-width: 0;
  }
  .promo--emerald .brand:hover .promo__title { color: #6ee7b7; }
  .promo--emerald .promo__title { color: #fafafa; font-size: 1.2rem; }
  .promo--emerald .ex {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
    padding-top: 8px;
    border-top: 1px solid #27272a;
  }
  .promo--emerald .ex-av {
    width: 48px; height: 48px;
    object-fit: cover;
    border: 1px solid #3f3f46;
    border-radius: 2px;
    background: #18181b;
    flex-shrink: 0;
  }
  .promo--emerald .ex-id { min-width: 0; flex: 1; }
  .promo--emerald .ex-name {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.3rem 0.4rem;
    font-size: 1.05rem;
    font-weight: 800;
    line-height: 1.15;
    text-decoration: none;
  }
  .promo--emerald .ex-name:hover { filter: brightness(1.12); }
  .promo--emerald .ex-vip {
    display: inline-flex;
    align-items: center;
    padding: 0.08rem 0.32rem;
    font-size: 0.58rem;
    font-weight: 800;
    letter-spacing: 0.08em;
    color: #78350f;
    background: #fbbf24;
    border-radius: 2px;
  }
  .promo--emerald .ex-meta {
    display: flex;
    align-items: baseline;
    gap: 8px;
    margin-top: 3px;
    font-variant-numeric: tabular-nums;
  }
  .promo--emerald .ex-score {
    font-size: 1.05rem;
    font-weight: 800;
    font-family: ui-monospace, monospace;
  }
  .promo--emerald .ex-ilvl {
    font-size: 0.78rem;
    font-weight: 700;
    color: #fff;
  }
  .promo--emerald .mini-ranks {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 6px;
    margin: 0;
  }
  .promo--emerald .mini-ranks div {
    background: #18181b;
    border: 1px solid #27272a;
    border-radius: 2px;
    padding: 7px 6px;
    text-align: center;
  }
  .promo--emerald .mini-ranks dt {
    font-size: 0.58rem;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: #71717a;
  }
  .promo--emerald .mini-ranks dd {
    margin: 3px 0 0;
    font-size: 1rem;
    font-weight: 800;
    font-variant-numeric: tabular-nums;
  }

  .promo--rail {
    padding: 14px 14px 14px 16px;
    background: #18181b;
    border: 1px solid #3f3f46;
    border-left: 3px solid #eab308;
    gap: 8px;
  }
  .promo--rail .promo__kicker { color: #eab308; }
  .promo--rail .promo__title { font-size: 1.2rem; }
  .promo--rail .promo__btn {
    background: #000;
    border: 1px solid #eab308;
    color: #fde68a;
  }

  .promo--big-g {
    padding: 22px 18px 16px;
    background: #09090b;
    border: 1px solid #27272a;
    align-items: center;
    text-align: center;
    gap: 12px;
  }
  .promo--big-g .promo__g { width: 88px; height: 88px; }
  .promo--big-g .promo__kicker { color: #34d399; }
  .promo--big-g .promo__body { max-width: 16rem; }
  .promo--big-g .promo__btn {
    width: 100%;
    background: #34d399;
    border: 1px solid #34d399;
    color: #052e16;
  }

  .promo--ranks {
    padding: 14px 14px 12px;
    background: #0a0a0a;
    border: 1px solid #3f3f46;
    gap: 10px;
  }
  .promo--ranks .head {
    display: flex; align-items: center; gap: 10px;
  }
  .promo--ranks .promo__title { font-size: 1.05rem; }
  .promo--ranks .promo__kicker { color: #34d399; }
  .ranks {
    display: grid;
    grid-template-columns: 1fr 1fr 1fr;
    gap: 6px;
  }
  .ranks div {
    background: #18181b;
    border: 1px solid #27272a;
    border-radius: 2px;
    padding: 7px 4px;
    text-align: center;
  }
  .ranks dt {
    font-size: 0.58rem;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: #71717a;
  }
  .ranks dd {
    margin: 3px 0 0;
    font-size: 0.95rem;
    font-weight: 800;
  }
  .promo--ranks .promo__btn {
    background: #14532d;
    border: 1px solid #4ade80;
    color: #ecfccb;
  }

  .promo--news {
    padding: 14px;
    background: rgba(24, 24, 27, 0.96);
    border: 1px solid #3f3f46;
    border-left: 3px solid #eab308;
    gap: 8px;
  }
  .promo--news .promo__kicker { color: #eab308; }
  .promo--news .promo__title { font-size: 1.15rem; }
  .news-line {
    margin: 0;
    padding: 0.4rem 0 0;
    border-top: 1px solid rgba(234, 179, 8, 0.22);
    font-size: 0.78rem;
    color: #d4d4d8;
    line-height: 1.35;
  }
  .promo--news .promo__btn {
    background: #000;
    border: 1px solid #eab308;
    color: #fde68a;
  }

  .promo--native {
    padding: 14px;
    background: #18181b;
    gap: 8px;
  }
  .promo--native .row {
    display: flex; align-items: center; gap: 10px;
  }
  .promo--native .promo__g { width: 36px; height: 36px; }
  .promo--native .promo__title { font-size: 1rem; }
  .promo--native .promo__kicker { color: #adadb8; }
  .promo--native .promo__btn {
    background: #9147ff;
    border: 1px solid #9147ff;
    color: #fff;
  }

  .promo--strip {
    padding: 12px 12px;
    background: #0a0a0a;
    border: 1px solid #3f3f46;
    flex-direction: row;
    align-items: center;
    gap: 10px;
  }
  .promo--strip .promo__g { width: 40px; height: 40px; }
  .promo--strip .copy { min-width: 0; flex: 1; }
  .promo--strip .promo__title { font-size: 1rem; }
  .promo--strip .promo__body { font-size: 0.72rem; margin-top: 2px; }
  .promo--strip .go {
    color: #34d399;
    font-size: 0.72rem;
    font-weight: 800;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    flex-shrink: 0;
  }

  .promo--cta {
    padding: 18px 16px 14px;
    background: linear-gradient(180deg, #052e16 0%, #0a0a0a 58%);
    border: 1px solid #14532d;
    gap: 10px;
  }
  .promo--cta .promo__kicker { color: #86efac; }
  .promo--cta .promo__title { font-size: 1.45rem; }
  .promo--cta .promo__btn {
    background: #34d399;
    border: 1px solid #34d399;
    color: #052e16;
    font-size: 0.95rem;
    padding: 0.7rem 0.8rem;
  }

  .batch-title {
    font-size: 0.78rem;
    font-weight: 800;
    letter-spacing: 0.14em;
    text-transform: uppercase;
    color: #34d399;
    margin: 2.2rem 0 1.1rem;
    padding-top: 0.4rem;
    border-top: 1px solid #27272a;
  }
  .batch-title:first-of-type { margin-top: 0; border-top: 0; padding-top: 0; }

  .promo--row {
    padding: 14px;
    background: #0a0a0a;
    border: 1px solid #3f3f46;
    gap: 10px;
  }
  .promo--row .top {
    display: flex; align-items: center; gap: 10px;
  }
  .promo--row .promo__title { font-size: 1.2rem; }
  .promo--row .promo__kicker { color: #34d399; }
  .promo--row .promo__btn {
    background: #14532d;
    border: 1px solid #4ade80;
    color: #ecfccb;
  }

  .promo--fill {
    padding: 16px;
    background: #34d399;
    color: #052e16;
    gap: 8px;
  }
  .promo--fill .promo__g { border-color: #052e16; }
  .promo--fill .promo__kicker { color: #14532d; }
  .promo--fill .promo__title { color: #052e16; }
  .promo--fill .promo__body { color: #14532d; }
  .promo--fill .promo__btn {
    background: #052e16;
    border: 1px solid #052e16;
    color: #ecfccb;
  }

  .promo--type {
    padding: 22px 16px 16px;
    background: #0a0a0a;
    border: 1px solid #3f3f46;
    justify-content: center;
    gap: 8px;
  }
  .promo--type .promo__title {
    font-size: 2rem;
    letter-spacing: -0.06em;
  }
  .promo--type .promo__body { color: #34d399; font-weight: 700; font-size: 0.78rem; letter-spacing: 0.08em; text-transform: uppercase; }

  .promo--chips {
    padding: 14px;
    background: #0a0a0a;
    border: 1px solid #3f3f46;
    gap: 10px;
  }
  .promo--chips .promo__kicker { color: #34d399; }
  .promo--chips .promo__title { font-size: 1.15rem; }
  .chips {
    display: flex; flex-wrap: wrap; gap: 5px;
  }
  .chips span {
    border: 1px solid #3f3f46;
    background: #18181b;
    color: #d4d4d8;
    font-size: 0.62rem;
    font-weight: 800;
    letter-spacing: 0.08em;
    padding: 0.28rem 0.45rem;
    border-radius: 2px;
  }
  .promo--chips .promo__btn {
    background: #14532d;
    border: 1px solid #4ade80;
    color: #ecfccb;
  }

  .promo--glass {
    padding: 16px;
    background: rgba(9, 9, 11, 0.78);
    border: 1px solid #3f3f46;
    backdrop-filter: blur(8px);
    gap: 10px;
  }
  .promo--glass .promo__kicker { color: #34d399; }
  .promo--glass .promo__btn {
    background: rgba(20, 83, 45, 0.7);
    border: 1px solid #4ade80;
    color: #ecfccb;
  }

  .promo--url {
    padding: 14px;
    background: #0a0a0a;
    border: 1px solid #3f3f46;
    gap: 10px;
  }
  .promo--url .bar {
    display: flex; align-items: center; gap: 8px;
    background: #18181b;
    border: 1px solid #27272a;
    border-radius: 2px;
    padding: 8px 10px;
    font-family: ui-monospace, monospace;
    font-size: 0.92rem;
    color: #e4e4e7;
  }
  .promo--url .promo__kicker { color: #34d399; }
  .promo--url .promo__btn {
    background: #14532d;
    border: 1px solid #4ade80;
    color: #ecfccb;
  }

  .promo--lookup {
    padding: 14px;
    background: #0a0a0a;
    border: 1px solid #3f3f46;
    gap: 10px;
  }
  .promo--lookup .promo__kicker { color: #34d399; }
  .promo--lookup .promo__title { font-size: 1.1rem; }
  .fake-search {
    display: flex; align-items: center;
    border: 1px solid #3f3f46;
    background: #18181b;
    border-radius: 2px;
    padding: 8px 10px;
    color: #71717a;
    font-size: 0.82rem;
  }
  .promo--lookup .promo__btn {
    background: #14532d;
    border: 1px solid #4ade80;
    color: #ecfccb;
  }

  .promo--links {
    padding: 14px;
    background: #0a0a0a;
    border: 1px solid #3f3f46;
    gap: 8px;
  }
  .promo--links .top {
    display: flex; align-items: center; gap: 10px; margin-bottom: 4px;
  }
  .promo--links .promo__title { font-size: 1.05rem; }
  .link-row {
    display: flex; align-items: center; justify-content: space-between;
    padding: 7px 0;
    border-top: 1px solid #27272a;
    font-size: 0.82rem;
    font-weight: 650;
    color: #e4e4e7;
  }
  .link-row span { color: #34d399; font-size: 0.72rem; }

  body.is-solo {
    background: #0e0e10;
    min-height: 100vh;
    display: flex;
    align-items: flex-start;
    justify-content: center;
    padding: 0;
  }
`;

function gImg(sizeClass = '') {
  const cls = sizeClass ? ` class="promo__g ${sizeClass}"` : ' class="promo__g"';
  return `<img src="/icon.png" alt="" width="44" height="44"${cls}>`;
}

function dash() {
  return '…';
}

function renderEmeraldPanel(sample) {
  const p = sample && sample.ok ? sample : SAMPLE_FALLBACK;
  const site = 'https://guez.io';
  const playerHref = p.guezUrl || '/player/hyjal/Dkavc';
  const name = escapeHtml(p.name || 'Dkavc');
  const color = escapeHtml(p.classColor || '#C41E3A');
  const scoreColor = escapeHtml(p.scoreColor || '#ffffff');
  const score = p.score != null ? escapeHtml(String(p.score)) : dash();
  const ilvl = p.itemLevel ? `${escapeHtml(String(p.itemLevel))} ilvl` : '';
  const avatar = escapeHtml(p.thumbnailUrl || '/player-avatar/hyjal/Dkavc');
  const vip = p.isVip
    ? `<span class="ex-vip" title="Utilisateur VIP ayant fourni une grande aide à la contribution du site.">VIP</span>`
    : '';
  return `<div class="promo promo--emerald">
      <a class="brand" href="${site}" target="_blank" rel="noopener">
        ${gImg()}
        <h2 class="promo__title">guez.io</h2>
      </a>
      <p class="promo__kicker">Mythic+ FR</p>
      <div class="ex">
        <img class="ex-av" src="${avatar}" alt="" width="48" height="48">
        <div class="ex-id">
          <a class="ex-name" href="${escapeHtml(playerHref)}" target="_blank" rel="noopener" style="color:${color}">${name}${vip}</a>
          <div class="ex-meta">
            <span class="ex-score" style="color:${scoreColor}">${score}</span>
            ${ilvl ? `<span class="ex-ilvl">${ilvl}</span>` : ''}
          </div>
        </div>
      </div>
      <dl class="mini-ranks">
        <div><dt>FR</dt><dd>${escapeHtml(p.rankFr || dash())}</dd></div>
        <div><dt>ALL SPECS</dt><dd>${escapeHtml(p.rankAllSpecs || dash())}</dd></div>
      </dl>
    </div>`;
}

function renderPanel(id, sample) {
  const href = 'https://guez.io';
  switch (id) {
    case 'emerald':
      return renderEmeraldPanel(sample);
    case 'rail':
      return `<a class="promo promo--rail" href="${href}" target="_blank" rel="noopener">
        <p class="promo__kicker">guez.io</p>
        <h2 class="promo__title">Ranking Mythic+ FR</h2>
        <p class="promo__body">Rangs FR, ALL SPECS et EU. Pages joueur, clés timed, news Wowhead en français.</p>
        <span class="promo__btn">Voir le site</span>
      </a>`;
    case 'big-g':
      return `<a class="promo promo--big-g" href="${href}" target="_blank" rel="noopener">
        ${gImg()}
        <p class="promo__kicker">Mythic+ · FR</p>
        <h2 class="promo__title">guez.io</h2>
        <p class="promo__body">Le classement français. Specs, scores, parses.</p>
        <span class="promo__btn">Aller sur guez.io</span>
      </a>`;
    case 'ranks':
      return `<a class="promo promo--ranks" href="${href}" target="_blank" rel="noopener">
        <div class="head">
          ${gImg()}
          <div>
            <p class="promo__kicker">Aperçu</p>
            <h2 class="promo__title">Classements FR</h2>
          </div>
        </div>
        <dl class="ranks">
          <div><dt>FR</dt><dd>#1</dd></div>
          <div><dt>ALL SPECS</dt><dd>#10</dd></div>
          <div><dt>EU</dt><dd>#72</dd></div>
        </dl>
        <p class="promo__body">Trouve ton rang et celui des autres joueurs FR.</p>
        <span class="promo__btn">Chercher un joueur</span>
      </a>`;
    case 'news':
      return `<a class="promo promo--news" href="${href}/news" target="_blank" rel="noopener">
        <p class="promo__kicker">News WoW</p>
        <h2 class="promo__title">En français, chaque jour</h2>
        <p class="news-line">Hotfixes, PTR Midnight, tables de costs. Traduit depuis Wowhead.</p>
        <span class="promo__btn">Lire sur guez.io</span>
      </a>`;
    case 'native':
      return `<a class="promo promo--native" href="${href}" target="_blank" rel="noopener">
        <div class="row">
          ${gImg()}
          <div>
            <p class="promo__kicker">Lien</p>
            <h2 class="promo__title">guez.io</h2>
          </div>
        </div>
        <p class="promo__body">Classements Mythic+ des joueurs FR, fiches perso et news WoW.</p>
        <span class="promo__btn">Ouvrir</span>
      </a>`;
    case 'strip':
      return `<a class="promo promo--strip" href="${href}" target="_blank" rel="noopener">
        ${gImg()}
        <div class="copy">
          <h2 class="promo__title">guez.io</h2>
          <p class="promo__body">Classements Mythic+ FR</p>
        </div>
        <span class="go">Ouvrir</span>
      </a>`;
    case 'cta':
      return `<a class="promo promo--cta" href="${href}" target="_blank" rel="noopener">
        <p class="promo__kicker">Joueurs FR</p>
        <h2 class="promo__title">Ton rang Mythic+ est sur guez.io</h2>
        <p class="promo__body">Leaderboards par spec, pages joueur, parses et news.</p>
        <span class="promo__btn">Ouvrir guez.io</span>
      </a>`;
    case 'row':
      return `<a class="promo promo--row" href="${href}" target="_blank" rel="noopener">
        <div class="top">
          ${gImg()}
          <div>
            <p class="promo__kicker">Mythic+ FR</p>
            <h2 class="promo__title">guez.io</h2>
          </div>
        </div>
        <p class="promo__body">Classements des joueurs français.</p>
        <span class="promo__btn">Ouvrir guez.io</span>
      </a>`;
    case 'fill':
      return `<a class="promo promo--fill" href="${href}" target="_blank" rel="noopener">
        ${gImg()}
        <p class="promo__kicker">Mythic+ FR</p>
        <h2 class="promo__title">guez.io</h2>
        <p class="promo__body">Classements, parses, news WoW.</p>
        <span class="promo__btn">Ouvrir</span>
      </a>`;
    case 'type':
      return `<a class="promo promo--type" href="${href}" target="_blank" rel="noopener">
        <h2 class="promo__title">guez.io</h2>
        <p class="promo__body">Classements Mythic+ FR</p>
      </a>`;
    case 'chips':
      return `<a class="promo promo--chips" href="${href}" target="_blank" rel="noopener">
        <p class="promo__kicker">guez.io</p>
        <h2 class="promo__title">Toutes les specs FR</h2>
        <div class="chips" aria-hidden="true">
          <span>TANK</span><span>HEAL</span><span>RDPS</span><span>MDPS</span>
        </div>
        <span class="promo__btn">Voir les classements</span>
      </a>`;
    case 'glass':
      return `<a class="promo promo--glass" href="${href}" target="_blank" rel="noopener">
        ${gImg()}
        <p class="promo__kicker">Mythic+ FR</p>
        <h2 class="promo__title">guez.io</h2>
        <p class="promo__body">Le même look que le widget stream, en version pub.</p>
        <span class="promo__btn">Ouvrir guez.io</span>
      </a>`;
    case 'url':
      return `<a class="promo promo--url" href="${href}" target="_blank" rel="noopener">
        <p class="promo__kicker">Retiens l’adresse</p>
        <div class="bar">${gImg()} guez.io</div>
        <p class="promo__body">Classements Mythic+ des joueurs FR.</p>
        <span class="promo__btn">Ouvrir</span>
      </a>`;
    case 'lookup':
      return `<a class="promo promo--lookup" href="${href}" target="_blank" rel="noopener">
        <p class="promo__kicker">guez.io</p>
        <h2 class="promo__title">Cherche un joueur FR</h2>
        <div class="fake-search">Nom-Serveur</div>
        <span class="promo__btn">Ouvrir guez.io</span>
      </a>`;
    case 'links':
      return `<a class="promo promo--links" href="${href}" target="_blank" rel="noopener">
        <div class="top">
          ${gImg()}
          <h2 class="promo__title">guez.io</h2>
        </div>
        <div class="link-row">Classements FR <span>ouvrir</span></div>
        <div class="link-row">Fiche joueur <span>ouvrir</span></div>
        <div class="link-row">News WoW <span>ouvrir</span></div>
      </a>`;
    default:
      return '';
  }
}

function frameHeightStyle(height) {
  if (height == null || height === 'auto') return '';
  return ` style="height:${height}px"`;
}

function heightLabel(height) {
  if (height == null || height === 'auto') return `${PANEL_W} px de large, hauteur collée au contenu`;
  return `Hauteur ${height} px (largeur Twitch 318 px).`;
}

function sizeLabel(height) {
  if (height == null || height === 'auto') return `${PANEL_W}×auto`;
  return `${PANEL_W}×${height}`;
}

function renderProposal(p, index, sample) {
  const n = String(index + 1).padStart(2, '0');
  const rec = p.recommended ? ' <span class="rec">recommandé</span>' : '';
  return `<article class="proposal" id="${escapeHtml(p.id)}">
    <div class="proposal__head">
      <span class="proposal__id">#${n}${rec}</span>
      <h2 class="proposal__title">${escapeHtml(p.title)}</h2>
      <p class="proposal__note">${escapeHtml(p.note)} ${heightLabel(p.height)}</p>
    </div>
    <div class="stage">
      <div class="tw-chrome">
        <div class="tw-chrome__bar">
          <span>Panel Twitch</span>
          <span class="tw-chrome__size">${sizeLabel(p.height)}</span>
        </div>
        <div class="panel-frame"${frameHeightStyle(p.height)}>${renderPanel(p.id, sample)}</div>
      </div>
      <p class="meta">
        Taille réelle d’un panel sous le live.
        <a href="/cloche/twitch-promo/${escapeHtml(p.id)}">Voir seul, fond Twitch</a>
        (toujours guezio only).
      </p>
    </div>
  </article>`;
}

async function renderGalleryPage() {
  const sample = await getSamplePlayer();
  const first = PROPOSALS.filter((p) => p.batch !== 2);
  const more = PROPOSALS.filter((p) => p.batch === 2);
  const toc = PROPOSALS.map((p) =>
    `<a href="#${escapeHtml(p.id)}" class="${p.recommended ? 'is-rec' : ''}">${escapeHtml(p.title)}</a>`
  ).join('');
  return `<!doctype html>
<html lang="fr">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="robots" content="noindex,nofollow">
  ${FAVICON_LINK}
  <title>Extension Twitch · pub guez.io</title>
  <style>${PAGE_CSS}</style>
</head>
<body>
  <a href="/" class="demo-brand">guez.io</a>
  <main class="page">
    <p class="eyebrow">Preview interne · guezio only</p>
    <h1>Extension Twitch, v1 pub</h1>
    <p class="lead">
      Le n°1 (Carte émeraude) reste le préféré pour l’instant. En dessous, d’autres pistes aussi simples, pour comparer.
      Aucune API. Le widget ranks n’est pas touché.
      Dis-moi le numéro ou le nom.
      <br><a href="/cloche">← Hub /cloche</a>
    </p>
    <nav class="toc" aria-label="Propositions">${toc}</nav>
    <h2 class="batch-title">Première série</h2>
    ${first.map((p, i) => renderProposal(p, i, sample)).join('')}
    <h2 class="batch-title">Autres pistes, toujours simples</h2>
    ${more.map((p, i) => renderProposal(p, first.length + i, sample)).join('')}
    <p class="foot">
      Accès réservé (404 sinon). Un panel Twitch fait 318 px de large. La hauteur se règle dans la console.
    </p>
  </main>
</body>
</html>`;
}

async function renderSoloPage(proposal) {
  const sample = proposal.id === 'emerald' ? await getSamplePlayer() : null;
  return `<!doctype html>
<html lang="fr">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="robots" content="noindex,nofollow">
  ${FAVICON_LINK}
  <title>${escapeHtml(proposal.title)} · panel Twitch</title>
  <style>${PAGE_CSS}</style>
</head>
<body class="is-solo">
  <div class="panel-frame"${frameHeightStyle(proposal.height)} style="margin:0 auto;">
    ${renderPanel(proposal.id, sample)}
  </div>
</body>
</html>`;
}

function registerTwitchPromoDemos(app) {
  const previewGate = [featureGate('internal_demos')];
  app.get(['/cloche/twitch-promo', '/cloche/twitch-promo/'], ...previewGate, async (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Robots-Tag', 'noindex');
    res.type('html').send(await renderGalleryPage());
  });
  app.get('/cloche/twitch-promo/:id', ...previewGate, async (req, res) => {
    const proposal = proposalById(String(req.params.id || '').toLowerCase());
    if (!proposal) return res.status(404).end();
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Robots-Tag', 'noindex');
    res.type('html').send(await renderSoloPage(proposal));
  });
}

module.exports = {
  PROPOSALS,
  registerTwitchPromoDemos
};
