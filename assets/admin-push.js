/* 2026-10-08 : /admin → « Notifications push » (préférences push de l'admin). Rien n'est envoyé
   automatiquement : abonnement, retrait et test ne partent que sur un clic. Textes : adminPush.* (i18n.js). */
(function () {
  'use strict';
  var root = document.getElementById('overview-push');
  if (!root) return;

  var FALLBACK = {
    'adminPush.on': 'On', 'adminPush.off': 'Off',
    'adminPush.device.checking': 'Checking…',
    'adminPush.device.on': 'Notifications are on for this device.',
    'adminPush.device.off': 'This device is not enabled.',
    'adminPush.device.localOnly': 'This browser has a subscription, but not for this account: enable it again.',
    'adminPush.device.denied': 'Notifications are blocked in this browser’s settings.',
    'adminPush.device.unsupported': 'This browser does not support push notifications (iPhone: open guez.io from the home screen).',
    'adminPush.device.enable': 'Enable on this device',
    'adminPush.device.refresh': 'Re-enable on this device',
    'adminPush.msg.saved': 'Saved.',
    'adminPush.msg.error': 'Could not save.',
    'adminPush.msg.testSent': 'Test sent ({n} device(s)).',
    'adminPush.msg.testNone': 'No registered device.',
    'adminPush.msg.testError': 'Test failed.',
    'adminPush.msg.enabling': 'Enabling…',
    'adminPush.msg.enableFailed': 'Could not enable: {e}',
    'adminPush.msg.removed': 'Device removed.'
  };

  function t(key, vars) {
    var s = null;
    try { if (window.guezI18n) s = window.guezI18n.t(key, vars); } catch (e) { s = null; }
    if (!s || s === key) {
      s = FALLBACK[key] || key;
      if (vars) Object.keys(vars).forEach(function (k) { s = s.replace(new RegExp('\\{' + k + '\\}', 'g'), String(vars[k])); });
    }
    return s;
  }

  function csrf() {
    var a = window.__GUEZ_AUTH__ && window.__GUEZ_AUTH__.csrfToken;
    if (a) return a;
    var input = root.querySelector('input[name="_csrf"]');
    return input ? input.value : '';
  }

  function post(url, params) {
    var body = new URLSearchParams();
    Object.keys(params || {}).forEach(function (k) { body.set(k, params[k]); });
    body.set('_csrf', csrf());
    return fetch(url, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json', 'X-Requested-With': 'fetch' },
      body: body
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) { return { ok: res.ok, status: res.status, data: data }; });
    });
  }

  var msgEl = root.querySelector('[data-admin-push-msg]');
  function showMsg(text, isErr) {
    if (!msgEl) return;
    msgEl.hidden = !text;
    msgEl.textContent = text || '';
    msgEl.classList.toggle('is-err', !!isErr);
  }

  function setI18n(el, key, vars) {
    if (!el) return;
    el.setAttribute('data-i18n', key);
    if (vars) el.setAttribute('data-i18n-vars', JSON.stringify(vars)); else el.removeAttribute('data-i18n-vars');
    el.textContent = t(key, vars);
  }

  // ---- category switches
  function paintRow(form, on) {
    form.classList.toggle('is-on', on);
    var btn = form.querySelector('[data-admin-push-switch]');
    if (btn) {
      btn.value = on ? '0' : '1';
      btn.setAttribute('aria-checked', on ? 'true' : 'false');
      setI18n(btn.querySelector('.admin-push-switch__state'), on ? 'adminPush.on' : 'adminPush.off');
    }
  }

  function refreshSubtitle() {
    var sub = root.querySelector('[data-i18n="adminPush.subtitle"]');
    if (!sub) return;
    var vars = {};
    try { vars = JSON.parse(sub.getAttribute('data-i18n-vars') || '{}'); } catch (e) { vars = {}; }
    var forms = root.querySelectorAll('[data-admin-push-form]');
    var n = 0;
    forms.forEach(function (f) { if (f.classList.contains('is-on') && !f.classList.contains('is-blocked')) n += 1; });
    vars.n = n;
    vars.total = forms.length;
    setI18n(sub, 'adminPush.subtitle', vars);
  }

  root.querySelectorAll('[data-admin-push-form]').forEach(function (form) {
    form.addEventListener('submit', function (event) {
      event.preventDefault();
      var btn = form.querySelector('[data-admin-push-switch]');
      if (!btn || btn.disabled) return;
      var next = btn.value === '1';
      btn.disabled = true;
      paintRow(form, next);
      post('/admin/push/prefs', { category: form.getAttribute('data-category'), enabled: next ? '1' : '0' })
        .then(function (r) {
          if (!r.ok || !r.data || !r.data.ok) throw new Error('save');
          paintRow(form, !!r.data.enabled);
          refreshSubtitle();
          showMsg(t('adminPush.msg.saved'), false);
        })
        .catch(function () {
          paintRow(form, !next);
          showMsg(t('adminPush.msg.error'), true);
        })
        .then(function () { btn.disabled = false; });
    });
  });

  // ---- test (own devices only, server-side); only on click
  var testForm = root.querySelector('[data-admin-push-test-form]');
  if (testForm) {
    testForm.addEventListener('submit', function (event) {
      event.preventDefault();
      var btn = testForm.querySelector('[data-admin-push-test]');
      if (!btn || btn.disabled) return;
      btn.disabled = true;
      post('/admin/push/test', {})
        .then(function (r) {
          if (r.status === 409) return showMsg(t('adminPush.msg.testNone'), true);
          if (!r.ok) throw new Error('test');
          showMsg(t('adminPush.msg.testSent', { n: r.data.sent || 0 }), false);
        })
        .catch(function () { showMsg(t('adminPush.msg.testError'), true); })
        .then(function () { btn.disabled = false; });
    });
  }

  // ---- this device
  var statusBox = root.querySelector('[data-admin-push-status]');
  var statusText = root.querySelector('[data-admin-push-status-text]');
  var enableBtn = root.querySelector('[data-admin-push-enable]');
  var disableBtn = root.querySelector('[data-admin-push-disable]');
  var localSub = null;

  function pushSupported() {
    return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  }

  function setStatus(state, key) {
    if (statusBox) statusBox.setAttribute('data-state', state);
    setI18n(statusText, key);
  }

  function sha16(text) {
    if (!window.crypto || !window.crypto.subtle || !window.TextEncoder) return Promise.resolve('');
    return window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)).then(function (buf) {
      return Array.prototype.map.call(new Uint8Array(buf), function (b) { return ('0' + b.toString(16)).slice(-2); }).join('').slice(0, 16);
    }).catch(function () { return ''; });
  }

  function getLocalSubscription() {
    if (!pushSupported()) return Promise.resolve(null);
    return navigator.serviceWorker.getRegistration('/').then(function (reg) {
      return reg ? reg.pushManager.getSubscription() : null;
    }).catch(function () { return null; });
  }

  function detect() {
    if (!pushSupported()) {
      setStatus('unsupported', 'adminPush.device.unsupported');
      if (enableBtn) enableBtn.hidden = true;
      return Promise.resolve();
    }
    if (Notification.permission === 'denied') {
      setStatus('denied', 'adminPush.device.denied');
      if (enableBtn) enableBtn.hidden = true;
      return Promise.resolve();
    }
    return getLocalSubscription().then(function (sub) {
      localSub = sub;
      if (!sub || Notification.permission !== 'granted') {
        setStatus('off', 'adminPush.device.off');
        if (enableBtn) { enableBtn.hidden = false; setI18n(enableBtn, 'adminPush.device.enable'); }
        if (disableBtn) disableBtn.hidden = true;
        return;
      }
      return sha16(sub.endpoint).then(function (hash) {
        var match = hash ? root.querySelector('[data-endpoint-hash="' + hash + '"]') : null;
        if (match) {
          match.classList.add('is-this');
          var badge = match.querySelector('.admin-push-device__this');
          if (badge) badge.hidden = false;
          setStatus('on', 'adminPush.device.on');
          if (enableBtn) enableBtn.hidden = true;
        } else {
          setStatus('off', 'adminPush.device.localOnly');
          if (enableBtn) { enableBtn.hidden = false; setI18n(enableBtn, 'adminPush.device.refresh'); }
        }
        if (disableBtn) disableBtn.hidden = false;
      });
    });
  }

  function urlBase64ToUint8Array(base64String) {
    var padding = '='.repeat((4 - (base64String.length % 4)) % 4);
    var base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
    var raw = atob(base64);
    var out = new Uint8Array(raw.length);
    for (var i = 0; i < raw.length; i += 1) out[i] = raw.charCodeAt(i);
    return out;
  }

  function enableThisDevice() {
    if (!pushSupported() || !enableBtn) return;
    enableBtn.disabled = true;
    showMsg(t('adminPush.msg.enabling'), false);
    var regPromise = navigator.serviceWorker.getRegistration('/').then(function (reg) {
      return reg || navigator.serviceWorker.register('/sw.js?v=20260728badge5', { scope: '/' });
    }).then(function () { return navigator.serviceWorker.ready; });
    regPromise.then(function (reg) {
      return Notification.requestPermission().then(function (permission) {
        if (permission !== 'granted') throw new Error('permission');
        return reg.pushManager.getSubscription().then(function (existing) {
          if (existing) return existing;
          return fetch('/api/push/vapid-public-key', { credentials: 'same-origin' }).then(function (res) {
            if (!res.ok) throw new Error('vapid');
            return res.json();
          }).then(function (keyData) {
            var key = Array.isArray(keyData.publicKeyBytes) && keyData.publicKeyBytes.length
              ? new Uint8Array(keyData.publicKeyBytes)
              : urlBase64ToUint8Array(keyData.publicKey || '');
            return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
          });
        });
      });
    }).then(function (subscription) {
      return post('/api/push/subscribe', { subscription: JSON.stringify(subscription) }).then(function (r) {
        if (!r.ok) throw new Error('subscribe');
      });
    }).then(function () {
      location.hash = 'overview-push';
      location.reload();
    }).catch(function (err) {
      enableBtn.disabled = false;
      showMsg(t('adminPush.msg.enableFailed', { e: (err && err.message) || '?' }), true);
    });
  }

  function disableThisDevice() {
    if (!disableBtn || !localSub) return;
    disableBtn.disabled = true;
    var sub = localSub;
    post('/api/push/unsubscribe', { subscription: JSON.stringify(sub) })
      .then(function () { return sub.unsubscribe().catch(function () {}); })
      .then(function () {
        showMsg(t('adminPush.msg.removed'), false);
        location.hash = 'overview-push';
        location.reload();
      })
      .catch(function () { disableBtn.disabled = false; showMsg(t('adminPush.msg.error'), true); });
  }

  if (enableBtn) enableBtn.addEventListener('click', enableThisDevice);
  if (disableBtn) disableBtn.addEventListener('click', disableThisDevice);

  detect();
  window.addEventListener('guez:langchange', function () { detect(); });
})();
