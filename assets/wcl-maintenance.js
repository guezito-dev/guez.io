/* 2026-10-22: « Warcraft Logs en maintenance » banner (rendered server-side only if WCL is down).
   × = hidden for the session. Rechecks /api/wcl-status on load: if WCL is back
   (page served from the browser cache), the banner disappears. */
(function () {
  var KEY = 'guez_wcl_maint_hidden';
  var el = document.getElementById('guez-wcl-maint');
  if (!el) return;
  function hide() { el.hidden = true; }
  try { if (window.sessionStorage && sessionStorage.getItem(KEY) === '1') hide(); } catch (e) {}
  var btn = el.querySelector('[data-wcl-maint-close]');
  if (btn) {
    btn.addEventListener('click', function () {
      hide();
      try { sessionStorage.setItem(KEY, '1'); } catch (e) {}
    });
  }
  if (!window.fetch) return;
  fetch('/api/wcl-status', { credentials: 'same-origin', cache: 'no-store' })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (s) { if (s && s.down === false) hide(); })
    .catch(function () {});
})();
