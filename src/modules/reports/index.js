/**
 * DOKUYUCU - Raporlama ve Grafikler Modulu
 * Gunluk, haftalik, aylik ve yillik analizler
 */

import { db } from '../../core/db.js';
import { formatCurrency, todayStr, addDays } from '../../core/utils.js';
import { renderBarChart, renderDonutChart, renderLineChart } from '../../ui/charts.js';

const PERIODS = [
  { id: 'daily', label: 'Günlük (Bugün)' },
  { id: 'weekly', label: 'Haftalık (Son 7 Gün)' },
  { id: 'monthly', label: 'Aylık (Bu Ay)' },
  { id: 'yearly', label: 'Yıllık (Bu Yıl)' }
];

function getPeriodRange(period) {
  const today = todayStr();
  if (period === 'daily') return { start: today, end: today };
  if (period === 'weekly') return { start: addDays(today, -6), end: today };
  if (period === 'monthly') return { start: `${today.slice(0, 7)}-01`, end: `${today.slice(0, 7)}-31` };
  return { start: `${today.slice(0, 4)}-01-01`, end: `${today.slice(0, 4)}-12-31` };
}

export const reportsModule = {
  id: 'reports',
  title: 'Raporlar & Grafikler',
  icon: '📊',
  order: 7,

  state: {
    period: 'monthly'
  },

  async mount(container) {
    this.container = container;
    await this.render();
  },

  unmount() {},

  async render() {
    const [tasks, habits, transactions, projects, currency] = await Promise.all([
      db.getAll('tasks'),
      db.getAll('habits'),
      db.getAll('transactions'),
      db.getAll('projects'),
      db.getSetting('currency', 'TRY')
    ]);

    const { start, end } = getPeriodRange(this.state.period);
    const inRange = (d) => d && d >= start && d <= end;

    const periodTx = transactions.filter((t) => inRange(t.date));
    const income = periodTx.filter((t) => t.type === 'income').reduce((s, t) => s + Number(t.amount || 0), 0);
    const expense = periodTx.filter((t) => t.type === 'expense').reduce((s, t) => s + Number(t.amount || 0), 0);

    const periodTasks = tasks.filter((t) => !t.dueDate || inRange(t.dueDate));
    const doneTasks = periodTasks.filter((t) => t.status === 'done').length;
    const taskRate = periodTasks.length ? Math.round((doneTasks / periodTasks.length) * 100) : 0;

    const activeProjects = projects.filter((p) => p.status === 'active').length;
    const completedProjects = projects.filter((p) => p.status === 'completed').length;

    // Grafik 1: Gelir vs Gider
    let barLabels = [];
    let barIncome = [];
    let barExpense = [];
    if (this.state.period === 'yearly') {
      const year = todayStr().slice(0, 4);
      const months = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
      barLabels = months;
      barIncome = Array(12).fill(0);
      barExpense = Array(12).fill(0);
      for (const t of periodTx) {
        if ((t.date || '').startsWith(year)) {
          const mIdx = Number(t.date.slice(5, 7)) - 1;
          if (mIdx >= 0 && mIdx < 12) {
            if (t.type === 'income') barIncome[mIdx] += Number(t.amount || 0);
            else barExpense[mIdx] += Number(t.amount || 0);
          }
        }
      }
    } else {
      barLabels = ['Seçili Dönem'];
      barIncome = [income];
      barExpense = [expense];
    }

    // Grafik 2: Gider Kategori Dagilimi
    const catMap = new Map();
    for (const t of periodTx.filter((x) => x.type === 'expense')) {
      catMap.set(t.category, (catMap.get(t.category) || 0) + Number(t.amount || 0));
    }
    const donutItems = Array.from(catMap.entries()).map(([label, value]) => ({ label, value }));

    // Grafik 3: Son 7 gun aliskanlik tamamlama trendi
    const today = todayStr();
    const last7 = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));
    const habitCounts = last7.map(
      (d) => habits.filter((h) => (h.completions || []).includes(d)).length
    );
    const habitLabels = last7.map((d) => d.slice(5));

    this.container.innerHTML = `
      <div class="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div class="flex flex-wrap gap-2">
          ${PERIODS.map(
            (p) =>
              `<button class="btn btn-sm ${this.state.period === p.id ? 'btn-primary' : 'btn-secondary'}" data-period="${p.id}">${p.label}</button>`
          ).join('')}
        </div>
        <span class="text-xs text-muted">Aralık: ${start} — ${end}</span>
      </div>

      <div class="grid grid-4 mb-4">
        <div class="card stat-card">
          <span class="stat-label">Dönem Geliri</span>
          <span class="stat-value text-success">${formatCurrency(income, currency)}</span>
        </div>
        <div class="card stat-card">
          <span class="stat-label">Dönem Gideri</span>
          <span class="stat-value text-danger">${formatCurrency(expense, currency)}</span>
        </div>
        <div class="card stat-card">
          <span class="stat-label">Görev Tamamlama</span>
          <span class="stat-value">%${taskRate}</span>
          <span class="stat-sub">${doneTasks} / ${periodTasks.length} görev</span>
        </div>
        <div class="card stat-card">
          <span class="stat-label">Projeler</span>
          <span class="stat-value">${activeProjects} Aktif</span>
          <span class="stat-sub">${completedProjects} tamamlandı</span>
        </div>
      </div>

      <div class="grid grid-2 mb-4">
        <div class="card">
          <div class="card-header"><h3 class="card-title">Gelir / Gider Karşılaştırması</h3></div>
          ${renderBarChart({
            labels: barLabels,
            series: [
              { name: 'Gelir', data: barIncome, color: '#10b981' },
              { name: 'Gider', data: barExpense, color: '#ef4444' }
            ],
            emptyText: 'Bu dönemde finansal işlem yok.'
          })}
        </div>
        <div class="card">
          <div class="card-header"><h3 class="card-title">Kategoriye Göre Harcamalar</h3></div>
          ${renderDonutChart({
            items: donutItems,
            emptyText: 'Bu dönemde gider kaydı yok.',
            valueFormatter: (v) => formatCurrency(v, currency)
          })}
        </div>
      </div>

      <div class="card">
        <div class="card-header"><h3 class="card-title">Son 7 Gün Alışkanlık Tamamlama Trendi</h3></div>
        ${renderLineChart({
          labels: habitLabels,
          data: habitCounts,
          color: '#4f46e5',
          emptyText: 'Alışkanlık verisi bulunmuyor.'
        })}
      </div>
    `;

    this.container.querySelectorAll('[data-period]').forEach((b) => {
      b.addEventListener('click', () => {
        this.state.period = b.dataset.period;
        this.render();
      });
    });
  }
};
