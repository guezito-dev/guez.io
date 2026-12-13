/**
 * Public Discord guide: invite bot + news webhooks + request form.
 * GET /discord · POST /discord/request-webhook
 */

const { inlineScript } = require('../lib/csp');
const {
  escapeHtml,
  renderSiteHeader,
  renderSiteFooterWrapped,
  SITE_PAGE_SHELL,
  AUTH_LINK_CSS,
  SITE_LOGO_CSS,
  SITE_FOOTER_CSS,
  FAVICON_LINK,
  ACTIVITY_NOTIFICATIONS_CSS,
  renderClientAuthScript,
  renderSitePageHead
} = require('./nav');
const { issueCsrfToken, csrfField } = require('./security');
const { getDiscordBotInviteUrl } = require('../lib/discord-interactions');
const { submitNewsWebhookRequest } = require('../lib/discord-news-webhook-requests');
const { submitWatchlistWebhookRequest } = require('../lib/discord-watchlist-webhook-requests');
const { notifyAdminsOfDiscordWebhookRequest } = require('../lib/push-notifications');

function notifyAdminsOfWebhookForm(db, row, kind) {
  if (!row?.id) return;
  notifyAdminsOfDiscordWebhookRequest(db, {
    id: row.id,
    kind,
    label: row.label
  }).catch((err) => {
    console.warn(`[discord-webhook-request] push ${kind}:`, err.message);
  });
}

const ASSET_V = '20260903i';

const DISCORD_LOGO_SVG = `<svg class="dc-guide__discord-logo" viewBox="0 0 127.14 96.36" width="36" height="28" aria-hidden="true" focusable="false"><path fill="currentColor" d="M107.7,8.07A105.15,105.15,0,0,0,81.47,0a72.06,72.06,0,0,0-3.36,6.83A97.68,97.68,0,0,0,49,6.83,72.37,72.37,0,0,0,45.64,0,105.89,105.89,0,0,0,19.39,8.09C2.79,32.65-1.71,56.6.54,80.21a105.73,105.73,0,0,0,32.17,16.15,77.7,77.7,0,0,0,6.89-11.11,68.42,68.42,0,0,1-10.85-5.18c.91-.66,1.8-1.34,2.66-2a75.57,75.57,0,0,0,64.32,0c.87.71,1.76,1.39,2.66,2a68.68,68.68,0,0,1-10.87,5.19,77,77,0,0,0,6.89,11.1,105.25,105.25,0,0,0,32.19-16.14c2.64-27.38-4.51-51.11-18.85-72.15ZM42.45,65.69C36.18,65.69,31,60,31,53s5-12.74,11.43-12.74S54,46,53.89,53,48.84,65.69,42.45,65.69Zm42.24,0C78.41,65.69,73.25,60,73.25,53s5-12.74,11.44-12.74S96.23,46,96.12,53,91.08,65.69,84.69,65.69Z"/></svg>`;

