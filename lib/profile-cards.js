function escapeHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const PROFILE_CARD_CSS = `
.profile-card {
  border: 1px solid #27272a;
  background: rgba(24, 24, 27, 0.55);
  padding: 1.25rem;
  margin-bottom: 0;
  height: 100%;
  display: flex;
  flex-direction: column;
  transition: border-color 0.22s ease, background-color 0.22s ease, box-shadow 0.22s ease, transform 0.22s ease;
}
@media (hover: hover) and (pointer: fine) {
  .profile-card:hover {
    transform: translateY(-3px);
    border-color: #3f3f46;
    background: rgba(30, 30, 34, 0.78);
    box-shadow: 0 10px 28px -10px rgba(0, 0, 0, 0.55), 0 0 0 1px rgb(var(--guez-accent-rgb) / 0.1);
  }
  .profile-card--emerald:hover {
    border-color: rgba(16, 185, 129, 0.55);
    box-shadow: 0 10px 28px -10px rgba(0, 0, 0, 0.55), 0 0 0 1px rgba(52, 211, 153, 0.18);
  }
  .profile-card--sky:hover {
    border-color: rgba(14, 165, 233, 0.5);
    box-shadow: 0 10px 28px -10px rgba(0, 0, 0, 0.55), 0 0 0 1px rgba(14, 165, 233, 0.14);
  }
  .profile-card--danger:hover {
    border-color: rgba(239, 68, 68, 0.55);
    box-shadow: 0 10px 28px -10px rgba(0, 0, 0, 0.55), 0 0 0 1px rgba(239, 68, 68, 0.14);
  }
}
@media (prefers-reduced-motion: reduce) {
  .profile-card { transition: border-color 0.22s ease, background-color 0.22s ease, box-shadow 0.22s ease; }
  .profile-card:hover { transform: none; }
}
.profile-card__body {
  flex: 1;
  min-height: 0;
}
.profile-card--emerald { border-color: rgba(16, 185, 129, 0.32); }
.profile-card--sky { border-color: rgba(14, 165, 233, 0.28); }
.profile-card--danger { border-color: rgba(239, 68, 68, 0.35); background: rgba(24, 12, 12, 0.35); }
.profile-card__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.75rem;
  margin-bottom: 0.85rem;
}
.profile-card__title {
  font-size: 1rem;
  font-weight: 600;
  line-height: 1.35;
  color: #f4f4f5;
  display: flex;
  align-items: center;
  gap: 0.45rem;
}
.profile-card__title-icon {
  font-size: 1.05rem;
  line-height: 1;
  flex-shrink: 0;
}
.profile-card__link {
  font-size: 0.8125rem;
  color: #34d399;
  white-space: nowrap;
  flex-shrink: 0;
}
.profile-card__link:hover { color: var(--guez-accent); text-decoration: underline; }
.profile-card__foot {
  margin-top: 1rem;
  padding-top: 0;
}
`;

function renderProfileCard({
  id = '',
  title,
  titleKey = '',
  titleIcon = '',
  titleIconClass = '',
  accent = '',
  headLink = '',
  body = '',
  foot = ''
}) {
  const accentClass = accent ? ` profile-card--${accent}` : '';
  const idAttr = id ? ` id="${escapeHtml(id)}"` : '';
  const titleAttr = titleKey ? ` data-i18n="${escapeHtml(titleKey)}"` : '';
  const iconHtml = titleIcon
    ? `<i class="${escapeHtml(titleIcon)} profile-card__title-icon${titleIconClass ? ` ${escapeHtml(titleIconClass)}` : ''}" aria-hidden="true"></i>`
    : '';
  const linkHtml = headLink
    ? `<a class="profile-card__link" href="${escapeHtml(headLink.href)}"${headLink.labelKey ? ` data-i18n="${escapeHtml(headLink.labelKey)}"` : ''}>${escapeHtml(headLink.label)}</a>`
    : '';

  return `<section${idAttr} class="profile-card${accentClass}">
    <div class="profile-card__head">
      <h2 class="profile-card__title">${iconHtml}<span${titleAttr}>${escapeHtml(title)}</span></h2>
      ${linkHtml}
    </div>
    <div class="profile-card__body">${body}</div>
    ${foot ? `<div class="profile-card__foot">${foot}</div>` : ''}
  </section>`;
}

module.exports = {
  PROFILE_CARD_CSS,
  renderProfileCard,
  escapeHtml
};