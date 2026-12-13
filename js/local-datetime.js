(function () {
  'use strict';

  function parseDate(iso) {
    if (!iso) return null;
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  function partValue(parts, type) {
    return parts.find((p) => p.type === type)?.value || '';
  }

  function formatUpdated(d) {
    const now = new Date();
    const dateFmt = new Intl.DateTimeFormat('fr-FR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric'
    });
    const timeFmt = new Intl.DateTimeFormat('fr-FR', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    });
    const dParts = dateFmt.formatToParts(d);
    const nParts = dateFmt.formatToParts(now);
    const isToday = partValue(dParts, 'day') === partValue(nParts, 'day')
      && partValue(dParts, 'month') === partValue(nParts, 'month')
      && partValue(dParts, 'year') === partValue(nParts, 'year');
    const dateLabel = isToday
      ? 'Today'
      : new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' }).format(d);
    const tParts = timeFmt.formatToParts(d);
    return `${dateLabel}, ${partValue(tParts, 'hour')}:${partValue(tParts, 'minute')}`;
  }

  function formatDatetime(d) {
    return formatBrowserDatetime(d);
  }

  function formatDate(d) {
    return new Intl.DateTimeFormat('fr-FR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric'
    }).format(d);
  }

  function formatDatetimeFr(d) {
    return formatBrowserDatetime(d);
  }

  function formatBrowserDatetime(d) {
    const parts = new Intl.DateTimeFormat('fr-FR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    }).formatToParts(d);
    const day = partValue(parts, 'day');
    const month = partValue(parts, 'month');
    const year = partValue(parts, 'year');
    const hour = partValue(parts, 'hour');
    const minute = partValue(parts, 'minute');
    return `${day}/${month}/${year} ${hour}:${minute}`;
  }

  function formatListingDatetime(d) {
    const parts = new Intl.DateTimeFormat('fr-FR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    }).formatToParts(d);
    const day = partValue(parts, 'day');
    const month = partValue(parts, 'month');
    const year = partValue(parts, 'year');
    const hour = partValue(parts, 'hour');
    const minute = partValue(parts, 'minute');
    return `${hour}:${minute} ${day}/${month}/${year}`;
  }

  function formatStatsDayFr(isoDate) {
    if (!isoDate) return '…';
    const [y, m, day] = isoDate.split('-').map(Number);
    if (!y || !m || !day) return '…';
    return new Intl.DateTimeFormat('fr-FR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric'
    }).format(new Date(y, m - 1, day));
  }

  const FORMATTERS = {
    updated: formatUpdated,
    datetime: formatDatetime,
    date: formatDate,
    'datetime-fr': formatDatetimeFr,
    browser: formatBrowserDatetime,
    listing: formatListingDatetime
  };

  function applyLocalTimes(root) {
    const scope = root || document;
    scope.querySelectorAll('time[data-local-time][datetime]').forEach((el) => {
      const d = parseDate(el.getAttribute('datetime'));
      if (!d) {
        el.textContent = '…';
        return;
      }
      const fmt = el.dataset.localFormat || 'datetime';
      const fn = FORMATTERS[fmt];
      el.textContent = fn ? fn(d) : formatDatetime(d);
    });
  }

  function formatStatsMeta(dayIso, updatedIso) {
    const day = formatStatsDayFr(dayIso);
    const updatedAt = parseDate(updatedIso);
    const updated = updatedAt ? formatBrowserDatetime(updatedAt) : '…';
    return dayIso ? `Jour ${day} • Mis à jour ${updated}` : `Mis à jour ${updated}`;
  }

  function browserTimezone() {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    } catch {
      return '';
    }
  }

  window.GuezLocalDatetime = {
    apply: applyLocalTimes,
    formatUpdated,
    formatDatetime,
    formatDate,
    formatDatetimeFr,
    formatBrowserDatetime,
    formatStatsDayFr,
    formatStatsMeta,
    browserTimezone
  };

  function init() {
    applyLocalTimes();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();