/**
 * Admin-editable site access: VIP / FDP Twitch lists + feature audiences.
 * Store: data/site-access.json (chmod 600). Changes apply on next request (mtime cache).
 */

const fs = require('fs');
const path = require('path');

const STORE_PATH = path.join(__dirname, '../data/site-access.json');
const MAX_SPOTLIGHT = 20;

const AUDIENCES = ['public', 'guest', 'logged_in', 'guezio', 'admin'];

const AUDIENCE_LABELS = {
  public: 'Tout le monde',
  guest: 'Non connectés',
  logged_in: 'Users connectés',
  guezio: 'guezio',
  admin: 'Admin'
};

const DEFAULT_VIPS = [];

const DEFAULT_FDPS = [];

/**
 * Catalog of pages / features and who can see them.
 * locked: true = inventory only (code gate, not overridable from /admin).
 * allowed: audiences the admin dropdown may pick.
 */
const FEATURE_CATALOG = [
  {
    id: 'leaderboard',
    title: 'Classements',
    path: '/',
    audience: 'public',
    locked: true,
    group: 'public',
    note: 'Page d’accueil, boards, marquee Twitch.'
  },
  {
    id: 'news',
    title: 'News Wowhead FR',
    path: '/news',
    audience: 'public',
    locked: true,
    group: 'public',
    note: 'Liste + articles. Invités et comptes.'
  },
  {
    id: 'player_page',
    title: 'Fiche joueur',
    path: '/player/:realm/:name',
    audience: 'public',
    locked: true,
    group: 'public',
    note: 'Profil Rio public. Le panneau WCL est une ligne à part.'
  },
  {
    id: 'links',
    title: 'Liens utiles',
    path: '/links',
    audience: 'public',
    locked: true,
    group: 'public',
    note: 'Raccourcis Wowhead, Rio, WCL, etc.'
  },
  {
    id: 'changelog',
    title: 'Changelog',
    path: '/changelog',
    audience: 'public',
    locked: true,
    group: 'public'
  },
  {
    id: 'contact',
    title: 'Contact',
    path: '/contact',
    audience: 'public',
    locked: true,
    group: 'public'
  },
  {
    id: 'legal',
    title: 'Pages légales',
    path: '/legal',
    audience: 'public',
    locked: true,
    group: 'public'
  },
  {
    id: 'vip_cards',
    title: 'Cartes VIP Twitch',
    path: '/',
    audience: 'public',
    locked: true,
    group: 'public',
    note: 'Visibles dès qu’un handle VIP est live. La liste se gère dans VIP ci-dessus.'
  },
  {
    id: 'guest_welcome',
    title: 'Popup welcome (1re visite)',
    path: '/',
    audience: 'guest',
    locked: true,
    group: 'guest',
    note: 'Jamais montrée aux comptes connectés.'
  },
  {
    id: 'guest_tagline',
    title: 'Tagline header invité',
    path: '/',
    audience: 'guest',
    locked: true,
    group: 'guest'
  },
  {
    id: 'guest_news_banner',
    title: 'Bandeau news invités',
    path: '/',
    audience: 'guest',
    locked: true,
    group: 'guest'
  },
  {
    id: 'login',
    title: 'Connexion',
    path: '/login',
    audience: 'guest',
    locked: true,
    group: 'guest'
  },
  {
    id: 'register',
    title: 'Inscription',
    path: '/register',
    audience: 'guest',
    locked: true,
    group: 'guest'
  },
  {
    id: 'watchlist',
    title: 'Watchlist',
    path: '/watchlist',
    audience: 'logged_in',
    locked: true,
    group: 'logged_in',
    note: 'Besoin d’un compte (personnages suivis).'
  },
  {
    id: 'lfg',
    title: 'LFG',
    path: '/lfg',
    audience: 'logged_in',
    locked: true,
    group: 'logged_in'
  },
  {
    id: 'messages',
    title: 'Messages privés',
    path: '/messages',
    audience: 'logged_in',
    locked: true,
    group: 'logged_in'
  },
  {
    id: 'profile',
    title: 'Profil compte',
    path: '/profile',
    audience: 'logged_in',
    locked: true,
    group: 'logged_in'
  },
  {
    id: 'favorites',
    title: 'Favoris boards',
    path: '/',
    audience: 'logged_in',
    locked: true,
    group: 'logged_in'
  },
  {
    id: 'push',
    title: 'Notifications push',
    path: '/profile',
    audience: 'logged_in',
    locked: true,
    group: 'logged_in'
  },
  {
    id: 'battlenet',
    title: 'Lien Battle.net',
    path: '/profile/battlenet',
    audience: 'logged_in',
    locked: true,
    group: 'logged_in'
  },
  {
    id: 'player_wcl_panel',
    title: 'Panneau Timed Keys / WCL',
    path: '/player/:realm/:name',
    audience: 'logged_in',
    locked: false,
    allowed: ['logged_in', 'guezio', 'public'],
    group: 'logged_in',
    note: 'Public = les invités voient aussi le panneau (consomme du quota WCL).'
  },
  {
    id: 'player_wcl_metrics',
    title: 'Métriques WCL live',
    path: '/player/:realm/:name',
    audience: 'logged_in',
    locked: false,
    allowed: ['logged_in', 'guezio', 'public'],
    group: 'logged_in',
    note: 'DPS, Deaths, Def %. Même caution quota si public.'
  },
  {
    id: 'fdp_spotlight',
    title: 'Encadré FDP Twitch',
    path: '/',
    audience: 'guezio',
    locked: false,
    allowed: ['guezio', 'logged_in', 'public'],
    group: 'guezio',
    note: 'Carte rouge sous la recherche. La liste des handles se gère dans FDP ci-dessus.'
  },
  {
    id: 'rio_lookup',
    title: 'Lookup Raider.io',
    path: '/rio',
    audience: 'guezio',
    locked: false,
    allowed: ['guezio', 'logged_in', 'public', 'admin'],
    group: 'guezio'
  },
  {
    id: 'roadmap',
    title: 'Roadmap',
    path: '/roadmap',
    audience: 'guezio',
    locked: false,
    allowed: ['guezio', 'logged_in', 'admin'],
    group: 'guezio'
  },
  {
    id: 'welcome_preview',
    title: 'Preview welcome',
    path: '/welcome',
    audience: 'guezio',
    locked: false,
    allowed: ['guezio', 'logged_in', 'admin'],
    group: 'guezio',
    note: 'Page /welcome + forcer la popup sur le leaderboard.'
  },
  {
    id: 's2_preview',
    title: 'Preview saison /s2',
    path: '/s2',
    audience: 'guezio',
    locked: false,
    allowed: ['guezio', 'logged_in', 'admin'],
    group: 'guezio',
    note: 'Inutile tant que S2 est déjà la saison live (redirige vers /).'
  },
  {
    id: 'internal_demos',
    title: 'Maquettes internes',
    path: '/cloche',
    audience: 'guezio',
    locked: false,
    allowed: ['guezio', 'admin'],
    group: 'guezio',
    note: '/cloche, /cloche-player, variantes UI, VIP streamers, Twitch view, pub extension.'
  },
  {
    id: 'wcl_bench',
    title: 'WCL bench',
    path: '/wcl-bench',
    audience: 'logged_in',
    locked: false,
    allowed: ['logged_in', 'guezio', 'admin'],
    group: 'guezio',
    note: 'Host bench seulement (souvent test.guez.io).'
  },
  {
    id: 'wcl_health_audit',
    title: 'Audit santé WCL',
    path: '/api/wcl-health/audit',
    audience: 'guezio',
    locked: false,
    allowed: ['guezio', 'admin'],
    group: 'guezio'
  },
  {
    id: 'player_wcl_timer',
    title: 'Timer WCL extra /player',
    path: '/player/:realm/:name',
    audience: 'guezio',
    locked: true,
    group: 'guezio',
    note: 'Compteur interne sur la fiche joueur.'
  },
  {
    id: 'admin',
    title: 'Admin',
    path: '/admin',
    audience: 'admin',
    locked: true,
    group: 'admin',
    note: 'Toujours le compte admin (guezio). Non ouvrable au public.'
  },
  {
    id: 'audit',
    title: 'Audit sécu',
    path: '/audit',
    audience: 'admin',
    locked: true,
    group: 'admin'
  },
  {
    id: 'stats',
    title: 'Stats visites',
    path: '/stats',
    audience: 'admin',
    locked: true,
    group: 'admin'
  }
];

