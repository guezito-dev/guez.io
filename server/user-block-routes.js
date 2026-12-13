const db = require('./db');
const { assertValidCsrf } = require('./security');
const { parseRecipientId } = require('../lib/private-messages');
const { escapeHtml } = require('./nav');
const { sqliteUtcToIso } = require('../lib/sqlite-datetime');

function serializeBlockedRow(row) {
  const label = row.character_name
    ? `${row.character_name} (${row.username})`
    : row.username;
  return {
    userId: row.user_id,
    username: row.username,
    characterName: row.character_name || null,
    realmSlug: row.realm_slug || null,
    label,
    blockedAt: sqliteUtcToIso(row.created_at) || row.created_at
  };
}

function renderProfileBlockedUsersSection(user, csrf, useCards = false) {
  const rows = db.listBlockedUsers(user.id);
  const listHtml = rows.length
    ? `<ul class="blocked-users-list">${rows.map((row) => {
      const item = serializeBlockedRow(row);
      const primary = item.characterName
        ? `<span class="blocked-users-list__char">${escapeHtml(item.characterName)}</span> <span class="text-zinc-500">·</span> <span class="text-zinc-400">${escapeHtml(item.username)}</span>`
        : `<span class="text-zinc-200">${escapeHtml(item.username)}</span>`;
      return `<li class="blocked-users-list__item">
        <div class="blocked-users-list__meta">${primary}</div>
        <button type="button" class="blocked-users-list__unblock" data-unblock-user-id="${item.userId}" data-i18n="blocks.unblock">Unblock</button>
      </li>`;
    }).join('')}</ul>`
    : `<p class="text-sm text-zinc-500" data-i18n="blocks.empty">You have not blocked anyone.</p>`;

  const body = `<p class="text-sm text-zinc-500 mb-4" data-i18n="blocks.profileDesc">Blocked players cannot message you and are hidden from your availability browse. You can block someone from a message thread on the availability page.</p>${listHtml}`;

  if (useCards) {
    const { renderProfileCard } = require('../lib/profile-cards');
    return renderProfileCard({
      id: 'profile-blocks',
      title: 'Blocked players',
      titleKey: 'blocks.title',
      body
    });
  }

  return `
    <section id="profile-blocks" class="security-card mb-6 scroll-mt-6">
      <h2 class="text-lg font-semibold mb-4" data-i18n="blocks.title">Blocked players</h2>
      ${body}
    </section>`;
}

function registerUserBlockRoutes(app, { requireAuth, checkRateLimit }) {
  app.get('/api/blocks', requireAuth, (req, res) => {
    const rows = db.listBlockedUsers(req.user.id).map(serializeBlockedRow);
    res.json({ blocks: rows });
  });

  app.post('/api/blocks/:userId', requireAuth, (req, res) => {
    try {
      assertValidCsrf(req);
      checkRateLimit(req, 'user-block', 30, 15 * 60 * 1000);
      const blockedId = parseRecipientId(req.params.userId);
      if (blockedId === req.user.id) {
        return res.status(400).json({ error: 'You cannot block yourself.' });
      }
      db.blockUser(req.user.id, blockedId);
      res.json({ ok: true, blockedUserId: blockedId });
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });

  app.delete('/api/blocks/:userId', requireAuth, (req, res) => {
    try {
      assertValidCsrf(req);
      const blockedId = parseRecipientId(req.params.userId);
      const removed = db.unblockUser(req.user.id, blockedId);
      if (!removed) return res.status(404).json({ error: 'User is not blocked.' });
      res.json({ ok: true, unblockedUserId: blockedId });
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });
}

function renderProfileBlocksScript(cspNonce) {
  const { inlineScript } = require('../lib/csp');
  return inlineScript(cspNonce, `(function () {
  function csrfToken() {
    return window.__GUEZ_AUTH__ && window.__GUEZ_AUTH__.csrfToken ? window.__GUEZ_AUTH__.csrfToken : '';
  }
  function unblockUser(userId, btn) {
    if (!userId) return;
    fetch('/api/blocks/' + encodeURIComponent(userId), {
      method: 'DELETE',
      credentials: 'same-origin',
      headers: { Accept: 'application/json', 'X-CSRF-Token': csrfToken() },
      body: JSON.stringify({ _csrf: csrfToken() })
    }).then(function (res) {
      return res.json().then(function (data) { return { ok: res.ok, data: data }; });
    }).then(function (result) {
      if (!result.ok) throw new Error(result.data && result.data.error ? result.data.error : 'Unblock failed.');
      var item = btn && btn.closest('.blocked-users-list__item');
      if (item) item.remove();
      var list = document.querySelector('.blocked-users-list');
      if (list && !list.querySelector('.blocked-users-list__item')) {
        var empty = document.createElement('p');
        empty.className = 'text-sm text-zinc-500';
        empty.setAttribute('data-i18n', 'blocks.empty');
        empty.textContent = (window.guezI18n && window.guezI18n.t) ? window.guezI18n.t('blocks.empty') : 'You have not blocked anyone.';
        list.replaceWith(empty);
      }
    }).catch(function (err) {
      alert(err.message || 'Unblock failed.');
    });
  }
  document.querySelectorAll('[data-unblock-user-id]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      unblockUser(Number(btn.dataset.unblockUserId), btn);
    });
  });
})();`);
}

module.exports = {
  registerUserBlockRoutes,
  renderProfileBlockedUsersSection,
  renderProfileBlocksScript
};