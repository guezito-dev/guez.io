/**
 * WebAuthn RP config.
 *
 * Passkeys are bound to rpID. Using the parent domain `guez.io` for both
 * https://guez.io and https://test.guez.io lets credentials registered on
 * prod work on test (and the reverse), which is required after users.db mirror.
 *
 * `origin` stays host-specific (https://test.guez.io vs https://guez.io).
 */
function resolveWebAuthnConfig(req) {
  const hostHeader = String(req.get('host') || '').trim().toLowerCase();
  const hostname = hostHeader.split(':')[0] || 'guez.io';
  const forwardedProto = String(req.get('x-forwarded-proto') || '').split(',')[0].trim();
  const protocol = forwardedProto || (req.secure ? 'https' : 'http');
  const origin = `${protocol}://${hostHeader || hostname}`;

  const sharedHosts = new Set([
    'guez.io',
    'www.guez.io',
    'test.guez.io',
    'www.test.guez.io'
  ]);
  const rpID = sharedHosts.has(hostname) ? 'guez.io' : hostname;

  return {
    rpName: 'guez.io',
    rpID,
    origin
  };
}

module.exports = {
  resolveWebAuthnConfig
};