const FEATURE_BY_ID = Object.fromEntries(FEATURE_CATALOG.map((f) => [f.id, f]));

let cache = { mtimeMs: -1, data: null };

const {
  isGuezioUser,
  isAdminUser
} = require('./admin-auth');

function userMeetsAudience(user, audience) {
  switch (audience) {
    case 'public':
      return true;
    case 'guest':
      return !user?.id;
    case 'logged_in':
      return Boolean(user?.id);
    case 'guezio':
      return isGuezioUser(user);
    case 'admin':
      return isAdminUser(user);
    default:
      return false;
  }
}

function parseTwitchHandle(raw) {
  let s = String(raw || '').trim();
  s = s.replace(/^https?:\/\/(www\.)?twitch\.tv\//i, '');
  s = s.replace(/^@/, '');
  s = s.split(/[/?#]/)[0].trim().toLowerCase();
  if (!/^[a-z0-9_]{3,25}$/.test(s)) return null;
  return s;
}

function parseCharacterName(raw) {
  const s = String(raw || '').trim().slice(0, 24);
  return s;
}

function parseRealmSlug(raw) {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/['’]/g, '')
    .slice(0, 40);
}

function isVipPlayer({ name, realm, realmSlug, twitchHandle } = {}) {
  const vips = loadStore().vips || [];
  if (!vips.length) return false;
  const handle = parseTwitchHandle(twitchHandle);
  if (handle && vips.some((row) => row.handle === handle)) return true;
  const n = String(name || '').trim().toLowerCase();
  const r = parseRealmSlug(realmSlug || realm);
  if (!n || !r) return false;
  return vips.some((row) => {
    const rowName = String(row?.name || '').trim().toLowerCase();
    const rowRealm = parseRealmSlug(row?.realm);
    return Boolean(rowName && rowRealm && n === rowName && r === rowRealm);
  });
}

function normalizeEntry(raw, { requireHandle = true } = {}) {
  const handle = parseTwitchHandle(raw?.handle);
  if (requireHandle && !handle) return null;
  return {
    handle: handle || '',
    name: parseCharacterName(raw?.name),
    realm: parseRealmSlug(raw?.realm)
  };
}

function dedupeEntries(list) {
  const out = [];
  const seen = new Set();
  for (const raw of list || []) {
    const entry = normalizeEntry(raw);
    if (!entry) continue;
    if (seen.has(entry.handle)) continue;
    seen.add(entry.handle);
    out.push(entry);
    if (out.length >= MAX_SPOTLIGHT) break;
  }
  return out;
}

function defaultFeaturesMap() {
  const features = {};
  for (const f of FEATURE_CATALOG) {
    if (!f.locked) features[f.id] = f.audience;
  }
  return features;
}

function emptyStore() {
  return {
    updatedAt: null,
    updatedBy: null,
    vips: DEFAULT_VIPS.map((v) => ({ ...v })),
    fdps: DEFAULT_FDPS.map((v) => ({ ...v })),
    features: defaultFeaturesMap()
  };
}

function sanitizeFeatures(raw) {
  const out = defaultFeaturesMap();
  const src = raw && typeof raw === 'object' ? raw : {};
  for (const f of FEATURE_CATALOG) {
    if (f.locked) continue;
    const value = src[f.id];
    const allowed = f.allowed || [f.audience];
    if (AUDIENCES.includes(value) && allowed.includes(value)) {
      out[f.id] = value;
    }
  }
  return out;
}

function normalizeStore(raw) {
  const base = emptyStore();
  if (!raw || typeof raw !== 'object') return base;
  return {
    updatedAt: raw.updatedAt || null,
    updatedBy: raw.updatedBy || null,
    vips: Array.isArray(raw.vips) ? dedupeEntries(raw.vips) : base.vips,
    fdps: Array.isArray(raw.fdps) ? dedupeEntries(raw.fdps) : base.fdps,
    features: sanitizeFeatures(raw.features)
  };
}

function loadStore() {
  try {
    if (!fs.existsSync(STORE_PATH)) {
      cache = { mtimeMs: 0, data: emptyStore() };
      return cache.data;
    }
    const st = fs.statSync(STORE_PATH);
    if (cache.data && cache.mtimeMs === st.mtimeMs) return cache.data;
    const parsed = JSON.parse(fs.readFileSync(STORE_PATH, 'utf8'));
    const data = normalizeStore(parsed);
    cache = { mtimeMs: st.mtimeMs, data };
    return data;
  } catch {
    cache = { mtimeMs: 0, data: emptyStore() };
    return cache.data;
  }
}

function saveStore(store, { username } = {}) {
  const dir = path.dirname(STORE_PATH);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const payload = {
    updatedAt: new Date().toISOString(),
    updatedBy: username ? String(username).slice(0, 40) : null,
    vips: dedupeEntries(store.vips),
    fdps: dedupeEntries(store.fdps),
    features: sanitizeFeatures(store.features)
  };
  if (!payload.vips.length) payload.vips = [];
  if (!payload.fdps.length) payload.fdps = [];
  const tmp = `${STORE_PATH}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(payload, null, 2)}\n`, { mode: 0o660 });
  fs.renameSync(tmp, STORE_PATH);
  try {
    fs.chmodSync(STORE_PATH, 0o660);
  } catch { /* ignore */ }
  cache = { mtimeMs: -1, data: null };
  return loadStore();
}

function getFeatureAudience(featureId) {
  const meta = FEATURE_BY_ID[featureId];
  if (!meta) return 'admin';
  if (meta.locked) return meta.audience;
  const store = loadStore();
  return store.features[featureId] || meta.audience;
}

function userCanAccess(user, featureId) {
  return userMeetsAudience(user, getFeatureAudience(featureId));
}

function resolveRequestUser(req) {
  if (req?.fullUser?.id) return req.fullUser;
  const db = require('../server/db');
  if (req?.user?.id) {
    const row = db.getUserById(req.user.id);
    if (row) {
      req.fullUser = row;
      return row;
    }
    return req.user;
  }
  const { readSessionId } = require('../server/session-cookie');
  const auth = require('../server/auth');
  const sessionId = readSessionId(req);
  const sessionUser = auth.getUserFromSession(sessionId);
  if (!sessionUser) return null;
  req.user = sessionUser;
  const row = db.getUserById(sessionUser.id);
  req.fullUser = row || sessionUser;
  return req.fullUser;
}

function featureGate(featureId, { json = false } = {}) {
  return (req, res, next) => {
    const user = resolveRequestUser(req);
    if (userCanAccess(user, featureId)) return next();
    const audience = getFeatureAudience(featureId);
    if (!user && (audience === 'logged_in' || audience === 'guezio' || audience === 'admin')) {
      if (json) return res.status(401).json({ error: 'Unauthorized' });
      return res.redirect('/login?error=Please+log+in+to+continue');
    }
    if (json) return res.status(404).json({ error: 'Not found' });
    return res.status(404).end();
  };
}

function clientSiteAccessPayload() {
  const store = loadStore();
  return {
    vips: store.vips,
    fdps: store.fdps,
    features: {
      fdp_spotlight: getFeatureAudience('fdp_spotlight')
    }
  };
}

function addSpotlightEntry(kind, input, { username } = {}) {
  const entry = normalizeEntry(input);
  if (!entry) throw new Error('Handle Twitch invalide (3 à 25 lettres, chiffres ou _).');
  const store = loadStore();
  const key = kind === 'fdp' ? 'fdps' : 'vips';
  const list = store[key];
  if (list.some((row) => row.handle === entry.handle)) {
    throw new Error('Ce handle est déjà dans la liste.');
  }
  if (list.length >= MAX_SPOTLIGHT) {
    throw new Error(`Maximum ${MAX_SPOTLIGHT} handles.`);
  }
  store[key] = [...list, entry];
  return saveStore(store, { username });
}

function removeSpotlightEntry(kind, handle, { username } = {}) {
  const want = parseTwitchHandle(handle);
  if (!want) throw new Error('Handle Twitch invalide.');
  const store = loadStore();
  const key = kind === 'fdp' ? 'fdps' : 'vips';
  const next = store[key].filter((row) => row.handle !== want);
  if (next.length === store[key].length) throw new Error('Handle introuvable.');
  store[key] = next;
  return saveStore(store, { username });
}

function setFeatureAudiences(updates, { username } = {}) {
  const store = loadStore();
  const features = { ...store.features };
  const src = updates && typeof updates === 'object' ? updates : {};
  for (const f of FEATURE_CATALOG) {
    if (f.locked) continue;
    if (!Object.prototype.hasOwnProperty.call(src, f.id)) continue;
    const value = src[f.id];
    const allowed = f.allowed || [f.audience];
    if (!AUDIENCES.includes(value) || !allowed.includes(value)) {
      throw new Error(`Audience invalide pour ${f.title}.`);
    }
    features[f.id] = value;
  }
  store.features = features;
  return saveStore(store, { username });
}

function resetSpotlightsToDefaults({ username } = {}) {
  const store = loadStore();
  store.vips = DEFAULT_VIPS.map((v) => ({ ...v }));
  store.fdps = DEFAULT_FDPS.map((v) => ({ ...v }));
  return saveStore(store, { username });
}

function groupedCatalog() {
  const store = loadStore();
  const groups = [
    { id: 'public', title: 'Tout le monde (connectés et non connectés)' },
    { id: 'guest', title: 'Non connectés seulement' },
    { id: 'logged_in', title: 'Users connectés' },
    { id: 'guezio', title: 'Réservé guezio (sauf override)' },
    { id: 'admin', title: 'Admin seulement' }
  ];
  const items = FEATURE_CATALOG.map((f) => ({
    ...f,
    current: f.locked ? f.audience : (store.features[f.id] || f.audience)
  }));
  return groups.map((g) => ({
    ...g,
    items: items.filter((f) => f.current === g.id)
  }));
}

module.exports = {
  STORE_PATH,
  AUDIENCES,
  AUDIENCE_LABELS,
  FEATURE_CATALOG,
  DEFAULT_VIPS,
  DEFAULT_FDPS,
  loadStore,
  saveStore,
  getFeatureAudience,
  userCanAccess,
  userMeetsAudience,
  isGuezioUser,
  isAdminUser,
  featureGate,
  resolveRequestUser,
  clientSiteAccessPayload,
  addSpotlightEntry,
  removeSpotlightEntry,
  setFeatureAudiences,
  resetSpotlightsToDefaults,
  groupedCatalog,
  parseTwitchHandle,
  parseRealmSlug,
  isVipPlayer
};
