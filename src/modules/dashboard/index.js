/**
 * DOKUYUCU - Ana Ozet Paneli (Dashboard)
 */

import { db } from '../../core/db.js';
import { escapeHtml, formatCurrency, formatDateTR, todayStr, currentMonthStr } from '../../core/utils.js';

export const dashboardModule = {
  id: 'dashboard',
  title: 'Özet Panel',
  icon: '🏠',
  order: 1,

  async mount(container, ctx) {
    this.container = container;
    this.ctx = ctx;
    await this.render();
  },

  unmount() {},

  async render() {
    const today = todayStr();
    const month = currentMonthStr();
    const [tasks, habits, notes, projects, transactions, currency, lastBackup] = await Promise.all([
      db.getAll('tasks'),
      db.getAll('habits'),
      db.getAll('notes'),
      db.getAll('projects'),
      db.getAll('transactions'),
      db.getSetting('currency', 'TRY'),
      db.getSetting('lastAutoBackupAt', null)
    ]);

    const pendingTasks = tasks.filter((t) => t.status !== 'done');
    const todayTasks = pendingTasks.filter((t) => !t.dueDate || t.dueDate === today).slice(0, 5);
    const doneHabitsToday = habits.filter((h) => (h.completions || []).includes(today)).length;
    const activeProjects = projects.filter((p) => p.status === 'active');

    const monthTx = transactions.filter((t) => (t.date || '').startsWith(month));
    const income = monthTx.filter((t) => t.type === 'income').reduce((s, t) => s + Number(t.amount || 0), 0);
    const expense = monthTx.filter((t) => t.type === 'expense').reduce((s, t) => s + Number(t.amount || 0), 0);

    this.container.innerHTML = `
      <div class="card mb-4" style="background:linear-gradient(135deg,var(--primary-soft),transparent);">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 style="margin:0 0 4px 0;">Hoş Geldiniz 👋</h2>
            <p class="text-sm text-muted" style="margin:0;">Bugün (${formatDateTR(today)}) için özet görünümünüz hazır.</p>
          </div>
          <div class="flex flex-wrap gap-2">
            <button class="btn btn-primary btn-sm" data-nav="daily">+ Görev / Rutin</button>
            <button class="btn btn-secondary btn-sm" data-nav="notes">+ Not Al</button>
            <button class="btn btn-secondary btn-sm" data-nav="budget">+ Gelir / Gider</button>
          </div>
        </div>
      </div>

      <div class="grid grid-4 mb-4">
        <div class="card stat-card">
          <span class="stat-label">Bekleyen Görevler</span>
          <span class="stat-value">${pendingTasks.length}</span>
          <span class="stat-sub">Bugün odaklı: ${todayTasks.length}</span>
        </div>
        <div class="card stat-card">
          <span class="stat-label">Günlük Alışkanlıklar</span>
          <span class="stat-value">${doneHabitsToday} / ${habits.length}</span>
          <span class="stat-sub">Bugün tamamlanan</span>
        </div>
        <div class="card stat-card">
          <span class="stat-label">Bu Ay Net Bütçe</span>
          <span class="stat-value ${income - expense >= 0 ? 'text-success' : 'text-danger'}">${formatCurrency(income - expense, currency)}</span>
          <span class="stat-sub">Gider: ${formatCurrency(expense, currency)}</span>
        </div>
        <div class="card stat-card">
          <span class="stat-label">Aktif Projeler & Notlar</span>
          <span class="stat-value">${activeProjects.length} / ${notes.length}</span>
          <span class="stat-sub">Proje / Kayıtlı Not</span>
        </div>
      </div>

      <div class="grid grid-2">
        <div class="card">
          <div class="card-header">
            <h3 class="card-title">Bugünün Öncelikli Görevleri</h3>
            <button class="btn btn-ghost btn-sm" data-nav="daily">Tümünü Gör →</button>
          </div>
          ${
            todayTasks.length === 0
              ? '<div class="text-sm text-muted">Bugün için bekleyen görev yok.</div>'
              : `<div class="list">
                  ${todayTasks
                    .map(
                      (t) => `
                    <div class="list-item">
                      <span>${escapeHtml(t.title)}</span>
                      <span class="badge">${t.dueDate ? formatDateTR(t.dueDate) : 'Tarihsiz'}</span>
                    </div>`
                    )
                    .join('')}
                </div>`
          }
        </div>

        <div class="card">
          <div class="card-header">
            <h3 class="card-title">Aktif Projeler & Güvenlik</h3>
            <button class="btn btn-ghost btn-sm" data-nav="projects">Projelere Git →</button>
          </div>
          ${
            activeProjects.length === 0
              ? '<div class="text-sm text-muted mb-3">Henüz aktif proje yok.</div>'
              : `<div class="list mb-3">
                  ${activeProjects
                    .slice(0, 4)
                    .map(
                      (p) => `
                    <div class="list-item">
                      <strong>${escapeHtml(p.title)}</strong>
                      <span class="badge badge-primary">${p.deadline ? formatDateTR(p.deadline) : 'Süresiz'}</span>
                    </div>`
                    )
                    .join('')}
                </div>`
          }
          <div class="text-xs text-muted">
            🛡️ Son otomatik yerel yedek: ${lastBackup ? formatDateTR(lastBackup) : 'Henüz alınmadı'}
          </div>
        </div>
      </div>
    `;

    this.container.querySelectorAll('[data-nav]').forEach((b) => {
      b.addEventListener('click', () => this.ctx.navigate(b.dataset.nav));
    });
  }
};
