(function () {
  function csrfToken() {
    return window.__GUEZ_AUTH__?.csrfToken
      || window.__GUEZ_MFA__?.csrfToken
      || document.querySelector('input[name="_csrf"]')?.value
      || '';
  }

  function flash(el, message, type) {
    if (!el) return;
    let box = el.querySelector('.mfa-flash');
    if (!box) {
      box = document.createElement('p');
      box.className = 'mfa-flash';
      el.prepend(box);
    }
    box.className = `mfa-flash mfa-flash--${type || 'ok'}`;
    box.textContent = message;
  }

  function cloneOptions(options) {
    if (typeof structuredClone === 'function') return structuredClone(options);
    return JSON.parse(JSON.stringify(options));
  }

  async function postJson(url, body) {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json'
      },
      body: JSON.stringify({ ...body, _csrf: csrfToken() })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Request failed');
    return data;
  }

  function base64urlToBuffer(value) {
    const padding = '='.repeat((4 - (value.length % 4)) % 4);
    const base64 = (value + padding).replace(/-/g, '+').replace(/_/g, '/');
    const raw = atob(base64);
    const buffer = new ArrayBuffer(raw.length);
    const view = new Uint8Array(buffer);
    for (let i = 0; i < raw.length; i += 1) view[i] = raw.charCodeAt(i);
    return buffer;
  }

  function bufferToBase64url(buffer) {
    const bytes = new Uint8Array(buffer);
    let binary = '';
    for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  }

  function prepareRegistrationOptions(options) {
    const copy = cloneOptions(options);
    copy.challenge = base64urlToBuffer(copy.challenge);
    copy.user.id = base64urlToBuffer(copy.user.id);
    if (copy.excludeCredentials) {
      copy.excludeCredentials = copy.excludeCredentials.map((cred) => ({
        ...cred,
        id: base64urlToBuffer(cred.id)
      }));
    }
    return copy;
  }

  function prepareAuthenticationOptions(options) {
    const copy = cloneOptions(options);
    copy.challenge = base64urlToBuffer(copy.challenge);
    if (copy.allowCredentials) {
      copy.allowCredentials = copy.allowCredentials.map((cred) => ({
        ...cred,
        id: base64urlToBuffer(cred.id)
      }));
    }
    return copy;
  }

  function serializeRegistrationCredential(credential) {
    const response = credential.response;
    return {
      id: credential.id,
      rawId: bufferToBase64url(credential.rawId),
      type: credential.type,
      response: {
        clientDataJSON: bufferToBase64url(response.clientDataJSON),
        attestationObject: bufferToBase64url(response.attestationObject),
        transports: response.getTransports ? response.getTransports() : []
      },
      clientExtensionResults: credential.getClientExtensionResults ? credential.getClientExtensionResults() : {}
    };
  }

  function serializeAuthenticationCredential(credential) {
    const response = credential.response;
    return {
      id: credential.id,
      rawId: bufferToBase64url(credential.rawId),
      type: credential.type,
      response: {
        clientDataJSON: bufferToBase64url(response.clientDataJSON),
        authenticatorData: bufferToBase64url(response.authenticatorData),
        signature: bufferToBase64url(response.signature),
        userHandle: response.userHandle ? bufferToBase64url(response.userHandle) : undefined
      },
      clientExtensionResults: credential.getClientExtensionResults ? credential.getClientExtensionResults() : {}
    };
  }

  function showBackupCodes(panel, codes, title) {
    if (!panel) return;
    const pre = panel.querySelector('.mfa-backup-codes__list');
    const heading = panel.querySelector('.mfa-backup-codes__title');
    if (heading && title) heading.textContent = title;
    if (pre) pre.textContent = codes.join('\n');
    panel.classList.remove('hidden');
    panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function bindBackupPanel(panel) {
    if (!panel || panel.dataset.bound === '1') return;
    panel.dataset.bound = '1';
    const copyBtn = panel.querySelector('.mfa-backup-codes__copy');
    const doneBtn = panel.querySelector('.mfa-backup-codes__done');
    copyBtn?.addEventListener('click', async () => {
      const text = panel.querySelector('.mfa-backup-codes__list')?.textContent || '';
      try {
        await navigator.clipboard.writeText(text);
        flash(panel, 'Copied to clipboard.', 'ok');
      } catch {
        flash(panel, 'Could not copy automatically · select and copy the codes manually.', 'error');
      }
    });
    doneBtn?.addEventListener('click', () => {
      window.location.reload();
    });
  }

  function initTotpSetup() {
    const setupRoot = document.getElementById('mfa-totp-setup');
    if (!setupRoot) return;

    const setupPanel = document.getElementById('mfa-totp-setup-panel');
    const backupPanel = document.getElementById('mfa-totp-setup-backup');
    bindBackupPanel(backupPanel);

    document.getElementById('mfa-totp-setup-start')?.addEventListener('click', async () => {
      try {
        const data = await postJson('/api/mfa/totp/setup', {});
        document.getElementById('mfa-totp-qr').src = data.qrDataUrl;
        document.getElementById('mfa-totp-secret').textContent = data.secret;
        setupPanel?.classList.remove('hidden');
        flash(setupRoot, 'Scan the QR code with your authenticator app, then enter a code to confirm.', 'ok');
      } catch (e) {
        flash(setupRoot, e.message, 'error');
      }
    });

    document.getElementById('mfa-totp-setup-confirm')?.addEventListener('click', async () => {
      try {
        const code = document.getElementById('mfa-totp-setup-code')?.value || '';
        const data = await postJson('/api/mfa/totp/enable', { code });
        setupPanel?.querySelectorAll('input, button').forEach((el) => {
          if (!el.closest('.mfa-backup-codes')) el.disabled = true;
        });
        showBackupCodes(
          backupPanel,
          data.backupCodes,
          'Save these backup codes in a safe place (shown once):'
        );
        flash(setupRoot, 'Two-factor authentication enabled. Copy your backup codes before continuing.', 'ok');
      } catch (e) {
        flash(setupRoot, e.message, 'error');
      }
    });
  }

  function initTotpManage() {
    const manageRoot = document.getElementById('mfa-totp-manage');
    if (!manageRoot) return;

    const regenBackupPanel = document.getElementById('mfa-totp-regen-backup');
    bindBackupPanel(regenBackupPanel);

    document.getElementById('mfa-totp-disable-btn')?.addEventListener('click', async () => {
      try {
        const code = document.getElementById('mfa-totp-disable-code')?.value || '';
        await postJson('/api/mfa/totp/disable', { code });
        flash(manageRoot, 'Two-factor authentication disabled.', 'ok');
        window.location.reload();
      } catch (e) {
        flash(manageRoot, e.message, 'error');
      }
    });

    document.getElementById('mfa-totp-regen-btn')?.addEventListener('click', async () => {
      try {
        const code = document.getElementById('mfa-totp-disable-code')?.value || '';
        const data = await postJson('/api/mfa/totp/regenerate-backup', { code });
        showBackupCodes(
          regenBackupPanel,
          data.backupCodes,
          'New backup codes (shown once):'
        );
        flash(manageRoot, 'Backup codes regenerated. Copy them before continuing.', 'ok');
      } catch (e) {
        flash(manageRoot, e.message, 'error');
      }
    });
  }

  function initPasskeys() {
    const passkeyRoot = document.getElementById('mfa-passkey-add');
    if (!passkeyRoot) return;

    document.getElementById('mfa-passkey-add-btn')?.addEventListener('click', async () => {
      try {
        if (!window.PublicKeyCredential) throw new Error('Passkeys are not supported in this browser.');
        const deviceName = document.getElementById('mfa-passkey-name')?.value || '';
        const start = await postJson('/api/mfa/passkey/register/options', { deviceName });
        const options = prepareRegistrationOptions(start.options);
        const credential = await navigator.credentials.create({ publicKey: options });
        if (!credential) throw new Error('Passkey registration was cancelled.');
        await postJson('/api/mfa/passkey/register/verify', {
          challengeId: start.challengeId,
          credential: serializeRegistrationCredential(credential)
        });
        flash(passkeyRoot, 'Passkey added.', 'ok');
        window.location.reload();
      } catch (e) {
        flash(passkeyRoot, e.message, 'error');
      }
    });

    document.querySelectorAll('.mfa-passkey-delete').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!window.confirm('Remove this passkey?')) return;
        try {
          await postJson(`/api/mfa/passkey/${btn.getAttribute('data-passkey-id')}/delete`, {});
          window.location.reload();
        } catch (e) {
          alert(e.message);
        }
      });
    });
  }

  function initLoginPasskey() {
    const btn = document.getElementById('login-passkey-btn');
    if (!btn) return;
    btn.addEventListener('click', async () => {
      try {
        if (!window.PublicKeyCredential) throw new Error('Passkeys are not supported in this browser.');
        const start = await postJson('/api/mfa/passkey/login/options', {});
        const options = prepareAuthenticationOptions(start.options);
        const credential = await navigator.credentials.get({ publicKey: options });
        if (!credential) throw new Error('Passkey sign-in was cancelled.');
        const result = await postJson('/api/mfa/passkey/login/verify', {
          challengeId: start.challengeId,
          credential: serializeAuthenticationCredential(credential)
        });
        window.location.href = result.redirect || '/watchlist';
      } catch (e) {
        alert(e.message);
      }
    });
  }

  function initProfileMfa() {
    initTotpSetup();
    initTotpManage();
    initPasskeys();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      initProfileMfa();
      initLoginPasskey();
    });
  } else {
    initProfileMfa();
    initLoginPasskey();
  }
})();