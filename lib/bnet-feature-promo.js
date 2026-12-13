const { isBattlenetSsoEnabledForUser } = require('./battlenet-feature');

const BNET_LINK_CTA = '/profile#connections';
const BNET_VERIFY_CTA = '/profile/battlenet';

function resolveBnetPromoKind(user, db) {
  if (!user?.id || !db) return null;
  if (!isBattlenetSsoEnabledForUser(user)) return null;
  if (!db.getBattlenetLinkByUserId(user.id)) return 'link';
  if (!db.getVerifiedCharacterByUserId(user.id)) return 'verify';
  return null;
}

function shouldShowBnetFeaturePromo(user, db) {
  return resolveBnetPromoKind(user, db) === 'link';
}

function shouldShowBnetVerifyPromo(user, db) {
  return resolveBnetPromoKind(user, db) === 'verify';
}

function renderBnetFeaturePromoStyles() {
  return `
    .bnet-promo-b {
      position: relative;
      display: flex;
      align-items: flex-start;
      gap: 0.85rem;
      margin-bottom: 1.25rem;
      padding: 0.8rem 0.85rem;
      border: 1px solid #27272a;
      border-left: 3px solid #00aeff;
      background: linear-gradient(90deg, rgba(0, 174, 255, 0.08) 0%, rgba(9, 9, 11, 0.2) 55%);
    }
    .bnet-promo-b--verify {
      border-left-color: #34d399;
      background: linear-gradient(90deg, rgba(16, 185, 129, 0.1) 0%, rgba(9, 9, 11, 0.2) 55%);
    }
    .bnet-promo-b__icon {
      width: 2rem;
      height: 2rem;
      flex-shrink: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      border: 1px solid rgba(0, 174, 255, 0.35);
      background: rgba(0, 174, 255, 0.1);
      color: #7dd3fc;
      font-size: 1rem;
    }
    .bnet-promo-b__body { min-width: 0; flex: 1; }
    .bnet-promo-b__title {
      margin: 0 0 0.25rem;
      font-size: 0.875rem;
      font-weight: 600;
      color: #f4f4f5;
    }
    .bnet-promo-b__text {
      margin: 0 0 0.55rem;
      font-size: 0.75rem;
      color: #a1a1aa;
      line-height: 1.45;
    }
    .bnet-promo-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      padding: 0.45rem 0.85rem;
      font-size: 0.75rem;
      font-weight: 600;
      color: #042f2e;
      background: #34d399;
      border: none;
      text-decoration: none;
      white-space: nowrap;
      transition: background 0.15s ease;
    }
    .bnet-promo-btn:hover { background: var(--guez-accent); color: #042f2e; }
    .bnet-promo-btn--sky {
      color: #f0f9ff;
      background: #0369a1;
    }
    .bnet-promo-btn--sky:hover { background: #0284c7; color: #f0f9ff; }`;
}

function renderBnetLinkPromoBanner() {
  return `
    <div id="bnet-feature-promo" class="bnet-promo-b" role="status" aria-live="polite">
      <div class="bnet-promo-b__icon" aria-hidden="true"><i class="fa-brands fa-battle-net"></i></div>
      <div class="bnet-promo-b__body">
        <p class="bnet-promo-b__title" data-i18n="bnet.promo.title">Battle.net on guez.io</p>
        <p class="bnet-promo-b__text" data-i18n="bnet.promo.body">Link your Battle.net account to import your WoW characters and verify them in Profile → Connections.</p>
        <a href="${BNET_LINK_CTA}" class="bnet-promo-btn bnet-promo-btn--sky" data-i18n="bnet.promo.cta">Link Battle.net</a>
      </div>
    </div>`;
}

function renderBnetVerifyPromoBanner() {
  return `
    <div id="bnet-verify-promo" class="bnet-promo-b bnet-promo-b--verify" role="status" aria-live="polite">
      <div class="bnet-promo-b__icon" aria-hidden="true"><i class="fa-brands fa-battle-net"></i></div>
      <div class="bnet-promo-b__body">
        <p class="bnet-promo-b__title" data-i18n="bnet.promo.verify.title">Choose your Battle.net character</p>
        <p class="bnet-promo-b__text" data-i18n="bnet.promo.verify.body">Your account is linked. Verify a character, then publish your hours on LFG so other players can find you.</p>
        <a href="${BNET_VERIFY_CTA}" class="bnet-promo-btn" data-i18n="bnet.promo.verify.cta">Verify a character</a>
      </div>
    </div>`;
}

function renderBnetFeaturePromoBanner() {
  return renderBnetLinkPromoBanner();
}

function renderBnetPromoBlock(user, db) {
  const kind = resolveBnetPromoKind(user, db);
  if (kind === 'link') return renderBnetLinkPromoBanner();
  if (kind === 'verify') return renderBnetVerifyPromoBanner();
  return '';
}

function shouldShowBnetPromo(user, db) {
  return Boolean(resolveBnetPromoKind(user, db));
}

module.exports = {
  resolveBnetPromoKind,
  shouldShowBnetFeaturePromo,
  shouldShowBnetVerifyPromo,
  shouldShowBnetPromo,
  renderBnetFeaturePromoStyles,
  renderBnetFeaturePromoBanner,
  renderBnetLinkPromoBanner,
  renderBnetVerifyPromoBanner,
  renderBnetPromoBlock
};