const { getVapidPublicKey, getVapidPublicKeyBytes, parseSubscription } = require('../lib/push-notifications');

function registerPushRoutes(app, { db, requireAuth }) {
  app.get('/api/push/vapid-public-key', requireAuth, (_req, res) => {
    const publicKey = getVapidPublicKey();
    if (!publicKey) {
      return res.status(503).json({ error: 'Push notifications are not configured.' });
    }
    res.json({ publicKey, publicKeyBytes: getVapidPublicKeyBytes() });
  });

  app.post('/api/push/subscribe', requireAuth, (req, res) => {
    const publicKey = getVapidPublicKey();
    if (!publicKey) {
      return res.status(503).json({ error: 'Push notifications are not configured.' });
    }

    const subscription = parseSubscription(req.body.subscription);
    if (!subscription?.endpoint) {
      return res.status(400).json({ error: 'Invalid subscription payload.' });
    }

    db.savePushSubscription(req.user.id, subscription);
    res.json({ ok: true });
  });

  app.post('/api/push/unsubscribe', requireAuth, (req, res) => {
    const subscription = parseSubscription(req.body.subscription);
    if (!subscription?.endpoint) {
      return res.status(400).json({ error: 'Invalid subscription payload.' });
    }
    db.removePushSubscriptionByEndpoint(req.user.id, subscription.endpoint);
    res.json({ ok: true });
  });
}

module.exports = { registerPushRoutes };