/**
 * Guezio-only preview: color treatments for the /news pinned banner.
 * Route: GET /cloche/news-pinned
 */
const { escapeHtml, FAVICON_LINK } = require('./nav');
const { featureGate } = require('../lib/site-access');

const SAMPLE = [
  {
    date: '18/08/2026',
    title: 'Estimation des set de tiers de la saison 2 de Midnight : tableur par Ulria',
    href: '/news/382503'
  },
  {
    date: '22/08/2026',
    title: 'Ajustements de classes à venir pour la réinitialisation hebdomadaire : buffs Ret Paladin et Démoniste',
    href: '/news/382565'
  }
];

const THEMES = [
  {
    id: 'current',
    title: 'Violet actuel',
    note: 'Ce qui est en prod. Trop proche des onglets Toutes / Live / PTR.'
  },
  {
    id: 'amber',
    title: 'Ambre',
    note: 'Or « important ». Se démarque des onglets violets. Recommandé si tu veux un vrai bandeau d’alerte.',
    recommended: true
  },
  {
    id: 'gold-rail',
    title: 'Rail or',
    note: 'Fond zinc discret + barre or à gauche. Plus « encadré » que coloré. Compact.',
    recommended: true,
    live: true
  },
  {
    id: 'emerald',
    title: 'Émeraude',
    note: 'Couleur marque guez.io (leaderboard). Cohérent, un peu « succès » plutôt que « à lire ».'
  },
  {
    id: 'rose',
    title: 'Rose news',
    note: 'Même famille que la cloche news. Lie le bandeau à la catégorie News.'
  },
  {
    id: 'blizzard',
    title: 'Bleu Blizzard',
    note: 'Ton officiel / wowhead-blizzard. Calme, lisible, un peu « communiqué ».'
  },
  {
    id: 'copper',
    title: 'Cuivre',
    note: 'Orange chaud, plus punchy que l’ambre. Attention visuelle forte.'
  },
  {
    id: 'crimson',
    title: 'Cramoisi',
    note: 'Urgence / hotfix. Trop fort au quotidien, bien pour un pin vraiment critique.'
  },
  {
    id: 'cyan',
    title: 'Cyan ice',
    note: 'Froid, très distinct du violet. Look PTR / Midnight.'
  },
  {
    id: 'ivory',
    title: 'Ivoire inversé',
    note: 'Bandeau clair sur page noire. Le plus visible — aussi le plus « agressif ».'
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
  .page { max-width: 52rem; margin: 0 auto; padding: 5rem 1.15rem 4rem; }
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
    margin: 0 0 1.6rem; max-width: 40rem;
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
  .proposal { margin: 0 0 2.15rem; }
  .proposal__head { margin: 0 0 0.7rem; }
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
    border: 1px solid #27272a;
    background: #09090b;
    padding: 1rem 1rem 1.05rem;
  }
  .fake-h1 { font-size: 1.35rem; font-weight: 700; margin: 0 0 0.85rem; }
  .fake-tabs { display: flex; gap: 0.35rem; margin-top: 0.75rem; }
  .fake-tab {
    border: 1px solid #3f3f46; color: #a1a1aa;
    font-size: 0.72rem; font-weight: 600; letter-spacing: 0.04em;
    text-transform: uppercase; padding: 0.38rem 0.75rem;
  }
  .fake-tab.is-on {
    border: 2px solid #8b5cf6; color: #ede9fe;
    background: rgba(91, 33, 182, 0.2);
    padding: calc(0.38rem - 1px) calc(0.75rem - 1px);
  }
  .foot { font-size: 0.78rem; color: #52525b; line-height: 1.55; }

  .news-pinned {
    margin: 0;
    padding: 0.4rem 0.7rem 0.28rem;
    border: 1px solid var(--pin-border);
    background: var(--pin-bg);
    box-shadow: var(--pin-shadow, none);
    border-left: var(--pin-left, 1px solid var(--pin-border));
  }
  .news-pinned__label {
    display: flex; align-items: center; gap: 0.38rem;
    margin: 0; padding: 0 0 0.32rem;
    font-size: 0.68rem; font-weight: 700; letter-spacing: 0.08em;
    text-transform: uppercase; color: var(--pin-label); line-height: 1.2;
  }
  .news-pinned__list { list-style: none; margin: 0; padding: 0; }
  .news-pinned__item {
    display: flex; align-items: center; gap: 0.45rem; min-width: 0;
    padding: 0.4rem 0; border-top: 1px solid var(--pin-rule);
  }
  .news-pinned__item:last-child { padding-bottom: 0.22rem; }
  .news-pinned__body {
    display: flex; flex-direction: column; gap: 0.08rem;
    min-width: 0; flex: 1 1 auto;
  }
  .news-pinned__when {
    font-size: 0.7rem; font-weight: 600; color: var(--pin-date);
    font-variant-numeric: tabular-nums; line-height: 1.2;
  }
  .news-pinned__link {
    display: flex; align-items: baseline; gap: 0.4rem; min-width: 0;
    font-size: 0.875rem; font-weight: 650; line-height: 1.3;
    color: var(--pin-title); text-decoration: none;
  }
  .news-pinned__dash { flex: 0 0 auto; color: var(--pin-label); font-weight: 800; font-size: 0.95em; line-height: 1; transform: translateY(-0.06em); }
  .news-pinned__text {
    min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  }
  .news-pinned__link:hover { color: var(--pin-hover); }
  .news-pinned__link:hover .news-pinned__text { text-decoration: underline; }
  .news-pinned__x {
    width: 1.45rem; height: 1.45rem; flex: 0 0 auto;
    display: inline-flex; align-items: center; justify-content: center;
    color: var(--pin-x); opacity: 0.85; font-size: 0.78rem;
  }

  .news-pinned[data-theme="current"] {
    --pin-bg: rgba(76, 29, 149, 0.16);
    --pin-border: rgba(167, 139, 250, 0.38);
    --pin-label: #c4b5fd;
    --pin-rule: rgba(196, 181, 253, 0.28);
    --pin-date: #a1a1aa;
    --pin-title: #f4f4f5;
    --pin-hover: #ede9fe;
    --pin-x: #a78bfa;
  }
  .news-pinned[data-theme="amber"] {
    --pin-bg: rgba(120, 53, 15, 0.32);
    --pin-border: rgba(251, 191, 36, 0.48);
    --pin-label: #fbbf24;
    --pin-rule: rgba(251, 191, 36, 0.28);
    --pin-date: #fcd34d;
    --pin-title: #fffbeb;
    --pin-hover: #fde68a;
    --pin-x: #fbbf24;
  }
  .news-pinned[data-theme="gold-rail"] {
    --pin-bg: rgba(24, 24, 27, 0.92);
    --pin-border: #3f3f46;
    --pin-left: 3px solid #eab308;
    --pin-label: #eab308;
    --pin-rule: rgba(234, 179, 8, 0.22);
    --pin-date: #a8a29e;
    --pin-title: #fafafa;
    --pin-hover: #fde68a;
    --pin-x: #eab308;
  }
  .news-pinned[data-theme="emerald"] {
    --pin-bg: rgba(6, 78, 59, 0.28);
    --pin-border: rgba(52, 211, 153, 0.42);
    --pin-label: #6ee7b7;
    --pin-rule: rgba(52, 211, 153, 0.24);
    --pin-date: #a7f3d0;
    --pin-title: #ecfdf5;
    --pin-hover: #bbf7d0;
    --pin-x: #34d399;
  }
  .news-pinned[data-theme="rose"] {
    --pin-bg: rgba(136, 19, 55, 0.28);
    --pin-border: rgba(244, 114, 182, 0.42);
    --pin-label: #f9a8d4;
    --pin-rule: rgba(244, 114, 182, 0.26);
    --pin-date: #fda4af;
    --pin-title: #fff1f2;
    --pin-hover: #fecdd3;
    --pin-x: #fb7185;
  }
  .news-pinned[data-theme="blizzard"] {
    --pin-bg: rgba(12, 74, 110, 0.34);
    --pin-border: rgba(56, 189, 248, 0.42);
    --pin-label: #7dd3fc;
    --pin-rule: rgba(56, 189, 248, 0.26);
    --pin-date: #bae6fd;
    --pin-title: #f0f9ff;
    --pin-hover: #e0f2fe;
    --pin-x: #38bdf8;
  }
  .news-pinned[data-theme="copper"] {
    --pin-bg: rgba(124, 45, 18, 0.34);
    --pin-border: rgba(251, 146, 60, 0.48);
    --pin-label: #fb923c;
    --pin-rule: rgba(251, 146, 60, 0.28);
    --pin-date: #fdba74;
    --pin-title: #fff7ed;
    --pin-hover: #ffedd5;
    --pin-x: #fb923c;
  }
  .news-pinned[data-theme="crimson"] {
    --pin-bg: rgba(127, 29, 29, 0.34);
    --pin-border: rgba(248, 113, 113, 0.48);
    --pin-label: #fca5a5;
    --pin-rule: rgba(248, 113, 113, 0.28);
    --pin-date: #fecaca;
    --pin-title: #fef2f2;
    --pin-hover: #fee2e2;
    --pin-x: #f87171;
  }
  .news-pinned[data-theme="cyan"] {
    --pin-bg: rgba(19, 78, 74, 0.34);
    --pin-border: rgba(45, 212, 191, 0.42);
    --pin-label: #5eead4;
    --pin-rule: rgba(45, 212, 191, 0.26);
    --pin-date: #99f6e4;
    --pin-title: #f0fdfa;
    --pin-hover: #ccfbf1;
    --pin-x: #2dd4bf;
  }
  .news-pinned[data-theme="ivory"] {
    --pin-bg: #f4f1ea;
    --pin-border: #e7e0d2;
    --pin-shadow: 0 0 0 1px rgba(0,0,0,0.35);
    --pin-label: #92400e;
    --pin-rule: rgba(120, 53, 15, 0.18);
    --pin-date: #78716c;
    --pin-title: #1c1917;
    --pin-hover: #b45309;
    --pin-x: #b45309;
  }
`;

function renderBanner(themeId) {
  const items = SAMPLE.map((a) => `<li class="news-pinned__item">
      <div class="news-pinned__body">
        <span class="news-pinned__when">${escapeHtml(a.date)}</span>
        <a class="news-pinned__link" href="${escapeHtml(a.href)}"><span class="news-pinned__dash" aria-hidden="true">●</span><span class="news-pinned__text">${escapeHtml(a.title)}</span></a>
      </div>
      <span class="news-pinned__x" aria-hidden="true"><i class="fa-solid fa-xmark"></i></span>
    </li>`).join('');
  return `<section class="news-pinned" data-theme="${escapeHtml(themeId)}" aria-label="News épinglées">
    <p class="news-pinned__label"><i class="fa-solid fa-thumbtack" aria-hidden="true"></i><span>News épinglées</span></p>
    <ul class="news-pinned__list">${items}</ul>
  </section>`;
}

function renderProposal(theme, index) {
  const n = String(index + 1).padStart(2, '0');
  return `<article class="proposal" id="${escapeHtml(theme.id)}">
    <div class="proposal__head">
      <span class="proposal__id">#${n}${theme.live ? ' <span class="rec">en prod</span>' : (theme.recommended ? ' <span class="rec">recommandé</span>' : '')}</span>
      <h2 class="proposal__title">${escapeHtml(theme.title)}</h2>
      <p class="proposal__note">${escapeHtml(theme.note)}</p>
    </div>
    <div class="stage">
      <p class="fake-h1">News WoW</p>
      ${renderBanner(theme.id)}
      <div class="fake-tabs" aria-hidden="true">
        <span class="fake-tab is-on">Toutes</span>
        <span class="fake-tab">Live</span>
        <span class="fake-tab">PTR</span>
      </div>
    </div>
  </article>`;
}

function renderNewsPinnedDemosPage() {
  const toc = THEMES.map((t) =>
    `<a href="#${escapeHtml(t.id)}" class="${t.recommended ? 'is-rec' : ''}">${escapeHtml(t.title)}</a>`
  ).join('');
  return `<!doctype html>
<html lang="fr" class="dark">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="robots" content="noindex,nofollow">
  ${FAVICON_LINK}
  <title>Pinned News · couleurs · guez.io</title>
  <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.6.0/css/all.min.css">
  <style>${PAGE_CSS}</style>
</head>
<body>
  <a href="/" class="demo-brand">guez.io</a>
  <main class="page">
    <p class="eyebrow">Preview interne · guezio only</p>
    <h1>Couleurs du bandeau Pinned News</h1>
    <p class="lead">
      ${THEMES.length} propositions, dans le vrai contexte de <a href="/news">/news</a>
      (fond noir + onglets violets). Rien n’est appliqué en prod tant que tu n’as pas choisi.
      <br><a href="/cloche">← Hub /cloche</a>
    </p>
    <nav class="toc" aria-label="Propositions">${toc}</nav>
    ${THEMES.map(renderProposal).join('')}
    <p class="foot">
      Accès réservé (404 sinon). Dis-moi le numéro ou le nom (Ambre, Rail or, …) et je l’applique sur /news.
    </p>
  </main>
</body>
</html>`;
}

function registerNewsPinnedDemos(app) {
  const previewGate = [featureGate('internal_demos')];
  app.get(['/cloche/news-pinned', '/cloche/news-pinned/'], ...previewGate, (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.type('html').send(renderNewsPinnedDemosPage());
  });
}

module.exports = {
  THEMES,
  registerNewsPinnedDemos,
  renderNewsPinnedDemosPage
};
