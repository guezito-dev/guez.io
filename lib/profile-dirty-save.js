const { inlineScript } = require('./csp');

const PROFILE_DIRTY_SAVE_CSS = `
.profile-form-save { display: none !important; }
.profile-card__foot:has(.profile-form-save) { display: none; }
.profile-form-savebar {
  display: none;
  margin-top: 0.85rem;
  padding: 0.85rem 1rem;
  border: 1px solid rgba(16, 185, 129, 0.35);
  border-radius: 0;
  background: rgba(9, 9, 11, 0.92);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  width: 100%;
  box-sizing: border-box;
}
.profile-card > .profile-form-savebar {
  margin-top: 0;
  border-top: 1px solid rgba(16, 185, 129, 0.35);
  border-left: 0;
  border-right: 0;
  border-bottom: 0;
}
.profile-form-savebar.is-visible { display: flex; }
.profile-form-savebar__hint {
  font-size: 0.8125rem;
  color: #a1a1aa;
}
.profile-form-savebar__actions {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-shrink: 0;
}
.profile-form-savebar__btn {
  padding: 0.5rem 1rem;
  font-size: 0.875rem;
  font-weight: 500;
  color: #fff;
  background: #059669;
  border: 0;
  cursor: pointer;
}
.profile-form-savebar__btn:hover { background: var(--guez-accent); }
.profile-form-savebar__btn:disabled { opacity: 0.5; cursor: not-allowed; }
.profile-form-savebar__discard {
  padding: 0.5rem 0.75rem;
  font-size: 0.8125rem;
  color: #a1a1aa;
  background: transparent;
  border: 0;
  cursor: pointer;
}
.profile-form-savebar__discard:hover { color: #e4e4e7; }
`;

function renderProfileTabSaveBar() {
  return '';
}

