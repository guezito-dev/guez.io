/**
 * PWA home-screen icon themes: G on black, tinted with WoW class colors.
 * Preference cookie / localStorage key: guez_pwa_icon
 */

const { CLASS_COLORS, CLASS_NAMES } = require('./spec-meta');

const COOKIE_NAME = 'guez_pwa_icon';
const STORAGE_KEY = 'guez_pwa_icon';
const DEFAULT_THEME = 'classic';

/** Map old non-class theme ids → class theme (migration). */
const LEGACY_THEME_MAP = {
  emerald: 'monk',
  violet: 'warlock',
  gold: 'rogue',
  cyan: 'mage',
  rose: 'paladin',
  matrix: 'hunter',
  midnight: 'shaman',
  fire: 'druid',
  inverse: 'priest',
  pixel: 'warrior',
  neon: 'monk'
};

const CLASS_SLUGS = {
  1: 'warrior',
  2: 'paladin',
  3: 'hunter',
  4: 'rogue',
  5: 'priest',
  6: 'death-knight',
  7: 'shaman',
  8: 'mage',
  9: 'warlock',
  10: 'monk',
  11: 'druid',
  12: 'demon-hunter',
  13: 'evoker'
};

/** @typedef {{ id: string, labelKey: string, labelFallback: string, bg: string, g: string, kind?: 'text' }} PwaIconTheme */

/** Classic white G + one entry per retail class (G colored, black background). */
const PURE_BLACK = '#000000';

/**
 * 2026-10-05: brand mark « Gold » (3 horizontal bars, Warcraft Logs style) replaces the white G
 * for the default « classic » theme (favicon, PWA, apple-touch, rail). Class themes keep their colored G.
 * PNG/ICO: node scripts/generate-brand-gold-icons.js
 */
// 2026-10-05 m65 : glyphe réduit à 65 % depuis le centre (plus de marge), couleurs inchangées.
const GOLD_MARK_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">
  <rect width="32" height="32" fill="#0A0A0A"/>
  <g transform="translate(16 16) scale(0.65) translate(-16 -16)">
    <rect x="4" y="6" width="24" height="5" fill="#FF8000"/>
    <rect x="4" y="13.5" width="17" height="5" fill="#F0F0F0"/>
    <rect x="4" y="21" width="11" height="5" fill="#6B6B6B"/>
  </g>
