const { MESSAGE_MAX_LENGTH } = require('./private-messages');

const PM_ASSET_VERSION = '20261007accent';

const PM_SCROLLBAR_CSS = `
.pm-modal__thread,
.pm-modal__input {
  color-scheme: dark;
  scrollbar-width: thin;
  scrollbar-color: #27272a #09090b;
}
.pm-modal__thread::-webkit-scrollbar,
.pm-modal__input::-webkit-scrollbar {
  width: 10px;
}
.pm-modal__thread::-webkit-scrollbar-track,
.pm-modal__input::-webkit-scrollbar-track {
  background: #09090b !important;
  border-radius: 0 !important;
}
.pm-modal__thread::-webkit-scrollbar-thumb,
.pm-modal__input::-webkit-scrollbar-thumb {
  background-color: #18181b !important;
  background-image: none !important;
  border-radius: 0 !important;
  border: 1px solid #3f3f46;
  transition: border-color 0.15s ease, background-color 0.15s ease, box-shadow 0.15s ease;
}
.pm-modal__thread::-webkit-scrollbar-thumb:hover,
.pm-modal__input::-webkit-scrollbar-thumb:hover {
  background-color: #0a0a0a !important;
  border-color: rgb(var(--guez-accent-rgb) / 0.85) !important;
  box-shadow:
    0 0 0 1px rgb(var(--guez-accent-rgb) / 0.3),
    0 0 14px rgb(var(--guez-accent-rgb) / 0.35) !important;
}
.pm-modal__thread::-webkit-scrollbar-corner,
.pm-modal__input::-webkit-scrollbar-corner {
  background: #09090b;
}
`.trim();

function renderPrivateMessageScrollbarStyle() {
  return `<style id="pm-scrollbar-inline">${PM_SCROLLBAR_CSS}</style>`;
}

function renderPrivateMessageToolbar() {
  return `<div class="pm-modal__toolbar" data-pm-toolbar role="toolbar" data-i18n-aria-label="pm.format.toolbar" aria-label="Formatting">
    <button type="button" class="pm-modal__tool" data-pm-format="bold" data-i18n-title="pm.format.bold" data-i18n-aria-label="pm.format.bold" title="Bold" aria-label="Bold"><i class="fa-solid fa-bold" aria-hidden="true"></i></button>
    <button type="button" class="pm-modal__tool" data-pm-format="italic" data-i18n-title="pm.format.italic" data-i18n-aria-label="pm.format.italic" title="Italic" aria-label="Italic"><i class="fa-solid fa-italic" aria-hidden="true"></i></button>
    <span class="pm-modal__toolbar-sep" aria-hidden="true"></span>
    <button type="button" class="pm-modal__tool" data-pm-emoji-btn data-i18n-title="pm.emoji" data-i18n-aria-label="pm.emoji" title="Emoji" aria-label="Emoji" aria-pressed="false"><i class="fa-regular fa-face-smile" aria-hidden="true"></i></button>
    <button type="button" class="pm-modal__tool" data-pm-attach data-i18n-title="pm.attach" data-i18n-aria-label="pm.attach" title="Attach photo or video" aria-label="Attach photo or video"><i class="fa-solid fa-paperclip" aria-hidden="true"></i></button>
    <button type="button" class="pm-modal__tool" data-pm-ephemeral data-i18n-title="pm.ephemeral" data-i18n-aria-label="pm.ephemeral" title="View once (10s)" aria-label="View once (10s)" aria-pressed="false" hidden><i class="fa-solid fa-clock-rotate-left" aria-hidden="true"></i></button>
    <button type="button" class="pm-modal__tool pm-modal__tool--voice" data-pm-voice data-i18n-title="pm.voiceHold" data-i18n-aria-label="pm.voiceHold" title="Hold to record" aria-label="Hold to record"><i class="fa-solid fa-microphone" aria-hidden="true"></i></button>
    <input type="file" class="pm-modal__file" data-pm-attach-input accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,audio/*" hidden>
  </div>
  <div class="pm-modal__picker" data-pm-picker hidden></div>
  <div class="pm-modal__record-hud" data-pm-record-hud hidden>
    <span class="pm-modal__record-dot" aria-hidden="true"></span>
    <span class="pm-modal__record-time" data-pm-record-time>0:00</span>
    <span class="pm-modal__record-hint" data-pm-record-hint data-i18n="pm.voiceSlideCancel">Slide left to cancel</span>
  </div>`;
}

