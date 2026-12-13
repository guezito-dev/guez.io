function isBattlenetOnboarding(query, req) {
  if (query?.onboarding === '1') return true;
  if (!req) return false;
  return req.cookies?.guezOnboarding === '1' || req.signedCookies?.guezOnboarding === '1';
}

const BNET_ONBOARDING_CONTINUE_CSS = `
@keyframes bnet-continue-pulse {
  0%, 100% {
    box-shadow: 0 0 0 0 rgba(16, 185, 129, 0);
    border-color: rgba(16, 185, 129, 0.35);
  }
  50% {
    box-shadow: 0 0 18px rgba(16, 185, 129, 0.45);
    border-color: rgba(52, 211, 153, 0.85);
  }
}
.bnet-onboarding-continue-wrap { margin-top: 2.5rem; padding-top: 0.5rem; }
.bnet-onboarding-continue-btn {
  animation: bnet-continue-pulse 1.8s ease-in-out infinite;
  border: 1px solid rgba(16, 185, 129, 0.45);
}`;

function renderBattlenetOnboardingContinueStyles() {
  return BNET_ONBOARDING_CONTINUE_CSS;
}

/** One short line during first-time setup — no colored banner boxes. */
function renderBattlenetOnboardingWelcome({ hasLink = false, verified = false } = {}) {
  if (verified) {
    return `<p class="text-sm text-zinc-400 mb-6" data-i18n="bnet.onboarding.doneHint">Character verified. Continue below to finish setup.</p>`;
  }
  if (hasLink) {
    return `<p class="text-sm text-zinc-400 mb-6" data-i18n="bnet.onboarding.pickChar">Choose a WoW character from your roster (you can add more later).</p>`;
  }
  return '';
}

function renderBattlenetVerifyStepCallout() {
  return '';
}

function renderBattlenetOnboardingActions(csrf, { hasLink = false, verified = false, canSkip = true } = {}) {
  if (verified) {
    const continueBtn = `<form method="post" action="/profile/battlenet/finish-onboarding" class="inline">${csrf}<button type="submit" id="bnet-onboarding-continue" class="bnet-onboarding-continue-btn px-4 py-2.5 text-sm bg-accent-strong hover:bg-accent text-zinc-950" data-i18n="bnet.onboarding.continueSecure">Continue secure account</button></form>`;
    return `<div id="bnet-onboarding-continue-wrap" class="bnet-onboarding-continue-wrap mb-8 flex flex-wrap items-center gap-3">${continueBtn}</div>`;
  }
  if (!canSkip) return '';
  const skipBtn = hasLink
    ? `<form method="post" action="/profile/battlenet/skip-onboarding" class="inline">${csrf}<button type="submit" class="text-sm text-zinc-500 hover:text-zinc-300 underline-offset-2 hover:underline" data-i18n="bnet.onboarding.skipLater">Skip for now</button></form>`
    : `<form method="post" action="/profile/battlenet/skip-onboarding" class="inline">${csrf}<button type="submit" class="text-sm text-zinc-500 hover:text-zinc-300" data-i18n="bnet.onboarding.skip">Skip for now</button></form>`;
  return `<div class="mt-10 pt-2 mb-2 flex flex-wrap items-center gap-3">${skipBtn}</div>`;
}

module.exports = {
  isBattlenetOnboarding,
  renderBattlenetOnboardingWelcome,
  renderBattlenetVerifyStepCallout,
  renderBattlenetOnboardingActions,
  renderBattlenetOnboardingContinueStyles
};