/**
 * 2026-10-08 : /admin → section « Notifications push » (préférences push de l'admin).
 *
 * - Catégories : lib/admin-push-prefs.js (stockage data/admin-push-prefs.json, par compte admin).
 * - Routes (requireAuth + requireAdmin, CSRF global via _csrf comme le reste de /admin) :
 *     POST /admin/push/prefs  category, enabled=1|0   → JSON (fetch) ou redirection /admin#overview-push
 *     POST /admin/push/test                         → push test vers les SEULS appareils de l'admin connecté
 * - Appareils : lignes push_subscriptions de l'admin (fournisseur + date). L'endpoint n'est jamais
 *   envoyé au navigateur : seulement un hash court, comparé côté client pour repérer « cet appareil ».
 * - Client : assets/admin-push.js (pas de script inline). Textes FR/EN : assets/i18n.js (adminPush.*).
 */

const crypto = require('crypto');
const { escapeHtml } = require('./nav');
const { localTimeTag } = require('../lib/datetime-markup');
const {
  ADMIN_PUSH_CATEGORIES,
  getAdminPushPrefs,
  setAdminPushPref
} = require('../lib/admin-push-prefs');

const ADMIN_PUSH_JS_VERSION = '20261008push1';

function endpointHash(endpoint) {
  return crypto.createHash('sha256').update(String(endpoint || '')).digest('hex').slice(0, 16);
}

function providerForHost(host) {
  const h = String(host || '').toLowerCase();
  if (h.endsWith('push.apple.com')) return { key: 'apple', label: 'Apple · Safari (iPhone, iPad, Mac)' };
  if (h === 'fcm.googleapis.com' || h === 'android.googleapis.com') return { key: 'google', label: 'Google · Chrome / Android' };
  if (h.endsWith('push.services.mozilla.com')) return { key: 'mozilla', label: 'Mozilla · Firefox' };
  if (h.endsWith('notify.windows.com')) return { key: 'windows', label: 'Microsoft · Edge / Windows' };
  return { key: 'other', label: h || '?' };
}

function listAdminDevices(db, userId) {
  let rows = [];
  try {
    // Lecture seule (date d'ajout) ; repli sur le helper existant si la connexion brute manque.
    rows = db.db && typeof db.db.prepare === 'function'
      ? db.db.prepare('SELECT id, endpoint, created_at FROM push_subscriptions WHERE user_id = ? ORDER BY created_at DESC, id DESC').all(userId)
      : db.getPushSubscriptions(userId);
  } catch {
    rows = [];
  }
  const seen = new Set();
  const out = [];
  for (const row of rows) {
    let endpoint = row.endpoint || '';
    if (!endpoint && row.subscription_json) {
      try { endpoint = JSON.parse(row.subscription_json).endpoint || ''; } catch { endpoint = ''; }
    }
    if (!endpoint || seen.has(endpoint)) continue;
    seen.add(endpoint);
    let host = '';
    try { host = new URL(endpoint).host; } catch { host = ''; }
    out.push({ id: row.id, hash: endpointHash(endpoint), provider: providerForHost(host), createdAt: row.created_at || null });
  }
  return out;
}

function readSiteSettings(db, userId) {
  const u = db.getUserById(userId) || {};
  return {
    notify_watchlist: u.notify_watchlist !== 0,
    notify_news: Number(u.notify_news) === 1
  };
}

function i18n(key, text, tag = 'span', attrs = '') {
  return `<${tag} data-i18n="${escapeHtml(key)}"${attrs ? ` ${attrs}` : ''}>${escapeHtml(text)}</${tag}>`;
}

const REQUIRES_COPY = {
  notify_watchlist: { href: '/watchlist', text: 'Pas envoyé pour l’instant : l’alerte watchlist est coupée sur /watchlist (cloche + push).' },
  notify_news: { href: '/news', text: 'Pas envoyé pour l’instant : l’alerte News est coupée sur /news (cloche + push).' }
};

