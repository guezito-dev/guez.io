const PASSWORD_GAUGE_ASSET_V = '20260709f';

function renderPasswordGaugeMount(inputId) {
  return `<div class="pwd-gauge pwd-gauge--checklist" data-pwd-gauge-for="${inputId}" hidden aria-live="polite"></div>`;
}

function renderPasswordGaugeAssets() {
  return `<link rel="stylesheet" href="/assets/password-strength-gauge.css?v=${PASSWORD_GAUGE_ASSET_V}">
  <script src="/assets/password-strength.js?v=${PASSWORD_GAUGE_ASSET_V}"></script>
  <script src="/assets/password-strength-gauge.js?v=${PASSWORD_GAUGE_ASSET_V}" defer></script>`;
}

module.exports = {
  PASSWORD_GAUGE_ASSET_V,
  renderPasswordGaugeMount,
  renderPasswordGaugeAssets
};