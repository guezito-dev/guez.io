(function () {
  document.addEventListener('submit', function (e) {
    var form = e.target;
    if (!form || form.tagName !== 'FORM') return;
    var i18nKey = form.getAttribute('data-i18n-confirm');
    var message = form.getAttribute('data-confirm');
    if (!i18nKey && !message) return;
    var text = message;
    if (i18nKey) {
      var vars = null;
      var rawVars = form.getAttribute('data-i18n-confirm-vars');
      if (rawVars) {
        try { vars = JSON.parse(rawVars); } catch (_) { /* ignore */ }
      }
      text = (window.guezI18n && window.guezI18n.t(i18nKey, vars))
        || form.getAttribute('data-confirm-fallback')
        || message
        || '';
    }
    if (!text || !window.confirm(text)) {
      e.preventDefault();
    }
  }, true);
})();