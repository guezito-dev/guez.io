const rateBuckets = new Map();

function consumeBucket(bucketKey, max, windowMs) {
  const now = Date.now();
  let bucket = rateBuckets.get(bucketKey);
  if (!bucket || now - bucket.start > windowMs) {
    bucket = { start: now, count: 0 };
  }
  bucket.count += 1;
  rateBuckets.set(bucketKey, bucket);
  if (bucket.count > max) {
    throw new Error('Too many attempts. Try again in a few minutes.');
  }
}

function clientIp(req) {
  return req.ip || req.connection?.remoteAddress || 'unknown';
}

function normalizeAccountKey(value) {
  const key = String(value || '').trim().toLowerCase();
  return key ? key.slice(0, 128) : null;
}

function checkRateLimit(req, key, max = 5, windowMs = 15 * 60 * 1000, opts = {}) {
  consumeBucket(`${key}:ip:${clientIp(req)}`, max, windowMs);
  const account = normalizeAccountKey(opts.account);
  if (account) {
    const accountMax = opts.accountMax ?? Math.max(3, Math.floor(max * 0.6));
    consumeBucket(`${key}:acct:${account}`, accountMax, windowMs);
  }
}

module.exports = { checkRateLimit, clientIp };