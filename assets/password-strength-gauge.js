(function () {
  var HINT_KEYS = ['min8', 'mixedCase', 'digit', 'symbol'];

  function t(key, fallback) {
    return (window.guezI18n && window.guezI18n.t(key)) || fallback;
  }

  function strengthLabel(level) {
    return t('pwd.strength.' + level, window.guezPasswordStrength.label(level, window.guezI18n?.lang === 'fr' ? 'fr' : 'en'));
  }

  function hintRows(result) {
    var checks = [
      { ok: result.length >= 8, key: 'pwd.hint.min8' },
      { ok: !result.hints.includes('mixedCase'), key: 'pwd.hint.mixedCase' },
      { ok: !result.hints.includes('digit'), key: 'pwd.hint.digit' },
      { ok: !result.hints.includes('symbol'), key: 'pwd.hint.symbol' }
    ];
    return checks.map(function (c) {
      var cls = c.ok ? 'ok' : 'no';
      var mark = c.ok ? '✓' : '○';
      return '<li class="' + cls + '"><span aria-hidden="true">' + mark + '</span><span data-i18n="' + c.key + '">' + t(c.key, c.key) + '</span></li>';
    }).join('');
  }

  function renderChecklist(mount, result) {
    var ps = window.guezPasswordStrength;
    if (!ps || !mount) return;
    if (!result || result.level === 'empty') {
      mount.hidden = true;
      mount.innerHTML = '';
      return;
    }
    mount.hidden = false;
    var color = ps.levelColor(result.level);
    var label = strengthLabel(result.level);
    mount.innerHTML =
      '<div class="pwd-gauge__stack">' +
        '<div class="pwd-gauge__track"><div class="pwd-gauge__fill" style="width:' + result.percent + '%"></div></div>' +
        '<p class="pwd-gauge__text" style="color:' + color + '" data-i18n="pwd.strength.' + result.level + '">' + label + '</p>' +
        '<ul class="pwd-gauge__hints">' + hintRows(result) + '</ul>' +
      '</div>';
    if (window.guezI18n) window.guezI18n.apply(mount);
  }

  function bind(input, mount) {
    if (!input || !mount) return;
    function update() {
      renderChecklist(mount, window.guezPasswordStrength.scorePassword(input.value));
    }
    input.addEventListener('input', update);
    input.addEventListener('focus', update);
    mount.__pwdGaugeUpdate = update;
    update();
    return update;
  }

  function initAll() {
    document.querySelectorAll('[data-pwd-gauge-for]').forEach(function (mount) {
      var id = mount.getAttribute('data-pwd-gauge-for');
      var input = document.getElementById(id);
      if (!input || mount.__pwdGaugeBound) return;
      mount.__pwdGaugeBound = true;
      bind(input, mount);
    });
  }

  window.guezPasswordGauge = { bind, renderChecklist, initAll };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initAll);
  } else {
    initAll();
  }
  window.addEventListener('guez:langchange', function () {
    document.querySelectorAll('[data-pwd-gauge-for]').forEach(function (mount) {
      if (typeof mount.__pwdGaugeUpdate === 'function') mount.__pwdGaugeUpdate();
    });
  });
})();