</svg>
`;

const PWA_ICON_THEMES = [
  {
    id: 'classic',
    labelKey: 'profile.pwaIcon.classic',
    labelFallback: 'Classic',
    bg: '#0A0A0A',
    g: '#FF8000',
    kind: 'mark'
  },
  ...Object.keys(CLASS_SLUGS)
    .map(Number)
    .sort((a, b) => a - b)
    .map((classId) => {
      const slug = CLASS_SLUGS[classId];
      const name = CLASS_NAMES[classId] || slug;
      return {
        id: slug,
        labelKey: `profile.pwaIcon.${slug}`,
        labelFallback: name,
        bg: PURE_BLACK,
        g: CLASS_COLORS[classId] || '#ffffff'
      };
    })
];

const THEME_BY_ID = Object.fromEntries(PWA_ICON_THEMES.map((t) => [t.id, t]));

function isValidPwaIconTheme(id) {
  return Boolean(THEME_BY_ID[String(id || '').trim()]);
}

function normalizePwaIconTheme(id) {
  let key = String(id || '').trim().toLowerCase();
  if (LEGACY_THEME_MAP[key]) key = LEGACY_THEME_MAP[key];
  return isValidPwaIconTheme(key) ? key : DEFAULT_THEME;
}

function getPwaIconTheme(id) {
  return THEME_BY_ID[normalizePwaIconTheme(id)] || THEME_BY_ID[DEFAULT_THEME];
}

/** Bump when regenerating icons so A2HS / caches pick up new PNGs. */
const ICON_ASSET_VERSION = '20261005m65';

function themeIconPaths(themeId) {
  const id = normalizePwaIconTheme(themeId);
  const base = `/icons/themes/${id}`;
  const v = `v=${ICON_ASSET_VERSION}`;
  return {
    id,
    svg: `${base}/icon.svg?${v}`,
    png192: `${base}/pwa-192.png?${v}`,
    png512: `${base}/pwa-512.png?${v}`,
    apple: `${base}/apple-touch-icon.png?${v}`,
    preview: `${base}/pwa-192.png?${v}`,
    // Classic (Gold mark) ships dedicated maskable + small favicon PNGs; class themes reuse 192/512.
    maskable192: id === 'classic' ? `${base}/pwa-192-maskable.png?${v}` : `${base}/pwa-192.png?${v}`,
    maskable512: id === 'classic' ? `${base}/pwa-512-maskable.png?${v}` : `${base}/pwa-512.png?${v}`,
    fav16: id === 'classic' ? `${base}/favicon-16.png?${v}` : `${base}/pwa-192.png?${v}`,
    fav32: id === 'classic' ? `${base}/favicon-32.png?${v}` : `${base}/pwa-192.png?${v}`,
    ico: `/icons/themes/classic/favicon.ico?${v}`
  };
}

function parseCookieValue(cookieHeader, name) {
  if (!cookieHeader) return null;
  const parts = String(cookieHeader).split(';');
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    if (k !== name) continue;
    return decodeURIComponent(part.slice(idx + 1).trim());
  }
  return null;
}

function resolvePwaIconThemeFromRequest(req) {
  const q = req?.query?.icon || req?.query?.theme;
  if (q) return normalizePwaIconTheme(q);
  const fromCookie = parseCookieValue(req?.headers?.cookie, COOKIE_NAME);
  if (fromCookie) return normalizePwaIconTheme(fromCookie);
  return DEFAULT_THEME;
}

function buildPwaManifest(themeId) {
  const paths = themeIconPaths(themeId);
  const t = getPwaIconTheme(themeId);
  // Pure black for splash / mask padding — #0a0a0a reads as grey on home screens
  const black = '#000000';
  return {
    // Stable app id helps Chrome keep the same installed PWA + taskbar badge surface.
    id: '/',
    name: 'Guez.io',
    short_name: 'Guez.io',
    description: 'French Mythic+ leaderboards, watchlist and player tools',
    start_url: '/?source=pwa',
    scope: '/',
    display: 'standalone',
    display_override: ['standalone', 'minimal-ui', 'browser'],
    background_color: t.kind === 'mark' ? t.bg : black,
    theme_color: black,
    icons: [
      { src: paths.png192, sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: paths.png512, sizes: '512x512', type: 'image/png', purpose: 'any' },
      // Maskable: classic = Gold mark with safe-zone padding on #0A0A0A; class themes = full-bleed black
      { src: paths.maskable192, sizes: '192x192', type: 'image/png', purpose: 'maskable' },
      { src: paths.maskable512, sizes: '512x512', type: 'image/png', purpose: 'maskable' }
    ]
  };
}

function buildThemeSvg(theme) {
  const t = getPwaIconTheme(theme?.id || theme);
  if (t.kind === 'mark') return GOLD_MARK_SVG;
  // Pure black only (#000) — never zinc #0a0a0a (reads grey on OLED home screens)
  const bg = t.bg === '#0a0a0a' || t.bg === '#050505' ? '#000000' : t.bg;
  // Home-screen icon: bold capital G on pure black, optically centered.
  // Alphabetic baseline (librsvg/sharp often ignores dominant-baseline).
  const fontSize = 292;
  const baselineY = 364;
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" fill="#000000"/>
  <rect width="512" height="512" fill="${bg}"/>
  <text
    x="256"
    y="${baselineY}"
    font-family="DejaVu Sans, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif"
    font-size="${fontSize}"
    font-weight="700"
    text-anchor="middle"
    fill="${t.g}"
  >G</text>
</svg>`;
}

module.exports = {
  COOKIE_NAME,
  STORAGE_KEY,
  DEFAULT_THEME,
  ICON_ASSET_VERSION,
  PWA_ICON_THEMES,
  isValidPwaIconTheme,
  normalizePwaIconTheme,
  getPwaIconTheme,
  themeIconPaths,
  resolvePwaIconThemeFromRequest,
  buildPwaManifest,
  buildThemeSvg,
  GOLD_MARK_SVG
};
