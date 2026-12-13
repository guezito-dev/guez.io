function avatarUrl(user) {
  if (user?.avatarUrl) return user.avatarUrl;
  if (user?.profile_image) return `/avatar/${user.id}`;
  // No upload: /avatar/:id serves the main character portrait (player-avatars cache) or the letter disc.
  if (Number.isInteger(user?.id) && user.id > 0) return `/avatar/${user.id}`;
  return null;
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function userAvatarHtml(user, sizeClass = 'w-7 h-7') {
  const url = avatarUrl(user);
  if (url) {
    return `<img src="${url}" alt="" class="${sizeClass} rounded-full object-cover border border-zinc-700">`;
  }
  const letter = escapeHtml((user.username || '?').charAt(0).toUpperCase());
  return `<span class="${sizeClass} rounded-full bg-zinc-800 border border-zinc-700 flex items-center justify-center text-xs font-bold text-emerald-400">${letter}</span>`;
}

function userIdentityHtml(user) {
  return `<a href="/profile" class="inline-flex items-center gap-2 hover:opacity-90 no-underline">${userAvatarHtml(user)}<span class="text-emerald-400 font-medium">${escapeHtml(user.username)}</span></a>`;
}

const SITE_ICON_PNG = '/icon.png';
const SITE_ICON_SVG = '/icon.svg';
const SITE_ICON_URL = 'https://guez.io/icon.png?v=20261005m65';

const {
  DEFAULT_THEME: PWA_DEFAULT_THEME,
  ICON_ASSET_VERSION,
  themeIconPaths,
  normalizePwaIconTheme,
  resolvePwaIconThemeFromRequest
} = require('../lib/pwa-icon-themes');
const { SEASON: RIO_CUTOFFS_SEASON, seasonNumber: footerSeasonNumber } = require('../config/seasons');

/**
 * Safari “Add to Home Screen” reads apple-touch-icon from the *server HTML*,
 * not from JS-updated DOM. Always render the cookie-selected theme here.
 */
function requestOrigin(req) {
  if (!req || !req.headers) return 'https://guez.io';
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || 'guez.io')
    .split(',')[0]
    .trim();
  const proto = String(req.headers['x-forwarded-proto'] || 'https').split(',')[0].trim();
  if (!host) return 'https://guez.io';
  return `${proto}://${host}`;
}

