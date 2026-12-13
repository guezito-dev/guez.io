function resolveTrackedUserPage(pathname) {
  const path = String(pathname || '').split('?')[0] || '/';

  if (path === '/' || path === '/index.html') {
    return { path: '/', label: 'Leaderboard' };
  }
  if (path === '/leaderboard' || path.startsWith('/leaderboard/')) {
    return { path: '/', label: 'Leaderboard' };
  }
  if (path === '/watchlist' || path.startsWith('/watchlist/')) {
    return { path: '/watchlist', label: 'Watchlist' };
  }
  if (path === '/news' || path === '/news/') {
    return { path: '/news', label: 'News' };
  }
  if (path.startsWith('/news/')) {
    const parts = path.split('/').filter(Boolean);
    // /news/:id
    if (parts.length >= 2 && parts[1] && /^\d+$/.test(parts[1])) {
      return { path: `/news/${parts[1]}`, label: `News: ${parts[1]}` };
    }
    return { path: '/news', label: 'News' };
  }
  if (path === '/lfg' || path.startsWith('/lfg/') || path === '/availability' || path.startsWith('/availability/')) {
    return { path: '/lfg', label: 'LFG' };
  }
  if (path === '/changelog' || path.startsWith('/changelog/')) {
    return { path: '/changelog', label: 'Changelog' };
  }
  if (path === '/links' || path.startsWith('/links/')) {
    return { path: '/links', label: 'Useful links' };
  }
  if (path === '/discord' || path.startsWith('/discord/')) {
    return { path: '/discord', label: 'Discord' };
  }
  if (path === '/profile' || path.startsWith('/profile/')) {
    return { path: '/profile', label: 'Profile' };
  }
  if (path === '/stats' || path.startsWith('/stats/')) {
    return { path: '/stats', label: 'Stats' };
  }
  if (path === '/admin' || path.startsWith('/admin/')) {
    return { path: '/admin', label: 'Admin' };
  }
  if (path === '/audit' || path.startsWith('/audit/')) {
    return { path: '/audit', label: 'Audit' };
  }
  if (path.startsWith('/player/')) {
    const parts = path.split('/').filter(Boolean);
    if (parts.length >= 3) {
      const name = decodeURIComponent(parts[2]);
      return { path, label: `Player: ${name}` };
    }
    return { path, label: 'Player profile' };
  }
  return null;
}

module.exports = { resolveTrackedUserPage };