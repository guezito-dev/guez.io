const WCL_RATE_LIMIT_BACKOFF_MS = 90 * 1000;

let wclRateLimitedUntil = 0;

function isWclRateLimited() {
  return Date.now() < wclRateLimitedUntil;
}

function markWclRateLimited(ms = WCL_RATE_LIMIT_BACKOFF_MS) {
  const until = Date.now() + ms;
  if (until > wclRateLimitedUntil) wclRateLimitedUntil = until;
}

function wclResponseRateLimited(result) {
  return Number(result?.status) === 429
    || /too many requests/i.test(String(result?.error || ''));
}

async function fetchWclRateLimitDataInner({ timeoutMs = 5000, refreshToken = true } = {}) {
  try {
    const { getWclApiLimitOverride } = require('./load-api-secrets');
    const { wclGraphql } = require('./wcl-run-url');
    const result = await wclGraphql(
      'query { rateLimitData { limitPerHour pointsSpentThisHour pointsResetIn } }',
      {},
      { timeoutMs, refreshToken }
    );
    const data = result?.data?.rateLimitData;
    if (!data) return null;
    const apiLimitPerHour = Number(data.limitPerHour) || 0;
    const override = getWclApiLimitOverride();
    // GraphQL /api/v2/client rateLimitData.limitPerHour can stay at 3600 even when
    // the WCL profile shows Platinum (18000). Points spent/reset are still accurate.
    const limitPerHour = Math.max(apiLimitPerHour, override || 0) || apiLimitPerHour;
    return {
      limitPerHour,
      apiLimitPerHour,
      limitOverridden: Boolean(override && override > apiLimitPerHour),
      pointsSpentThisHour: Number(data.pointsSpentThisHour) || 0,
      pointsResetIn: Number(data.pointsResetIn) || 0
    };
  } catch {
    return null;
  }
}

async function fetchWclRateLimitData({ timeoutMs = 5000, refreshToken = true, usageSource = 'system:quota-check' } = {}) {
  const { runWithWclUsageSource, getWclUsageSource } = require('./wcl-api-usage');
  const source = usageSource || getWclUsageSource() || 'system:quota-check';
  return runWithWclUsageSource(source, () => fetchWclRateLimitDataInner({ timeoutMs, refreshToken }));
}

function wclTierLabelFromLimit(limitPerHour) {
  const limit = Number(limitPerHour) || 0;
  if (limit >= 18000) return 'Platinum';
  if (limit >= 9000) return 'Gold';
  if (limit >= 3600) return 'Silver';
  return 'WCL';
}

const WCL_PUBLIC_QUOTA_PAUSE_RATIO = 0.9;

function wclQuotaUsageRatio(quota) {
  const limit = Number(quota?.limitPerHour) || 0;
  if (limit <= 0) return 0;
  const spent = Number(quota?.pointsSpentThisHour) || 0;
  return spent / limit;
}

function isWclQuotaPausedForPublic(quota, { threshold = WCL_PUBLIC_QUOTA_PAUSE_RATIO } = {}) {
  return wclQuotaUsageRatio(quota) >= threshold;
}

module.exports = {
  WCL_RATE_LIMIT_BACKOFF_MS,
  WCL_PUBLIC_QUOTA_PAUSE_RATIO,
  isWclRateLimited,
  markWclRateLimited,
  wclResponseRateLimited,
  fetchWclRateLimitData,
  wclTierLabelFromLimit,
  wclQuotaUsageRatio,
  isWclQuotaPausedForPublic
};