function renderCategoryRow(cat, on, csrfInput, site) {
  const blocked = cat.requires && !site[cat.requires];
  const req = blocked ? REQUIRES_COPY[cat.requires] : null;
  return `<form method="post" action="/admin/push/prefs" class="admin-push-row${on ? ' is-on' : ''}${blocked ? ' is-blocked' : ''}" data-admin-push-form data-category="${escapeHtml(cat.id)}">
      ${csrfInput}
      <input type="hidden" name="category" value="${escapeHtml(cat.id)}">
      <div class="admin-push-row__text">
        ${i18n(`adminPush.cat.${cat.id}.label`, cat.label, 'span', 'class="admin-push-row__label"')}
        ${i18n(`adminPush.cat.${cat.id}.hint`, cat.hint, 'span', 'class="admin-push-row__hint"')}
        ${req ? `<a href="${req.href}" class="admin-push-row__warn" data-i18n="adminPush.requires.${cat.requires}">${escapeHtml(req.text)}</a>` : ''}
      </div>
      <button type="submit" name="enabled" value="${on ? '0' : '1'}" class="admin-push-switch" role="switch" aria-checked="${on ? 'true' : 'false'}" data-admin-push-switch>
        <span class="admin-push-switch__track" aria-hidden="true"><span class="admin-push-switch__knob"></span></span>
        <span class="admin-push-switch__state" data-i18n="${on ? 'adminPush.on' : 'adminPush.off'}">${on ? 'Activé' : 'Désactivé'}</span>
      </button>
    </form>`;
}

function renderDevices(devices) {
  if (!devices.length) {
    return `<p class="admin-push-devices__empty" data-i18n="adminPush.devices.none">Aucun appareil enregistré pour ton compte.</p>`;
  }
  return `<ul class="admin-push-devices__list">${devices.map((d) => `<li class="admin-push-device" data-endpoint-hash="${escapeHtml(d.hash)}">
      <span class="admin-push-device__icon admin-push-device__icon--${escapeHtml(d.provider.key)}" aria-hidden="true"><i class="fa-solid ${d.provider.key === 'apple' ? 'fa-mobile-screen' : d.provider.key === 'google' ? 'fa-mobile-screen-button' : 'fa-display'}"></i></span>
      <span class="admin-push-device__main">
        <span class="admin-push-device__label">${escapeHtml(d.provider.label)}</span>
        <span class="admin-push-device__meta"><span data-i18n="adminPush.devices.added">Ajouté le</span> ${d.createdAt ? localTimeTag(d.createdAt) : '…'}</span>
      </span>
      <span class="admin-push-device__this" hidden data-i18n="adminPush.devices.this">Cet appareil</span>
    </li>`).join('')}</ul>`;
}

