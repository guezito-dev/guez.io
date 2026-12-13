import { slotText, chromatic } from '/vendor/slot-text/index.js';

const CTA_REST = 'Add character';
const CTA_HOVER = 'Track a player';
const CTA_ALT = 'Add your first';
const CTA_NEW = 'Add your first';

let ctaLabel = null;
let idleTimer = null;
let idleStep = 0;

function ctaChroma() {
  return { color: chromatic({ from: 155, saturation: 72, lightness: 58 }) };
}

function stopIdle() {
  if (idleTimer) clearInterval(idleTimer);
  idleTimer = null;
}

function startIdle() {
  stopIdle();
  idleTimer = setInterval(() => {
    const link = document.querySelector('.watchlist-add-link');
    if (!link || !ctaLabel || link.matches(':hover')) return;
    idleStep += 1;
    const next = idleStep % 2 === 0 ? CTA_REST : CTA_ALT;
    ctaLabel.set(next, {
      direction: idleStep % 2 === 0 ? 'down' : 'up',
      enter: ctaChroma()
    });
  }, 4000);
}

function playEntrance(initial) {
  if (!ctaLabel) return;
  stopIdle();
  ctaLabel.set(initial || CTA_REST, { direction: 'up', skipUnchanged: false, enter: ctaChroma() });
  startIdle();
}

const span = document.getElementById('watchlist-add-cta-label');
const link = document.querySelector('.watchlist-add-link');
if (span && link) {
  const justRegistered = link.dataset.justRegistered === '1';
  const initial = justRegistered ? CTA_NEW : CTA_REST;
  ctaLabel = slotText(span, initial);
  link.addEventListener('mouseenter', () => {
    stopIdle();
    ctaLabel.set(CTA_HOVER, { direction: 'up', enter: ctaChroma() });
  });
  link.addEventListener('mouseleave', () => {
    idleStep = 0;
    ctaLabel.set(CTA_REST, { direction: 'down' });
    startIdle();
  });
  playEntrance(initial);
}

const SETUP_REST = 'Complete profile';
const SETUP_HOVER = 'Add your picture';
const SETUP_ALT = 'Go to Profile';

let setupLabel = null;
let setupIdleTimer = null;
let setupIdleStep = 0;

function setupChroma() {
  return { color: chromatic({ from: 155, saturation: 72, lightness: 68 }) };
}

function stopSetupIdle() {
  if (setupIdleTimer) clearInterval(setupIdleTimer);
  setupIdleTimer = null;
}

function startSetupIdle() {
  stopSetupIdle();
  setupIdleTimer = setInterval(() => {
    const banner = document.getElementById('profile-setup-banner');
    const setupLink = document.getElementById('profile-setup-cta');
    if (!banner || banner.classList.contains('hidden') || !setupLabel || setupLink?.matches(':hover')) return;
    setupIdleStep += 1;
    const next = setupIdleStep % 2 === 0 ? SETUP_REST : SETUP_ALT;
    setupLabel.set(next, {
      direction: setupIdleStep % 2 === 0 ? 'down' : 'up',
      enter: setupChroma()
    });
  }, 3000);
}

const setupSpan = document.getElementById('profile-setup-cta-label');
const setupLink = document.getElementById('profile-setup-cta');
const setupBanner = document.getElementById('profile-setup-banner');
if (setupSpan && setupLink && setupBanner && !setupBanner.classList.contains('hidden')) {
  setupLabel = slotText(setupSpan, SETUP_REST);
  setupLink.addEventListener('mouseenter', () => {
    stopSetupIdle();
    setupLabel.set(SETUP_HOVER, { direction: 'up', enter: setupChroma() });
  });
  setupLink.addEventListener('mouseleave', () => {
    setupIdleStep = 0;
    setupLabel.set(SETUP_REST, { direction: 'down' });
    startSetupIdle();
  });
  setupLabel.set(SETUP_REST, { direction: 'up', skipUnchanged: false, enter: setupChroma() });
  startSetupIdle();
  window.profileSetupCta = { stopIdle: stopSetupIdle };
}