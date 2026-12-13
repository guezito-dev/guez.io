(function () {
  function mountNeedsInit(mount, selector) {
    return mount && !mount.querySelector(selector);
  }

  function initHeaderNotifications() {
    var pmMount = document.getElementById('private-message-notifications-mount');
    var bellMount = document.getElementById('activity-notifications-mount');
    var needsBell = mountNeedsInit(bellMount, '.activity-notifications');

    if (needsBell && bellMount && window.GuezActivityNotifications && typeof window.GuezActivityNotifications.init === 'function') {
      window.GuezActivityNotifications.init();
    }
    if (pmMount && window.GuezPrivateMessageNotifications && typeof window.GuezPrivateMessageNotifications.init === 'function') {
      window.GuezPrivateMessageNotifications.init();
    }
  }

  window.GuezHeaderNotifications = { init: initHeaderNotifications };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initHeaderNotifications, { once: true });
  } else {
    initHeaderNotifications();
  }
})();