const DISCORD_GUIDE_CSS = `
.dc-guide {
  /* Same width as .site-header-block (SITE_PAGE_SHELL content column) */
  max-width: none;
  width: 100%;
  margin: 1.75rem 0 2.5rem;
  padding: 1.5rem 1.35rem 2rem;
  border: 1px solid #27272a;
  background: #09090b;
  border-radius: 0;
  box-sizing: border-box;
}
.dc-guide__hero {
  display: grid;
  gap: 1.1rem;
  margin: 0 0 1.75rem;
}
.dc-guide__brand {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  flex-wrap: wrap;
}
.dc-guide__discord-logo {
  flex: 0 0 auto;
  color: #5865F2;
  display: block;
}
.dc-guide__brand h1 {
  margin: 0;
  line-height: 1.2;
}
.dc-guide__lead {
  font-size: 0.98rem;
  line-height: 1.65;
  color: #a1a1aa;
  margin: 0;
  max-width: 46rem;
}
.dc-guide__intro {
  display: grid;
  gap: 0.7rem;
  max-width: 46rem;
}
.dc-guide__intro > p {
  font-size: 0.98rem;
  line-height: 1.65;
  color: #a1a1aa;
  margin: 0;
}
.dc-guide__intro-how {
  font-size: 0.9rem !important;
  color: #71717a !important;
}
.dc-guide__pills {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
}
.dc-guide__pill {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.4rem 0.75rem;
  border: 1px solid #3f3f46;
  background: rgba(39, 39, 42, 0.55);
  color: #d4d4d8;
  font-size: 0.78rem;
  font-weight: 650;
  text-decoration: none;
  border-radius: 0;
}
.dc-guide__pill:hover { border-color: #5865F2; color: #c7d2fe; }
.dc-guide__pill--bot {
  border-color: rgba(88, 101, 242, 0.55);
  background: rgba(88, 101, 242, 0.14);
  color: #c7d2fe;
}
.dc-guide__pill--news {
  border-color: rgba(167, 139, 250, 0.55);
  background: rgba(91, 33, 182, 0.18);
  color: #ddd6fe;
}
.dc-guide__cta-row {
  display: flex;
  flex-wrap: wrap;
  gap: 0.55rem;
  align-items: center;
}
.dc-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.45rem;
  padding: 0.65rem 1.05rem;
  font-size: 0.9rem;
  font-weight: 700;
  border: 1px solid transparent;
  text-decoration: none;
  border-radius: 0;
  cursor: pointer;
  line-height: 1.2;
}
.dc-btn--blurple {
  background: #5865F2;
  color: #fff;
}
.dc-btn--blurple:hover { background: #4752c4; color: #fff; }
.dc-btn--ghost {
  background: rgba(39, 39, 42, 0.55);
  border-color: #3f3f46;
  color: #e4e4e7;
}
.dc-btn--ghost:hover { border-color: #5865F2; color: #c7d2fe; }
.dc-btn--submit {
  background: #10b981;
  color: #052e1c;
}
.dc-btn--submit:hover { background: var(--guez-accent); }
.dc-guide__toc {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.65rem;
  margin: 0 0 2rem;
}
@media (max-width: 720px) {
  .dc-guide__toc { grid-template-columns: 1fr; }
}
.dc-guide__toc a {
  display: block;
  padding: 0.85rem 0.95rem;
  border: 1px solid #27272a;
  background: #09090b;
  color: #e4e4e7;
  text-decoration: none;
  border-radius: 0;
}
.dc-guide__toc a:hover { border-color: #5865F2; }
.dc-guide__toc strong { display: block; font-size: 0.95rem; margin-bottom: 0.35rem; }
.dc-guide__toc span { display: block; font-size: 0.8rem; color: #a1a1aa; line-height: 1.45; }
.dc-section {
  margin: 0 0 2.4rem;
  padding-top: 0.35rem;
  border-top: 1px solid #27272a;
}
.dc-section > h2 {
  font-size: 1.35rem;
  font-weight: 750;
  color: #f4f4f5;
  margin: 1.35rem 0 0.55rem;
}
.dc-section > p, .dc-prose {
  font-size: 0.9375rem;
  line-height: 1.65;
  color: #a1a1aa;
  margin: 0 0 0.85rem;
}
.dc-steps {
  margin: 0.85rem 0 1.15rem;
  padding: 0;
  list-style: none;
  counter-reset: dcstep;
  display: grid;
  gap: 0.7rem;
}
.dc-steps li {
  counter-increment: dcstep;
  display: grid;
  grid-template-columns: 1.7rem minmax(0, 1fr);
  gap: 0.7rem;
  align-items: start;
  font-size: 0.9rem;
  line-height: 1.55;
  color: #d4d4d8;
}
.dc-steps li::before {
  content: counter(dcstep);
  grid-column: 1;
  grid-row: 1;
  width: 1.7rem;
  height: 1.7rem;
  border-radius: 0;
  background: rgba(88, 101, 242, 0.18);
  border: 1px solid rgba(88, 101, 242, 0.45);
  color: #c7d2fe;
  font-size: 0.75rem;
  font-weight: 800;
  display: flex;
  align-items: center;
  justify-content: center;
  margin-top: 0.05rem;
  flex-shrink: 0;
}
.dc-steps__body {
  grid-column: 2;
  grid-row: 1;
  min-width: 0;
  display: block;
}
.dc-steps code, .dc-prose code, .dc-cmd {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 0.84em;
  background: #18181b;
  border: 1px solid #27272a;
  padding: 0.08rem 0.32rem;
  color: #e4e4e7;
  border-radius: 0;
}
.dc-cmd-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr));
  gap: 0.65rem;
  margin: 0.85rem 0 1.15rem;
}
.dc-cmd-card {
  border: 1px solid #27272a;
  background: #09090b;
  padding: 0.8rem 0.9rem;
  border-radius: 0;
}
.dc-cmd-card h3 {
  margin: 0 0 0.35rem;
  font-size: 0.95rem;
  color: #f4f4f5;
}
.dc-cmd-card p {
  margin: 0;
  font-size: 0.8rem;
  line-height: 1.45;
  color: #a1a1aa;
}
.dc-media {
  margin: 1rem 0 1.25rem;
  border: 1px solid #27272a;
  background: #09090b;
  border-radius: 0;
  overflow: hidden;
}
.dc-media__label {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  padding: 0.55rem 0.8rem;
  border-bottom: 1px solid #27272a;
  font-size: 0.72rem;
  font-weight: 650;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: #71717a;
}
.dc-media video, .dc-media img {
  display: block;
  width: 100%;
  height: auto;
  background: #1e1f22;
}
.dc-media__fallback {
  padding: 0.85rem 1rem 1rem;
}
.dc-mock {
  --dc-bg: #313338;
  --dc-sidebar: #2b2d31;
  --dc-deep: #1e1f22;
  --dc-text: #dbdee1;
  --dc-muted: #949ba4;
  --dc-blurple: #5865F2;
  font-family: "gg sans", "Noto Sans", "Helvetica Neue", Helvetica, Arial, sans-serif;
  background: var(--dc-bg);
  color: var(--dc-text);
  min-height: 280px;
  position: relative;
  overflow: hidden;
}
.dc-mock__bar {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  padding: 0.65rem 0.9rem;
  background: var(--dc-bg);
  border-bottom: 1px solid rgba(0,0,0,0.25);
  font-weight: 700;
  font-size: 0.95rem;
}
.dc-mock__hash { color: var(--dc-muted); font-weight: 700; margin-right: 0.15rem; }
.dc-mock__body { padding: 0.85rem 1rem 1.1rem; }
.dc-msg {
  display: grid;
  grid-template-columns: 40px 1fr;
  gap: 0.7rem;
  align-items: start;
  opacity: 0;
  transform: translateY(10px);
  animation: dc-msg-in 0.55s ease forwards;
}
.dc-msg + .dc-msg { margin-top: 1rem; }
.dc-msg__avatar {
  width: 40px; height: 40px; border-radius: 50%;
  background: #5865F2;
  object-fit: cover;
}
.dc-msg__avatar--bot { background: #10b981; }
.dc-msg__meta { font-size: 0.78rem; color: var(--dc-muted); margin-bottom: 0.2rem; }
.dc-msg__name { color: #fff; font-weight: 650; margin-right: 0.4rem; font-size: 0.92rem; }
.dc-msg__bot {
  display: inline-block;
  font-size: 0.62rem;
  font-weight: 750;
  background: var(--dc-blurple);
  color: #fff;
  padding: 0.05rem 0.28rem;
  border-radius: 0.2rem;
  vertical-align: 0.08rem;
  margin-right: 0.35rem;
}
.dc-embed {
  margin-top: 0.35rem;
  max-width: 28rem;
  background: #2b2d31;
  border-left: 4px solid #00ff98;
  border-radius: 0 0.3rem 0.3rem 0;
  padding: 0.55rem 0.7rem 0.65rem;
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 0.45rem 0.7rem;
}
.dc-embed--news { border-left-color: #a78bfa; max-width: 32rem; }
.dc-embed__title {
  color: #00a8fc;
  font-weight: 650;
  font-size: 0.95rem;
  grid-column: 1;
}
.dc-embed__title a { color: inherit; text-decoration: none; }
.dc-embed__desc {
  grid-column: 1;
  white-space: pre-wrap;
  font-size: 0.84rem;
  line-height: 1.4;
  color: #dbdee1;
}
.dc-embed__thumb {
  grid-column: 2;
  grid-row: 1 / span 3;
  width: 70px; height: 70px;
  border-radius: 0.3rem;
  object-fit: cover;
}
.dc-embed__image {
  grid-column: 1 / -1;
  width: 100%;
  max-height: 180px;
  object-fit: cover;
  border-radius: 0.3rem;
  margin-top: 0.25rem;
}
.dc-embed__footer {
  grid-column: 1 / -1;
  font-size: 0.72rem;
  color: var(--dc-muted);
  margin-top: 0.2rem;
}
.dc-composer {
  margin: 0.85rem 1rem 1rem;
  background: #383a40;
  border-radius: 0.5rem;
  padding: 0.7rem 0.85rem;
  color: var(--dc-muted);
  font-size: 0.92rem;
  position: relative;
}
.dc-composer__typed {
  color: #fff;
  border-right: 2px solid #fff;
  white-space: nowrap;
  overflow: hidden;
  display: inline-block;
  max-width: 100%;
  animation: dc-type 3.2s steps(24, end) infinite, dc-caret 0.8s step-end infinite;
}
.dc-slash-menu {
  position: absolute;
  left: 0.6rem; right: 0.6rem; bottom: calc(100% + 0.35rem);
  background: #111214;
  border: 1px solid #1e1f22;
  border-radius: 0.45rem;
  padding: 0.35rem;
  box-shadow: 0 8px 24px rgba(0,0,0,0.45);
  animation: dc-fade 0.35s ease;
}
.dc-slash-menu__item {
  display: flex;
  gap: 0.55rem;
  align-items: center;
  padding: 0.45rem 0.5rem;
  border-radius: 0.3rem;
  font-size: 0.85rem;
}
.dc-slash-menu__item.is-active { background: #5865F2; color: #fff; }
.dc-slash-menu__item span { color: inherit; opacity: 0.75; font-size: 0.75rem; }
.dc-mock--rank .dc-msg--cmd { animation-delay: 3.4s; }
.dc-mock--rank .dc-msg--reply { animation-delay: 4.1s; }
.dc-mock--news .dc-msg--news { animation-delay: 0.35s; }
@keyframes dc-msg-in {
  to { opacity: 1; transform: translateY(0); }
}
@keyframes dc-type {
  0%, 8% { width: 0; }
  45%, 78% { width: 15ch; }
  92%, 100% { width: 0; }
}
@keyframes dc-caret {
  50% { border-color: transparent; }
}
@keyframes dc-fade {
  from { opacity: 0; transform: translateY(4px); }
  to { opacity: 1; transform: none; }
}
.dc-figure-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr));
  gap: 0.75rem;
  margin: 0.85rem 0 1.15rem;
}
.dc-figure {
  border: 1px solid #27272a;
  background: #09090b;
  border-radius: 0;
  overflow: hidden;
}
.dc-figure img {
  display: block;
  width: 100%;
  height: auto;
  background: #1e1f22;
}
.dc-figure figcaption {
  padding: 0.55rem 0.7rem 0.7rem;
  font-size: 0.75rem;
  line-height: 1.4;
  color: #a1a1aa;
}
.dc-form {
  border: 1px solid #27272a;
  background: #09090b;
  border-radius: 0;
  padding: 1rem 1rem 1.1rem;
  margin: 1rem 0 0;
}
.dc-form h3 {
  margin: 0 0 0.35rem;
  font-size: 1.05rem;
  color: #f4f4f5;
}
.dc-form__help {
  margin: 0 0 0.9rem;
  font-size: 0.8rem;
  color: #71717a;
  line-height: 1.45;
}
.dc-form__grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr));
  gap: 0.75rem;
}
.dc-field label {
  display: block;
  font-size: 0.75rem;
  font-weight: 650;
  color: #a1a1aa;
  margin-bottom: 0.3rem;
}
.dc-field input, .dc-field textarea {
  width: 100%;
  box-sizing: border-box;
  background: #18181b;
  border: 1px solid #3f3f46;
  color: #f4f4f5;
  padding: 0.55rem 0.65rem;
  border-radius: 0;
  font-size: 0.9rem;
}
.dc-field input:focus, .dc-field textarea:focus {
  outline: none;
  border-color: #5865F2;
}
.dc-field textarea { min-height: 4.5rem; resize: vertical; }
.dc-checks {
  display: flex;
  flex-wrap: wrap;
  gap: 0.65rem 1rem;
  margin: 0.85rem 0 1rem;
}
.dc-checks label {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  font-size: 0.85rem;
  color: #d4d4d8;
  cursor: pointer;
}
.dc-honeypot {
  position: absolute;
  left: -10000px;
  opacity: 0;
  height: 0;
  width: 0;
  overflow: hidden;
}
.dc-flash {
  margin: 0 0 1rem;
  padding: 0.7rem 0.85rem;
  border-radius: 0;
  font-size: 0.875rem;
  line-height: 1.45;
}
.dc-flash--ok {
  background: rgba(16, 185, 129, 0.12);
  border: 1px solid rgba(16, 185, 129, 0.4);
  color: #a7f3d0;
}
.dc-flash--err {
  background: rgba(248, 113, 113, 0.1);
  border: 1px solid rgba(248, 113, 113, 0.35);
  color: #fecaca;
}
.dc-note {
  font-size: 0.78rem;
  color: #71717a;
  margin: 0.75rem 0 0;
  line-height: 1.45;
}
.dc-faq-list {
  display: grid;
  gap: 0.55rem;
  margin: 0.85rem 0 0;
}
.dc-faq {
  border: 1px solid #27272a;
  background: #09090b;
  border-radius: 0;
}
.dc-faq[open] { border-color: #3f3f46; }
.dc-faq > summary {
  list-style: none;
  cursor: pointer;
  padding: 0.85rem 1rem;
  font-size: 0.92rem;
  font-weight: 650;
  color: #e4e4e7;
  line-height: 1.45;
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.75rem;
}
.dc-faq > summary::-webkit-details-marker { display: none; }
.dc-faq > summary::after {
  content: "+";
  flex: 0 0 auto;
  color: #71717a;
  font-weight: 700;
  font-size: 1.05rem;
  line-height: 1;
  margin-top: 0.1rem;
}
.dc-faq[open] > summary::after { content: "–"; color: #a1a1aa; }
.dc-faq > summary:hover { color: #f4f4f5; }
/* Tailwind preflight can force display:block and break native <details> hide */
.dc-faq:not([open]) > *:not(summary) { display: none !important; }
.dc-faq__a {
  padding: 0 1rem 0.95rem;
  font-size: 1.05rem;
  line-height: 1.65;
  color: #d4d4d8;
  border-top: 1px solid #27272a;
  padding-top: 0.75rem;
  margin: 0 0.15rem;
}
.dc-faq__a a { color: #6ee7b7; }
.dc-setup {
  margin: 0;
  border-color: #27272a;
}
.dc-setup > summary {
  font-size: 1.05rem;
  font-weight: 750;
  color: #f4f4f5;
}
.dc-setup__body {
  padding: 0.85rem 1rem 1.1rem;
  border-top: 1px solid #27272a;
}
.dc-setup__body > .dc-prose:first-child { margin-top: 0.15rem; }
.dc-setup__body .dc-figure-grid { margin-top: 0.85rem; }
.dc-section--setup {
  border-top: none;
  margin: 0 0 0.75rem;
  padding-top: 0;
}
.dc-section--setup + .dc-section--setup { margin-top: 0.55rem; }
.dc-setups {
  display: grid;
  gap: 0.55rem;
  margin: 0 0 2rem;
}
@media (max-width: 640px) {
  .dc-embed__thumb { width: 56px; height: 56px; }
  .dc-mock { min-height: 240px; }
}
@media (prefers-reduced-motion: reduce) {
  .dc-msg, .dc-composer__typed, .dc-slash-menu {
    animation: none !important;
    opacity: 1 !important;
    transform: none !important;
    width: auto !important;
    border-right: 0 !important;
  }
}
`;