function renderProfileDirtySaveScript(cspNonce = '') {
  return inlineScript(cspNonce, `(function () {
  function formState(form) {
    var parts = [];
    form.querySelectorAll('input, select, textarea').forEach(function (el) {
      if (!el.name || el.type === 'file' || el.type === 'hidden') return;
      if (el.type === 'checkbox' || el.type === 'radio') {
        if (el.type === 'radio' && !el.checked) return;
        parts.push(el.name + '=' + (el.checked ? (el.value || '1') : '0'));
      } else {
        parts.push(el.name + '=' + (el.value || ''));
      }
    });
    return parts.sort().join('\\n');
  }

  function availFormState(form) {
    var parts = [];
    form.querySelectorAll('input, select, textarea').forEach(function (el) {
      if (!el.name || el.type === 'file') return;
      if (el.name === 'verified_character_id') return;
      if (el.type === 'hidden' && el.name.indexOf('slot_') !== 0) return;
      if (el.type === 'checkbox' || el.type === 'radio') {
        if (el.type === 'radio' && !el.checked) return;
        parts.push(el.name + '=' + (el.checked ? (el.value || '1') : '0'));
      } else {
        parts.push(el.name + '=' + (el.value || ''));
      }
    });
    var start = form.querySelector('.avail-global-start');
    var end = form.querySelector('.avail-global-end');
    if (start) parts.push('_avail_start=' + (start.value || ''));
    if (end) parts.push('_avail_end=' + (end.value || ''));
    form.querySelectorAll('[data-avail-chip].is-on').forEach(function (chip) {
      parts.push('_avail_day=' + chip.dataset.availChip);
    });
    return parts.sort().join('\\n');
  }

  function isAvailabilityForm(form) {
    return form && (form.id === 'availability-form' || form.getAttribute('data-avail-ui') === 'chips');
  }

  function stateForForm(form) {
    return isAvailabilityForm(form) ? availFormState(form) : formState(form);
  }

  function saveBarHost(form) {
    var card = form.closest('.profile-card');
    if (card) {
      var body = card.querySelector(':scope > .profile-card__body');
      if (body && body.contains(form) && form.parentElement !== body) {
        return form.parentElement;
      }
      return card;
    }
    var section = form.closest('section[id]');
    if (section) return section;
    return form.parentElement || form;
  }

  function createSaveBar() {
    var bar = document.createElement('div');
    bar.className = 'profile-form-savebar';
    bar.hidden = true;
    bar.innerHTML = '<span class="profile-form-savebar__hint" data-i18n="profile.unsavedHint">Unsaved changes</span>'
      + '<div class="profile-form-savebar__actions">'
      + '<button type="button" class="profile-form-savebar__discard" data-profile-discard data-i18n="profile.discard">Discard</button>'
      + '<button type="button" class="profile-form-savebar__btn" data-profile-save data-i18n="profile.saveChanges">Save changes</button>'
      + '</div>';
    return bar;
  }

  function mountSaveBar(form) {
    if (form._profileSavebar) return form._profileSavebar;
    var host = saveBarHost(form);
    var bar = createSaveBar();
    host.appendChild(bar);
    form._profileSavebar = bar;

    bar.querySelector('[data-profile-save]').addEventListener('click', function () {
      if (form.dataset.profileDirty !== '1') return;
      form.requestSubmit ? form.requestSubmit() : form.submit();
    });

    bar.querySelector('[data-profile-discard]').addEventListener('click', function () {
      form.reset();
      captureBaseline(form);
      if (isAvailabilityForm(form)) {
        form.dispatchEvent(new Event('profile-discard', { bubbles: true }));
      }
    });

    if (window.guezI18n && window.guezI18n.apply) window.guezI18n.apply(bar);
    return bar;
  }

  function setFormDirty(form, dirty) {
    if (!form) return;
    var bar = form._profileSavebar || mountSaveBar(form);
    form.dataset.profileDirty = dirty ? '1' : '0';
    bar.classList.toggle('is-visible', dirty);
    bar.hidden = !dirty;
  }

  function captureBaseline(form) {
    form.dataset.profileBaseline = stateForForm(form);
    setFormDirty(form, false);
  }

  function checkForm(form) {
    if (!form || !form.hasAttribute('data-profile-form')) return;
    mountSaveBar(form);
    var dirty = stateForForm(form) !== (form.dataset.profileBaseline || '');
    setFormDirty(form, dirty);
  }

  function captureAvailabilityBaselines() {
    document.querySelectorAll('form[data-avail-ui="chips"][data-profile-form]').forEach(captureBaseline);
  }

  document.querySelectorAll('[data-profile-form]').forEach(function (form) {
    mountSaveBar(form);
    captureBaseline(form);
    function check() { checkForm(form); }
    form.addEventListener('input', check);
    form.addEventListener('change', check);
    if (isAvailabilityForm(form)) {
      form.addEventListener('avail-slots-synced', check);
      form.addEventListener('profile-form-changed', check);
    }
  });

  document.querySelectorAll('form[data-avail-ui="chips"]').forEach(function (form) {
    form.addEventListener('profile-discard', function () { location.reload(); });
  });

  document.addEventListener('click', function (e) {
    var form = e.target.closest('form[data-avail-ui="chips"][data-profile-form]');
    if (!form) return;
    if (e.target.closest('[data-avail-chip], [data-avail-preset], .avail-activity-pill')) {
      setTimeout(function () { checkForm(form); }, 0);
    }
  });

  window.guezProfileDirty = {
    checkForm: checkForm,
    captureBaseline: captureBaseline,
    captureAvailabilityBaselines: captureAvailabilityBaselines,
    setFormDirty: setFormDirty,
    notify: function (form) {
      if (!form) return;
      checkForm(form);
      form.dispatchEvent(new Event('profile-form-changed', { bubbles: true }));
    }
  };

  if (window.__guezAvailReady) captureAvailabilityBaselines();
  else {
    setTimeout(captureAvailabilityBaselines, 0);
    setTimeout(captureAvailabilityBaselines, 120);
  }
})();`);
}

module.exports = {
  PROFILE_DIRTY_SAVE_CSS,
  renderProfileTabSaveBar,
  renderProfileDirtySaveScript
};