function absoluteUrl(value, origin = 'https://guez.io') {
  const raw = String(value || '').trim();
  if (!raw) return '';
  if (/^https?:\/\//i.test(raw)) return raw;
  const base = String(origin || 'https://guez.io').replace(/\/$/, '');
  if (raw.startsWith('//')) {
    const proto = base.startsWith('http://') ? 'http:' : 'https:';
    return `${proto}${raw}`;
  }
  return `${base}${raw.startsWith('/') ? raw : `/${raw}`}`;
}

/**
 * Open Graph / Twitter / description meta for Discord, Slack, iMessage, etc.
 * Pass includeSocial:false to renderFaviconLink when a page uses this helper,
 * so the default site-icon og:image is not emitted first.
 */
function renderSocialMeta({
  title,
  description = '',
  url,
  image,
  imageType = '',
  imageWidth = '',
  imageHeight = '',
  type = 'website',
  siteName = 'guez.io',
  card = '',
  origin = 'https://guez.io'
} = {}) {
  const pageTitle = String(title || siteName).trim() || siteName;
  const desc = String(description || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 300);
  const pageUrl = absoluteUrl(url, origin);
  const imageUrl = absoluteUrl(image, origin) || absoluteUrl(SITE_ICON_URL, origin);
  const isDefaultIcon = !image || absoluteUrl(image, origin) === absoluteUrl(SITE_ICON_URL, origin);
  const twCard = card || (isDefaultIcon ? 'summary' : 'summary_large_image');
  const lines = [
    `<meta property="og:site_name" content="${escapeHtml(siteName)}">`,
    `<meta property="og:type" content="${escapeHtml(type)}">`,
    `<meta property="og:title" content="${escapeHtml(pageTitle)}">`,
    desc ? `<meta property="og:description" content="${escapeHtml(desc)}">` : '',
    pageUrl ? `<meta property="og:url" content="${escapeHtml(pageUrl)}">` : '',
    `<meta property="og:image" content="${escapeHtml(imageUrl)}">`,
    imageType ? `<meta property="og:image:type" content="${escapeHtml(imageType)}">` : '',
    imageWidth ? `<meta property="og:image:width" content="${escapeHtml(imageWidth)}">` : '',
    imageHeight ? `<meta property="og:image:height" content="${escapeHtml(imageHeight)}">` : '',
    isDefaultIcon && !imageType ? `<meta property="og:image:type" content="image/png">` : '',
    isDefaultIcon && !imageWidth ? `<meta property="og:image:width" content="512">` : '',
    isDefaultIcon && !imageHeight ? `<meta property="og:image:height" content="512">` : '',
    `<meta name="twitter:card" content="${escapeHtml(twCard)}">`,
    `<meta name="twitter:title" content="${escapeHtml(pageTitle)}">`,
    desc ? `<meta name="twitter:description" content="${escapeHtml(desc)}">` : '',
    `<meta name="twitter:image" content="${escapeHtml(imageUrl)}">`,
    desc ? `<meta name="description" content="${escapeHtml(desc)}">` : '',
    pageUrl ? `<link rel="canonical" href="${escapeHtml(pageUrl)}">` : ''
  ];
  return lines.filter(Boolean).join('\n  ');
}

/** Site-icon-only OG defaults (no og:title): Discord can still use the page <title>. */
function renderDefaultSocialMeta(origin = 'https://guez.io') {
  const icon = absoluteUrl(SITE_ICON_URL, origin);
  return `<meta property="og:image" content="${escapeHtml(icon)}">
  <meta property="og:image:type" content="image/png">
  <meta property="og:image:width" content="512">
  <meta property="og:image:height" content="512">
  <meta name="twitter:image" content="${escapeHtml(icon)}">
  <meta name="twitter:card" content="summary">`;
}

function renderFaviconLink(themeId = PWA_DEFAULT_THEME, origin = 'https://guez.io', opts = {}) {
  const theme = normalizePwaIconTheme(themeId);
  const p = themeIconPaths(theme);
  const base = String(origin || 'https://guez.io').replace(/\/$/, '');
  const includeSocial = opts.includeSocial !== false;
  const manifestHref = `/api/pwa-manifest?icon=${encodeURIComponent(theme)}&v=${ICON_ASSET_VERSION}`;
  // Absolute URLs — Safari A2HS is more reliable than relative + cache-busted paths
  const appleAbs = `${base}${p.apple}`;
  const social = includeSocial ? `\n  ${renderDefaultSocialMeta(base)}` : '';
  return `<link rel="icon" id="guez-icon-ico" href="${p.ico}" sizes="48x48">
  <link rel="icon" id="guez-icon-svg" href="${p.svg}" type="image/svg+xml">
  <link rel="icon" id="guez-icon-png-32" href="${p.fav32}" type="image/png" sizes="32x32">
  <link rel="icon" id="guez-icon-png-16" href="${p.fav16}" type="image/png" sizes="16x16">
  <link rel="icon" id="guez-icon-png" href="${p.png512}" type="image/png" sizes="512x512">
  <link rel="icon" id="guez-icon-png-192" href="${p.png192}" type="image/png" sizes="192x192">
  <link rel="apple-touch-icon" id="guez-apple-touch-icon" href="${appleAbs}">
  <link rel="apple-touch-icon" sizes="180x180" href="${appleAbs}">
  <link rel="apple-touch-icon-precomposed" href="${appleAbs}">
  <link rel="manifest" id="guez-pwa-manifest" href="${manifestHref}">
  <meta name="apple-mobile-web-app-capable" content="yes">
  <meta name="apple-mobile-web-app-title" content="Guez.io">
  <meta name="apple-mobile-web-app-status-bar-style" content="black">
  <meta name="mobile-web-app-capable" content="yes">
  <meta name="theme-color" content="#000000">
  <meta name="msapplication-TileColor" content="#000000">${social}
  <script>window.__GUEZ_PWA_ICON__=${JSON.stringify(theme)};</script>
  <script src="/assets/pwa-icon-theme.js?v=${ICON_ASSET_VERSION}" defer></script>`;
}

function renderFaviconLinkFromRequest(req, opts = {}) {
  return renderFaviconLink(resolvePwaIconThemeFromRequest(req), requestOrigin(req), opts);
}

/** Default classic links (pages without request context). */
const FAVICON_LINK = renderFaviconLink(PWA_DEFAULT_THEME);

const SITE_LOGO_CSS = `
  .site-logo-link { display: block; text-decoration: none; color: inherit; margin: 0; padding: 0; }
  .site-header-logo { margin: 0; padding: 0; }
  .site-header-block {
    margin-bottom: 0.65rem;
    padding-bottom: 1rem;
    border-bottom: 1px solid #27272a;
  }
  .site-header-block > .site-header { margin-bottom: 0; }
  .site-header-brand {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 0.3rem;
    min-width: 0;
  }
  .site-header-leaderboard-subtitle {
    margin: 0;
    padding: 0;
    font-size: 0.75rem;
    line-height: 1.35;
    color: #fff;
    letter-spacing: -0.01em;
    max-width: 16rem;
  }
  @media (min-width: 640px) {
    .site-header-leaderboard-subtitle { max-width: none; white-space: nowrap; }
  }
  /* Season switcher — rectangular, between logo and header nav */
  .site-header--with-season {
    align-items: center;
  }
  .site-header-season {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    flex: 1 1 auto;
    min-width: 0;
    /* Lower within the header, still above the bottom border line */
    margin-top: 1.25rem;
    padding: 0 0.5rem 0.25rem;
    gap: 0.35rem;
  }
  .season-expansion {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.4rem;
    line-height: 1;
  }
  .season-expansion__icon {
    width: 1.05rem;
    height: 1.05rem;
    object-fit: contain;
    display: block;
    flex-shrink: 0;
    /* RIO white WoW mark · muted to match profile grey icons */
    opacity: 0.55;
  }
  .season-expansion__name {
    font-size: 0.65rem;
    font-weight: 600;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: #71717a;
  }
  /* Default style: #06r editorial (big number + Season, underline on active) */
  .season-switcher {
    display: flex;
    align-items: center;
    justify-content: center;
    margin: 0;
  }
  .season-switcher[hidden] { display: none !important; }
  .season-switcher__track {
    display: inline-flex;
    align-items: stretch;
    gap: 0.55rem;
    padding: 0;
    border: 0;
    background: transparent;
  }
  .season-switcher__btn {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: flex-start;
    gap: 0.14rem;
    min-width: 3.6rem;
    padding: 0.3rem 0.35rem 0.35rem;
    border: 0;
    border-bottom: 1px solid transparent;
    border-radius: 0;
    color: #52525b;
    background: transparent;
    text-decoration: none;
    line-height: 1.05;
    cursor: pointer;
    transition: color 0.15s ease, border-color 0.15s ease;
    user-select: none;
  }
  .season-switcher__num {
    font-size: 1.2rem;
    font-weight: 800;
    letter-spacing: -0.03em;
    line-height: 1;
  }
  .season-switcher__lbl {
    font-size: 0.5rem;
    font-weight: 600;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    line-height: 1;
    opacity: 0.9;
  }
  /* Third flex row under the label — same height on S1/S2, no overlap */
  .season-switcher__soon {
    display: block;
    min-height: 0.65rem;
    margin-top: 0.08rem;
    font-size: 0.48rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: #52525b;
    text-align: center;
    line-height: 1;
  }
  .season-switcher__soon.is-empty {
    visibility: hidden;
  }
  .season-switcher__btn:hover:not(.is-disabled):not(.is-current) {
    color: #a1a1aa;
  }
  .season-switcher__btn.is-current {
    color: #fafafa;
    border-bottom-color: var(--guez-accent);
    background: transparent;
  }
  .season-switcher__btn.is-current .season-switcher__num {
    color: var(--guez-accent);
  }
  .season-switcher__btn.is-disabled {
    color: #52525b;
    cursor: not-allowed;
    pointer-events: none;
  }
  .season-archive-banner {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: 0.35rem 0.65rem;
    margin: 0;
    padding: 0.35rem 0.6rem;
    border-radius: 0;
    font-size: 0.7rem;
    line-height: 1.35;
    color: #93c5fd;
    background: rgba(30, 58, 95, 0.28);
    border: 1px solid #1e3a5f;
  }
  .season-archive-banner[hidden] { display: none !important; }
  .season-archive-banner a {
    color: #6ee7b7;
    text-decoration: none;
    font-weight: 600;
  }
  .season-archive-banner a:hover { color: var(--guez-accent); text-decoration: underline; }
  @media (max-width: 767px) {
    /*
     * Leaderboard mobile: logo + auth on one compact row (see .site-header rules).
     * Season under brand, full width · no “Midnight” label.
     */
    .site-header--with-season .site-header-brand {
      order: 1;
    }
    .site-header--with-season .site-header-auth {
      order: 2;
    }
    .site-header--with-season .site-header-season {
      order: 3;
      flex: 1 1 100%;
      width: 100%;
      margin-top: 1.15rem; /* one line lower under logo + nav row */
      margin-left: 0;
      padding: 0;
      align-items: center; /* centered horizontally */
      gap: 0.15rem;
    }
    .site-header--with-season .season-expansion {
      display: none;
    }
    .site-header--with-season .season-switcher {
      justify-content: center;
    }
    .site-header--with-season .season-switcher__track {
      gap: 0.4rem;
    }
    .site-header--with-season .season-switcher__btn {
      min-width: 2.5rem;
      padding: 0.1rem 0.2rem 0.2rem;
      gap: 0.08rem;
    }
    .site-header--with-season .season-switcher__num {
      font-size: 0.95rem;
    }
    .site-header--with-season .season-switcher__lbl {
      font-size: 0.45rem;
      letter-spacing: 0.1em;
    }
    .site-header--with-season .season-switcher__soon {
      min-height: 0.55rem;
      font-size: 0.42rem;
    }
    .site-header--with-season .season-archive-banner {
      width: 100%;
      justify-content: center;
      font-size: 0.65rem;
      padding: 0.3rem 0.5rem;
    }
  }
  /* 2026-10-05: static text wordmark « guez » (white) + « .io » (orange légendaire WoW #ff8000), ~13% smaller than the old animated word */
  .site-logo {
    position: relative;
    display: flex;
    align-items: center;
    height: 3.75rem;
    margin: 0;
    font-size: 2.6rem;
    font-weight: 700;
    letter-spacing: -0.05em;
    line-height: 1;
    white-space: nowrap;
  }
  .site-logo--sm {
    height: 2.75rem;
    font-size: 1.95rem;
  }
  .site-wordmark-name { color: #ffffff; }
  .site-wordmark-tld { color: #ff8000; }
  /* Mobile: logo + header nav on one row (compact) · no subtitle under logo */
  @media (max-width: 767px) {
    .site-header {
      flex-direction: row !important;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 0.25rem 0.5rem;
    }
    .site-header-brand {
      flex: 0 0 auto;
      min-width: 0;
      max-width: none;
      gap: 0;
    }
    /* Free horizontal room so nav can sit on the same line as the logo */
    .site-header-leaderboard-subtitle {
      display: none !important;
    }
    .site-header-auth {
      flex: 1 1 auto;
      min-width: 0;
      max-width: none;
      margin-left: auto !important;
      align-self: center;
    }
    .site-header-logo {
      height: 2.2rem !important;
    }
    /* Compact wordmark on mobile (same row as the header nav) */
    .site-header .site-logo {
      height: 2.2rem;
      font-size: 1.5rem;
    }
    .site-header-auth .text-sm {
      font-size: 0.8125rem; /* ~13px · a bit larger now that subtitle is gone */
      line-height: 1.3;
      gap: 0.2rem 0.3rem !important;
      flex-wrap: wrap;
      justify-content: flex-end;
    }
    .site-header-auth .mx-1 {
      margin-left: 0.2rem;
      margin-right: 0.2rem;
    }
    /* Hide guest tagline on mobile · keeps logo/nav as a clean single row */
    .site-header-auth .guez-guest-tagline {
      display: none !important;
    }
    .site-header-auth .mb-1 {
      margin-bottom: 0.15rem;
    }
    .site-header-auth .w-7,
    .site-header-auth .h-7 {
      width: 1.55rem;
      height: 1.55rem;
    }
    .site-header-auth .text-xs {
      font-size: 0.75rem;
    }
  }
`;

function renderSiteLogo(href = '/', { size = 'default' } = {}) {
  const sizeClass = size === 'sm' ? ' site-logo--sm' : '';
  return `<a href="${href}" class="site-logo-link hover:opacity-90 leading-none">
    <span class="site-logo site-wordmark${sizeClass}"><span class="site-wordmark-name">guez</span><span class="site-wordmark-tld">.io</span></span>
  </a>`;
}

const { inlineScript } = require('../lib/csp');
const { isGuezioPreviewUser } = require('../lib/profile-beta');

/** Not a primary nav tab · show the full tab bar (Leaderboard, LFG, Watchlist, …). */
const SITE_CONTENT_PAGE = 'content';

const {
  adminUsernames,
  isAdminUser,
  isGuezioUser: isGuezioUserById
} = require('../lib/admin-auth');

function isAdmin(user) {
  return isAdminUser(user);
}

function isVerifiedUser(user) {
  if (!user?.id) return false;
  const db = require('./db');
  return Boolean(db.getVerifiedCharacterByUserId(user.id));
}

function renderNewsNavLink() {
  return '<a href="/news" class="auth-link" data-i18n="nav.news">News</a>';
}

/**
 * Primary nav: Leaderboard, LFG, Watchlist, News, Links, Admin, Logout.
 * Current page is omitted. Guests skip LFG / Watchlist / Admin.
 * @param {'leaderboard'|'watchlist'|'profile'|'stats'|'admin'|'news'|'lfg'|'links'|string} currentPage
 */
function renderNavTabs(user, currentPage, csrfInputHtml = '') {
  const links = [];
  const newsLink = currentPage !== 'news' ? renderNewsNavLink() : null;
  const leaderboardLink = currentPage !== 'leaderboard'
    ? '<a href="/" class="auth-link" data-i18n="nav.leaderboard">Leaderboard</a>'
    : null;
  const demoMark = user?.id ? '' : '<span class="guez-nav-demo">DEMO</span>';
  const lfgLink = currentPage !== 'lfg'
    ? `<a href="/lfg" class="auth-link${user?.id ? '' : ' auth-link--demo'}"><span data-i18n="nav.availability">LFG</span>${demoMark}</a>`
    : null;
  const watchlistLink = currentPage !== 'watchlist'
    ? `<a href="/watchlist" class="auth-link${user?.id ? '' : ' auth-link--demo'}"><span data-i18n="nav.watchlist">Watchlist</span>${demoMark}</a>`
    : null;

  if (leaderboardLink) links.push(leaderboardLink);
  if (currentPage !== 'twitch') {
    links.push('<a href="/twitch" class="auth-link">Twitch</a>');
  }
  if (watchlistLink) links.push(watchlistLink);
  if (lfgLink) links.push(lfgLink);
  if (newsLink) links.push(newsLink);

  if (currentPage !== 'links') {
    links.push('<a href="/links" class="auth-link" data-i18n="nav.links">Links</a>');
  }
  if (currentPage !== 'discord') {
    links.push('<a href="/discord" class="auth-link" data-i18n="nav.discord">Discord</a>');
  }

  // Admin tools live inside /admin · only Admin in the header nav
  if (isAdmin(user) && currentPage !== 'admin') {
    links.push('<a href="/admin/users" class="auth-link auth-link--admin" data-i18n="nav.admin">Admin</a>');
  }

  const sep = '<span class="mx-1 text-zinc-600">|</span>';
  const logout = `<form method="post" action="/logout" class="inline">${csrfInputHtml}<button type="submit" class="auth-link border-0 bg-transparent cursor-pointer p-0" data-i18n="nav.logout">Logout</button></form>`;

  const chunks = [];
  if (links.length) chunks.push(links.join(sep));
  if (user?.id) chunks.push(logout);
  return chunks.join(sep);
}

/** Sub-nav under Admin for tools that used to sit in the site header. */
const ADMIN_TOOLS_CSS = `
  .admin-tools {
    display: flex;
    flex-wrap: wrap;
    align-items: stretch;
    gap: 0 2px;
    margin: 0 0 16px;
    padding: 0;
    border: 0;
    border-bottom: 1px solid #242424;
    border-radius: 0;
    background: transparent;
  }
  .admin-tools__tab {
    appearance: none;
    display: inline-flex;
    align-items: center;
    height: 40px;
    margin: 0 0 -1px;
    padding: 0 12px;
    border: 0;
    border-bottom: 2px solid transparent;
    border-radius: 0;
    background: none;
    color: #8a8a8a;
    font-size: 12.5px;
    font-weight: 600;
    letter-spacing: 0.04em;
    line-height: 1;
    text-transform: uppercase;
    text-decoration: none;
    white-space: nowrap;
  }
  a.admin-tools__tab:hover { color: var(--guez-accent); }
  .admin-tools__tab.is-active,
  .admin-tools__tab[aria-current="page"] { color: #f0f0f0; border-bottom-color: var(--guez-accent); }
  @media (max-width: 767px) {
    .admin-tools { row-gap: 0; }
    .admin-tools__tab { height: 36px; padding: 0 10px; font-size: 11px; letter-spacing: 0.03em; }
  }
`;

/**
 * Tools formerly in the site header · live under Admin (Audit, Web3, Welcome retirés le 2026-10-31).
 * @param {object} adminUser
 * @param {'overview'|'news'|'previews'|'discord'|'users'|'watchlists'|'streamers'|'access'|'fr-exceptions'|'favoris'|'preview'|'messages'|string} [active]
 */
function renderAdminToolsNav(adminUser, active = 'overview') {
  const { isGuezioUser } = require('../lib/site-access');
  const items = [
    { id: 'overview', href: '/admin', label: 'Overview', cls: 'auth-link--overview' },
    { id: 'news', href: '/admin/news', label: 'News', cls: 'auth-link--news' },
    { id: 'previews', href: '/admin/previews', label: 'Chantiers', cls: 'auth-link--preview' },
    { id: 'discord', href: '/admin/discord', label: 'Discord', cls: 'auth-link--discord' },
    { id: 'users', href: '/admin/users', label: 'Users', cls: 'auth-link--users' },
    { id: 'watchlists', href: '/admin/watchlists', label: 'Watchlist', cls: 'auth-link--users' },
    { id: 'streamers', href: '/admin/streamers', label: 'Twitch', cls: 'auth-link--streamers' },
    { id: 'access', href: '/admin/access', label: 'Accès', cls: 'auth-link--access' },
    { id: 'fr-exceptions', href: '/admin/fr-exceptions', label: 'FR exceptions', cls: 'auth-link--access' },
    { id: 'favoris', href: '/admin/favoris', label: 'Favoris', cls: 'auth-link--favoris' },
    // 2026-10-31 tabs-cleanup : onglets Web3 (/admin/web3) et Audit (/audit) retirés ; URL -> 302 / (server/index.js).
    { id: 'messages', href: '/admin/messages', label: 'Messages', cls: 'auth-link--messages' }
  ];
  if (isGuezioUser(adminUser)) {
    const accessIdx = items.findIndex((it) => it.id === 'favoris');
    items.splice(accessIdx + 1, 0, {
      id: 'preview',
      href: '/admin/preview',
      label: 'Preview',
      cls: 'auth-link--preview'
    });
  }
  // 2026-10-31 tabs-cleanup : onglet Welcome (/welcome) retiré ; URL -> 302 /. Le popup invités de / et ?welcome restent.
  const parts = items.map((item) => {
    const isActive = item.id === active;
    const i18nAttr = item.i18n ? ` data-i18n="${item.i18n}"` : '';
    if (isActive) {
      return `<span class="admin-tools__tab is-active" aria-current="page"${i18nAttr}>${escapeHtml(item.label)}</span>`;
    }
    return `<a href="${item.href}" class="admin-tools__tab"${i18nAttr}>${escapeHtml(item.label)}</a>`;
  });
  return `<nav class="admin-tools" aria-label="Admin">${parts.join('')}</nav>`;
}

const ACTIVITY_NOTIFICATIONS_CSS = `
  .activity-notifications-mount,
  .pm-notifications-mount { display: inline-flex; align-items: center; }
  .site-header-auth { overflow: visible; }
`;

function renderActivityNotificationsMount() {
  return '<div id="activity-notifications-mount" class="activity-notifications-mount" aria-live="polite"></div>';
}

function renderPrivateMessageNotificationsMount() {
  return '<div id="private-message-notifications-mount" class="pm-notifications-mount" aria-live="polite"></div>';
}

/** PWA refresh + message envelope (all logged-in) + activity bell + identity · shared across all headers. */
function renderAuthToolbarRow(user, opts = {}) {
  const showPwaRefresh = opts.showPwaRefresh !== false;
  const pwa = showPwaRefresh ? renderPwaRefreshButton() : '';
  // Envelope for every authenticated user so non-Battle.net accounts can receive PMs.
  const pm = user?.id ? renderPrivateMessageNotificationsMount() : '';
  return `${pwa}${pm}${renderActivityNotificationsMount()}${userIdentityHtml(user)}`;
}

function renderLangSwitcher() {
  return `<div id="guez-lang-switcher" class="guez-lang-switcher" role="group" data-i18n-aria-label="lang.aria">
    <button type="button" class="guez-lang-btn" data-guez-lang="en" aria-pressed="false">EN</button>
    <button type="button" class="guez-lang-btn" data-guez-lang="fr" aria-pressed="false">FR</button>
  </div>`;
}

function renderPwaRefreshButton() {
  return `<button type="button" id="pwa-refresh-btn" class="pwa-refresh-btn" data-i18n-aria-label="nav.refresh" data-i18n-title="nav.refresh" aria-label="Refresh page" title="Refresh page"><i class="fa-solid fa-rotate-right" aria-hidden="true"></i></button>`;
}

function renderSiteAnalyticsAssets() {
  return `<script src="/assets/site-analytics.js?v=20260903discord" defer></script>`;
}

function renderPwaRefreshAssets() {
  return `<link rel="stylesheet" href="/assets/pwa-refresh.css?v=20260708b">
  <script src="/assets/pwa-refresh.js?v=20260708b" defer></script>
  ${renderSiteAnalyticsAssets()}`;
}

function renderActivityNotificationsAssets() {
  const { renderPrivateMessageAssets } = require('../lib/private-message-ui');
  // Manifest is already in FAVICON_LINK (id=guez-pwa-manifest) for theme switching
  return `<link rel="stylesheet" href="/assets/activity-notifications.css?v=20261016bellmobile">
  <link rel="stylesheet" href="/assets/private-message-notifications.css?v=20261007accent">
  <script src="/assets/activity-notifications.js?v=20261016bellmobile" defer></script>
  <script src="/assets/private-message-notifications.js?v=20260728badgeclear2" defer></script>
  <script src="/assets/header-notifications.js?v=20260710q" defer></script>
  ${renderPrivateMessageAssets()}
  ${renderPwaRefreshAssets()}`;
}

/** Username above tab row. */
function renderAuthHeader(user, currentPage, csrfInputHtml = '', toolbarOpts = {}) {
  return `<div class="flex flex-col items-end text-right">
    <div class="mb-1 flex items-center gap-3 justify-end flex-wrap">${renderAuthToolbarRow(user, toolbarOpts)}</div>
    <div class="site-header-nav-tabs text-sm flex flex-wrap items-center gap-1 md:gap-2 justify-end">${renderNavTabs(user, currentPage, csrfInputHtml)}</div>
  </div>`;
}

function renderGuestSignupLink() {
  return '<a href="/register" class="auth-link auth-link--signup" data-i18n="nav.signup">Sign up</a>';
}

function guestTaglineRotateKeys(currentPage = '') {
  if (currentPage === 'lfg') return ['nav.tagline.lfg'];
  return ['nav.tagline.watchlist', 'nav.tagline.lfg'];
}

const GUEST_TAGLINE_FALLBACKS = {
  'nav.tagline.watchlist': 'Private character watchlist',
  'nav.tagline.lfg': 'LFG availability for verified players'
};

function renderGuestTagline(currentPage = '') {
  if (currentPage === 'landing') return '';
  const keys = guestTaglineRotateKeys(currentPage);
  const firstKey = keys[0];
  const fallback = GUEST_TAGLINE_FALLBACKS[firstKey] || GUEST_TAGLINE_FALLBACKS['nav.tagline.watchlist'];
  const rotateAttr = keys.length > 1 ? ` data-guez-tagline-rotate="${keys.join(',')}"` : '';
  return `<p id="guez-guest-tagline" class="guez-guest-tagline text-[10px] text-zinc-500 mb-1 tracking-tight" data-i18n="${firstKey}"${rotateAttr}>${fallback}</p>`;
}

function renderGuestPrimaryNavLinks(currentPage = '') {
  const links = [];
  const newsLink = currentPage !== 'news' ? renderNewsNavLink() : null;
  const leaderboardLink = currentPage !== 'leaderboard'
    ? '<a href="/" class="auth-link" data-i18n="nav.leaderboard">Leaderboard</a>'
    : null;
  const linksLink = currentPage !== 'links'
    ? '<a href="/links" class="auth-link" data-i18n="nav.links">Links</a>'
    : null;
  if (leaderboardLink) links.push(leaderboardLink);
  if (newsLink) links.push(newsLink);
  if (linksLink) links.push(linksLink);
  return links;
}

function renderGuestAuthHeader(currentPage = '') {
  const sep = '<span class="mx-1 text-zinc-600">|</span>';
  const account = [
    '<a href="/login" class="auth-link" data-i18n="nav.login">Log in</a>',
    renderGuestSignupLink()
  ].join(sep);
  const tabs = renderGuestPrimaryNavLinks(currentPage);
  const tagline = renderGuestTagline(currentPage);
  const navGroup = tabs.length
    ? `<div class="guest-auth-header__nav text-sm">${tabs.join(sep)}</div>`
    : '';
  return `${tagline}${tagline ? '\n    ' : ''}<div class="guest-auth-header">
    ${navGroup}
    <div class="guest-auth-header__account">
      ${renderPwaRefreshButton()}
      <div class="text-sm">${account}</div>
    </div>
  </div>`;
}

/**
 * Compact “new feature” strip for guests (dismissible via localStorage).
 * Home / leaderboard only (not /player, /watchlist, /news, etc.).
 * Auto-expires 15 days after launch (2026-07-31 → hide from 2026-08-15).
 */
const GUEST_NEWS_BANNER_START_MS = Date.parse('2026-07-31T00:00:00+02:00');
const GUEST_NEWS_BANNER_DAYS = 15;
const GUEST_NEWS_BANNER_END_MS = GUEST_NEWS_BANNER_START_MS + GUEST_NEWS_BANNER_DAYS * 24 * 60 * 60 * 1000;

function isGuestNewsBannerActive(nowMs = Date.now()) {
  return nowMs >= GUEST_NEWS_BANNER_START_MS && nowMs < GUEST_NEWS_BANNER_END_MS;
}

// 2026-10-22 : bannière « Warcraft Logs en maintenance » (/player, /watchlist, /lfg).
// Rendue seulement quand la sonde lib/wcl-status.js voit WCL en maintenance / 5xx.
const WCL_MAINTENANCE_ASSET = '/assets/wcl-maintenance.js?v=20261022wcl';
function renderWclMaintenanceBanner() {
  let down = false;
  try { down = require('../lib/wcl-status').isWclDown(); } catch { down = false; }
  if (!down) return '';
  return `<div class="guez-wcl-maint" id="guez-wcl-maint" role="status" data-piix="thread" data-piix-at=".88" data-piix-length="48">
    <span class="guez-wcl-maint__ico" aria-hidden="true"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="miter" stroke-linecap="square"><path d="M8 1.75 15 14.25H1z"/><path d="M8 6.25v3.5"/><path d="M8 11.75v.5"/></svg></span>
    <p class="guez-wcl-maint__text"><strong>Warcraft Logs est actuellement en maintenance.</strong> Les données WCL (logs, DPS, défensifs) ne sont pas mises à jour sur guez.io pour le moment.</p>
    <button type="button" class="guez-wcl-maint__close" data-wcl-maint-close aria-label="Masquer" title="Masquer">×</button>
  </div>
  <script src="${WCL_MAINTENANCE_ASSET}"></script>
  <script src="/assets/anim/guez-anim.js?v=20261024a" defer></script>`;
}

function renderUserOnlyDemoBanner() {
  return `<div class="guez-demo-banner" role="status">
    <p data-i18n-html="demo.userOnly.banner">Preview. <strong>Watchlist</strong> and <strong>LFG</strong> are for signed-in accounts only. The entries below are a demonstration.</p>
    <a href="/register" data-i18n="demo.userOnly.cta">Create a free account</a>
  </div>`;
}

function renderGuestNewsFeatureBanner(currentPage = '') {
  // Only on the main guez.io leaderboard page for non-logged guests.
  if (currentPage !== 'leaderboard') return '';
  if (!isGuestNewsBannerActive()) return '';
  return `<div id="guest-news-banner" class="guest-news-banner" hidden role="status" aria-live="polite"
    data-guest-news-until="${new Date(GUEST_NEWS_BANNER_END_MS).toISOString()}">
    <div class="guest-news-banner__body">
      <span class="guest-news-banner__badge" data-i18n="guest.news.badge">New</span>
      <img src="/assets/wowhead-logo.png?v=20260730" alt="Wowhead" class="guest-news-banner__logo" width="171" height="100" loading="lazy" decoding="async">
      <p class="guest-news-banner__text">
        <span data-i18n="guest.news.lead">WoW News in French</span>
        <span class="guest-news-banner__sep" aria-hidden="true">·</span>
        <span data-i18n="guest.news.body">Live &amp; PTR from Wowhead, free for everyone.</span>
      </p>
      <a href="/news" class="guest-news-banner__cta" data-i18n="guest.news.cta">Open News</a>
    </div>
    <button type="button" class="guest-news-banner__dismiss" data-guest-news-dismiss data-i18n-aria-label="lb.dismiss" data-i18n-title="lb.dismiss" aria-label="Dismiss" title="Dismiss">×</button>
  </div>`;
}

function renderSiteHeaderAuth(user, currentPage, opts = {}) {
  const { authAreaId, authPending, csrfInput = '' } = opts;
  if (currentPage === 'landing') {
    const idAttr = authAreaId ? ` id="${authAreaId}"` : '';
    const pendingClass = authPending ? ' auth-pending' : '';
    if (user) {
      const inner = renderAuthHeader(user, currentPage, csrfInput);
      if (authAreaId) {
        return inner.replace('<div class="flex flex-col items-end', `<div${idAttr} class="flex flex-col items-end`);
      }
      return inner;
    }
    return `<div${idAttr} class="text-right${pendingClass}">${renderGuestAuthHeader(currentPage)}</div>`;
  }
  return renderGuezioHeaderAuth(user, currentPage, csrfInput, authAreaId);
}

function buildClientAuthUser(user) {
  return {
    id: user.id,
    username: user.username,
    avatarUrl: avatarUrl(user),
    hasEmail: Boolean(user.email),
    isAdmin: isAdmin(user),
    isVerified: isVerifiedUser(user),
    isGuezioPreview: isGuezioPreviewUser(user)
  };
}

function renderClientAuthScript(user, csrfToken, cspNonce = '') {
  if (!user) return '';
  return inlineScript(cspNonce, `window.__GUEZ_AUTH__=${JSON.stringify({
    user: buildClientAuthUser(user),
    csrfToken: csrfToken || ''
  })};`);
}

const FONT_AWESOME_LINK = '<link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.6.0/css/all.min.css">';

function renderSitePageHead(user) {
  return `${FONT_AWESOME_LINK}
  ${user ? renderActivityNotificationsAssets() : renderPwaRefreshAssets()}
  ${renderFooterScrollAssets()}`;
}

/** Account check kept for older call sites. The rail itself is shown to every visitor. */
function isGuezioRailUser(user) {
  return String(user?.username || '').toLowerCase() === 'guezio';
}

const GUEZ_RAIL_ICONS = {
  leaderboard: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M5 19V10M12 19V5M19 19v-7"/></svg>',
  lfg: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8" r="2.4"/><path d="M4.6 18.2v-.7a3.2 3.2 0 0 1 3.2-3.2H11"/><circle cx="16.6" cy="9.1" r="2"/><path d="M14.2 18.2v-.5a2.7 2.7 0 0 1 2.7-2.7h.2a2.7 2.7 0 0 1 2.7 2.7v.5"/></svg>',
  watchlist: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><path d="M12 3.8l2.05 4.16 4.6.67-3.33 3.24.79 4.58L12 14.3l-4.11 2.15.79-4.58-3.33-3.24 4.6-.67z"/></svg>',
  news: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M6 4.5h9.5A1.5 1.5 0 0 1 17 6v12.2a1.8 1.8 0 0 1-1.8 1.8H7.5A1.5 1.5 0 0 1 6 18.5V4.5z"/><path d="M17 8h1.2A1.3 1.3 0 0 1 19.5 9.3V17a1.5 1.5 0 0 1-1.5 1.5"/><path d="M8.5 8.5h6M8.5 12h6M8.5 15.5h4"/></svg>',
  links: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.07.07l1.8-1.8a5 5 0 0 0-7.07-7.07l-1.03 1.03"/><path d="M14 11a5 5 0 0 0-7.07-.07l-1.8 1.8a5 5 0 0 0 7.07 7.07l1.03-1.03"/></svg>',
  twitch: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M11.571 4.714h1.715v5.143H11.57zm4.715 0H18v5.143h-1.714zM6 0 1.714 4.286v15.428h5.143V24l4.286-4.286h3.428L22.286 12V0h-1.715zm14.571 11.143-3.428 3.428h-3.429l-3 3v-3H6.857V1.714h13.714Z"/></svg>',
  discord: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028 14.09 14.09 0 0 0 1.226-1.994.076.076 0 0 0-.041-.106 13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.03zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z"/></svg>',
  admin: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/></svg>',
  logout: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M10 7V5.5A1.5 1.5 0 0 1 11.5 4h7A1.5 1.5 0 0 1 20 5.5v13a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 10 18.5V17"/><path d="M4 12h10"/><path d="M11 8.5L14.5 12 11 15.5"/></svg>',
  login: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M14 7V5.5A1.5 1.5 0 0 0 12.5 4h-7A1.5 1.5 0 0 0 4 5.5v13A1.5 1.5 0 0 0 5.5 20h7a1.5 1.5 0 0 0 1.5-1.5V17"/><path d="M10 12h10"/><path d="M17 8.5L20.5 12 17 15.5"/></svg>',
  signup: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><circle cx="10" cy="8" r="2.4"/><path d="M4.8 18.2v-.6a3.4 3.4 0 0 1 3.4-3.4H12"/><path d="M17 11v6M14 14h6"/></svg>'
};

const GUEZ_RAIL_CSS = `
  .guez-rail {
    position: fixed;
    left: 0;
    top: 0;
    bottom: 0;
    z-index: 45;
    display: none;
    width: 200px;
    height: 100vh;
    height: 100dvh;
    box-sizing: border-box;
    flex-direction: column;
    background: #141414;
    border-right: 1px solid #242424;
    color: #f0f0f0;
    overflow: visible;
  }
  .guez-rail-top {
    display: flex;
    align-items: center;
    justify-content: flex-end; /* 2026-10-05 : icône de marque retirée du rail (reste en favicon/PWA) */
    gap: 8px;
    height: 52px;
    padding: 0 10px;
    border-bottom: 1px solid #242424;
    flex-shrink: 0;
  }
  .guez-rail-brand {
    display: inline-flex;
    align-items: center;
    margin-right: auto;
    line-height: 0;
  }
  .guez-rail-brand img { width: 22px; height: 22px; display: block; }
  .guez-paris-clock {
    font-size: 20px;
    font-weight: 700;
    line-height: 1.1;
    color: #f0f0f0;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    letter-spacing: -0.02em;
  }
  .guez-header-tools:empty { display: none; }
  .guez-page-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 12px 16px;
    margin: 0 0 14px;
  }
  .guez-page-head__main { flex: 1 1 auto; min-width: 0; }
  .guez-page-head h1 {
    margin: 0;
    font-size: 18px;
    font-weight: 600;
    letter-spacing: -0.02em;
    line-height: 1.2;
  }
  .guez-page-head .news-notify,
  .guez-page-head .watchlist-notify {
    margin: 0;
    flex-shrink: 0;
  }
  .guez-rail-burger,
  .guez-rail-backdrop { display: none; }
  .guez-rail-burger-x { display: none; }
  .guez-rail-close { display: none; } /* 2026-10-08 : croix du tiroir mobile (créée par guez-rail.js), voir media mobile */
  .guez-rail-tools { display: flex; flex-direction: column; gap: 2px; }
  .guez-rail-alerts {
    display: flex;
    align-items: center;
    gap: 2px;
    padding: 2px 6px 6px;
  }
  .guez-rail-sep {
    height: 1px;
    background: #2e2e2e;
    margin: 2px 8px 4px;
  }
  .guez-rail-avatar {
    width: 22px;
    height: 22px;
    max-width: none; /* 2026-10-26 : l'<img> du main ne doit pas être réduite par img{max-width:100%} (ovale 20×22) */
    border-radius: 999px;
    object-fit: cover;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }
  .guez-header-tools .guez-rail-tools {
    flex-direction: row;
    align-items: center;
    gap: 8px;
  }
  .guez-header-tools .guez-rail-alerts {
    flex-direction: row;
    align-items: center;
    padding: 0;
  }
  .guez-header-tools .guez-rail-sep { display: none; }
  .guez-header-tools .guez-rail-profile { width: auto; }
  .guez-rail .activity-notifications__panel,
  .guez-rail .pm-notifications__panel {
    top: auto;
    bottom: calc(100% + 8px);
    right: auto;
    left: 0;
  }
  .guez-rail-collapse {
    appearance: none;
    border: 1px solid #242424;
    background: transparent;
    color: #8a8a8a;
    width: 32px;
    height: 32px;
    border-radius: 2px;
    cursor: pointer;
    display: grid;
    place-items: center;
    padding: 0;
  }
  .guez-rail-collapse:hover { color: var(--guez-accent); border-color: rgb(var(--guez-accent-rgb) / 0.45); background: #1c1c1c; }
  .guez-rail-collapse svg { width: 18px; height: 18px; display: block; }
  .guez-rail-chevron { transition: transform .2s ease; }
  .guez-rail-nav,
  .guez-rail-footer {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 10px 8px;
  }
  .guez-rail-nav { flex: 1 1 auto; overflow-y: auto; }
  .guez-rail-footer { flex-shrink: 0; padding-top: 4px; }
  .guez-rail-form { margin: 0; }
  .guez-rail .guez-rail-link {
    appearance: none;
    border: 0;
    background: transparent;
    color: #8a8a8a;
    padding: 10px 12px;
    border-radius: 2px;
    font: inherit;
    font-size: 14px;
    line-height: 1.2;
    cursor: pointer;
    display: flex;
    align-items: center;
    gap: 10px;
    text-align: left;
    width: 100%;
    text-decoration: none;
    white-space: nowrap;
  }
  .guez-rail .guez-rail-link:hover { color: var(--guez-accent); background: #1c1c1c; }
  .guez-rail .guez-rail-link.is-active { color: var(--guez-accent); background: rgb(var(--guez-accent-rgb) / 0.1); box-shadow: inset 2px 0 0 var(--guez-accent); }
  .guez-rail .auth-link:after { display: none !important; }
  .guez-rail-ico {
    width: 20px;
    flex-shrink: 0;
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }
  .guez-rail-ico svg { display: block; width: 16px; height: 16px; }
  .guez-rail-demo, .guez-nav-demo {
    margin-left: auto;
    font-size: 9px;
    font-weight: 700;
    letter-spacing: 0.06em;
    color: #fbbf24;
  }
  .guez-nav-demo { margin-left: 6px; }
  .guez-demo-banner {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px 16px;
    margin: 0 0 14px;
    padding: 10px 12px;
    background: #141414;
    border: 1px solid #3f2a08;
    color: #fde68a;
    font-size: 13px;
    line-height: 1.45;
  }
  .guez-demo-banner p { margin: 0; }
  .guez-demo-banner a { color: #fbbf24; font-weight: 600; text-decoration: none; white-space: nowrap; }
  .guez-demo-banner a:hover { text-decoration: underline; }
  .guez-wcl-maint {
    display: flex;
    align-items: flex-start;
    gap: 10px;
    margin: 0 0 14px;
    padding: 9px 8px 9px 12px;
    background: #0e0e10;
    border: 1px solid #1a1a1e;
    border-left: 2px solid #ff8000;
    border-radius: 0;
    color: #a1a1aa;
    font-size: 13px;
    line-height: 1.45;
  }
  .guez-wcl-maint[hidden] { display: none; }
  .guez-wcl-maint__ico { flex: 0 0 auto; width: 14px; height: 14px; margin-top: 2px; color: #ff8000; }
  .guez-wcl-maint__ico svg { display: block; width: 14px; height: 14px; }
  .guez-wcl-maint__text { margin: 0; flex: 1 1 auto; min-width: 0; }
  .guez-wcl-maint__text strong { color: #f0f0f0; font-weight: 600; }
  .guez-wcl-maint__close {
    appearance: none;
    flex: 0 0 auto;
    width: 24px;
    height: 24px;
    margin: -3px 0 -3px 4px;
    padding: 0;
    border: 0;
    border-radius: 0;
    background: transparent;
    color: #5c5c5c;
    font: inherit;
    font-size: 18px;
    line-height: 24px;
    text-align: center;
    cursor: pointer;
  }
  .guez-wcl-maint__close:hover { color: #f0f0f0; }
  .guez-wcl-maint__close:focus-visible { outline: 1px solid #8a8a8a; outline-offset: -1px; }
  @media (max-width: 767px) {
    .guez-wcl-maint { font-size: 12px; padding: 8px 6px 8px 10px; gap: 8px; }
  }
  @media (min-width: 768px) {
    .guez-rail { display: flex; transition: width .2s ease; }
    body:has(.guez-rail) {
      box-sizing: border-box;
      padding-left: 200px;
      transition: padding-left .2s ease;
    }
    body:has(.guez-rail) .site-header-nav-tabs { display: none !important; }
    html.guez-rail-collapsed .guez-rail { width: 56px; }
    html.guez-rail-collapsed body:has(.guez-rail) { padding-left: 56px; }
    html.guez-rail-collapsed .guez-rail-top {
      justify-content: center;
      padding: 0;
    }
    html.guez-rail-collapsed .guez-rail-brand { display: none; }
    html.guez-rail-collapsed .guez-rail-label,
    html.guez-rail-collapsed .guez-rail-demo { display: none; }
    html.guez-rail-collapsed .guez-rail-alerts { flex-direction: column; padding: 6px 0; }
    html.guez-rail-collapsed .guez-rail-sep { margin: 4px 10px; }
    html.guez-rail-collapsed .guez-rail-link {
      justify-content: center;
      padding: 14px 0;
      min-height: 44px;
    }
    html.guez-rail-collapsed .guez-rail-ico svg { width: 20px; height: 20px; }
    html.guez-rail-collapsed .guez-rail-chevron { transform: rotate(180deg); }
  }
  @media (prefers-reduced-motion: reduce) {
    .guez-rail,
    .guez-rail-backdrop,
    body:has(.guez-rail),
    .guez-rail-chevron,
    .guez-twitch-ticker-track { transition: none; }
  }
  /* 2026-10-08 : pas d'animation du padding/rail au chargement (glissement visible). guez-rail.js ajoute .guez-rail-ready. */
  html:not(.guez-rail-ready) .guez-rail,
  html:not(.guez-rail-ready) body:has(.guez-rail),
  html:not(.guez-rail-ready) .guez-rail-chevron { transition: none !important; }
  .guez-twitch-ticker {
    position: fixed;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 48;
    display: flex;
    align-items: flex-start;
    height: calc(36px + env(safe-area-inset-bottom, 0px));
    padding-bottom: env(safe-area-inset-bottom, 0px);
    background: #0a0a0a;
    border-top: 1px solid #242424;
    overflow: hidden;
    font-size: 12px;
    line-height: 1;
    color: #f0f0f0;
  }
  .guez-twitch-ticker-vips {
    display: flex;
    align-items: center;
    gap: 6px;
    flex: 0 0 auto;
    width: max-content;
    max-width: min(72%, 560px);
    height: 36px;
    padding: 0 8px;
    background: #0a0a0a;
    border-right: 1px solid #242424;
    z-index: 1;
  }
  .guez-twitch-ticker-vips[hidden] { display: none !important; }
  .guez-twitch-ticker-vip {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex: 0 1 auto;
    min-width: 0;
    max-width: 100%;
    height: 24px;
    padding: 0 8px 0 6px;
    border: 1px solid rgba(251, 191, 36, 0.7);
    background: rgba(76, 29, 149, 0.45);
    box-shadow: inset 0 0 0 1px rgba(251, 191, 36, 0.12);
    color: #f0f0f0;
    text-decoration: none;
    white-space: nowrap;
  }
  .guez-twitch-ticker-vip:hover { filter: brightness(1.08); }
  .guez-twitch-ticker-vip .badge {
    flex: 0 0 auto;
    font-size: 9px;
    font-weight: 700;
    letter-spacing: 0.04em;
    color: #fbbf24;
  }
  .guez-twitch-ticker-vip .name {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    font-size: 12px;
    font-weight: 700;
  }
  .guez-twitch-ticker-vip img {
    width: 14px;
    height: 14px;
    object-fit: cover;
    flex: 0 0 auto;
  }
  .guez-twitch-ticker-vip .dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: #ef4444;
    flex: 0 0 auto;
  }
  .guez-twitch-ticker[hidden] { display: none !important; }
  .guez-twitch-ticker-viewport {
    flex: 1 1 auto;
    min-width: 0;
    height: 36px;
    overflow: hidden;
    display: flex;
    align-items: center;
  }
  .guez-twitch-ticker-track {
    display: flex;
    align-items: center;
    width: max-content;
    will-change: transform;
  }
  /* Motion: assets/guez-rail.js (Web Animations, constant 35 px/s, pause on hover/focus). */
  .guez-twitch-ticker.is-static .guez-twitch-ticker-track { will-change: auto; }
  .guez-twitch-ticker.is-static .guez-twitch-ticker-viewport {
    overflow-x: auto;
    overflow-y: hidden;
    scrollbar-width: none;
    -webkit-overflow-scrolling: touch;
  }
  .guez-twitch-ticker.is-static .guez-twitch-ticker-viewport::-webkit-scrollbar { display: none; }
  .guez-twitch-ticker-group { display: inline-flex; align-items: center; }
  .guez-twitch-ticker-group[hidden] { display: none !important; }
  .guez-twitch-ticker-item {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 0 16px;
    height: 36px;
    white-space: nowrap;
    border-right: 1px solid #242424;
    color: #f0f0f0;
    text-decoration: none;
    font-variant-numeric: tabular-nums;
  }
  .guez-twitch-ticker-item:hover { background: #141414; }
  .guez-twitch-ticker-item img { width: 16px; height: 16px; object-fit: cover; flex: 0 0 auto; }
  .guez-twitch-ticker-item .sym { font-weight: 600; }
  .guez-twitch-ticker-item .px { color: #8a8a8a; }
  .guez-twitch-ticker-item .score { font-weight: 600; font-variant-numeric: tabular-nums; }
  /* #84 mobile: cut left inset (was 16px) so cells don't read right-shifted; keep 16px right so score clears the divider */
  @media (max-width: 767px) {
    .guez-twitch-ticker-item {
      padding: 0 16px 0 8px;
      gap: 6px;
    }
  }
  body:has(.guez-twitch-ticker) {
    padding-bottom: calc(36px + env(safe-area-inset-bottom, 0px));
  }
  body:has(.guez-twitch-ticker) .scroll-jump-btn,
  body:has(.guez-twitch-ticker) .footer-scroll-btn {
    bottom: calc(36px + 1.25rem + env(safe-area-inset-bottom, 0px));
  }
  body:has(.guez-rail) #twitch-marquee-shell { display: none !important; }
  @media (min-width: 768px) {
    body:has(.guez-twitch-ticker) .guez-rail { padding-bottom: 36px; }
  }
  @media (prefers-reduced-motion: reduce) {
    .guez-twitch-ticker-track { animation: none; will-change: auto; }
  }
  /* Search + filters follow the guez.dev Brief / Watchlist toolbar. */
  body:has(.guez-rail) .relative:has(> #search-input) {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    height: 34px;
    box-sizing: border-box;
    padding: 0 8px 0 10px;
    background: #141414;
    border: 1px solid #2e2e2e;
    border-radius: 2px;
    color: #5c5c5c;
  }
  body:has(.guez-rail) .relative:has(> #search-input):focus-within { border-color: var(--guez-accent); }
  body:has(.guez-rail) #search-input {
    flex: 1 1 auto;
    min-width: 0;
    height: 100% !important;
    margin: 0 !important;
    padding: 0 !important;
    background: transparent !important;
    border: 0 !important;
    border-radius: 0 !important;
    box-shadow: none !important;
    outline: none;
    color: #f0f0f0 !important;
    font-size: 13px !important;
    line-height: 34px !important;
  }
  body:has(.guez-rail) #search-input + .fa-search {
    display: inline-block !important;
    position: static !important;
    order: -1;
    top: auto !important;
    right: auto !important;
    color: #5c5c5c;
    font-size: 13px;
    line-height: 1;
  }
  .guez-rail .activity-notifications__btn,
  .guez-rail .pm-notifications__btn { border-radius: 2px; }
  body:has(.guez-rail) .site-header-nav-tabs { display: none !important; }
  body:has(.guez-rail) .season-expansion { display: none !important; }
  body:has(.guez-rail) .site-header-season { margin-top: 0; gap: 0; }
  body:has(.guez-rail) #board-selector { margin: 0 0 12px; }
  body:has(.guez-rail) .site-header--with-season { align-items: flex-end; }
  body:has(.guez-rail) .guez-header-cutoffs {
    display: flex;
    justify-content: flex-end;
    margin: 2px 0 0;
  }
  body:has(.guez-rail) .guez-header-cutoffs:empty { display: none; }
  body:has(.guez-rail) #guez-header-cutoffs #eu-cutoffs-bar,
  body:has(.guez-rail) #guez-header-cutoffs .guez-season-cutoffs {
    width: auto !important;
    max-width: 100%;
    margin: 0 !important;
    gap: 10px;
    justify-content: flex-end;
    flex-wrap: wrap;
    font-size: 14px;
    font-weight: 700;
    line-height: 1.1;
    letter-spacing: -0.02em;
    color: #f0f0f0;
  }
  body:has(.guez-rail) #guez-header-cutoffs .guez-season-cutoffs {
    display: flex;
    align-items: baseline;
  }
  body:has(.guez-rail) #guez-header-cutoffs #eu-cutoffs-bar span,
  body:has(.guez-rail) #guez-header-cutoffs .guez-cutoff-label,
  body:has(.guez-rail) #guez-header-cutoffs .guez-cutoff-score,
  body:has(.guez-rail) #guez-header-cutoffs .guez-cutoff-dot {
    font-size: 16px !important; /* 2026-10-07 : cut-offs plus lisibles (14 -> 16px) */
    font-weight: 700 !important;
    font-family: inherit !important;
    letter-spacing: -0.02em;
    line-height: 1.1 !important;
  }
  body:has(.guez-rail) #guez-header-cutoffs .guez-cutoff-item {
    display: inline-flex;
    align-items: baseline;
    gap: 6px;
    white-space: nowrap;
  }
  body:has(.guez-rail) #guez-header-cutoffs .guez-cutoff-label,
  body:has(.guez-rail) #guez-header-cutoffs #eu-cutoffs-bar .text-zinc-500 {
    color: #f0f0f0 !important;
    font-weight: 400 !important;
    text-transform: uppercase;
  }
  body:has(.guez-rail) #guez-header-cutoffs .guez-cutoff-dot { color: #3f3f46 !important; }
  /* 2026-10-07 : cut-offs plus lisibles — score plus gras et plus lumineux (teinte RIO conservée), libellé plus clair */
  body:has(.guez-rail) #guez-header-cutoffs .guez-cutoff-score,
  body:has(.guez-rail) #guez-header-cutoffs #eu-cutoffs-bar .font-mono {
    font-weight: 800 !important;
    filter: brightness(1.2) saturate(1.15);
    font-variant-numeric: tabular-nums;
  }
  body:has(.guez-rail) #guez-header-cutoffs .guez-cutoff-label,
  body:has(.guez-rail) #guez-header-cutoffs #eu-cutoffs-bar .text-zinc-500 {
    color: #fafafa !important;
    font-weight: 500 !important;
  }
  body:has(.guez-rail) #guez-header-cutoffs .guez-cutoff-dot { color: #52525b !important; }
  @media (max-width: 767px) {
    /* 2026-10-07 : refresh PWA à gauche de l’horloge (ligne 1 du header mobile), carré Nuit, orange au survol / focus */
    body:has(.guez-rail) .site-header-auth #pwa-refresh-btn { width: 32px; height: 32px; flex: 0 0 32px; margin: 0; padding: 0; border: 0 !important; border-radius: 0; background: none !important; color: #a1a1aa; box-shadow: none; align-self: center; }
    body:has(.guez-rail) .site-header-auth #pwa-refresh-btn:is(:hover, :focus-visible) { color: var(--guez-accent, #ff8000); background: none !important; outline: none; }
    body:has(.guez-rail) .site-header-auth #pwa-refresh-btn.pwa-refresh-btn--loading { color: var(--guez-accent, #ff8000); background: none !important; }
    body:has(.guez-rail) .site-header-auth .mb-1:has(#guez-paris-clock) { flex-wrap: nowrap !important; gap: 8px !important; }
  }
  .guez-rail .pwa-refresh-btn {
    width: 36px;
    height: 36px;
    border-radius: 2px;
    color: #8a8a8a;
  }
  body:has(.guez-rail) .guez-lb-toolbar {
    display: flex !important;
    flex-flow: row nowrap;
    align-items: center;
    gap: 6px;
    width: 100%;
    margin: 0;
  }
  body:has(.guez-rail) .guez-lb-toolbar .board-role-chips,
  body:has(.guez-rail) .guez-lb-toolbar.board-selector-bar {
    width: auto;
    flex: 0 0 auto;
    flex-wrap: nowrap;
  }
  body:has(.guez-rail) #board-selector .board-role-specs {
    display: none;
    width: auto !important;
    flex: 0 1 auto;
    gap: 2px;
  }
  body:has(.guez-rail) #board-selector .board-role-specs.is-visible {
    display: inline-flex !important;
    width: auto !important;
    flex: 0 0 auto;
    flex-wrap: nowrap !important;
  }
  body:has(.guez-rail) #board-selector .board-btn {
    width: 34px;
    height: 34px;
    padding: 2px !important;
    border-width: 1px !important;
    border-color: transparent !important;
    border-radius: 2px !important;
    background: transparent !important;
    box-shadow: none !important;
  }
  body:has(.guez-rail) #board-selector .board-btn img {
    width: 28px !important;
    height: 28px !important;
  }
  body:has(.guez-rail) #board-selector .board-btn:hover,
  body:has(.guez-rail) #board-selector .board-btn.board-btn-active { border-color: var(--guez-accent) !important; background: rgb(var(--guez-accent-rgb) / 0.12) !important; color: #f0f0f0 !important; }
  body:has(.guez-rail) .guez-lb-toolbar .relative:has(> #search-input) {
    width: auto;
    flex: 1 1 160px;
    min-width: 120px;
    max-width: 240px;
  }
  body:has(.guez-rail) .guez-lb-toolbar #search-results,
  body:has(.guez-rail) .guez-lb-toolbar #player-lookup-panel {
    position: absolute;
    z-index: 80;
    top: calc(100% + 4px);
    left: 0;
    width: min(340px, calc(100vw - 24px));
    max-height: min(420px, calc(100vh - 160px));
    overflow: auto;
    margin: 0 !important;
    background: #0e0e10 !important;
    border: 1px solid #ff8000 !important;
    border-radius: 0;
    box-shadow: none;
    color: #f0f0f0 !important;
    scrollbar-width: thin;
    scrollbar-color: #3a3a3a transparent;
  }
  body:has(.guez-rail) .guez-lb-toolbar #search-results { padding: 0 !important; }
  body:has(.guez-rail) .guez-lb-toolbar #player-lookup-panel { padding: 12px !important; }
  body:has(.guez-rail) .guez-lb-toolbar #search-results::-webkit-scrollbar,
  body:has(.guez-rail) .guez-lb-toolbar #player-lookup-panel::-webkit-scrollbar { width: 8px; }
  body:has(.guez-rail) .guez-lb-toolbar #search-results::-webkit-scrollbar-track,
  body:has(.guez-rail) .guez-lb-toolbar #player-lookup-panel::-webkit-scrollbar-track { background: transparent; }
  body:has(.guez-rail) .guez-lb-toolbar #search-results::-webkit-scrollbar-thumb,
  body:has(.guez-rail) .guez-lb-toolbar #player-lookup-panel::-webkit-scrollbar-thumb {
    background: #3a3a3a;
    border-radius: 8px;
    border: 2px solid #0a0a0c;
  }
  body:has(.guez-rail) .guez-lb-toolbar #search-results .search-result-item {
    background: transparent !important;
    border: 0 !important;
    border-bottom: 1px solid #1a1a1e !important;
    border-radius: 0 !important;
    margin: 0 !important;
    padding: 10px 12px !important;
    color: #f0f0f0 !important;
  }
  body:has(.guez-rail) .guez-lb-toolbar #search-results .search-result-item:last-child { border-bottom: 0 !important; }
  body:has(.guez-rail) .guez-lb-toolbar #search-results .search-result-item:hover { background: rgb(var(--guez-accent-rgb) / 0.08) !important; }

  /* 2026-10-07 (passe 2) : survol / focus-visible orange supplémentaires */
  body:has(.guez-rail) :is(.news-view__btn, .useful-links-view__btn, .twitch-live-view-btn, .gt-view__btn):not(.is-active):is(:hover, :focus-visible) {
    color: var(--guez-accent) !important; border-color: var(--guez-accent) !important;
  }
  .guez-rail :is(.activity-notifications__btn, .pm-notifications__btn):is(:hover, :focus-visible) {
    color: var(--guez-accent) !important; border-color: rgb(var(--guez-accent-rgb) / 0.45) !important; background: #1c1c1c !important;
  }
  body:has(.guez-rail) :is(.news-item__title, .news-box-highlight__title, .news-track__title, .news-article-title) a:is(:hover, :focus-visible),
  body:has(.guez-rail) a:is(.news-pinned__link, .news-item__title):is(:hover, :focus-visible),
  body:has(.guez-rail) .news-item:hover .news-item__title,
  body:has(.guez-rail) .news-item:hover .news-item__title a { color: var(--guez-accent) !important; }
  body:has(.guez-rail) .avail-player-card:is(:hover, :focus-within) {
    border-color: var(--guez-accent) !important; box-shadow: 0 0 0 1px rgb(var(--guez-accent-rgb) / 0.35) !important;
  }
  body:has(.guez-rail) .watchlist-char-filter:not(.watchlist-char-filter-active):is(:hover, :focus-visible),
  body:has(.guez-rail) .watchlist-group-tab:not(.is-active):is(:hover, :focus-visible) {
    color: var(--guez-accent) !important; border-color: var(--guez-accent) !important;
  }
  body:has(.guez-rail) .twitch-live-list-row:hover { background: rgb(var(--guez-accent-rgb) / 0.06); box-shadow: inset 2px 0 0 var(--guez-accent); }
  body:has(.guez-rail) .twitch-live-list-row:hover :is(.twitch-live-streamer-name, .twitch-live-list-name),
  body:has(.guez-rail) a.twitch-live-list-name:is(:hover, :focus-visible),
  body:has(.guez-rail) .twitch-live-list-name:hover .twitch-live-streamer-name,
  body:has(.guez-rail) .twitch-live-list-profile:is(:hover, :focus-visible) { color: var(--guez-accent) !important; }
  body:has(.guez-rail) :is(.gt-row, .gt-card):is(:hover, :focus-within) { border-color: var(--guez-accent) !important; box-shadow: 0 0 0 1px rgb(var(--guez-accent-rgb) / 0.35); }
  /* /twitch : le nom garde sa couleur de classe au survol (comme /lfg) ; soulignement seulement */
  body:has(.guez-rail) .twitch-live-marquee-item:hover :is(.twitch-live-marquee-name, .twitch-live-streamer-name) {
    color: var(--guez-accent) !important; text-shadow: 0 0 14px rgb(var(--guez-accent-rgb) / 0.45) !important;
  }
  .guez-twitch-ticker-item:is(:hover, :focus-visible) { background: rgb(var(--guez-accent-rgb) / 0.1) !important; }
  .guez-twitch-ticker-item:is(:hover, :focus-visible) .sym { color: var(--guez-accent) !important; }
  body:has(.guez-rail) :is(.dc-prose, .dc-faq__a, .dc-embed__title, .dc-guide__toc, .dc-note, .dc-steps__body, .dc-setup__body, .dc-guide__intro-how, .dc-form__help) a:is(:hover, :focus-visible) {
    color: var(--guez-accent) !important; text-decoration-color: var(--guez-accent) !important;
  }
  body:has(.guez-rail) .dc-cmd-card:is(:hover, :focus-within) { border-color: var(--guez-accent) !important; }
  body:has(.guez-rail) .dc-btn:is(:hover, :focus-visible) { box-shadow: 0 0 0 2px var(--guez-accent) !important; }
  body:has(.guez-rail) .dc-btn--ghost:is(:hover, :focus-visible) { color: var(--guez-accent) !important; border-color: var(--guez-accent) !important; }
  body:has(.guez-rail) .dc-faq summary:is(:hover, :focus-visible) { color: var(--guez-accent) !important; }
  /* accent passe 3 */
  body:has(.guez-rail) :is(.news-view__btn, .useful-links-view__btn, .gt-view__btn).is-active,
  body:has(.guez-rail) .twitch-live-view-btn.is-active {
    color: var(--guez-accent) !important; border-color: rgb(var(--guez-accent-rgb) / 0.6) !important; background: rgb(var(--guez-accent-rgb) / 0.12) !important;
  }
  body:has(.guez-rail) .dc-guide__toc a:is(:hover, :focus-visible) { border-color: var(--guez-accent) !important; box-shadow: 0 0 0 1px rgb(var(--guez-accent-rgb) / 0.3); outline: none; }
  body:has(.guez-rail) .dc-guide__toc a:is(:hover, :focus-visible) strong { color: var(--guez-accent); }
  body:has(.guez-rail) :is(.profile-card, .profile-card--emerald, .profile-card--sky, .security-card):is(:hover, :focus-within) {
    border-color: rgb(var(--guez-accent-rgb) / 0.55) !important; box-shadow: 0 10px 28px -10px rgba(0,0,0,0.55), 0 0 0 1px rgb(var(--guez-accent-rgb) / 0.18) !important;
  }
  body:has(.guez-rail) :is(.pwa-icon-option, .bnet-roster-option, .avail-day-chip, .avail-preset-btn, .avail-role-chip, .avail-spec-chip, .avail-activity-pill):not(.is-selected):not(.is-active):is(:hover, :focus-visible) {
    border-color: var(--guez-accent) !important; color: var(--guez-accent) !important;
  }
  body:has(.guez-rail) .bnet-roster-char__link:hover .bnet-roster-char__avatar-wrap { border-color: var(--guez-accent) !important; }
  body:has(.guez-rail) .profile-tab:is(:hover, :focus-visible):not(.is-active) { color: var(--guez-accent) !important; border-bottom-color: rgb(var(--guez-accent-rgb) / 0.45) !important; }
  body:has(.guez-rail) :is(.profile-tab-panel, .profile-card, .security-card) :is(input:not([type=checkbox]):not([type=radio]):not([type=hidden]), select, textarea, .avail-char-select, .avail-resi-select, .avail-time-input):not(:disabled):hover {
    border-color: rgb(var(--guez-accent-rgb) / 0.6) !important;
  }
  body:has(.guez-rail) :is(.profile-tab-panel, .profile-card, .security-card) button.border-zinc-700:not(:disabled):is(:hover, :focus-visible) {
    border-color: var(--guez-accent) !important; color: var(--guez-accent) !important;
  }
  /* cut-offs du header cliquables (Raider.io) */
  /* 2026-10-07 : cut-offs du header en deux tuiles côte à côte (0,1 % à gauche) : label gris uppercase en haut, score en gras dessous */
  body:has(.guez-rail) #guez-header-cutoffs #eu-cutoffs-bar,
  body:has(.guez-rail) #guez-header-cutoffs .guez-season-cutoffs { display: flex !important; flex-direction: row !important; align-items: stretch !important; justify-content: flex-end !important; flex-wrap: nowrap !important; gap: 6px !important; background: none !important; border: 0 !important; padding: 0 !important; box-shadow: none !important; max-width: 100%; }
  body:has(.guez-rail) #guez-header-cutoffs .guez-cutoff-dot,
  body:has(.guez-rail) #guez-header-cutoffs #eu-cutoffs-bar > span[aria-hidden="true"] { display: none !important; }
  body:has(.guez-rail) #guez-header-cutoffs a.guez-cutoff-link { display: flex !important; flex-direction: column !important; align-items: center !important; justify-content: center; gap: 2px !important; min-width: 84px; text-align: center; box-sizing: border-box; padding: 4px 8px !important; background: #0e0e10 !important; border: 1px solid #1a1a1e !important; border-radius: 0 !important; box-shadow: none !important; text-decoration: none !important; transition: border-color .15s ease; }
  body:has(.guez-rail) #guez-header-cutoffs a.guez-cutoff-link:is(:hover, :focus-visible) { border-color: var(--guez-accent, #ff8000) !important; outline: none; }
  body:has(.guez-rail) #guez-header-cutoffs a.guez-cutoff-link > span:first-child,
  body:has(.guez-rail) #guez-header-cutoffs a.guez-cutoff-link:is(:hover, :focus-visible) > span:first-child,
  body:has(.guez-rail) #guez-header-cutoffs #eu-cutoffs-bar a.guez-cutoff-link > span:first-child,
  body:has(.guez-rail) #guez-header-cutoffs #eu-cutoffs-bar a.guez-cutoff-link:is(:hover, :focus-visible) > span:first-child { font-size: 10px !important; line-height: 1.2 !important; letter-spacing: .06em !important; text-transform: uppercase !important; font-weight: 600 !important; color: #71717a !important; align-self: stretch; text-align: center; }
  body:has(.guez-rail) #guez-header-cutoffs a.guez-cutoff-link > span:last-child,
  body:has(.guez-rail) #guez-header-cutoffs #eu-cutoffs-bar a.guez-cutoff-link > span:last-child { font-size: 16px !important; line-height: 1.15 !important; font-weight: 700 !important; font-variant-numeric: tabular-nums; font-family: inherit !important; }
  @media (max-width: 767px) { body:has(.guez-rail) #guez-header-cutoffs a.guez-cutoff-link > span:last-child, body:has(.guez-rail) #guez-header-cutoffs #eu-cutoffs-bar a.guez-cutoff-link > span:last-child { font-size: 14px !important; } }
  #guez-header-cutoffs a.guez-cutoff-link { color: inherit; text-decoration: none; border-bottom: 1px solid transparent; transition: border-color .15s ease; }
  #guez-header-cutoffs a.guez-cutoff-link:is(:hover, :focus-visible) { border-bottom-color: var(--guez-accent); }
  body:has(.guez-rail) #guez-header-cutoffs a.guez-cutoff-link:is(:hover, :focus-visible) :is(.guez-cutoff-label, .text-zinc-500) { color: var(--guez-accent) !important; }
  body:has(.guez-rail) #guez-header-cutoffs #eu-cutoffs-bar a.guez-cutoff-link:is(:hover, :focus-visible) .text-zinc-500 { color: var(--guez-accent) !important; }
  /* 2026-10-07 : accent orange — contour de ligne du leaderboard au survol */
  body:has(.guez-rail) .table-row:not(.rank-up-row):hover { background: rgb(var(--guez-accent-rgb) / 0.06) !important; }
  /* contour 1px : sur les cellules (box-shadow/outline sur <tr> non rendu en border-collapse) */
  body:has(.guez-rail) .table-row:not(.rank-up-row):hover > td,
  body:has(.guez-rail) .table-row:focus-within > td { box-shadow: inset 0 1px 0 var(--guez-accent), inset 0 -1px 0 var(--guez-accent); }
  body:has(.guez-rail) .table-row:not(.rank-up-row):hover > td:first-child,
  body:has(.guez-rail) .table-row:focus-within > td:first-child { box-shadow: inset 1px 0 0 var(--guez-accent), inset 0 1px 0 var(--guez-accent), inset 0 -1px 0 var(--guez-accent); }
  body:has(.guez-rail) .table-row:not(.rank-up-row):hover > td:last-child,
  body:has(.guez-rail) .table-row:focus-within > td:last-child { box-shadow: inset -1px 0 0 var(--guez-accent), inset 0 1px 0 var(--guez-accent), inset 0 -1px 0 var(--guez-accent); }
  body:has(.guez-rail) .guez-lb-toolbar #search-results > div:not(.search-result-item) {
    background: transparent !important;
    border: 0 !important;
    margin: 0 !important;
    color: #c8c8c8 !important;
  }
  body:has(.guez-rail) .guez-lb-toolbar #search-results .rank-fr,
  body:has(.guez-rail) .guez-lb-toolbar #player-lookup-panel .rank-fr { color: #6ee7b7 !important; }
  body:has(.guez-rail) .guez-lb-toolbar #lb-guez-filters {
    width: auto;
    flex: 0 0 auto;
    flex-wrap: nowrap !important;
    gap: 6px !important;
    margin: 0 !important;
  }
  body:has(.guez-rail) .lb-search-block.guez-lb-search-moved {
    margin-top: 0 !important;
  }
  body:has(.guez-rail) .lb-search-block.guez-lb-search-moved > .shrink-0 {
    display: none !important;
  }
  body:has(.guez-rail) .lb-search-block.guez-lb-search-moved:not(:has(.twitch-vip-slot:not([hidden]))) {
    display: none !important;
  }
  body:has(.guez-rail) .lb-guez-filters {
    justify-content: flex-start !important;
    gap: 6px !important;
    width: auto;
  }
  body:has(.guez-rail) .lb-filter-toggle.hidden,
  body:has(.guez-rail) #favorites-only-toggle.hidden {
    display: none !important;
  }
  body:has(.guez-rail) .lb-filter-toggle:not(.hidden),
  body:has(.guez-rail) #favorites-only-toggle:not(.hidden),
  body:has(.guez-rail) #point-gains-only-toggle:not(.hidden),
  body:has(.guez-rail) #twitch-linked-only-toggle:not(.hidden) {
    position: relative;
    width: 34px !important;
    min-width: 34px;
    height: 34px !important;
    display: inline-flex !important;
    align-items: center;
    justify-content: center;
    gap: 0;
    padding: 0 !important;
    background: #1a1a1a !important;
    border: 1px solid #2e2e2e !important;
    border-radius: 2px !important;
    color: #f0f0f0 !important;
    font-size: 13px !important;
    font-weight: 500 !important;
    letter-spacing: 0 !important;
    text-transform: none !important;
    line-height: 1 !important;
    box-shadow: none !important;
  }
  body:has(.guez-rail) .lb-filter-toggle > span {
    position: absolute !important;
    width: 1px !important;
    height: 1px !important;
    padding: 0 !important;
    margin: -1px !important;
    overflow: hidden !important;
    clip: rect(0, 0, 0, 0) !important;
    white-space: nowrap !important;
    border: 0 !important;
  }
  body:has(.guez-rail) .lb-filter-toggle .fa-star,
  body:has(.guez-rail) .lb-filter-toggle .fa-arrow-trend-up,
  body:has(.guez-rail) .lb-filter-toggle .fa-twitch {
    margin: 0 !important;
    font-size: 14px !important;
  }
  body:has(.guez-rail) .lb-filter-toggle:hover,
  body:has(.guez-rail) #favorites-only-toggle:hover,
  body:has(.guez-rail) #point-gains-only-toggle:hover,
  body:has(.guez-rail) #twitch-linked-only-toggle:hover { background: #1c1c1c !important; border-color: var(--guez-accent) !important; color: var(--guez-accent) !important; }
  body:has(.guez-rail) .lb-filter-toggle.is-active,
  body:has(.guez-rail) #favorites-only-toggle.is-active,
  body:has(.guez-rail) #point-gains-only-toggle.is-active,
  body:has(.guez-rail) #twitch-linked-only-toggle.is-active { background: var(--guez-accent) !important; color: #0a0a0a !important; border-color: var(--guez-accent) !important; font-weight: 600 !important; }
  body:has(.guez-rail) .news-filters,
  body:has(.guez-rail) .twitch-live-list-filters,
  body:has(.guez-rail) .avail-browse-filters {
    background: transparent !important;
    border: 0 !important;
    border-radius: 0 !important;
    padding: 0 !important;
    box-shadow: none !important;
  }
  body:has(.guez-rail) .news-tag-filters,
  body:has(.guez-rail) .useful-links-filters {
    display: flex;
    align-items: stretch;
    gap: 2px;
    border-bottom: 1px solid #242424;
    margin: 0 0 12px;
    padding: 0 !important;
    background: transparent;
  }
  body:has(.guez-rail) .news-tag-filters {
    flex-wrap: nowrap;
    overflow-x: auto;
    overflow-y: hidden;
    scrollbar-width: thin;
  }
  @media (max-width: 767px) {
    body:has(.guez-rail) .news-tag-filters {
      flex-wrap: wrap;
      overflow-x: visible;
      overflow-y: visible;
      row-gap: 0;
    }
  }
  body:has(.guez-rail) .news-tag-filters__label { display: none; }
  body:has(.guez-rail) .news-tag-filters a.news-tag-filter,
  body:has(.guez-rail) .useful-links-filters__btn {
    appearance: none;
    display: inline-flex !important;
    align-items: center;
    gap: 7px;
    height: 40px;
    margin: 0 0 -1px;
    padding: 0 12px !important;
    background: none !important;
    border: 0 !important;
    border-bottom: 2px solid transparent !important;
    border-radius: 0 !important;
    box-shadow: none !important;
    color: #8a8a8a !important;
    font-size: 12.5px !important;
    font-weight: 600 !important;
    letter-spacing: 0.04em !important;
    line-height: 1 !important;
    text-transform: uppercase !important;
    text-decoration: none !important;
    white-space: nowrap;
    flex: 0 0 auto;
    filter: none !important;
  }
  body:has(.guez-rail) .news-tag-filters a.news-tag-filter:hover,
  body:has(.guez-rail) .useful-links-filters__btn:hover { color: var(--guez-accent) !important; background: none !important; border-color: transparent !important; border-bottom-color: transparent !important; }
  body:has(.guez-rail) .news-tag-filters a.news-tag-filter.is-active,
  body:has(.guez-rail) .useful-links-filters__btn.is-active,
  body:has(.guez-rail) .useful-links-filters__btn.useful-link-tag--news.is-active,
  body:has(.guez-rail) .useful-links-filters__btn.useful-link-tag--mplus.is-active,
  body:has(.guez-rail) .useful-links-filters__btn.useful-link-tag--raid.is-active,
  body:has(.guez-rail) .useful-links-filters__btn.useful-link-tag--sims.is-active { color: var(--guez-accent) !important; background: none !important; border-bottom-color: var(--guez-accent) !important; }
  body:has(.guez-rail) .news-tag-filter__count {
    display: inline-flex;
    align-items: center;
    height: 18px;
    margin: 0 !important;
    padding: 0 5px !important;
    background: #1a1a1a;
    border: 1px solid #2e2e2e;
    border-radius: 2px;
    color: #5c5c5c !important;
    font-size: 11px !important;
    font-weight: 500 !important;
    letter-spacing: 0 !important;
    opacity: 1;
  }
  body:has(.guez-rail) .news-tag-filter.is-active .news-tag-filter__count { color: var(--guez-accent) !important; border-color: rgb(var(--guez-accent-rgb) / 0.6); }
  body:has(.guez-rail) .board-role-chips,
  body:has(.guez-rail) .avail-browse-filter-roles,
  body:has(.guez-rail) .avail-browse-filter-chips {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0;
  }
  body:has(.guez-rail) .board-role-chip,
  body:has(.guez-rail) .avail-role-chip,
  body:has(.guez-rail) .avail-browse-activity-chip,
  body:has(.guez-rail) #board-selector.board-selector--roles .board-btn-all-spec {
    height: 34px !important;
    min-height: 0 !important;
    margin: 0 0 0 -1px !important;
    padding: 0 12px !important;
    background: #0b0b0b !important;
    border: 1px solid #2e2e2e !important;
    border-radius: 0 !important;
    box-shadow: none !important;
    color: #8a8a8a !important;
    font-size: 12.5px !important;
    font-weight: 500 !important;
    letter-spacing: 0 !important;
    line-height: 1 !important;
    text-transform: none !important;
  }
  body:has(.guez-rail) .board-role-chip:first-child,
  body:has(.guez-rail) .avail-role-chip:first-child,
  body:has(.guez-rail) .avail-browse-activity-chip:first-child {
    margin-left: 0 !important;
  }
  body:has(.guez-rail) .board-role-chip:hover,
  body:has(.guez-rail) .avail-role-chip:hover,
  body:has(.guez-rail) .avail-browse-activity-chip:hover,
  body:has(.guez-rail) #board-selector.board-selector--roles .board-btn-all-spec:hover { color: var(--guez-accent) !important; border-color: var(--guez-accent) !important; background: #0b0b0b !important; }
  /* 2026-10-14 : chips collées (margin-left -1px) : au survol, passer au-dessus du voisin de droite pour que le contour orange soit visible sur les 4 côtés. */
  body:has(.guez-rail) .board-role-chip:hover,
  body:has(.guez-rail) .avail-role-chip:hover,
  body:has(.guez-rail) .avail-browse-activity-chip:hover,
  body:has(.guez-rail) #board-selector.board-selector--roles .board-btn-all-spec:hover,
  body:has(.guez-rail) .board-role-chip:focus-visible { position: relative; z-index: 2; }
  body:has(.guez-rail) .board-role-chip.is-on,
  body:has(.guez-rail) .avail-role-chip.is-on,
  body:has(.guez-rail) .avail-browse-activity-chip.is-on,
  body:has(.guez-rail) #board-selector.board-selector--roles .board-btn-all-spec.board-btn-active { position: relative; background: var(--guez-accent) !important; color: #0a0a0a !important; border-color: var(--guez-accent) !important; font-weight: 600 !important; box-shadow: none !important; }
  @media (hover: none) {
    body:has(.guez-rail) .board-role-chip:hover {
      color: #8a8a8a !important;
      background: #0b0b0b !important;
      border-color: #2e2e2e !important;
    }
    body:has(.guez-rail) .board-role-chip.is-on:hover { background: var(--guez-accent) !important; color: #0a0a0a !important; border-color: var(--guez-accent) !important; }
  }
  body:has(.guez-rail) .watchlist-char-filter:not(.wl-person):not(.wl-all) {
    height: 34px !important;
    display: inline-flex !important;
    align-items: center;
    padding: 0 12px !important;
    background: #0b0b0b !important;
    border: 1px solid #2e2e2e !important;
    border-radius: 2px !important;
    font-size: 12.5px !important;
    font-weight: 500 !important;
    letter-spacing: 0 !important;
    text-transform: none !important;
    box-shadow: none !important;
  }
  body:has(.guez-rail) .watchlist-char-filter.watchlist-char-filter-active:not(.wl-person):not(.wl-all),
  body:has(.guez-rail) .watchlist-char-filter[data-player-key].watchlist-char-filter-active:not(.wl-person):not(.wl-all) { background: var(--guez-accent) !important; color: #0a0a0a !important; border-color: var(--guez-accent) !important; font-weight: 600 !important; }
  body:has(.guez-rail) .avail-browse-filters__toggle { display: none !important; }
  body:has(.guez-rail) .avail-browse-filters.is-collapsed .avail-browse-filters__body,
  body:has(.guez-rail) .avail-browse-filters__body {
    display: block !important;
    padding: 0 !important;
  }
  body:has(.guez-rail) .avail-browse-filters__bar,
  body:has(.guez-rail) .avail-browse-filters__section,
  body:has(.guez-rail) .avail-browse-filters__row,
  body:has(.guez-rail) .avail-browse-filters__row--activity,
  body:has(.guez-rail) .avail-browse-filters__row--resi {
    display: flex !important;
    flex-flow: row wrap !important;
    align-items: center !important;
    width: auto !important;
    gap: 8px !important;
    border: 0 !important;
    margin: 0 !important;
    padding: 0 !important;
  }
  body:has(.guez-rail) .avail-browse-filters__bar { width: 100% !important; }
  body:has(.guez-rail) .avail-browse-filter-specs.is-visible {
    display: inline-flex !important;
    width: auto !important;
  }
  body:has(.guez-rail) .avail-browse-filters__clear { margin-left: 0; }
  body:has(.guez-rail) .avail-browse-filters__label {
    font-size: 10.5px !important;
    font-weight: 600 !important;
    letter-spacing: 0.06em !important;
    text-transform: uppercase !important;
    color: #5c5c5c !important;
  }
  body:has(.guez-rail) .avail-spec-chip,
  body:has(.guez-rail) .twitch-live-list-class-btn {
    border-radius: 2px !important;
    border: 1px solid transparent !important;
    background: transparent !important;
    box-shadow: none !important;
  }
  body:has(.guez-rail) .avail-spec-chip.is-on,
  body:has(.guez-rail) .avail-spec-chip[aria-pressed="true"],
  body:has(.guez-rail) .twitch-live-list-class-btn.is-active { border-color: var(--guez-accent) !important; background: rgb(var(--guez-accent-rgb) / 0.12) !important; box-shadow: none !important; }
  body:has(.guez-rail) .twitch-live-list-filter-select,
  body:has(.guez-rail) .avail-resi-select {
    height: 34px;
    max-width: 230px;
    padding: 0 28px 0 10px;
    background: #1a1a1a url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='10' viewBox='0 0 24 24' fill='none' stroke='%238a8a8a' stroke-width='2.4'%3E%3Cpath d='M6 9l6 6 6-6'/%3E%3C/svg%3E") no-repeat right 10px center;
    border: 1px solid #2e2e2e;
    border-radius: 2px;
    color: #f0f0f0;
    font-size: 13px;
    line-height: 34px;
    -webkit-appearance: none;
    appearance: none;
    cursor: pointer;
  }
  @media (max-width: 767px) {
    body:has(.guez-rail) .site-header,
    body:has(.guez-rail) .site-header-auth,
    body:has(.guez-rail) .site-header-nav-tabs {
      max-width: 100%;
      min-width: 0;
    }
    body:has(.guez-rail) .site-header-auth { width: 100%; }
    body:has(.guez-rail) .site-header-nav-tabs { flex-wrap: wrap; row-gap: 4px; }
    body:has(.guez-rail) .guez-paris-clock { font-size: 16px; }
    body:has(.guez-rail) #guez-header-cutoffs #eu-cutoffs-bar,
    body:has(.guez-rail) #guez-header-cutoffs .guez-season-cutoffs,
    body:has(.guez-rail) #guez-header-cutoffs #eu-cutoffs-bar span,
    body:has(.guez-rail) #guez-header-cutoffs .guez-cutoff-label,
    body:has(.guez-rail) #guez-header-cutoffs .guez-cutoff-score,
    body:has(.guez-rail) #guez-header-cutoffs .guez-cutoff-dot {
      font-size: 14px !important; /* 2026-10-07 : 12 -> 14px */
    }
    .guez-rail-burger {
      display: grid;
      place-items: center;
      position: absolute;
      left: 0;
      top: 0;
      z-index: 2;
      width: 44px;
      height: 44px;
      margin: 0;
      padding: 0;
      border: 0;
      background: transparent;
      color: #f0f0f0;
      cursor: pointer;
    }
    body:has(.guez-rail) .site-header { position: relative; }
    body:has(.guez-rail) .site-header-brand { padding-left: 44px; }
    /* 2026-10-05 : header mobile — ligne 1 : burger + wordmark + horloge (centrés sur 44px) ; ligne 2 : cutoffs alignés à droite. */
    body:has(.guez-rail) .site-header { align-items: flex-start !important; row-gap: 0; }
    body:has(.guez-rail) .site-header-brand { flex-direction: row; align-items: center; min-height: 44px; }
    body:has(.guez-rail) .site-header-logo { height: 44px !important; display: flex; align-items: center; }
    body:has(.guez-rail) .site-header .site-logo { height: 44px; }
    body:has(.guez-rail) .site-header-auth { width: auto; flex: 1 1 0; min-width: 0; align-self: flex-start; }
    body:has(.guez-rail) #auth-area { gap: 0; }
    body:has(.guez-rail) .guez-paris-clock { display: flex; align-items: center; justify-content: flex-end; height: 44px; font-size: 16px; line-height: 1; }
    /* cutoffs : une ligne, peuvent déborder vers la gauche sous le wordmark (zone vide) */
    body:has(.guez-rail) .guez-header-cutoffs { margin: 2px 0 0; white-space: nowrap; }
    body:has(.guez-rail) #guez-header-cutoffs #eu-cutoffs-bar,
    body:has(.guez-rail) #guez-header-cutoffs .guez-season-cutoffs { flex-wrap: nowrap; }
    /* 2026-10-05 : menu déplié — logo Gold + X du rail sur la même ligne que burger/wordmark (centre à 46px) */
    .guez-rail-top { height: 68px; padding-top: 24px; }
    .guez-rail {
      display: flex;
      width: min(200px, 84vw);
      max-width: 84vw;
      transform: translateX(-105%);
      transition: transform .2s ease;
      box-shadow: 8px 0 24px rgba(0,0,0,.45);
      padding-top: env(safe-area-inset-top, 0px);
    }
    html.guez-rail-open .guez-rail { transform: translateX(0); }
    /* 2026-10-08 : la croix n'est plus le burger passé en position: fixed (il est dans le header ; sur le classement le
       header est dans .main-container en overflow auto : cause probable de la croix absente sur iPhone). C'est un vrai bouton
       #guez-rail-close DANS le tiroir, même place (52 × 44, à droite de la bande du haut) : il glisse avec le tiroir
       (burger, swipe, Échap, fond). Le burger reste « trois barres » dans le header, sous le tiroir et le fond. */
    .guez-rail-close {
      display: grid;
      place-items: center;
      position: absolute;
      z-index: 2;
      top: calc(env(safe-area-inset-top, 0px) + 24px);
      left: calc(min(200px, 84vw) - 52px);
      width: 52px;
      height: 44px;
      margin: 0;
      padding: 0;
      border: 0;
      border-radius: 0;
      background: transparent;
      color: #f0f0f0;
      cursor: pointer;
    }
    .guez-rail-close:hover,
    .guez-rail-close:focus-visible { color: var(--guez-accent, #ff8000); }
    .guez-rail-close:focus-visible { outline: 1px solid var(--guez-accent, #ff8000); outline-offset: -1px; }
    .guez-rail-collapse { display: none; }
    .guez-rail-backdrop {
      display: block;
      position: fixed;
      inset: 0;
      background: rgba(0,0,0,.5);
      z-index: 44;
      opacity: 0;
      pointer-events: none;
      transition: opacity .2s ease;
    }
    html.guez-rail-open .guez-rail-backdrop {
      opacity: 1;
      pointer-events: auto;
    }
    html.guez-rail-open { overflow: hidden; }
    /* 2026-10-08 : swipe du tiroir (assets/guez-rail.js). Pendant le geste, tiroir, fond et croix suivent le doigt
       (transform / opacité posés en JS) : transitions coupées. overscroll-behavior-x : la navigation arrière par
       overscroll de Chrome Android ne capte pas le geste (sans effet sur le geste système iOS). */
    html, body { overscroll-behavior-x: none; }
    html.guez-rail-dragging .guez-rail,
    html.guez-rail-dragging .guez-rail-backdrop { transition: none !important; }
    html.guez-rail-dragging body { -webkit-user-select: none; user-select: none; }
    /* 2026-10-08 : prefers-reduced-motion sur mobile. La règle globale (transition: none) est plus haut et était écrasée
       par .guez-rail { transition: transform .2s ease } ci-dessus : le tiroir (et sa croix) et le fond s'affichent d'un coup. */
    @media (prefers-reduced-motion: reduce) {
      .guez-rail,
      .guez-rail-backdrop { transition: none; }
    }
    body:has(.guez-twitch-ticker) .guez-rail {
      padding-bottom: calc(36px + env(safe-area-inset-bottom, 0px));
    }
    body:has(.guez-rail) .guez-lb-toolbar { flex-wrap: wrap; }
    body:has(.guez-rail) #board-selector .board-role-specs.is-visible {
      display: grid !important;
      grid-template-columns: repeat(auto-fill, 34px);
      width: 100% !important;
      max-width: 100%;
      flex: 1 1 100% !important;
      gap: 4px !important;
      justify-content: start;
    }
    body:has(.guez-rail) #board-selector .board-selector-bar.guez-lb-toolbar,
    body:has(.guez-rail) #board-selector .board-role-chips {
      width: auto;
      flex-wrap: wrap;
    }
    body:has(.guez-rail) #board-selector.board-selector--roles .board-role-chip,
    body:has(.guez-rail) #board-selector.board-selector--roles .board-all-spec-wrap,
    body:has(.guez-rail) #board-selector.board-selector--roles .board-btn-all-spec {
      flex: 0 0 auto;
      width: auto;
    }
    body:has(.guez-rail) .avail-browse-filters__toggle {
      display: flex !important;
      align-items: center;
      justify-content: space-between;
      box-sizing: border-box;
      width: 100%;
      min-height: 40px;
      margin: 0 0 10px;
      padding: 0 12px !important;
      background: #141414 !important;
      border: 1px solid #2e2e2e !important;
      border-radius: 2px;
      color: #f0f0f0 !important;
      font-size: 12.5px !important;
      font-weight: 600 !important;
      letter-spacing: 0.04em !important;
      text-transform: uppercase !important;
      cursor: pointer;
    }
    body:has(.guez-rail) .avail-browse-filters.is-collapsed .avail-browse-filters__toggle {
      margin-bottom: 0;
    }
    body:has(.guez-rail) .avail-browse-filters__toggle-icon {
      color: #8a8a8a;
    }
    body:has(.guez-rail) .avail-browse-filters.is-collapsed .avail-browse-filters__body {
      display: none !important;
    }
  }
  @media (min-width: 768px) and (max-width: 1500px) {
    body:has(.guez-rail) #board-selector .board-btn {
      width: 30px;
      height: 30px;
    }
    body:has(.guez-rail) #board-selector .board-btn img {
      width: 24px !important;
      height: 24px !important;
    }
    body:has(.guez-rail) .lb-filter-toggle:not(.hidden),
    body:has(.guez-rail) #favorites-only-toggle:not(.hidden),
    body:has(.guez-rail) #point-gains-only-toggle:not(.hidden),
    body:has(.guez-rail) #twitch-linked-only-toggle:not(.hidden) {
      width: 30px !important;
      min-width: 30px;
      height: 30px !important;
    }
  }
`;

function renderGuezRailLink(item, currentPage) {
  const active = item.id === currentPage;
  const classes = ['auth-link', 'guez-rail-link', item.className || '', item.demo ? 'guez-rail-link--demo' : '', active ? 'is-active' : '']
    .filter(Boolean)
    .join(' ');
  const current = active ? ' aria-current="page"' : '';
  const demo = item.demo ? '<span class="guez-rail-demo">DEMO</span>' : '';
  const inner = `<span class="guez-rail-ico" aria-hidden="true">${GUEZ_RAIL_ICONS[item.icon] || ''}</span><span class="guez-rail-label" data-i18n="${item.i18n}">${escapeHtml(item.label)}</span>${demo}`;
  const title = ` title="${escapeHtml(item.label)}" data-i18n-title="${item.i18n}"`;
  if (item.logout) {
    return `<form method="post" action="/logout" class="guez-rail-form">${item.csrf || ''}<button type="submit" class="${classes}"${title}>${inner}</button></form>`;
  }
  return `<a href="${item.href}" class="${classes}"${current}${title}>${inner}</a>`;
}

function renderGuezioHeaderAuth(user, currentPage, csrfInputHtml = '', authAreaId = '') {
  const idAttr = authAreaId ? ` id="${escapeHtml(authAreaId)}"` : '';
  return `<div${idAttr} class="flex flex-col items-end text-right">
    <div class="mb-1 flex items-center gap-3 justify-end flex-wrap">
      <time id="guez-paris-clock" class="guez-paris-clock" title="Paris time"></time>
      ${renderPwaRefreshButton()}
      <div id="guez-header-tools" class="guez-header-tools"></div>
    </div>
    <div id="guez-header-cutoffs" class="guez-header-cutoffs" data-rio-cutoffs-url="https://raider.io/mythic-plus/cutoffs/${RIO_CUTOFFS_SEASON}/eu"></div>
    <div class="site-header-nav-tabs text-sm flex flex-wrap items-center gap-1 md:gap-2 justify-end">${renderNavTabs(user, currentPage, csrfInputHtml)}</div>
  </div>`;
}

function renderGuezioNavRail(user, currentPage, csrfInputHtml = '') {
  const loggedIn = Boolean(user && user.id);
  const main = [
    { id: 'leaderboard', href: '/', label: 'Leaderboard', i18n: 'nav.leaderboard', icon: 'leaderboard' },
    { id: 'twitch', href: '/twitch', label: 'Twitch', i18n: 'nav.twitch', icon: 'twitch' }
  ];
  main.push(
    { id: 'watchlist', href: '/watchlist', label: 'Watchlist', i18n: 'nav.watchlist', icon: 'watchlist', demo: !loggedIn },
    { id: 'lfg', href: '/lfg', label: 'LFG', i18n: 'nav.availability', icon: 'lfg', demo: !loggedIn }
  );
  main.push(
    { id: 'news', href: '/news', label: 'News', i18n: 'nav.news', icon: 'news' },
    { id: 'links', href: '/links', label: 'Links', i18n: 'nav.links', icon: 'links' },
    { id: 'discord', href: '/discord', label: 'Discord', i18n: 'nav.discord', icon: 'discord' }
  );
  const footer = [];
  if (loggedIn && isAdmin(user)) {
    footer.push({
      id: 'admin',
      href: '/admin/users',
      label: 'Admin',
      i18n: 'nav.admin',
      icon: 'admin',
      className: 'auth-link--admin'
    });
  }
  if (loggedIn) {
    footer.push({
      id: 'logout',
      label: 'Logout',
      i18n: 'nav.logout',
      icon: 'logout',
      logout: true,
      csrf: csrfInputHtml || ''
    });
  } else {
    footer.push(
      { id: 'login', href: '/login', label: 'Log in', i18n: 'nav.login', icon: 'login' },
      { id: 'signup', href: '/register', label: 'Sign up', i18n: 'nav.signup', icon: 'signup' }
    );
  }
  const profile = loggedIn
    ? `<a href="/profile" class="auth-link guez-rail-link guez-rail-profile${currentPage === 'profile' ? ' is-active' : ''}"${currentPage === 'profile' ? ' aria-current="page"' : ''} title="Profile">
    <span class="guez-rail-ico" aria-hidden="true">${userAvatarHtml(user, 'guez-rail-avatar')}</span>
    <span class="guez-rail-label">${escapeHtml(user.username || '')}</span>
  </a>`
    : '';
  const tools = loggedIn
    ? `<div id="guez-rail-tools" class="guez-rail-tools">
      <div class="guez-rail-alerts">
        ${renderPrivateMessageNotificationsMount()}
        ${renderActivityNotificationsMount()}
      </div>
      <div class="guez-rail-sep" aria-hidden="true"></div>
      ${profile}
    </div>`
    : '';
  return `<style>${GUEZ_RAIL_CSS}</style>
<div id="guez-rail-backdrop" class="guez-rail-backdrop"></div>
<aside class="guez-rail" id="guez-rail" aria-label="Navigation">
  <div class="guez-rail-top">
    <button type="button" class="guez-rail-collapse" id="guez-rail-collapse" aria-expanded="true" aria-label="Collapse menu" title="Collapse menu">
      <svg class="guez-rail-chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>
    </button>
  </div>
  <nav class="guez-rail-nav" aria-label="Sections">
    ${main.map((item) => renderGuezRailLink(item, currentPage)).join('\n    ')}
  </nav>
  <div class="guez-rail-footer">
    ${tools}
    ${footer.map((item) => renderGuezRailLink(item, currentPage)).join('\n    ')}
  </div>
</aside>`;
}

function renderGuezioTwitchTicker() {
  return `<div id="guez-twitch-ticker" class="guez-twitch-ticker" hidden aria-label="Live on Twitch" role="region">
  <div id="guez-twitch-ticker-vips" class="guez-twitch-ticker-vips" hidden></div>
  <div class="guez-twitch-ticker-viewport">
    <div class="guez-twitch-ticker-track" id="guez-twitch-ticker-track"></div>
  </div>
</div>
<script src="/assets/guez-rail.js?v=20261020scoreint"></script>`;
}

/** Shared header: logo (fixed slot) + auth nav · same position on every page. */
function renderSiteHeader(user, currentPage, opts = {}) {
  const siteLabel = opts.siteLabel || 'guez.io';
  const logoHref = opts.logoHref ?? '/';
  const headerOpts = { ...opts };
  if (opts.csrfInput && !headerOpts.csrfInput) headerOpts.csrfInput = opts.csrfInput;

  // 2026-10-07 : tagline sous le wordmark retirée (leaderboard FR/DE)
  const leaderboardSubtitle = '';

  // Rectangular season control between logo (left) and header nav (right).
  // Expansion name + greyed crest above the S1|S2 track.
  const seasonMid = currentPage === 'leaderboard'
    ? `<div class="site-header-season">
        <div class="season-expansion" title="Midnight">
          <img class="season-expansion__icon" src="/assets/wow-icon.png" width="17" height="17" alt="World of Warcraft" aria-hidden="true">
          <span class="season-expansion__name">Midnight</span>
        </div>
        <nav id="season-switcher" class="season-switcher" aria-label="Season" hidden>
          <div id="season-switcher-track" class="season-switcher__track" role="tablist" aria-label="Season"></div>
        </nav>
        <div id="season-archive-banner" class="season-archive-banner" hidden></div>
      </div>`
    : '';

  const headerRowClass = currentPage === 'leaderboard'
    ? 'site-header site-header--with-season flex flex-col md:flex-row items-start md:items-center justify-between gap-3 md:gap-4'
    : 'site-header flex flex-col md:flex-row items-start justify-between gap-4 md:gap-0';

  const guestNewsBanner = user ? '' : renderGuestNewsFeatureBanner(currentPage);
  const previewBanner = renderPreviewSandboxBanner();
  // 2026-10-27 : opts.omitRail = rail déjà rendu plus tôt dans la page (/player : dès le 1er chunk, avant l'écran de chargement).
  const rail = opts.omitRail ? '' : renderGuezioNavRail(user, currentPage, opts.csrfInput || '');
  const ticker = renderGuezioTwitchTicker();

  return `${rail}<header class="site-header-block">
    <div class="${headerRowClass}">
      <div class="site-header-brand shrink-0 min-w-0">
        <button type="button" class="guez-rail-burger" id="guez-rail-burger" aria-expanded="false" aria-label="Menu" title="Menu">
          <svg class="guez-rail-burger-bars" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>
          <svg class="guez-rail-burger-x" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>
        </button>
        <div class="site-header-logo h-[3.75rem] flex items-start shrink-0">
          ${renderSiteLogo(logoHref)}
        </div>
        ${leaderboardSubtitle}
      </div>
      ${seasonMid}
      <div class="site-header-auth shrink-0 ml-auto">
        ${renderSiteHeaderAuth(user, currentPage, headerOpts)}
      </div>
    </div>
  </header>
  ${previewBanner}
  ${guestNewsBanner}
  ${ticker}`;
}

function renderPreviewSandboxBanner() {
  let activePreview;
  try {
    ({ activePreview } = require('../lib/preview-request'));
  } catch {
    return '';
  }
  const ctx = typeof activePreview === 'function' ? activePreview() : null;
  if (!ctx || (!ctx.persona && !ctx.previewUser)) return '';
  if (ctx.req && String(ctx.req.path || '').startsWith('/admin')) return '';
  const persona = ctx.persona || 'fresh';
  const who = persona === 'guest' ? 'invité (pas connecté)' : `compte ${ctx.previewUser?.username || 'onboard-demo'} · ${persona}`;
  return `<div class="preview-sandbox-banner" style="margin:0 0 0.85rem;padding:0.55rem 0.75rem;border:1px solid #854d0e;background:#1c1917;color:#fde68a;font-size:0.8125rem;display:flex;flex-wrap:wrap;gap:0.5rem 0.85rem;align-items:center;">
    <span>Preview guezio : tu vois le site comme <strong>${escapeHtml(who)}</strong>.</span>
    <a href="/admin/preview" class="text-amber-200 underline underline-offset-2">Changer</a>
    <a href="/admin/preview/stop" class="text-amber-200 underline underline-offset-2">Quitter le preview</a>
  </div>`;
}

/** Leaderboard index.html auth slot · server-rendered to avoid login/register flash. */
function renderLeaderboardAuthArea(user) {
  return renderSiteHeaderAuth(user, 'leaderboard', { authAreaId: 'auth-area', authPending: !user });
}

/** Landing page auth · same layout as leaderboard (username above tabs). */
function renderLandingAuthNav(user, csrfInputHtml = '') {
  return renderSiteHeaderAuth(user, 'landing', {
    authAreaId: 'auth-area',
    authPending: !user,
    csrfInput: csrfInputHtml
  });
}

/** Shared page shells · keep footer width consistent across leaderboard, watchlist, player, etc. */
const SITE_CONTENT_SHELL = 'max-w-7xl mx-auto px-4 sm:px-6';
/** Default width for standalone content pages (legal, changelog, contact, …). Matches footer. */
const SITE_PAGE_SHELL = SITE_CONTENT_SHELL;
const SITE_NARROW_SHELL = 'max-w-2xl mx-auto px-4 sm:px-6';
const SITE_PROFILE_BETA_SHELL = SITE_CONTENT_SHELL;

const SITE_FOOTER_CSS = `
  .site-footer {
    margin-top: 3rem;
    padding: 2.5rem 0 2rem;
    border-top: 1px solid #27272a;
    font-size: 13px;
    line-height: 1.6;
  }
  .site-footer-shell {
    width: 100%;
  }
  .site-footer-inner {
    display: grid;
    gap: 2rem;
  }
  @media (min-width: 768px) {
    .site-footer-inner {
      grid-template-columns: minmax(0, 1.4fr) minmax(0, 2fr);
      gap: 2.5rem 3rem;
      align-items: start;
    }
  }
  .site-footer-logo {
    display: inline-block;
    font-size: 1.25rem;
    font-weight: 700;
    letter-spacing: -0.04em;
    color: #fafafa;
    text-decoration: none;
    transition: opacity 0.15s ease;
  }
  .site-footer-logo:hover { opacity: 0.88; }
  .site-footer-tagline {
    margin: 0.5rem 0 0;
    max-width: 22rem;
    color: #71717a;
  }
  .site-footer-grid {
    display: grid;
    gap: 1.5rem 2rem;
    grid-template-columns: repeat(auto-fit, minmax(9rem, 1fr));
  }
  .site-footer-col h3 {
    margin: 0 0 0.65rem;
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: #52525b;
  }
  .site-footer-col ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .site-footer-col li + li { margin-top: 0.45rem; }
  .site-footer-col a {
    color: #a1a1aa;
    text-decoration: none;
    transition: color 0.15s ease;
  }
  .site-footer-col a:hover { color: var(--guez-accent); }
  .site-footer-col a.site-footer-cta { color: #6ee7b7; }
  .site-footer-col a.site-footer-cta:hover { color: var(--guez-accent); }
  .site-footer-bottom {
    grid-column: 1 / -1;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 1rem 1.5rem;
    margin: 0;
    padding-top: 1.25rem;
    border-top: 1px solid #27272a;
  }
  .site-footer-meta {
    margin: 0;
    font-size: 11px;
    color: #52525b;
    letter-spacing: 0.02em;
  }
  .site-footer-lang {
    flex-shrink: 0;
  }
  .site-footer-meta a {
    color: #71717a;
    text-decoration: none;
    transition: color 0.15s ease;
  }
  .site-footer-meta a:hover { color: var(--guez-accent); }
  /* Guest News feature strip (under header) */
  .guest-news-banner {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.65rem;
    margin: 0 0 1rem;
    padding: 0.55rem 0.7rem;
    border: 1px solid rgba(139, 92, 246, 0.35);
    border-left: 3px solid #8b5cf6;
    background: linear-gradient(90deg, rgba(91, 33, 182, 0.16) 0%, rgba(9, 9, 11, 0.35) 60%);
    font-size: 0.8125rem;
    line-height: 1.4;
    color: #d4d4d8;
  }
  .guest-news-banner[hidden] { display: none !important; }
  .guest-news-banner__body {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.4rem 0.55rem;
    min-width: 0;
    flex: 1;
  }
  .guest-news-banner__badge {
    display: inline-flex;
    align-items: center;
    font-size: 0.65rem;
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    padding: 0.12rem 0.38rem;
    border: 1px solid rgba(167, 139, 250, 0.5);
    color: #ddd6fe;
    background: rgba(91, 33, 182, 0.25);
  }
  .guest-news-banner__logo {
    display: block;
    height: 0.95rem;
    width: auto;
    max-width: 4.25rem;
    object-fit: contain;
    flex-shrink: 0;
    opacity: 0.92;
  }
  .guest-news-banner__text {
    margin: 0;
    color: #d4d4d8;
  }
  .guest-news-banner__sep {
    margin: 0 0.2rem;
    color: #71717a;
  }
  .guest-news-banner__cta {
    color: #c4b5fd;
    font-weight: 600;
    text-decoration: none;
    white-space: nowrap;
  }
  .guest-news-banner__cta:hover { color: #ede9fe; text-decoration: underline; }
  .guest-news-banner__dismiss {
    flex-shrink: 0;
    border: 0;
    background: transparent;
    color: #71717a;
    font-size: 1.1rem;
    line-height: 1;
    cursor: pointer;
    padding: 0.15rem 0.35rem;
  }
  .guest-news-banner__dismiss:hover { color: #e4e4e7; }
`;

function renderSiteFooter(user = null) {
  const accountLinks = user
    ? `<li><a href="/profile" data-i18n="footer.profile">Profile</a></li>`
    : `<li><a href="/login" data-i18n="footer.login">Log in</a></li>
          <li><a href="/register" class="site-footer-cta" data-i18n="footer.signup">Sign up</a></li>`;

  return `<footer id="site-footer" class="site-footer" role="contentinfo">
    <div class="site-footer-inner">
      <div class="site-footer-brand">
        <a href="/" class="site-footer-logo">guez.io</a>
        <p class="site-footer-tagline" data-i18n="footer.tagline">French Mythic+ leaderboards on EU realms. Hourly updates, player lookup, and private watchlist tools.</p>
      </div>
      <div class="site-footer-grid">
        <div class="site-footer-col">
          <h3 data-i18n="footer.leaderboards">Leaderboards</h3>
          <ul>
            <li><a href="/" data-i18n="footer.leaderboard">Leaderboard</a></li>
          </ul>
        </div>
        <div class="site-footer-col">
          <h3 data-i18n="footer.tools">Tools</h3>
          <ul>
            <li><a href="/news" data-i18n="footer.news">News</a></li>
            <li><a href="/twitch" data-i18n="nav.twitch">Twitch</a></li>
            <li><a href="/discord" data-i18n="footer.discord">Discord</a></li>
            <li><a href="/links" data-i18n="footer.links">Links</a></li>
            <li><a href="/watchlist" data-i18n="footer.watchlist">Watchlist</a></li>
            <li><a href="/lfg" data-i18n="footer.availability">LFG</a></li>
          </ul>
        </div>
        <div class="site-footer-col">
          <h3 data-i18n="footer.contact">Contact</h3>
          <ul>
            <li><a href="/contact" data-i18n="footer.getInTouch">Get in touch</a></li>
          </ul>
        </div>
        <div class="site-footer-col">
          <h3 data-i18n="footer.legal">Legal</h3>
          <ul>
            <li><a href="/legal" data-i18n="footer.legalNotice">Legal notice</a></li>
            <li><a href="/privacy" data-i18n="footer.privacy">Privacy policy</a></li>
            <li><a href="/terms" data-i18n="footer.terms">Terms of use</a></li>
            <li><a href="/changelog" data-i18n="footer.changelog">Changelog</a></li>
          </ul>
        </div>
        <div class="site-footer-col">
          <h3 data-i18n="footer.account">Account</h3>
          <ul>
            ${accountLinks}
          </ul>
        </div>
        <div class="site-footer-bottom">
          <p class="site-footer-meta" data-i18n-html="footer.meta" data-i18n-vars='{"n":${footerSeasonNumber()}}'>Boards refresh hourly · Watchlist every 15 min · Season ${footerSeasonNumber()} of Midnight · Data via <a href="https://raider.io" target="_blank" rel="noopener noreferrer">Raider.io</a></p>
          <div class="site-footer-lang">${renderLangSwitcher()}</div>
        </div>
      </div>
    </div>
  </footer>
  <script src="/assets/footer-scroll.js?v=20261031scroll" defer></script>`;
}

/** Footer inside the standard wide shell · use when the page body is narrower (profile, contact) or outside the main column (player). */
function renderSiteFooterWrapped(user = null, shellClass = SITE_CONTENT_SHELL) {
  return `<div class="site-footer-shell ${shellClass}">\n${renderSiteFooter(user)}\n</div>`;
}

// 2026-10-24 : Rubik sur tous les onglets (prod). Une seule source pour la version : nav (via renderFooterScrollAssets)
// et le <head> streamé de /player (écran de chargement) l'utilisent. Voir assets/fonts/rubik-site.css.
function renderRubikSiteAssets() {
  return `<link rel="preload" href="/assets/fonts/rubik-latin-var.woff2?v=20261024r" as="font" type="font/woff2" crossorigin>
  <link rel="stylesheet" href="/assets/fonts/rubik-site.css?v=20261024p">
  <!-- Rail de lecture + guerrier en rotation (toutes les pages, 2026-10-24, rotation 4 personnages 2026-10-28) : assets/anim/guez-scroll.{css,js} + assets/anim/marquee/ -->
  <link rel="stylesheet" href="/assets/anim/guez-scroll.css?v=20261028d">
  <script src="/assets/anim/guez-scroll.js?v=20261028d" defer></script>`;
}

// { rubik: false } : appels deja precedes du lien Rubik dans le <head> (body de /player, /rio) -> pas de doublon.
function renderFooterScrollAssets({ rubik = true } = {}) {
  return `${rubik ? renderRubikSiteAssets() : ''}
  <link rel="stylesheet" href="/assets/footer-scroll.css?v=20261007accent">
  <link rel="stylesheet" href="/assets/i18n.css?v=20261007accent">
  <script src="/assets/i18n.js?v=20261202privacy" defer></script>
  <script src="/assets/guest-tagline.js?v=20260731news-banner" defer></script>
  <script src="/api/perf/rum.js?v=20261027" defer></script>`;
}

const SITE_FORM_CSS = `
  textarea,
  input:not([type="checkbox"]):not([type="radio"]):not([type="hidden"]):not([type="submit"]):not([type="button"]):not([type="reset"]):not([type="file"]):not([type="image"]):not([type="range"]):not([type="color"]) {
    resize: none !important;
  }
  textarea {
    overflow-y: auto;
    field-sizing: fixed;
  }
`;

const AUTH_LINK_CSS = `
  ${SITE_FORM_CSS}
  .auth-link { color: #a1a1aa; transition: color 0.1s ease; position: relative; }
  .auth-link:hover { color: var(--guez-accent); }
  .auth-link--stats { color: rgba(56, 189, 248, 0.9); }
  .auth-link--stats:hover { color: #7dd3fc; }
  .auth-link--streamers { color: rgba(196, 181, 253, 0.95); }
  .auth-link--streamers:hover { color: #ddd6fe; }
  .auth-link--audit { color: rgba(251, 113, 133, 0.92); }
  .auth-link--audit:hover { color: #fda4af; }
  .auth-link--admin { color: rgba(251, 191, 36, 0.9); }
  .auth-link--admin:hover { color: #fcd34d; }
  .auth-link--overview { color: rgba(251, 191, 36, 0.92); }
  .auth-link--overview:hover { color: #fcd34d; }
  .auth-link--news { color: rgba(244, 114, 182, 0.95); }
  .auth-link--news:hover { color: #f9a8d4; }
  .auth-link--discord { color: rgba(129, 140, 248, 0.95); }
  .auth-link--discord:hover { color: #a5b4fc; }
  .auth-link--users { color: rgba(56, 189, 248, 0.95); }
  .auth-link--users:hover { color: #7dd3fc; }
  .auth-link--messages { color: rgba(52, 211, 153, 0.92); }
  .auth-link--messages:hover { color: #6ee7b7; }
  .auth-link--preview { color: rgba(251, 146, 60, 0.95); }
  .auth-link--preview:hover { color: #fdba74; }
  .auth-link--rio { color: rgba(45, 212, 191, 0.92); }
  .auth-link--rio:hover { color: #5eead4; }
  .auth-link:after { content: ''; position: absolute; bottom: -1px; left: 0; width: 0; height: 1px; background: var(--guez-accent); transition: width 0.2s ease; }
  .auth-link--stats:after { background: rgba(56, 189, 248, 0.85); }
  .auth-link--streamers:after { background: rgba(167, 139, 250, 0.9); }
  .auth-link--audit:after { background: rgba(251, 113, 133, 0.85); }
  .auth-link--admin:after { background: rgba(251, 191, 36, 0.85); }
  .auth-link--overview:after { background: rgba(251, 191, 36, 0.85); }
  .auth-link--news:after { background: rgba(244, 114, 182, 0.9); }
  .auth-link--discord:after { background: rgba(129, 140, 248, 0.9); }
  .auth-link--users:after { background: rgba(56, 189, 248, 0.85); }
  .auth-link--messages:after { background: rgba(52, 211, 153, 0.85); }
  .auth-link--preview:after { background: rgba(251, 146, 60, 0.85); }
  .auth-link--rio:after { background: rgba(45, 212, 191, 0.85); }
  .auth-link:hover:after { width: 100%; }
  .auth-link--signup { color: rgba(52, 211, 153, 0.9); }
  .auth-link--signup:hover { color: var(--guez-accent); }
  .auth-link--signup:after { background: rgba(52, 211, 153, 0.85); }
  .guest-auth-header {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: flex-end;
    gap: 0.35rem 1.85rem;
  }
  .guest-auth-header__nav,
  .guest-auth-header__account {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
  }
  .guest-auth-header__nav { opacity: 0.92; }
  .auth-signup-cta { display: inline-flex; align-items: center; min-height: 1.25em; vertical-align: bottom; }
  .auth-signup-cta .slot-text { font-weight: inherit; }
  .pwa-refresh-btn { display: none !important; }
  @media (max-width: 767px) {
    html.pwa-standalone .pwa-refresh-btn { display: inline-flex !important; }
  }
`;

module.exports = {
  FAVICON_LINK,
  renderFaviconLink,
  renderFaviconLinkFromRequest,
  renderSocialMeta,
  renderDefaultSocialMeta,
  absoluteUrl,
  requestOrigin,
  SITE_ICON_PNG,
  SITE_ICON_SVG,
  SITE_ICON_URL,
  SITE_LOGO_CSS,
  SITE_FOOTER_CSS,
  SITE_CONTENT_SHELL,
  SITE_PAGE_SHELL,
  SITE_NARROW_SHELL,
  SITE_PROFILE_BETA_SHELL,
  renderSiteFooter,
  renderSiteFooterWrapped,
  renderFooterScrollAssets,
  renderRubikSiteAssets,
  ACTIVITY_NOTIFICATIONS_CSS,
  renderActivityNotificationsMount,
  renderPrivateMessageNotificationsMount,
  renderAuthToolbarRow,
  isVerifiedUser,
  renderPwaRefreshButton,
  renderPwaRefreshAssets,
  renderSiteAnalyticsAssets,
  renderActivityNotificationsAssets,
  renderSiteLogo,
  avatarUrl,
  escapeHtml,
  userAvatarHtml,
  userIdentityHtml,
  isAdmin,
  renderNavTabs,
  renderAuthHeader,
  renderGuestAuthHeader,
  renderGuestTagline,
  renderGuestSignupLink,
  renderUserOnlyDemoBanner,
  renderWclMaintenanceBanner,
  renderLangSwitcher,
  SITE_CONTENT_PAGE,
  buildClientAuthUser,
  renderClientAuthScript,
  renderSitePageHead,
  renderSiteHeader,
  renderGuezioNavRail,
  renderSiteHeaderAuth,
  renderLeaderboardAuthArea,
  renderLandingAuthNav,
  AUTH_LINK_CSS,
  SITE_FORM_CSS,
  ADMIN_TOOLS_CSS,
  renderAdminToolsNav
};