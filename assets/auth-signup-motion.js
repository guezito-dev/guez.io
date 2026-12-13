import { slotText, chromatic } from '/vendor/slot-text/index.js';

const REST = 'Sign up';
const HOVER = 'Create account';
const ALT = 'Get started';

function setupSignupLink(link) {
  const span = link.querySelector('.auth-signup-label');
  if (!span || span.dataset.motionReady === '1') return;
  span.dataset.motionReady = '1';

  let idleTimer = null;
  let idleStep = 0;
  const label = slotText(span, REST);

  function chroma() {
    return { color: chromatic({ from: 155, saturation: 68, lightness: 58 }) };
  }

  function stopIdle() {
    if (idleTimer) clearInterval(idleTimer);
    idleTimer = null;
  }

  function startIdle() {
    stopIdle();
    idleTimer = window.setInterval(() => {
      if (link.matches(':hover')) return;
      idleStep += 1;
      label.set(idleStep % 2 === 0 ? REST : ALT, {
        direction: idleStep % 2 === 0 ? 'down' : 'up',
      });
    }, 5000);
  }

  link.addEventListener('mouseenter', () => {
    stopIdle();
    label.set(HOVER, { direction: 'up', enter: chroma() });
  });
  link.addEventListener('mouseleave', () => {
    idleStep = 0;
    label.set(REST, { direction: 'down' });
    startIdle();
  });

  label.set(REST, { direction: 'up', skipUnchanged: false });
  startIdle();
}

export function initAuthSignupMotion(root = document) {
  const scope = root && root.querySelectorAll ? root : document;
  scope.querySelectorAll('.auth-signup-cta').forEach(setupSignupLink);
}

window.guezAuthSignupMotion = { init: initAuthSignupMotion };

function boot() {
  initAuthSignupMotion();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot);
} else {
  boot();
}