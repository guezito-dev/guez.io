(function (global) {
  const LEVELS = ['empty', 'tooShort', 'weak', 'fair', 'good', 'strong'];
  const LABELS = {
    en: {
      empty: 'Enter a password',
      tooShort: 'Too short (min. 8)',
      weak: 'Weak',
      fair: 'Fair',
      good: 'Good',
      strong: 'Strong'
    },
    fr: {
      empty: 'Saisissez un mot de passe',
      tooShort: 'Trop court (8 car. min.)',
      weak: 'Faible',
      fair: 'Correct',
      good: 'Bon',
      strong: 'Robuste'
    }
  };

  function scorePassword(password) {
    const p = String(password || '');
    if (!p) return { score: 0, level: 'empty', percent: 0, hints: [] };

    const hints = [];
    let points = 0;
    if (p.length >= 8) points += 2;
    else hints.push('min8');
    if (p.length >= 12) points += 1;
    if (/[a-z]/.test(p) && /[A-Z]/.test(p)) points += 1;
    else hints.push('mixedCase');
    if (/\d/.test(p)) points += 1;
    else hints.push('digit');
    if (/[^a-zA-Z0-9]/.test(p)) points += 1;
    else hints.push('symbol');

    let level = 'weak';
    if (p.length < 8) level = 'tooShort';
    else if (points <= 2) level = 'weak';
    else if (points <= 3) level = 'fair';
    else if (points <= 4) level = 'good';
    else level = 'strong';

    const score = level === 'tooShort' ? 1 : Math.min(4, Math.max(1, points - 1));
    const percent = level === 'tooShort' ? 8 : [0, 20, 40, 65, 85, 100][LEVELS.indexOf(level)] || 0;
    return { score, level, percent, hints, length: p.length };
  }

  function label(level, lang) {
    const l = lang === 'fr' ? 'fr' : 'en';
    return (LABELS[l] && LABELS[l][level]) || LABELS.en[level] || level;
  }

  function levelColor(level) {
    if (level === 'strong' || level === 'good') return '#34d399';
    if (level === 'fair') return '#fbbf24';
    if (level === 'weak' || level === 'tooShort') return '#f87171';
    return '#52525b';
  }

  global.guezPasswordStrength = { scorePassword, label, levelColor, LEVELS };
})(typeof window !== 'undefined' ? window : global);