function renderFlash(flash) {
  if (!flash) return '';
  const cls = flash.type === 'ok' ? 'dc-flash--ok' : 'dc-flash--err';
  return `<div class="dc-flash ${cls}" role="status">${escapeHtml(flash.text)}</div>`;
}

function renderVideoBlock({ src, poster, labelKey, labelFallback }) {
  return `<div class="dc-media">
    <div class="dc-media__label"><span data-i18n="${escapeHtml(labelKey)}">${escapeHtml(labelFallback)}</span><span>vidéo</span></div>
    <video controls playsinline preload="metadata" poster="${escapeHtml(poster)}" src="${escapeHtml(src)}">
      <a href="${escapeHtml(src)}">Télécharger la vidéo</a>
    </video>
  </div>`;
}

function renderRequestForm(csrf, { defaults = {} } = {}) {
  const label = escapeHtml(defaults.label || '');
  const contact = escapeHtml(defaults.contact || '');
  const url = escapeHtml(defaults.url || '');
  return `<form class="dc-form" method="post" action="/discord/request-webhook" id="discord-webhook-request">
    ${csrf}
    <h3 data-i18n="discord.form.title">Demander l’ajout de ton webhook</h3>
    <p class="dc-form__help" data-i18n-html="discord.form.help">
      Colle l’URL du webhook créé dans Discord. Après validation sur guez.io, les <strong>News guez.io</strong> partiront automatiquement sur ton salon.
    </p>
    <div class="dc-honeypot" aria-hidden="true">
      <label>Website <input type="text" name="website" tabindex="-1" autocomplete="off"></label>
    </div>
    <input type="hidden" name="channel_news" value="1">
    <div class="dc-form__grid">
      <div class="dc-field">
        <label for="dc-label" data-i18n="discord.form.server">Nom du serveur Discord</label>
        <input id="dc-label" name="label" maxlength="80" required value="${label}" placeholder="GUEZ" autocomplete="organization">
      </div>
      <div class="dc-field">
        <label for="dc-contact" data-i18n="discord.form.contact">Contact (Discord ou e-mail)</label>
        <input id="dc-contact" name="contact" maxlength="120" required value="${contact}" placeholder="guezito ou contact@guez.io" autocomplete="email">
      </div>
    </div>
    <div class="dc-field" style="margin-top:0.75rem">
      <label for="dc-url" data-i18n="discord.form.url">URL du webhook</label>
      <input id="dc-url" type="url" name="url" required value="${url}" placeholder="https://discord.com/api/webhooks/…" autocomplete="off" spellcheck="false">
    </div>
    <div class="dc-guide__cta-row" style="margin-top:0.9rem">
      <button type="submit" class="dc-btn dc-btn--submit" data-track="discord_click" data-track-label="form:submit-news" data-track-meta='{"section":"news","action":"submit"}' data-i18n="discord.form.submit">Envoyer la demande</button>
    </div>
    <p class="dc-note" data-i18n-html="discord.form.privacy">
      L’URL webhook donne le droit de poster dans ton salon : ne la partage qu’ici. Tu peux régénérer le webhook dans Discord à tout moment.
    </p>
  </form>`;
}

