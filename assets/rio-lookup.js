(function () {
  function t(key, vars) {
    return window.guezI18n?.t(key, vars) || key;
  }

  function parseRioCharacterUrl(text) {
    if (!text || typeof text !== 'string') return null;
    const urlRe = /https?:\/\/(?:www\.)?raider\.io\/characters\/([a-z]{2})\/([^/?#\s]+)\/([^/?#\s]+)/gi;
    let match;
    while ((match = urlRe.exec(text)) !== null) {
      const region = String(match[1] || '').toLowerCase();
      if (region !== 'eu') continue;
      const realm = decodeURIComponent(match[2] || '').trim().toLowerCase();
      let name = decodeURIComponent(match[3] || '').trim();
      name = name.replace(/[?#].*$/, '');
      if (realm && name) return { region, realm, name };
    }
    return null;
  }

  function playerPageUrl(name, realm) {
    return `/player/${encodeURIComponent(realm)}/${encodeURIComponent(name)}`;
  }

  function clearFeedback() {
    const err = document.getElementById('rio-error');
    const preview = document.getElementById('rio-preview');
    if (err) {
      err.textContent = '';
      err.classList.add('hidden');
    }
    if (preview) {
      preview.textContent = '';
      preview.classList.add('hidden');
    }
  }

  function showError(message) {
    const err = document.getElementById('rio-error');
    const preview = document.getElementById('rio-preview');
    if (preview) preview.classList.add('hidden');
    if (!err) return;
    err.textContent = message;
    err.classList.remove('hidden');
  }

  function updatePreview() {
    const input = document.getElementById('rio-url-input');
    if (!input) return;
    const parsed = parseRioCharacterUrl(input.value);
    clearFeedback();
    const previewEl = document.getElementById('rio-preview');
    if (!parsed) {
      if (input.value.trim()) showError(t('rio.errorInvalid'));
      return;
    }
    if (previewEl) {
      previewEl.textContent = t('rio.preview', { name: parsed.name, realm: parsed.realm });
      previewEl.classList.remove('hidden');
    }
  }

  function openProfile() {
    const input = document.getElementById('rio-url-input');
    if (!input) return;
    const parsed = parseRioCharacterUrl(input.value);
    if (!parsed) {
      showError(t('rio.errorInvalid'));
      input.focus();
      return;
    }
    window.location.href = playerPageUrl(parsed.name, parsed.realm);
  }

  function initFromQuery() {
    const params = new URLSearchParams(window.location.search);
    const raw = params.get('url') || params.get('rio') || '';
    if (!raw) return;
    const input = document.getElementById('rio-url-input');
    if (!input) return;
    try {
      input.value = decodeURIComponent(raw);
    } catch {
      input.value = raw;
    }
    updatePreview();
    if (parseRioCharacterUrl(input.value)) openProfile();
  }

  function bind() {
    const input = document.getElementById('rio-url-input');
    const pasteBtn = document.getElementById('rio-paste-btn');
    const openBtn = document.getElementById('rio-open-btn');
    if (!input) return;

    input.addEventListener('input', updatePreview);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        openProfile();
      }
    });
    if (pasteBtn) {
      pasteBtn.addEventListener('click', async () => {
        try {
          const text = await navigator.clipboard.readText();
          input.value = (text || '').trim();
          updatePreview();
          if (parseRioCharacterUrl(input.value)) openProfile();
          else input.focus();
        } catch {
          showError(t('rio.errorClipboard'));
          input.focus();
        }
      });
    }
    if (openBtn) openBtn.addEventListener('click', openProfile);

    window.addEventListener('guez:langchange', () => {
      updatePreview();
    });

    initFromQuery();
    window.requestAnimationFrame(() => input.focus());
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bind);
  } else {
    bind();
  }
})();