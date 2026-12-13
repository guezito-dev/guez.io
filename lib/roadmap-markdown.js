const { escapeHtml } = require('../server/nav');

function inlineMarkdown(text) {
  let out = escapeHtml(text);
  out = out.replace(/`([^`]+)`/g, '<code>$1</code>');
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  out = out.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" class="roadmap-link" target="_blank" rel="noopener">$1</a>');
  return out;
}

function renderRoadmapMarkdown(source) {
  const lines = String(source || '').replace(/\r\n/g, '\n').split('\n');
  const parts = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (/^---+$/.test(line.trim())) {
      parts.push('<hr class="roadmap-hr">');
      i += 1;
      continue;
    }

    const heading = line.match(/^(#{1,3})\s+(.+)$/);
    if (heading) {
      const level = heading[1].length;
      const tag = level === 1 ? 'h1' : (level === 2 ? 'h2' : 'h3');
      parts.push(`<${tag} class="roadmap-${tag}">${inlineMarkdown(heading[2])}</${tag}>`);
      i += 1;
      continue;
    }

    if (line.includes('|') && i + 1 < lines.length && /^[|\s:-]+$/.test(lines[i + 1])) {
      const headerCells = line.split('|').map((c) => c.trim()).filter(Boolean);
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].includes('|')) {
        const cells = lines[i].split('|').map((c) => c.trim()).filter(Boolean);
        rows.push(`<tr>${cells.map((c) => `<td>${inlineMarkdown(c)}</td>`).join('')}</tr>`);
        i += 1;
      }
      parts.push(`<div class="roadmap-table-wrap"><table class="roadmap-table"><thead><tr>${headerCells.map((c) => `<th>${inlineMarkdown(c)}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`);
      continue;
    }

    if (line.trim().startsWith('```')) {
      const fence = line.trim();
      i += 1;
      const codeLines = [];
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1;
      parts.push(`<pre class="roadmap-pre"><code>${escapeHtml(codeLines.join('\n'))}</code></pre>`);
      continue;
    }

    if (/^-\s+\[[ xX]\]\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^-\s+\[[ xX]\]\s+/.test(lines[i])) {
        const checked = /^-\s+\[[xX]\]/.test(lines[i]);
        const text = lines[i].replace(/^-\s+\[[ xX]\]\s+/, '');
        items.push(`<li class="roadmap-check${checked ? ' is-done' : ''}"><span class="roadmap-check__box" aria-hidden="true">${checked ? '✓' : ''}</span>${inlineMarkdown(text)}</li>`);
        i += 1;
      }
      parts.push(`<ul class="roadmap-checklist">${items.join('')}</ul>`);
      continue;
    }

    if (/^-\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^-\s+/.test(lines[i])) {
        const text = lines[i].replace(/^-\s+/, '');
        items.push(`<li>${inlineMarkdown(text)}</li>`);
        i += 1;
      }
      parts.push(`<ul class="roadmap-list">${items.join('')}</ul>`);
      continue;
    }

    if (/^\d+\.\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i])) {
        const text = lines[i].replace(/^\d+\.\s+/, '');
        items.push(`<li>${inlineMarkdown(text)}</li>`);
        i += 1;
      }
      parts.push(`<ol class="roadmap-olist">${items.join('')}</ol>`);
      continue;
    }

    if (!line.trim()) {
      i += 1;
      continue;
    }

    const para = [];
    while (i < lines.length && lines[i].trim() && !/^#{1,3}\s/.test(lines[i]) && !/^---+$/.test(lines[i].trim()) && !lines[i].includes('|') && !/^-\s+/.test(lines[i]) && !/^\d+\.\s+/.test(lines[i]) && !lines[i].trim().startsWith('```')) {
      para.push(lines[i]);
      i += 1;
    }
    parts.push(`<p class="roadmap-p">${inlineMarkdown(para.join(' '))}</p>`);
  }

  return parts.join('\n');
}

module.exports = {
  renderRoadmapMarkdown
};