/** Section HTML (même structure que renderAdminSection, avec titres traduits). */
function renderAdminPushSection(db, adminUser, { csrfInput = '' } = {}) {
  const prefs = getAdminPushPrefs(adminUser.id);
  const site = readSiteSettings(db, adminUser.id);
  const devices = listAdminDevices(db, adminUser.id);
  const activeCount = ADMIN_PUSH_CATEGORIES.filter((c) => prefs[c.id] && !(c.requires && !site[c.requires])).length;
  const subtitleVars = escapeHtml(JSON.stringify({ n: activeCount, total: ADMIN_PUSH_CATEGORIES.length, d: devices.length }));
  return `<section class="admin-section admin-push" id="overview-push" data-admin-section="overview-push" data-open="1">
    <div class="admin-section__head flex flex-wrap items-center justify-between gap-3">
      <button type="button" class="admin-section__toggle flex items-center gap-2.5 text-left min-w-0 flex-1" data-admin-section-toggle aria-expanded="true">
        <span class="admin-section__chevron text-zinc-500 text-[0.65rem] leading-none" aria-hidden="true">▼</span>
        <span class="min-w-0">
          <span class="admin-section__title text-lg font-semibold text-zinc-100" data-i18n="adminPush.title">Notifications push</span>
          <span class="admin-section__subtitle block text-sm text-zinc-500 mt-0.5 font-normal" data-i18n="adminPush.subtitle" data-i18n-vars="${subtitleVars}">${activeCount}/${ADMIN_PUSH_CATEGORIES.length} catégories actives · ${devices.length} appareil(s)</span>
        </span>
      </button>
    </div>
    <div class="admin-section__body">
      <div class="admin-push__grid">
        <div class="admin-push__col">
          <p class="admin-push__intro" data-i18n="adminPush.intro">Choisis, par catégorie, les notifications push qui arrivent sur tes appareils. Seul ton compte admin est concerné : les autres utilisateurs reçoivent les leurs comme avant.</p>
          <h3 class="admin-push__h" data-i18n="adminPush.categories">Catégories</h3>
          <div class="admin-push__rows">
            ${ADMIN_PUSH_CATEGORIES.map((c) => renderCategoryRow(c, prefs[c.id], csrfInput, site)).join('')}
          </div>
          <p class="admin-push__msg" data-admin-push-msg role="status" aria-live="polite" hidden></p>
        </div>
        <div class="admin-push__col">
          <h3 class="admin-push__h" data-i18n="adminPush.device.title">Cet appareil</h3>
          <div class="admin-push-device-status" data-admin-push-status data-state="unknown">
            <span class="admin-push-device-status__dot" aria-hidden="true"></span>
            <span data-admin-push-status-text data-i18n="adminPush.device.checking">Vérification…</span>
          </div>
          <div class="admin-push__actions">
            <button type="button" class="admin-push-btn admin-push-btn--primary" data-admin-push-enable hidden data-i18n="adminPush.device.enable">Activer sur cet appareil</button>
            <button type="button" class="admin-push-btn" data-admin-push-disable hidden data-i18n="adminPush.device.disable">Retirer cet appareil</button>
            <form method="post" action="/admin/push/test" class="admin-push__test" data-admin-push-test-form>
              ${csrfInput}
              <button type="submit" class="admin-push-btn" data-admin-push-test${devices.length ? '' : ' disabled'} data-i18n="adminPush.test">Envoyer un test</button>
            </form>
          </div>
          <p class="admin-push__note" data-i18n="adminPush.testNote">Le test part uniquement sur tes appareils.</p>
          <p class="admin-push__note" data-i18n="adminPush.iosHint">iPhone : ajoute guez.io à l’écran d’accueil (Safari → Partager → Sur l’écran d’accueil), ouvre-le depuis l’icône, puis active cet appareil ici.</p>
          <h3 class="admin-push__h admin-push__h--devices"><span data-i18n="adminPush.devices.title">Appareils enregistrés</span> <span class="admin-push__count">${devices.length}</span></h3>
          ${renderDevices(devices)}
        </div>
      </div>
    </div>
  </section>
  <script src="/assets/admin-push.js?v=${ADMIN_PUSH_JS_VERSION}" defer></script>`;
}