function renderWatchlistRequestForm(csrf, { defaults = {} } = {}) {
  const label = escapeHtml(defaults.label || '');
  const contact = escapeHtml(defaults.contact || '');
  const guezUsername = escapeHtml(defaults.guezUsername || '');
  const url = escapeHtml(defaults.url || '');
  const note = escapeHtml(defaults.note || '');
  return `<form class="dc-form" method="post" action="/discord/request-watchlist-webhook" id="discord-watchlist-webhook-request">
    ${csrf}
    <h3 data-i18n="discord.wlForm.title">Demander un webhook Watchlist</h3>
    <p class="dc-form__help" data-i18n-html="discord.wlForm.help">
      Flux <strong>clés timed</strong> uniquement. Après validation, on branche ton salon sur le compte / groupe Watchlist indiqué.
    </p>
    <div class="dc-honeypot" aria-hidden="true">
      <label>Website <input type="text" name="website" tabindex="-1" autocomplete="off"></label>
    </div>
    <div class="dc-form__grid">
      <div class="dc-field">
        <label for="dc-wl-label" data-i18n="discord.form.server">Nom du serveur Discord</label>
        <input id="dc-wl-label" name="label" maxlength="80" required value="${label}" placeholder="GUEZ" autocomplete="organization">
      </div>
      <div class="dc-field">
        <label for="dc-wl-contact" data-i18n="discord.form.contact">Contact (Discord ou e-mail)</label>
        <input id="dc-wl-contact" name="contact" maxlength="120" required value="${contact}" placeholder="guezito ou contact@guez.io" autocomplete="email">
      </div>
      <div class="dc-field">
        <label for="dc-wl-user" data-i18n="discord.wlForm.username">Compte guez.io</label>
        <input id="dc-wl-user" name="guezUsername" maxlength="32" required value="${guezUsername}" placeholder="guezito" autocomplete="username">
      </div>
    </div>
    <div class="dc-field" style="margin-top:0.75rem">
      <label for="dc-wl-url" data-i18n="discord.form.url">URL du webhook</label>
      <input id="dc-wl-url" type="url" name="url" required value="${url}" placeholder="https://discord.com/api/webhooks/…" autocomplete="off" spellcheck="false">
    </div>
    <div class="dc-field" style="margin-top:0.75rem">
      <label for="dc-wl-note" data-i18n="discord.wlForm.note">Filtres / notes</label>
      <textarea id="dc-wl-note" name="note" maxlength="500" required placeholder="Ex. clés ≥ +10, WCL obligatoire, afficher les morts…">${note}</textarea>
    </div>
    <div class="dc-guide__cta-row" style="margin-top:0.9rem">
      <button type="submit" class="dc-btn dc-btn--submit" data-track="discord_click" data-track-label="form:submit-watchlist" data-track-meta='{"section":"watchlist","action":"submit"}' data-i18n="discord.wlForm.submit">Envoyer la demande Watchlist</button>
    </div>
    <p class="dc-note" data-i18n-html="discord.form.privacy">
      L’URL webhook donne le droit de poster dans ton salon : ne la partage qu’ici. Tu peux régénérer le webhook dans Discord à tout moment.
    </p>
  </form>`;
}

