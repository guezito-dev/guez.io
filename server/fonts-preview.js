'use strict';
/**
 * 2026-10-24 : preview admin « polices auto-hébergées » (Inter + Syne servies depuis /assets/fonts, plus de Google Fonts).
 *   GET /admin/previews/fonts?v=current   rendu actuel : Google Fonts bloqué par la CSP, donc police système
 *                                         (si Inter est installée sur le poste de l'admin, elle s'affiche quand même ici)
 *   GET /admin/previews/fonts?v=fonts     Inter/Syne auto-hébergées (/assets/fonts/fonts.css), graisses actuelles
 *   GET /admin/previews/fonts?v=bold      Inter/Syne auto-hébergées + éléments du classement en gras
 *   GET /admin/previews/fonts?v=m900|nunito|baloo2|fredoka|rubik|dosis
 *                                         polices candidates « arrondies et grasses » (/assets/fonts/fonts-candidates.css)
 *                                         appliquées au classement avec le même traitement en gras
 * Réutilise renderLeaderboardPage (app.locals.guezRenderLeaderboardPage) puis transforme le HTML pour cette page seulement.
 * Aucun changement de prod : leaderboard/index.html, landing-kit.css, welcome-modal.css et la CSP ne sont pas modifiés.
 * Admin seulement (adminOnly de admin-previews.js), noindex + private, no-store.
 */

const FONTS_CSS = '/assets/fonts/fonts.css?v=20261024';
const CANDIDATES_CSS = '/assets/fonts/fonts-candidates.css?v=20261024r';

// Polices candidates : famille, graisses (pseudos/rangs/gain/en-têtes, scores, texte secondaire), fichier préchargé.
// tnum : la police a des chiffres de même largeur (par défaut ou via la fonctionnalité OpenType tnum).
const CANDIDATES = {
  m900: { label: 'M PLUS Rounded 1c 900', family: 'M PLUS Rounded 1c', strong: 800, score: 900, soft: 500, preload: 'mplus-rounded-1c-latin-900.woff2', tnum: true,
    hint: 'Rounded Mplus 1c (nom interne de la police), équivalent libre le plus proche de « M900 » : pseudos, rangs, gain 800, scores 900, texte secondaire 500. Chiffres à largeur fixe par défaut.' },
  nunito: { label: 'Nunito 900', family: 'Nunito', strong: 800, score: 900, soft: 600, preload: 'nunito-latin-var.woff2', tnum: true,
    hint: 'Nunito, arrondie, très lisible : pseudos, rangs, gain 800, scores 900, texte secondaire 600. Chiffres à largeur fixe par défaut.' },
  baloo2: { label: 'Baloo 2 800', family: 'Baloo 2', strong: 700, score: 800, soft: 500, preload: 'baloo2-latin-var.woff2', tnum: true,
    hint: 'Baloo 2, ronde et dodue : pseudos, rangs, gain 700, scores 800, texte secondaire 500. Chiffres tabulaires via tnum.' },
  fredoka: { label: 'Fredoka 700', family: 'Fredoka', strong: 600, score: 700, soft: 500, preload: 'fredoka-latin-var.woff2', tnum: false,
    hint: 'Fredoka, la plus « bulle » : pseudos, rangs, gain 600, scores 700, texte secondaire 500. Pas de chiffres tabulaires : les scores ne sont pas parfaitement alignés.' },
  rubik: { label: 'Rubik 800', family: 'Rubik', strong: 700, score: 800, soft: 500, preload: 'rubik-latin-var.woff2', tnum: true,
    hint: 'Rubik, angles adoucis, plus sobre : pseudos, rangs, gain 700, scores 800, texte secondaire 500. Chiffres tabulaires via tnum.' },
  dosis: { label: 'Dosis 800', family: 'Dosis', strong: 700, score: 800, soft: 600, preload: 'dosis-latin-var.woff2', tnum: false,
    hint: 'Dosis, arrondie et étroite, style addon : pseudos, rangs, gain 700, scores 800, texte secondaire 600. Pas de chiffres tabulaires : les scores ne sont pas parfaitement alignés.' }
};

