/* guez.io service worker — badge + push. Cache-bust via register('/sw.js?v=…'). */
const SW_BUILD = '20260728badge5';

function isStealthTag(tag) {
  return String(tag || '').startsWith('private-message-stealth-');
}

/**
 * Force a numeric app-icon badge. Chrome Windows draws this as a taskbar overlay
 * (number, browser-styled — typically red/orange). Empty flag badges are less visible.
 */
async function setAppIconBadge(count) {
  let n = Math.floor(Number(count));
  if (!Number.isFinite(n) || n < 0) n = 0;
  // Cap like Discord-style counters.
  if (n > 99) n = 99;

  const reg = self.registration;
  const attempts = [];

  const apply = (setter, clearer) => {
    if (typeof setter !== 'function') return;
    if (n > 0) attempts.push(Promise.resolve().then(() => setter.call(reg || self, n)));
    else if (typeof clearer === 'function') attempts.push(Promise.resolve().then(() => clearer.call(reg || self)));
  };

  if (reg) {
    apply(reg.setAppBadge, reg.clearAppBadge);
  }
  apply(self.setAppBadge, self.clearAppBadge);
  try {
    if (typeof navigator !== 'undefined') {
      if (n > 0 && typeof navigator.setAppBadge === 'function') {
        attempts.push(navigator.setAppBadge(n));
      } else if (n <= 0 && typeof navigator.clearAppBadge === 'function') {
        attempts.push(navigator.clearAppBadge());
      }
    }
  } catch { /* ignore */ }

  if (!attempts.length) return { ok: false, reason: 'no-api', n };
  const results = await Promise.allSettled(attempts);
  return {
    ok: results.some((r) => r.status === 'fulfilled'),
    n,
    results: results.map((r) => (r.status === 'fulfilled' ? 'ok' : String(r.reason && r.reason.message || r.status)))
  };
}

async function persistBadgeHint(n) {
  try {
    const cache = await caches.open('guez-badge-v1');
    await cache.put('/__guez_badge_count', new Response(String(n), {
      headers: { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' }
    }));
  } catch { /* ignore */ }
}

async function readBadgeHint() {
  try {
    const cache = await caches.open('guez-badge-v1');
    const res = await cache.match('/__guez_badge_count');
    if (!res) return null;
    const t = await res.text();
    const n = Number(t);
    return Number.isFinite(n) ? n : null;
  } catch {
    return null;
  }
}

self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = { title: 'guez.io', body: event.data?.text() || 'Update' };
  }

  const origin = self.location.origin;
  const title = payload.title || 'guez.io';
  const tag = payload.tag || 'guez-notification';
  const noNavigate = Boolean(payload.noNavigate) || isStealthTag(tag);

  let badgeCount = Number(payload.badgeCount);
  if (!Number.isFinite(badgeCount) || badgeCount < 0) {
    badgeCount = noNavigate ? 1 : 0;
  }
  if (noNavigate && badgeCount < 1) badgeCount = 1;
  badgeCount = Math.min(99, Math.floor(badgeCount));

  // High-visibility assets: full app icon with vivid red "1" corner badge for the toast.
  const iconWithRedOne = `${origin}/icons/pwa-192-badge1.png?v=${SW_BUILD}`;
  const redBadgeDot = `${origin}/icons/taskbar-badge-1.png?v=${SW_BUILD}`;
  const defaultIcon = `${origin}/icons/pwa-192.png`;

  const options = {
    body: payload.body || '',
    // Windows toast + some shells use `icon`; use the red-badged asset when counting.
    icon: badgeCount > 0 ? iconWithRedOne : defaultIcon,
    // Status-bar / mono badge asset (platform-dependent). Prefer vivid red circle.
    badge: badgeCount > 0 ? redBadgeDot : `${origin}/icons/notification-badge.png`,
    image: undefined,
    tag,
    data: {
      url: noNavigate ? null : (payload.url || '/'),
      noNavigate,
      badgeCount,
      stealth: noNavigate,
      swBuild: SW_BUILD
    },
    requireInteraction: false,
    renotify: true,
    silent: Boolean(payload.silent) || noNavigate
  };

  event.waitUntil((async () => {
    // Taskbar / home-screen badge (numeric — more visible than empty flag).
    const badgeResult = await setAppIconBadge(badgeCount);
    await persistBadgeHint(badgeCount);

    try {
      const clientsList = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      clientsList.forEach((client) => {
        client.postMessage({
          type: 'guez:pm-refresh',
          stealth: noNavigate,
          badgeCount,
          preserveMinBadge: noNavigate ? badgeCount : 0,
          swBuild: SW_BUILD,
          badgeApi: badgeResult
        });
      });
    } catch { /* ignore */ }

    try {
      const existing = await self.registration.getNotifications({ tag });
      existing.forEach((n) => {
        try { n.close(); } catch { /* ignore */ }
      });
    } catch { /* ignore */ }

    try {
      await self.registration.showNotification(title, options);
    } catch (err) {
      try {
        await self.registration.showNotification(title, {
          body: options.body,
          icon: options.icon,
          badge: options.badge,
          tag,
          data: options.data,
          silent: options.silent
        });
      } catch (err2) {
        console.error('[sw push] showNotification failed', err2 || err);
      }
    }

    // Re-assert numeric badge after toast (Windows/Chrome sometimes resets overlay).
    await setAppIconBadge(badgeCount);
    // One more pass after a tick — helps Chrome taskbar overlay paint.
    await new Promise((r) => setTimeout(r, 250));
    await setAppIconBadge(badgeCount);
  })());
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification?.data || {};
  if (data.noNavigate || !data.url) {
    event.waitUntil((async () => {
      const n = Number(data.badgeCount);
      if (Number.isFinite(n) && n > 0) await setAppIconBadge(n);
    })());
    return;
  }

  const targetUrl = data.url || '/';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ('focus' in client) {
          if ('navigate' in client) {
            return client.navigate(targetUrl).then(() => client.focus());
          }
          return client.focus();
        }
      }
      if (self.clients.openWindow) return self.clients.openWindow(targetUrl);
      return undefined;
    })
  );
});

self.addEventListener('message', (event) => {
  const data = event.data || {};
  if (data.type === 'guez:set-badge') {
    const n = Math.max(0, Math.floor(Number(data.count) || 0));
    event.waitUntil((async () => {
      await setAppIconBadge(n);
      await persistBadgeHint(n);
    })());
  }
  if (data.type === 'guez:get-badge-hint') {
    event.waitUntil((async () => {
      const n = await readBadgeHint();
      if (event.source && event.source.postMessage) {
        event.source.postMessage({ type: 'guez:badge-hint', count: n, swBuild: SW_BUILD });
      }
    })());
  }
  if (data.type === 'guez:skip-waiting') {
    self.skipWaiting();
  }
});

self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});
