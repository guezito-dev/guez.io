/* 2026-10-22 : bannière « Warcraft Logs en maintenance » (rendue côté serveur seulement si WCL est down).
   × = masquée pour la session. Revérifie /api/wcl-status au chargement : si WCL est revenu
   (page servie depuis le cache navigateur), la bannière disparaît. */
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