const VARIANTS = ['current', 'fonts', 'bold', ...Object.keys(CANDIDATES)];

const LABELS = {
  current: 'Actuel (police système)',
  fonts: 'Inter auto-hébergée',
  bold: 'Inter + classement en gras',
  ...Object.fromEntries(Object.entries(CANDIDATES).map(([k, c]) => [k, c.label]))
};

const HINTS = {
  current: 'Ce que voient les visiteurs aujourd’hui : la CSP bloque Google Fonts, le navigateur retombe sur la police système (Segoe UI sous Windows, SF Pro sur Mac, Roboto sur Android). Si Inter est installée sur ton poste, tu la verras quand même ici.',
  fonts: 'Inter et Syne servies par le VPS (/assets/fonts), graisses inchangées. Aucun appel à Google.',
  bold: 'Inter auto-hébergée + pseudos 700, scores 700 en Inter à chiffres tabulaires, rangs 700, gain 700, seuils 700, texte secondaire 500.',
  ...Object.fromEntries(Object.entries(CANDIDATES).map(([k, c]) => [k, c.hint]))
};

const BOLD_CSS = `
#tablebody .player-name-link, #mobile-grid .player-name-link { font-weight: 700; }
#tablebody td.font-mono, #mobile-grid .font-mono {
  font-family: 'Inter', system-ui, sans-serif; font-weight: 700;
  font-variant-numeric: tabular-nums; letter-spacing: -0.01em;
}
#tablebody .rank-fr-num, #mobile-grid .rank-fr-num { font-weight: 700; }
#tablebody .rank-eu, #mobile-grid .rank-eu { font-weight: 700; }
#tablebody td.text-lg, #tablebody td.text-lg > span, #mobile-grid .text-xl { font-weight: 700; font-variant-numeric: tabular-nums; }
#tablebody td.text-zinc-400, #mobile-grid .text-zinc-400, #mobile-grid .text-xs { font-weight: 500; }
#content-0 thead th { font-weight: 700; letter-spacing: 0.04em; }
#eu-cutoffs-bar a.guez-cutoff-link > span:first-child { font-weight: 600; }
#eu-cutoffs-bar a.guez-cutoff-link > span.font-mono {
  font-family: 'Inter', system-ui, sans-serif; font-weight: 700; font-variant-numeric: tabular-nums;
}
`;

// Même traitement en gras que BOLD_CSS, avec la police candidate sur le classement (tableau, cartes mobiles, seuils).
function candidateCss(c) {
  const fam = `'${c.family}', 'Inter', system-ui, sans-serif`;
  return `
#content-0 table, #mobile-grid, #eu-cutoffs-bar { font-family: ${fam}; }
#tablebody .player-name-link, #mobile-grid .player-name-link { font-weight: ${c.strong}; }
#tablebody td.font-mono, #mobile-grid .font-mono {
  font-family: ${fam}; font-weight: ${c.score};
  font-variant-numeric: tabular-nums; letter-spacing: 0;
}
#tablebody .rank-fr-num, #mobile-grid .rank-fr-num { font-weight: ${c.strong}; }
#tablebody .rank-eu, #mobile-grid .rank-eu { font-weight: ${c.strong}; }
#tablebody td.text-lg, #tablebody td.text-lg > span, #mobile-grid .text-xl { font-weight: ${c.strong}; font-variant-numeric: tabular-nums; }
#tablebody td.text-zinc-400, #mobile-grid .text-zinc-400, #mobile-grid .text-xs { font-weight: ${c.soft}; }
#content-0 thead th { font-family: ${fam}; font-weight: ${c.strong}; letter-spacing: 0.04em; }
#eu-cutoffs-bar a.guez-cutoff-link > span:first-child { font-weight: ${c.strong}; }
#eu-cutoffs-bar a.guez-cutoff-link > span.font-mono { font-family: ${fam}; font-weight: ${c.score}; font-variant-numeric: tabular-nums; }
`;
}

