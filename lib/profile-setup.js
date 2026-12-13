function escapeHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function profileSetupPending(user) {
  if (!user) {
    return { needsAvatar: false, needsEmail: false, pending: false };
  }
  const needsAvatar = !user.profile_image;
  const needsEmail = !user.email;
  return { needsAvatar, needsEmail, pending: needsAvatar || needsEmail };
}

function profileSetupHintKey(setup) {
  if (setup.needsEmail && setup.needsAvatar) return 'profile.setup.hint.both';
  if (setup.needsEmail) return 'profile.setup.hint.email';
  return 'profile.setup.hint.avatar';
}

function profileSetupBannerKey(setup) {
  if (setup.needsEmail && setup.needsAvatar) return 'profile.setup.banner.both';
  if (setup.needsEmail) return 'profile.setup.banner.email';
  return 'profile.setup.banner.avatar';
}

function renderProfileSetupBannerStyles() {
  return `
    @keyframes profile-setup-glow {
      0%, 100% {
        border-color: rgba(16, 185, 129, 0.35);
        box-shadow: 0 0 0 0 rgba(16, 185, 129, 0);
      }
      50% {
        border-color: rgba(52, 211, 153, 0.65);
        box-shadow: 0 0 14px rgba(16, 185, 129, 0.18);
      }
    }
    @keyframes profile-setup-enter {
      0% { opacity: 0; transform: translateY(-4px); }
      100% { opacity: 1; transform: translateY(0); }
    }
    .profile-setup-banner {
      animation: profile-setup-glow 2.8s ease-in-out infinite;
    }
    .profile-setup-banner.profile-setup-enter {
      animation: profile-setup-glow 2.8s ease-in-out infinite, profile-setup-enter 0.4s ease-out 1;
    }
    #profile-setup-cta .slot-text { font-weight: 500; }`;
}

function renderProfileSetupBanner(setup, watchlistCount, opts = {}) {
  if (!setup.pending || watchlistCount === 0) return '';
  const bannerKey = profileSetupBannerKey(setup);
  const enterClass = opts.emphasize ? ' profile-setup-enter' : '';
  return `
    <div id="profile-setup-banner" class="profile-setup-banner mb-4 px-4 py-3 bg-zinc-900/80 border border-emerald-900/40 text-sm flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3${enterClass}" role="status" aria-live="polite">
      <p class="text-zinc-300 leading-snug" data-i18n-html="${bannerKey}">Complete your profile to unlock all features.</p>
      <div class="flex items-center gap-3 shrink-0">
        <a href="/profile" id="profile-setup-cta" class="text-emerald-400 hover:text-accent font-medium whitespace-nowrap inline-flex items-center min-h-[1.25em]">
          <span id="profile-setup-cta-label" aria-hidden="true"></span>
          <span class="sr-only" data-i18n="profile.setup.ctaAria">Complete profile</span>
        </a>
        <button type="button" id="profile-setup-dismiss" class="text-zinc-500 hover:text-zinc-300 text-xs" data-i18n="profile.setup.dismiss" data-i18n-aria-label="profile.setup.dismiss" aria-label="Dismiss">Dismiss</button>
      </div>
    </div>`;
}

function renderProfileSetupHint(setup) {
  if (!setup.pending) return '';
  const hintKey = profileSetupHintKey(setup);
  return `
    <div class="mb-6 px-4 py-3 bg-emerald-950/20 border border-emerald-900/40 text-sm text-zinc-300">
      <p class="leading-snug" data-i18n-html="${hintKey}">Finish setting up your account.</p>
    </div>`;
}

function isProfileOnboarding(query) {
  return query.registered === '1' || query.setup === 'required' || query.sso === '1';
}

function renderProfileOnboardingWelcome(onboarding, { sso = false } = {}) {
  if (!onboarding) return '';
  const bodyKey = sso ? 'profile.onboarding.ssoWelcomeBody' : 'profile.onboarding.welcomeBody';
  return `
    <div class="mb-6 px-4 py-4 bg-emerald-950/30 border border-emerald-800/50 text-sm profile-setup-banner profile-setup-enter" role="status">
      <p class="text-emerald-400 font-medium mb-1.5" data-i18n="profile.onboarding.welcomeTitle">Welcome to guez.io!</p>
      <p class="text-zinc-300 leading-snug" data-i18n-html="${bodyKey}">Complete your account setup below.</p>
    </div>`;
}

module.exports = {
  profileSetupPending,
  profileSetupHintKey,
  profileSetupBannerKey,
  renderProfileSetupBannerStyles,
  renderProfileSetupBanner,
  renderProfileSetupHint,
  isProfileOnboarding,
  renderProfileOnboardingWelcome
};