function renderPrivateMessageAssets() {
  return `${renderPrivateMessageScrollbarStyle()}
  <link rel="stylesheet" href="/assets/private-messages.css?v=${PM_ASSET_VERSION}">
  <script src="/assets/private-messages.js?v=${PM_ASSET_VERSION}" defer></script>`;
}

function renderPrivateMessageModal() {
  return `<div id="pm-modal" class="pm-modal" hidden data-pm-max-len="${MESSAGE_MAX_LENGTH}" aria-labelledby="pm-modal-title" role="dialog" aria-modal="true">
    <div class="pm-modal__backdrop" data-pm-backdrop></div>
    <div class="pm-modal__panel">
      <div class="pm-modal__head">
        <h2 id="pm-modal-title" class="pm-modal__title" data-pm-title><span data-pm-title-prefix data-i18n="pm.titlePrefix">Message</span> <span class="pm-modal__title-name" data-pm-title-name>…</span></h2>
        <div class="pm-modal__head-actions">
          <div class="pm-modal__more" data-pm-more>
            <button type="button" class="pm-modal__icon-btn" data-pm-more-toggle data-i18n-title="pm.more" data-i18n-aria-label="pm.more" title="More" aria-label="More" aria-haspopup="true" aria-expanded="false"><i class="fa-solid fa-ellipsis" aria-hidden="true"></i></button>
            <div class="pm-modal__more-menu" data-pm-more-menu hidden role="menu">
              <button type="button" class="pm-modal__more-item pm-modal__more-item--danger" data-pm-block role="menuitem" hidden data-i18n="blocks.blockBtn">Block</button>
              <button type="button" class="pm-modal__more-item" data-pm-unblock role="menuitem" hidden data-i18n="blocks.unblock">Unblock</button>
            </div>
          </div>
          <button type="button" class="pm-modal__icon-btn" data-pm-archive data-i18n-title="pm.archive" data-i18n-aria-label="pm.archive" title="Archive" aria-label="Archive"><i class="fa-solid fa-box-archive" aria-hidden="true"></i></button>
          <button type="button" class="pm-modal__icon-btn" data-pm-clear data-i18n-title="pm.clear" data-i18n-aria-label="pm.clear" title="Clear conversation" aria-label="Clear conversation"><i class="fa-regular fa-trash-can" aria-hidden="true"></i></button>
          <button type="button" class="pm-modal__icon-btn pm-modal__close" data-pm-close data-i18n-aria-label="pm.close" aria-label="Close"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button>
        </div>
      </div>
      <div class="pm-modal__thread" data-pm-thread></div>
      <form class="pm-modal__compose" data-pm-form>
        ${renderPrivateMessageToolbar()}
        <div class="pm-modal__attach-preview" data-pm-attach-preview hidden></div>
        <textarea class="pm-modal__input" data-pm-input data-i18n-placeholder="pm.placeholder" placeholder="Write your message…" rows="3" maxlength="${MESSAGE_MAX_LENGTH}"></textarea>
        <p class="pm-modal__error" data-pm-error hidden></p>
        <div class="pm-modal__foot">
          <span class="pm-modal__counter" data-pm-counter>0/${MESSAGE_MAX_LENGTH}</span>
          <button type="submit" class="pm-modal__send" data-pm-send data-i18n="pm.send">Send</button>
        </div>
      </form>
    </div>
  </div>`;
}

module.exports = {
  PM_ASSET_VERSION,
  PM_SCROLLBAR_CSS,
  MESSAGE_MAX_LENGTH,
  renderPrivateMessageAssets,
  renderPrivateMessageScrollbarStyle,
  renderPrivateMessageToolbar,
  renderPrivateMessageModal
};