const BANNER_CSS = `
.gfp-banner { margin: 0 0 1rem; padding: .6rem .8rem; border: 1px solid #1a1a1e; background: #0e0e10; font-size: 12.5px; color: #a1a1aa; line-height: 1.5; }
.gfp-banner b { color: #f4f4f5; font-weight: 600; }
.gfp-banner nav { display: flex; flex-wrap: wrap; gap: .4rem; margin-top: .5rem; }
.gfp-banner nav a { display: inline-flex; align-items: center; min-height: 30px; padding: 0 .65rem; border: 1px solid #27272a; color: #f4f4f5; font-weight: 600; text-decoration: none; }
.gfp-banner nav a:hover, .gfp-banner nav a:focus-visible { border-color: #ff8000; color: #ff8000; outline: none; }
.gfp-banner nav a[aria-current="page"] { border-color: #ff8000; color: #ff8000; }
`;

function renderBanner(variant) {
  const links = VARIANTS.map((v) => `<a href="/admin/previews/fonts?v=${v}"${v === variant ? ' aria-current="page"' : ''}>${LABELS[v]}</a>`).join('');
  return `<div class="gfp-banner" role="note"><b>Preview admin, polices auto-hébergées.</b> ${HINTS[variant]}<nav aria-label="Variantes">${links}</nav></div>`;
}

function transformLeaderboardHtml(html, { variant }) {
  if (!VARIANTS.includes(variant)) throw new Error('fonts preview: variante inconnue');
  let head = '<meta name="robots" content="noindex, nofollow">\n';
  if (variant !== 'current') head += `<link rel="preload" href="/assets/fonts/inter-latin-var.woff2?v=20261024" as="font" type="font/woff2" crossorigin>\n<link rel="stylesheet" href="${FONTS_CSS}">\n`;
  if (variant === 'bold') head += `<style id="gfp-bold">${BOLD_CSS}</style>\n`;
  const cand = CANDIDATES[variant];
  if (cand) head += `<link rel="preload" href="/assets/fonts/${cand.preload}?v=20261024r" as="font" type="font/woff2" crossorigin>\n<link rel="stylesheet" href="${CANDIDATES_CSS}">\n<style id="gfp-candidate">${candidateCss(cand)}</style>\n`;
  head += `<style id="gfp-banner-css">${BANNER_CSS}</style>\n`;
  if (!html.includes('</head>')) throw new Error('fonts preview: </head> introuvable');
  let out = html.replace('</head>', `${head}</head>`);
  const anchor = out.indexOf('<div id="content-0"');
  if (anchor < 0) throw new Error('fonts preview: #content-0 introuvable');
  out = out.slice(0, anchor) + renderBanner(variant) + out.slice(anchor);
  return out;
}

function registerFontsPreviewRoutes(app, { requireAuth, adminOnly }) {
  app.get('/admin/previews/fonts', requireAuth, adminOnly, async (req, res) => {
    const render = app.locals.guezRenderLeaderboardPage;
    if (typeof render !== 'function') return res.status(503).send('Preview indisponible.');
    const variant = VARIANTS.includes(String(req.query.v || '')) ? String(req.query.v) : 'current';
    try {
      const setHeader = res.setHeader.bind(res);
      res.setHeader = (k, v) => setHeader(k, String(k).toLowerCase() === 'cache-control' ? 'private, no-store' : v);
      const html = await render(req, res, 'fr');
      if (!html) return undefined;
      res.setHeader('Cache-Control', 'private, no-store');
      res.type('html').send(transformLeaderboardHtml(html, { variant }));
    } catch (err) {
      console.error('[fonts-preview]', err);
      if (!res.headersSent) res.status(500).send('Preview indisponible.');
    }
    return undefined;
  });
}

module.exports = { registerFontsPreviewRoutes, transformLeaderboardHtml, VARIANTS, BOLD_CSS, CANDIDATES, candidateCss };