const ADMIN_PUSH_CSS = `
  .admin-push .admin-section__body { background: #0e0e10; }
  .admin-push__grid { display: grid; grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr); gap: 1.25rem; }
  .admin-push__col { min-width: 0; }
  .admin-push__intro { margin: 0 0 0.85rem; font-size: 0.8125rem; line-height: 1.5; color: #a1a1aa; }
  .admin-push__h { margin: 0 0 0.5rem; font-size: 0.6875rem; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: #8a8a8f; }
  .admin-push__h--devices { margin-top: 1.1rem; display: flex; align-items: center; gap: 0.4rem; }
  .admin-push__count { font-variant-numeric: tabular-nums; color: #f0f0f0; }
  .admin-push__rows { border: 1px solid #1a1a1e; }
  .admin-push-row { display: flex; align-items: center; gap: 0.85rem; padding: 0.7rem 0.8rem; margin: 0; border-bottom: 1px solid #1a1a1e; background: #0e0e10; }
  .admin-push-row:last-child { border-bottom: 0; }
  .admin-push-row__text { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 0.15rem; }
  .admin-push-row__label { font-size: 0.875rem; font-weight: 600; color: #f0f0f0; }
  .admin-push-row__hint { font-size: 0.75rem; line-height: 1.4; color: #8a8a8f; }
  .admin-push-row__warn { font-size: 0.72rem; line-height: 1.4; color: #ff8000; text-decoration: none; }
  .admin-push-row__warn:hover { text-decoration: underline; }
  .admin-push-switch { flex: 0 0 auto; display: inline-flex; align-items: center; gap: 0.5rem; padding: 0.3rem 0; background: transparent; border: 0; color: #8a8a8f; cursor: pointer; font-size: 0.72rem; min-height: 44px; }
  .admin-push-switch__track { position: relative; width: 38px; height: 20px; border: 1px solid #3a3a40; background: #16161a; transition: background .15s ease, border-color .15s ease; }
  .admin-push-switch__knob { position: absolute; top: 3px; left: 3px; width: 12px; height: 12px; background: #8a8a8f; transition: transform .15s ease, background .15s ease; }
  .admin-push-switch__state { min-width: 4.6rem; text-align: left; }
  .admin-push-row.is-on .admin-push-switch { color: #f0f0f0; }
  .admin-push-row.is-on .admin-push-switch__track { background: rgba(255, 128, 0, 0.18); border-color: #ff8000; }
  .admin-push-row.is-on .admin-push-switch__knob { transform: translateX(18px); background: #ff8000; }
  .admin-push-switch:hover .admin-push-switch__track { border-color: #ff8000; }
  .admin-push-switch:focus-visible { outline: 1px solid #ff8000; outline-offset: 2px; }
  .admin-push-switch[disabled] { opacity: .55; cursor: wait; }
  .admin-push-row.is-blocked .admin-push-row__label { color: #c4c4c8; }
  .admin-push__msg { margin: 0.6rem 0 0; font-size: 0.75rem; color: #a1a1aa; }
  .admin-push__msg.is-err { color: #fca5a5; }
  .admin-push-device-status { display: flex; align-items: center; gap: 0.5rem; padding: 0.6rem 0.75rem; border: 1px solid #1a1a1e; background: #0e0e10; font-size: 0.8125rem; color: #d4d4d8; }
  .admin-push-device-status__dot { width: 8px; height: 8px; background: #52525b; flex: 0 0 auto; }
  .admin-push-device-status[data-state="on"] .admin-push-device-status__dot { background: #ff8000; }
  .admin-push-device-status[data-state="denied"] .admin-push-device-status__dot,
  .admin-push-device-status[data-state="unsupported"] .admin-push-device-status__dot { background: #f87171; }
  .admin-push__actions { display: flex; flex-wrap: wrap; gap: 0.5rem; margin: 0.65rem 0 0.5rem; }
  .admin-push__test { margin: 0; display: contents; }
  .admin-push-btn { padding: 0.5rem 0.8rem; min-height: 38px; font-size: 0.78rem; border: 1px solid #3a3a40; background: transparent; color: #d4d4d8; cursor: pointer; border-radius: 0; }
  .admin-push-btn:hover:not([disabled]) { border-color: #ff8000; color: #ff8000; }
  .admin-push-btn--primary { border-color: #ff8000; color: #ff8000; }
  .admin-push-btn--primary:hover:not([disabled]) { background: rgba(255, 128, 0, 0.12); }
  .admin-push-btn[disabled] { opacity: .45; cursor: not-allowed; }
  .admin-push__note { margin: 0.3rem 0 0; font-size: 0.72rem; line-height: 1.45; color: #71717a; }
  .admin-push-devices__list { list-style: none; margin: 0; padding: 0; border: 1px solid #1a1a1e; }
  .admin-push-device { display: flex; align-items: center; gap: 0.65rem; padding: 0.55rem 0.75rem; border-bottom: 1px solid #1a1a1e; background: #0e0e10; }
  .admin-push-device:last-child { border-bottom: 0; }
  .admin-push-device__icon { width: 1.4rem; text-align: center; color: #8a8a8f; }
  .admin-push-device__main { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 0.1rem; }
  .admin-push-device__label { font-size: 0.8125rem; color: #f0f0f0; overflow-wrap: anywhere; }
  .admin-push-device__meta { font-size: 0.7rem; color: #71717a; }
  .admin-push-device__this { flex: 0 0 auto; font-size: 0.625rem; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; color: #ff8000; border: 1px solid #ff8000; padding: 0.15rem 0.35rem; }
  .admin-push-device.is-this { background: rgba(255, 128, 0, 0.05); }
  .admin-push-devices__empty { margin: 0; padding: 0.6rem 0.75rem; border: 1px solid #1a1a1e; background: #0e0e10; font-size: 0.78rem; color: #8a8a8f; }
  @media (max-width: 767px) {
    .admin-push__grid { grid-template-columns: minmax(0, 1fr); gap: 1rem; }
    .admin-push-row { padding: 0.6rem 0.65rem; gap: 0.6rem; }
    .admin-push-switch__state { display: none; }
    .admin-push-btn { flex: 1 1 auto; min-height: 44px; }
  }
`;

