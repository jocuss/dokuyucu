/**
 * DOKUYUCU - Guvenli Markdown Onizleme Motoru
 * Tum girdi once HTML-kacisina alinir (XSS korumasi), ardindan bicimlendirilir.
 */

import { escapeHtml } from './utils.js';

function formatInline(escapedLine) {
  let out = escapedLine;
  // Satir ici kod
  out = out.replace(/`([^`]+)`/g, '<code class="md-code">$1</code>');
  // Kalin
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  // Italik
  out = out.replace(/\*([^*]+)\*/g, '<em>$1</em>');
  // Ustu cizili
  out = out.replace(/~~([^~]+)~~/g, '<del>$1</del>');
  // Baglantilar (yalnizca http/https)
  out = out.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, (m, label, url) => {
    return `<a href="${url}" target="_blank" rel="noopener noreferrer">${label}</a>`;
  });
  return out;
}

export function renderMarkdown(rawText = '') {
  if (!rawText) return '';
  const escaped = escapeHtml(rawText);
  const lines = escaped.split(/\r?\n/);

  const html = [];
  let inCodeBlock = false;
  let codeLines = [];
  let listType = null; // 'ul' | 'ol'

  const closeList = () => {
    if (listType) {
      html.push(listType === 'ul' ? '</ul>' : '</ol>');
      listType = null;
    }
  };

  for (const line of lines) {
    if (line.trim().startsWith('```')) {
      closeList();
      if (!inCodeBlock) {
        inCodeBlock = true;
        codeLines = [];
      } else {
        inCodeBlock = false;
        html.push(`<pre class="md-pre"><code>${codeLines.join('\n')}</code></pre>`);
      }
      continue;
    }

    if (inCodeBlock) {
      codeLines.push(line);
      continue;
    }

    const trimmed = line.trim();
    if (!trimmed) {
      closeList();
      continue;
    }

    // Basliklar
    if (trimmed.startsWith('### ')) {
      closeList();
      html.push(`<h4>${formatInline(trimmed.slice(4))}</h4>`);
      continue;
    }
    if (trimmed.startsWith('## ')) {
      closeList();
      html.push(`<h3>${formatInline(trimmed.slice(3))}</h3>`);
      continue;
    }
    if (trimmed.startsWith('# ')) {
      closeList();
      html.push(`<h2>${formatInline(trimmed.slice(2))}</h2>`);
      continue;
    }

    // Alinti
    if (trimmed.startsWith('&gt; ')) {
      closeList();
      html.push(`<blockquote class="md-quote">${formatInline(trimmed.slice(5))}</blockquote>`);
      continue;
    }

    // Markdown gorev maddesi (- [ ] / - [x])
    const taskMatch = trimmed.match(/^[-*]\s+\[( |x|X)\]\s+(.*)$/);
    if (taskMatch) {
      if (listType !== 'ul') {
        closeList();
        listType = 'ul';
        html.push('<ul class="md-list">');
      }
      const checked = taskMatch[1].toLowerCase() === 'x';
      html.push(
        `<li class="md-check-li">${checked ? '☑️' : '⬜'} <span class="${checked ? 'md-done' : ''}">${formatInline(taskMatch[2])}</span></li>`
      );
      continue;
    }

    // Madde isaretli liste
    if (/^[-*]\s+/.test(trimmed)) {
      if (listType !== 'ul') {
        closeList();
        listType = 'ul';
        html.push('<ul class="md-list">');
      }
      html.push(`<li>${formatInline(trimmed.replace(/^[-*]\s+/, ''))}</li>`);
      continue;
    }

    // Numarali liste
    if (/^\d+\.\s+/.test(trimmed)) {
      if (listType !== 'ol') {
        closeList();
        listType = 'ol';
        html.push('<ol class="md-list">');
      }
      html.push(`<li>${formatInline(trimmed.replace(/^\d+\.\s+/, ''))}</li>`);
      continue;
    }

    closeList();
    html.push(`<p>${formatInline(trimmed)}</p>`);
  }

  closeList();
  if (inCodeBlock && codeLines.length) {
    html.push(`<pre class="md-pre"><code>${codeLines.join('\n')}</code></pre>`);
  }

  return `<div class="md-body">${html.join('')}</div>`;
}