function renderDiscordGuidePage({ user, csrf, csrfToken, cspNonce, flash, inviteUrl, hasVideos }) {
  const rankVideo = hasVideos.rank
    ? renderVideoBlock({
      src: `/assets/discord-guide/rank-demo.mp4?v=${ASSET_V}`,
      poster: `/assets/discord-guide/rank-demo-poster.jpg?v=${ASSET_V}`,
      labelKey: 'discord.demo.rankVideo',
      labelFallback: 'Vidéo · /rank Yursh et /cutoffs'
    })
    : '';
  const newsVideo = hasVideos.news
    ? renderVideoBlock({
      src: `/assets/discord-guide/news-demo.mp4?v=${ASSET_V}`,
      poster: `/assets/discord-guide/news-demo-poster.jpg?v=${ASSET_V}`,
      labelKey: 'discord.demo.newsVideo',
      labelFallback: 'Vidéo · les 3 dernières news'
    })
    : '';
  const watchlistVideo = hasVideos.watchlist
    ? renderVideoBlock({
      src: `/assets/discord-guide/watchlist-demo.mp4?v=${ASSET_V}`,
      poster: `/assets/discord-guide/watchlist-demo-poster.jpg?v=${ASSET_V}`,
      labelKey: 'discord.demo.watchlistVideo',
      labelFallback: 'Vidéo · plusieurs clés timed Watchlist'
    })
    : '';

  const inviteFig = `
    <figure class="dc-figure">
      <img src="/assets/discord-guide/bot-invite-authorize.png?v=${ASSET_V}" alt="Écran Discord d’autorisation du bot guezio" width="960" height="540" loading="lazy" onerror="this.closest('figure').hidden=true">
      <figcaption data-i18n="discord.fig.invite">Choisis ton serveur, puis autorise le bot + les commandes slash.</figcaption>
    </figure>`;
  const webhookFig = `
    <figure class="dc-figure">
      <img src="/assets/discord-guide/webhook-step-integrations.png?v=${ASSET_V}" alt="Paramètres Discord : Intégrations → Webhooks" width="960" height="540" loading="lazy" onerror="this.closest('figure').hidden=true">
      <figcaption data-i18n="discord.fig.webhook">Paramètres du salon → Intégrations → Webhooks → Nouveau webhook → Copier l’URL.</figcaption>
    </figure>`;

  return `<!doctype html>
<html lang="fr" class="dark">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  ${FAVICON_LINK}
  <title>Discord · guez.io</title>
  <meta name="description" content="Guide guez.io ↔ Discord : bot slash (/rank, /cutoffs), news automatiques, alertes Watchlist. Démos vidéo + étapes pour ajouter guez.io à ton serveur.">
  <style>body { background: #0a0a0a; }${AUTH_LINK_CSS}${SITE_LOGO_CSS}${SITE_FOOTER_CSS}${DISCORD_GUIDE_CSS}${user ? ACTIVITY_NOTIFICATIONS_CSS : ''}</style>
  ${renderSitePageHead(user)}
  ${renderClientAuthScript(user, csrfToken, cspNonce)}
  <link rel="stylesheet" href="/assets/tailwind.css?v=20261007accent">
</head>
<body class="text-white">
  <div class="${SITE_PAGE_SHELL} pt-10 pb-16">
    ${renderSiteHeader(user, 'discord', { csrfInput: csrf })}
    <div class="dc-guide">
      ${renderFlash(flash)}
      <div class="dc-guide__hero">
        <div class="dc-guide__brand">
          ${DISCORD_LOGO_SVG}
          <h1 class="text-2xl font-bold" data-i18n="discord.title">Discord · ajouter guez.io</h1>
        </div>
        <div class="dc-guide__intro" data-i18n-html="discord.intro">
          <p>
            Tu connais déjà guez.io (classements, news, Watchlist…). Cette page explique comment
            <strong>amener ces infos sur ton serveur Discord</strong>, sans tout refaire à la main.
          </p>
          <p class="dc-guide__intro-how">
            Choisis une offre ci-dessous : démo vidéo + étapes concrètes (invitation bot ou formulaires webhook).
            Tu peux tout activer, ou seulement ce dont tu as besoin.
          </p>
        </div>
      </div>

      <nav class="dc-guide__toc" aria-label="Sommaire">
        <a href="#bot-overview" data-track="discord_click" data-track-label="toc:bot" data-track-meta='{"section":"toc","action":"bot"}'><strong data-i18n="discord.toc.botOverviewTitle">1. Le bot</strong><span data-i18n-html="discord.toc.botOverviewBody">Commandes slash <code>/rank</code> et <code>/cutoffs</code> pour consulter rangs et seuils Mythic+ directement dans un salon.</span></a>
        <a href="#news-overview" data-track="discord_click" data-track-label="toc:news" data-track-meta='{"section":"toc","action":"news"}'><strong data-i18n="discord.toc.newsOverviewTitle">2. Les news</strong><span data-i18n-html="discord.toc.newsOverviewBody">Les articles de guez.io/news postés automatiquement dans un salon via webhook. Pas besoin d’installer le bot.</span></a>
        <a href="#watchlist-overview" data-track="discord_click" data-track-label="toc:watchlist" data-track-meta='{"section":"toc","action":"watchlist"}'><strong data-i18n="discord.toc.wlOverviewTitle">3. Watchlist</strong><span data-i18n-html="discord.toc.wlOverviewBody">Quand un perso de ta Watchlist valide une clé timed, un message part sur Discord (filtres possibles). Webhook uniquement.</span></a>
      </nav>

      <section class="dc-section" id="bot-overview">
        <h2 data-i18n="discord.botOverview.h2">Le bot guezio</h2>
        <p class="dc-prose" data-i18n-html="discord.botOverview.intro">
          Aujourd’hui le bot répond aux slash commands <code>/rank</code> et <code>/cutoffs</code>. Il n’écoute pas le chat en permanence.
          <strong>D’autres commandes peuvent être ajoutées</strong> plus tard selon les besoins.
        </p>
        <div class="dc-cmd-grid">
          <article class="dc-cmd-card">
            <h3><code>/rank</code> player:</h3>
            <p data-i18n="discord.bot.rankDesc">Rangs FR, ALL SPECS et EU pour un perso <code>Nom-Serveur</code>, score M+, RESI, seuils Top 1% / 0.1%, liens guez.io / Raider.io / WCL.</p>
          </article>
          <article class="dc-cmd-card">
            <h3><code>/cutoffs</code></h3>
            <p data-i18n="discord.bot.cutoffsDesc">Scores EU actuels pour le Top 1% et le Top 0.1% Mythic+ (saison en cours).</p>
          </article>
        </div>
        ${rankVideo}
        <div class="dc-guide__cta-row">
          <a class="dc-btn dc-btn--ghost" href="#bot-invite" data-track="discord_click" data-track-label="cta:goto-invite" data-track-meta='{"section":"bot","action":"goto-invite"}' data-i18n="discord.cta.gotoInvite">Passer à l’invitation →</a>
        </div>
      </section>

      <section class="dc-section" id="news-overview">
        <h2 data-i18n="discord.newsOverview.h2">Les news guez.io sur Discord</h2>
        <p class="dc-prose" data-i18n-html="discord.newsOverview.intro">
          Les articles publiés sur <a href="/news" style="color:#6ee7b7">guez.io/news</a> peuvent être postés automatiquement dans un salon via un <strong>webhook</strong> Discord, sans installer le bot.
        </p>
        ${newsVideo}
        <div class="dc-guide__cta-row">
          <a class="dc-btn dc-btn--ghost" href="#news-webhook" data-track="discord_click" data-track-label="cta:goto-news-webhook" data-track-meta='{"section":"news","action":"goto-webhook"}' data-i18n="discord.cta.gotoWebhook">Passer à la configuration →</a>
        </div>
      </section>

      <section class="dc-section" id="watchlist-overview">
        <h2 data-i18n="discord.wlOverview.h2">Watchlist → Discord (clés timed)</h2>
        <p class="dc-prose" data-i18n-html="discord.wlOverview.intro">
          Dès qu’un perso de ta <a href="/watchlist" style="color:#6ee7b7">Watchlist</a> valide une clé timed,
          un message peut partir automatiquement sur un salon Discord (filtres niveau / WCL possibles). Pas besoin du bot, uniquement un webhook.
        </p>
        ${watchlistVideo}
        <div class="dc-guide__cta-row">
          <a class="dc-btn dc-btn--ghost" href="#watchlist-webhook" data-track="discord_click" data-track-label="cta:goto-watchlist-webhook" data-track-meta='{"section":"watchlist","action":"goto-webhook"}' data-i18n="discord.cta.gotoWatchlist">Passer à la configuration →</a>
        </div>
      </section>

      <div class="dc-setups">
      <section class="dc-section dc-section--setup" id="bot-invite">
        <details class="dc-faq dc-setup">
          <summary data-i18n="discord.bot.h2">Inviter le bot guezio</summary>
          <div class="dc-setup__body">
            <p class="dc-prose" data-i18n-html="discord.bot.intro">
              Tu dois avoir la permission de gérer le serveur Discord.
            </p>
            <ol class="dc-steps">
              <li><span class="dc-steps__body" data-i18n-html="discord.bot.s1">Clique sur <strong>Inviter le bot guezio</strong>.</span></li>
              <li><span class="dc-steps__body" data-i18n-html="discord.bot.s2">Choisis ton serveur Discord, puis autorise l’application (<em>bot</em> + <em>applications.commands</em>).</span></li>
              <li><span class="dc-steps__body" data-i18n-html="discord.bot.s3">Dans un salon texte, tape <code>/</code> : tu dois voir <code>/rank</code> et <code>/cutoffs</code> (parfois quelques minutes pour les commandes globales).</span></li>
            </ol>
            <div class="dc-guide__cta-row" style="margin-bottom:1rem">
              <a class="dc-btn dc-btn--blurple" href="${escapeHtml(inviteUrl)}" target="_blank" rel="noopener noreferrer" data-track="discord_click" data-track-label="cta:invite-bot" data-track-meta='{"section":"bot","action":"invite"}' data-i18n="discord.cta.invite">Inviter le bot guezio</a>
            </div>
            <div class="dc-figure-grid">${inviteFig}</div>
          </div>
        </details>
      </section>

      <section class="dc-section dc-section--setup" id="news-webhook">
        <details class="dc-faq dc-setup">
          <summary data-i18n="discord.news.h2">Ajouter les news (webhook)</summary>
          <div class="dc-setup__body">
            <p class="dc-prose" data-i18n-html="discord.news.intro">
              Crée un webhook sur ton salon, puis envoie la demande ci-dessous. On active le flux <strong>News guez.io</strong> après validation.
            </p>
            <ol class="dc-steps">
              <li><span class="dc-steps__body" data-i18n-html="discord.news.s1">Ouvre Discord → clic droit sur le salon → <strong>Modifier le salon</strong> → <strong>Intégrations</strong> → <strong>Webhooks</strong>.</span></li>
              <li><span class="dc-steps__body" data-i18n-html="discord.news.s2">Crée un webhook (nom ex. <em>guez.io News</em>), choisis le salon, puis <strong>Copier l’URL du webhook</strong>.</span></li>
              <li><span class="dc-steps__body" data-i18n-html="discord.news.s3">Colle l’URL dans le formulaire ci-dessous et envoie la demande. On l’active après validation.</span></li>
            </ol>
            <div class="dc-figure-grid">${webhookFig}</div>
            ${renderRequestForm(csrf)}
          </div>
        </details>
      </section>

      <section class="dc-section dc-section--setup" id="watchlist-webhook">
        <details class="dc-faq dc-setup">
          <summary data-i18n="discord.wl.h2">Ajouter la Watchlist (webhook)</summary>
          <div class="dc-setup__body">
            <p class="dc-prose" data-i18n-html="discord.wl.intro">
              Même principe que les news : un webhook Discord reçoit les <strong>clés timed</strong> de ta Watchlist guez.io.
              Remplis le formulaire ci-dessous et précise les filtres souhaités dans la note.
            </p>
            <ol class="dc-steps">
              <li><span class="dc-steps__body" data-i18n-html="discord.wl.s1">Crée un webhook sur le salon cible (même chemin : <strong>Modifier le salon</strong> → <strong>Intégrations</strong> → <strong>Webhooks</strong>).</span></li>
              <li><span class="dc-steps__body" data-i18n-html="discord.wl.s2">Nomme-le clairement (ex. <em>guez.io Watchlist</em>) et <strong>copie l’URL</strong>.</span></li>
              <li><span class="dc-steps__body" data-i18n-html="discord.wl.s3">Colle l’URL dans le formulaire Watchlist, indique ton <strong>compte guez.io</strong> et les <strong>filtres</strong> (groupe, niveau mini, WCL…). On active après validation.</span></li>
            </ol>
            <div class="dc-figure-grid">${webhookFig}</div>
            ${renderWatchlistRequestForm(csrf)}
            <p class="dc-note" data-i18n-html="discord.wl.note">
              Filtres possibles : niveau mini/maxi, mode Warcraft Logs, affichage des morts. Tu les décris dans la note ; on les règle à l’activation.
            </p>
          </div>
        </details>
      </section>
      </div>

      <section class="dc-section" id="faq">
        <h2 data-i18n="discord.faq.h2">Questions fréquentes</h2>
        <div class="dc-faq-list">
          <details class="dc-faq">
            <summary data-i18n="discord.faq.q1q">Les membres de mon serveur ne peuvent pas utiliser les commandes ?</summary>
            <div class="dc-faq__a" data-i18n-html="discord.faq.q1a">Dans Discord, ouvre les paramètres du serveur → <strong>Rôles</strong> (ou les permissions du salon) et active la permission <em>Utiliser les commandes d’application</em> / <em>Use Application Commands</em> pour les rôles concernés.</div>
          </details>
          <details class="dc-faq">
            <summary data-i18n="discord.faq.q2q">Le bot ne montre pas /rank ?</summary>
            <div class="dc-faq__a" data-i18n-html="discord.faq.q2a">Vérifie qu’il est bien sur le serveur, que les commandes d’appli sont autorisées pour ton rôle, et attends un peu si la commande vient d’être enregistrée en global.</div>
          </details>
          <details class="dc-faq">
            <summary data-i18n="discord.faq.q3q">Webhook vs bot ?</summary>
            <div class="dc-faq__a" data-i18n-html="discord.faq.q3a">Les webhooks poussent des messages (news ou clés timed Watchlist). Le bot exécute des commandes interactives. Tu peux combiner les trois.</div>
          </details>
          <details class="dc-faq">
            <summary data-i18n="discord.faq.q4q">Sécurité du webhook ?</summary>
            <div class="dc-faq__a" data-i18n-html="discord.faq.q4a">Ne publie jamais l’URL webhook en public. Si elle fuit, supprime/recrée le webhook dans Discord.</div>
          </details>
          <details class="dc-faq">
            <summary data-i18n="discord.faq.q5q">D’autres commandes bot ?</summary>
            <div class="dc-faq__a" data-i18n-html="discord.faq.q5a">Oui, des slash commands supplémentaires peuvent être ajoutées au bot guezio selon les besoins.</div>
          </details>
        </div>
      </section>
    </div>
  </div>
  ${renderSiteFooterWrapped(user)}
  ${inlineScript(cspNonce, `(() => {
    function openHashTarget() {
      const id = (location.hash || '').replace(/^#/, '');
      if (!id) return;
      const el = document.getElementById(id);
      if (!el) return;
      const details = el.matches('details') ? el : el.querySelector('details.dc-setup, details.dc-faq');
      if (details) details.open = true;
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    openHashTarget();
    window.addEventListener('hashchange', openHashTarget);
  })();`)}
</body></html>`;
}

function flashFromQuery(query) {
  if (query.ok === 'requested') {
    return { type: 'ok', text: 'Demande news envoyée. On l’activera dès validation. Tu seras contacté si besoin.' };
  }
  if (query.ok === 'wl-requested') {
    return { type: 'ok', text: 'Demande Watchlist envoyée. On l’activera dès validation. Tu seras contacté si besoin.' };
  }
  if (query.error) {
    return { type: 'err', text: String(query.error) };
  }
  return null;
}

function detectGuideVideos() {
  const fs = require('fs');
  const path = require('path');
  const dir = path.join(__dirname, '../assets/discord-guide');
  const has = (name) => {
    try {
      return fs.existsSync(path.join(dir, name));
    } catch {
      return false;
    }
  };
  return {
    rank: has('rank-demo.mp4'),
    news: has('news-demo.mp4'),
    watchlist: has('watchlist-demo.mp4')
  };
}

function registerDiscordGuideRoutes(app, { db, getSessionUser, checkRateLimit }) {
  app.get('/discord', (req, res) => {
    const sessionUser = getSessionUser(req);
    const user = sessionUser ? db.getUserById(sessionUser.id) : null;
    const csrfToken = issueCsrfToken(req, res);
    const csrf = csrfField(csrfToken);
    res.send(renderDiscordGuidePage({
      user,
      csrf,
      csrfToken,
      cspNonce: res.locals.cspNonce,
      flash: flashFromQuery(req.query),
      inviteUrl: getDiscordBotInviteUrl(),
      hasVideos: detectGuideVideos()
    }));
  });

  app.post('/discord/request-webhook', (req, res) => {
    try {
      checkRateLimit(req, 'discord-webhook-request', 5, 60 * 60 * 1000);
      const sessionUser = getSessionUser(req);
      const user = sessionUser ? db.getUserById(sessionUser.id) : null;
      const row = submitNewsWebhookRequest(req.body, {
        ip: req.ip,
        userId: user?.id || null,
        username: user?.username || null
      });
      notifyAdminsOfWebhookForm(db, row, 'news');
      res.redirect('/discord?ok=requested#news-webhook');
    } catch (err) {
      res.redirect(`/discord?error=${encodeURIComponent(err.message || 'Erreur')}#news-webhook`);
    }
  });

  app.post('/discord/request-watchlist-webhook', (req, res) => {
    try {
      checkRateLimit(req, 'discord-wl-webhook-request', 5, 60 * 60 * 1000);
      const sessionUser = getSessionUser(req);
      const user = sessionUser ? db.getUserById(sessionUser.id) : null;
      const row = submitWatchlistWebhookRequest(req.body, {
        ip: req.ip,
        userId: user?.id || null,
        username: user?.username || null
      });
      notifyAdminsOfWebhookForm(db, row, 'watchlist');
      res.redirect('/discord?ok=wl-requested#watchlist-webhook');
    } catch (err) {
      res.redirect(`/discord?error=${encodeURIComponent(err.message || 'Erreur')}#watchlist-webhook`);
    }
  });
}

module.exports = {
  registerDiscordGuideRoutes,
  getDiscordBotInviteUrl
};
