/**
 * First-party interaction analytics for guez.io (Twitch clicks, boards, profiles…).
 * Uses sendBeacon when available; never blocks navigation.
 */
(function () {
  'use strict';

  var ENDPOINT = '/api/site-events';
  var queue = [];
  var flushTimer = null;
  var MAX_BATCH = 20;

  function pagePath() {
    try {
      return String(location.pathname || '/') + String(location.search || '');
    } catch (e) {
      return '/';
    }
  }

  function enqueue(type, label, meta) {
    if (!type) return;
    queue.push({
      type: String(type),
      label: label == null ? '' : String(label).slice(0, 120),
      path: pagePath(),
      meta: meta && typeof meta === 'object' ? meta : {}
    });
    if (queue.length >= MAX_BATCH) {
      flush(true);
      return;
    }
    if (!flushTimer) {
      flushTimer = setTimeout(function () {
        flushTimer = null;
        flush(false);
      }, 400);
    }
  }

  function flush(sync) {
    if (!queue.length) return;
    var batch = queue.splice(0, MAX_BATCH);
    var body = JSON.stringify({ events: batch });
    try {
      if (navigator.sendBeacon) {
        var blob = new Blob([body], { type: 'application/json' });
        if (navigator.sendBeacon(ENDPOINT, blob)) return;
      }
    } catch (e) {
      /* fall through */
    }
    try {
      fetch(ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: body,
        keepalive: true,
        credentials: 'same-origin'
      }).catch(function () {});
    } catch (e2) {
      /* ignore */
    }
    if (sync && queue.length) flush(true);
  }

  function track(type, label, meta) {
    enqueue(type, label, meta || {});
  }

  function parsePlayerFromHref(href) {
    try {
      var u = new URL(href, location.origin);
      var m = u.pathname.match(/^\/player\/([^/]+)\/([^/]+)/i);
      if (!m) return null;
      return {
        realm: decodeURIComponent(m[1]),
        name: decodeURIComponent(m[2])
      };
    } catch (e) {
      return null;
    }
  }

  function externalTarget(href) {
    try {
      var host = new URL(href, location.origin).hostname.replace(/^www\./, '').toLowerCase();
      if (host.indexOf('twitch.tv') !== -1) return 'twitch';
      if (host.indexOf('raider.io') !== -1) return 'raiderio';
      if (host.indexOf('warcraftlogs.com') !== -1) return 'wcl';
      if (host.indexOf('worldofwarcraft.blizzard.com') !== -1 || host.indexOf('wowhead.com') !== -1) return 'blizzard';
      return host || 'external';
    } catch (e) {
      return 'external';
    }
  }

  function twitchHandleFromHref(href) {
    try {
      var u = new URL(href, location.origin);
      if (u.hostname.replace(/^www\./, '').toLowerCase().indexOf('twitch.tv') === -1) return '';
      var parts = u.pathname.split('/').filter(Boolean);
      return parts[0] ? decodeURIComponent(parts[0]) : '';
    } catch (e) {
      return '';
    }
  }

  function onClick(e) {
    var el = e.target && e.target.closest ? e.target.closest('a, button, [data-track]') : null;
    if (!el) return;

    var trackType = el.getAttribute('data-track');
    if (trackType) {
      var label = el.getAttribute('data-track-label') || el.textContent || trackType;
      var meta = {};
      try {
        if (el.getAttribute('data-track-meta')) meta = JSON.parse(el.getAttribute('data-track-meta'));
      } catch (err) {
        meta = {};
      }
      track(trackType, label.trim().slice(0, 120), meta);
      return;
    }

    if (el.matches && el.matches('a[href]')) {
      var href = el.getAttribute('href') || '';
      if (!href || href.charAt(0) === '#') return;

      var isTwitchUi = el.classList.contains('twitch-live-marquee-item')
        || el.classList.contains('twitch-marquee-vip-pin')
        || el.classList.contains('twitch-spotlight-card')
        || el.classList.contains('twitch-live-list-name')
        || el.classList.contains('twitch-vip-watch')
        || !!el.closest('#twitch-live-marquee-track, #twitch-marquee-vip-pins, #twitch-live-list, #twitch-marquee-shell, #twitch-vip-slot, #twitch-spotlight-slot');

      // Only real Twitch destinations — ignore profile "G" links inside VIP/marquee shells.
      if (/twitch\.tv/i.test(href)) {
        var handle = el.getAttribute('data-twitch-handle') || twitchHandleFromHref(href);
        var view = el.getAttribute('data-twitch-view')
          || (isTwitchUi
            ? (el.classList.contains('twitch-live-list-name') ? 'list' : 'marquee')
            : 'external');
        var display = (el.getAttribute('data-twitch-name')
          || el.textContent
          || handle
          || 'twitch').trim().slice(0, 80);
        track('twitch_click', display, {
          handle: handle,
          view: view,
          displayName: display,
          url: href
        });
        return;
      }

      var player = parsePlayerFromHref(href);
      if (player) {
        track('player_open', player.name + '-' + player.realm, {
          name: player.name,
          realm: player.realm
        });
        return;
      }

      if (/^https?:\/\//i.test(href)) {
        var target = externalTarget(href);
        if (target !== 'external' || href.indexOf(location.host) === -1) {
          track('external_link', target, { target: target, url: href });
        }
      }
    }
  }

  document.addEventListener('click', onClick, true);
  window.addEventListener('pagehide', function () { flush(true); });
  window.addEventListener('beforeunload', function () { flush(true); });

  window.guezTrack = track;
  window.guezTrackFlush = function () { flush(true); };

  // Initial page view (once per load)
  track('page_view', document.title || pagePath(), { path: pagePath() });
})();