function wantsJson(req) {
  return String(req.get('accept') || '').includes('application/json') || req.get('x-requested-with') === 'fetch';
}

function registerAdminPushRoutes(app, { db, requireAuth, requireAdmin }) {
  app.post('/admin/push/prefs', requireAuth, requireAdmin, (req, res) => {
    const category = String(req.body?.category || '');
    const raw = req.body?.enabled;
    const enabled = raw === true || raw === 1 || raw === '1' || raw === 'true' || raw === 'on';
    if (!ADMIN_PUSH_CATEGORIES.some((c) => c.id === category)) {
      if (wantsJson(req)) return res.status(400).json({ error: 'invalid_category' });
      return res.redirect('/admin?error=' + encodeURIComponent('Catégorie push inconnue.') + '#overview-push');
    }
    try {
      const prefs = setAdminPushPref(req.user.id, category, enabled);
      console.log(`[admin-push] user=${req.user.id} ${category}=${enabled ? 'on' : 'off'}`);
      if (wantsJson(req)) return res.json({ ok: true, category, enabled: prefs[category], prefs });
      return res.redirect('/admin?ok=' + encodeURIComponent('Préférence push enregistrée.') + '#overview-push');
    } catch (err) {
      console.warn('[admin-push] save failed:', err.message);
      if (wantsJson(req)) return res.status(500).json({ error: 'save_failed' });
      return res.redirect('/admin?error=' + encodeURIComponent('Enregistrement impossible.') + '#overview-push');
    }
  });

  // Test : uniquement les abonnements de l'admin connecté (req.user.id), jamais ceux des autres.
  app.post('/admin/push/test', requireAuth, requireAdmin, async (req, res) => {
    const pushLib = require('../lib/push-notifications');
    const subscriptions = db.getPushSubscriptions(req.user.id);
    if (!subscriptions.length) {
      if (wantsJson(req)) return res.status(409).json({ error: 'no_subscription' });
      return res.redirect('/admin?error=' + encodeURIComponent('Aucun appareil enregistré.') + '#overview-push');
    }
    try {
      const result = await pushLib.sendPushToSubscriptions(subscriptions, {
        title: 'guez.io',
        body: 'Notification test (admin)',
        url: '/admin#overview-push',
        tag: 'admin-push-test'
      });
      console.log(`[admin-push] test user=${req.user.id} sent=${result.sent || 0} failed=${result.failed || 0}`);
      if (wantsJson(req)) return res.json({ ok: true, sent: result.sent || 0, failed: result.failed || 0 });
      return res.redirect('/admin?ok=' + encodeURIComponent(`Test envoyé (${result.sent || 0} appareil(s)).`) + '#overview-push');
    } catch (err) {
      console.warn('[admin-push] test failed:', err.message);
      if (wantsJson(req)) return res.status(500).json({ error: 'push_failed' });
      return res.redirect('/admin?error=' + encodeURIComponent('Test impossible.') + '#overview-push');
    }
  });
}

module.exports = {
  registerAdminPushRoutes,
  renderAdminPushSection,
  listAdminDevices,
  endpointHash,
  providerForHost,
  ADMIN_PUSH_CSS
};
