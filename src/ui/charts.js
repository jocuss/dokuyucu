/**
 * DOKUYUCU - Sifir Bagimlilikli SVG Grafik Motoru
 * Cubuk (Bar), Halka (Donut) ve Cizgi (Line) grafikleri uretir.
 */

import { escapeHtml } from '../core/utils.js';

const PALETTE = [
  '#4f46e5',
  '#0ea5e9',
  '#10b981',
  '#f59e0b',
  '#ef4444',
  '#8b5cf6',
  '#ec4899',
  '#14b8a6'
];

export function renderBarChart({
  labels = [],
  series = [],
  height = 220,
  emptyText = 'Veri bulunmuyor'
}) {
  if (!labels.length || !series.length) {
    return `<div class="chart-empty">${escapeHtml(emptyText)}</div>`;
  }

  const allVals = series.flatMap((s) => s.data);
  const maxVal = Math.max(1, ...allVals);
  const width = 560;
  const padL = 44;
  const padR = 16;
  const padT = 18;
  const padB = 34;
  const chartW = width - padL - padR;
  const chartH = height - padT - padB;
  const groupW = chartW / labels.length;
  const barW = Math.min(26, (groupW * 0.72) / series.length);

  let gridLines = '';
  for (let i = 0; i <= 4; i++) {
    const y = padT + (chartH * i) / 4;
    const val = Math.round(maxVal * (1 - i / 4));
    gridLines += `
      <line x1="${padL}" y1="${y}" x2="${width - padR}" y2="${y}" stroke="var(--border)" stroke-dasharray="3,3"/>
      <text x="${padL - 6}" y="${y + 4}" text-anchor="end" font-size="10" fill="var(--text-muted)">${val}</text>
    `;
  }

  let bars = '';
  labels.forEach((label, i) => {
    const gx = padL + i * groupW + groupW / 2;
    const totalBarsW = series.length * barW + (series.length - 1) * 4;
    const startX = gx - totalBarsW / 2;

    series.forEach((s, si) => {
      const val = Number(s.data[i]) || 0;
      const bh = (val / maxVal) * chartH;
      const bx = startX + si * (barW + 4);
      const by = padT + chartH - bh;
      const color = s.color || PALETTE[si % PALETTE.length];
      bars += `
        <rect x="${bx}" y="${by}" width="${barW}" height="${Math.max(1, bh)}" rx="4" fill="${color}">
          <title>${escapeHtml(s.name)}: ${val}</title>
        </rect>
      `;
    });

    bars += `
      <text x="${gx}" y="${height - 10}" text-anchor="middle" font-size="10" fill="var(--text-muted)">
        ${escapeHtml(String(label).slice(0, 10))}
      </text>
    `;
  });

  const legend = series
    .map(
      (s, i) => `
      <span class="chart-legend-item">
        <span class="chart-dot" style="background:${s.color || PALETTE[i % PALETTE.length]}"></span>
        ${escapeHtml(s.name)}
      </span>`
    )
    .join('');

  return `
    <div class="chart-wrap">
      <svg viewBox="0 0 ${width} ${height}" class="chart-svg" role="img">
        ${gridLines}
        ${bars}
      </svg>
      <div class="chart-legend">${legend}</div>
    </div>
  `;
}

export function renderDonutChart({
  items = [],
  size = 180,
  emptyText = 'Veri bulunmuyor',
  valueFormatter = (v) => String(v)
}) {
  const valid = items.filter((i) => Number(i.value) > 0);
  if (!valid.length) {
    return `<div class="chart-empty">${escapeHtml(emptyText)}</div>`;
  }

  const total = valid.reduce((acc, i) => acc + Number(i.value), 0);
  const r = 64;
  const cx = size / 2;
  const cy = size / 2;
  const circumference = 2 * Math.PI * r;
  let offset = 0;

  const circles = valid
    .map((item, idx) => {
      const pct = item.value / total;
      const dash = pct * circumference;
      const color = item.color || PALETTE[idx % PALETTE.length];
      const seg = `
        <circle cx="${cx}" cy="${cy}" r="${r}" fill="none"
          stroke="${color}" stroke-width="24"
          stroke-dasharray="${dash} ${circumference - dash}"
          stroke-dashoffset="${-offset}"
          transform="rotate(-90 ${cx} ${cy})">
          <title>${escapeHtml(item.label)}: ${escapeHtml(valueFormatter(item.value))} (%${Math.round(pct * 100)})</title>
        </circle>
      `;
      offset += dash;
      return seg;
    })
    .join('');

  const legend = valid
    .map((item, idx) => {
      const color = item.color || PALETTE[idx % PALETTE.length];
      const pct = Math.round((item.value / total) * 100);
      return `
        <div class="donut-legend-row">
          <span class="chart-dot" style="background:${color}"></span>
          <span class="donut-label">${escapeHtml(item.label)}</span>
          <span class="donut-val">${escapeHtml(valueFormatter(item.value))} (%${pct})</span>
        </div>
      `;
    })
    .join('');

  return `
    <div class="donut-wrap">
      <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" class="donut-svg">
        <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="var(--bg-muted)" stroke-width="24"/>
        ${circles}
        <text x="${cx}" y="${cy + 4}" text-anchor="middle" font-size="12" font-weight="600" fill="var(--text)">
          ${valid.length} kalem
        </text>
      </svg>
      <div class="donut-legend">${legend}</div>
    </div>
  `;
}

export function renderLineChart({
  labels = [],
  data = [],
  color = '#4f46e5',
  height = 190,
  emptyText = 'Veri bulunmuyor'
}) {
  if (!labels.length || !data.length) {
    return `<div class="chart-empty">${escapeHtml(emptyText)}</div>`;
  }

  const width = 560;
  const padL = 40;
  const padR = 16;
  const padT = 16;
  const padB = 30;
  const chartW = width - padL - padR;
  const chartH = height - padT - padB;
  const maxVal = Math.max(1, ...data);
  const minVal = Math.min(0, ...data);
  const range = Math.max(1, maxVal - minVal);

  const pts = data.map((v, i) => {
    const x = padL + (data.length === 1 ? chartW / 2 : (i / (data.length - 1)) * chartW);
    const y = padT + chartH - ((v - minVal) / range) * chartH;
    return { x, y, v, label: labels[i] };
  });

  const polyline = pts.map((p) => `${p.x},${p.y}`).join(' ');
  const dots = pts
    .map(
      (p) => `
      <circle cx="${p.x}" cy="${p.y}" r="4" fill="${color}">
        <title>${escapeHtml(p.label)}: ${p.v}</title>
      </circle>
    `
    )
    .join('');

  const xLabels = pts
    .filter((_, i) => pts.length <= 8 || i % Math.ceil(pts.length / 7) === 0 || i === pts.length - 1)
    .map(
      (p) => `
      <text x="${p.x}" y="${height - 8}" text-anchor="middle" font-size="10" fill="var(--text-muted)">
        ${escapeHtml(String(p.label).slice(0, 8))}
      </text>
    `
    )
    .join('');

  return `
    <div class="chart-wrap">
      <svg viewBox="0 0 ${width} ${height}" class="chart-svg">
        <line x1="${padL}" y1="${padT + chartH}" x2="${width - padR}" y2="${padT + chartH}" stroke="var(--border)"/>
        <polyline fill="none" stroke="${color}" stroke-width="2.5" stroke-linejoin="round" points="${polyline}"/>
        ${dots}
        ${xLabels}
      </svg>
    </div>
  `;
}
