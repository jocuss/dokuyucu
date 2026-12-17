/**
 * DOKUYUCU - Gunluk Yasam Yonetimi Modulu
 * Gorevler, Hatirlaticilar, Rutin/Aliskanlik Takibi ve Takvim
 */

import { db } from '../../core/db.js';
import { escapeHtml, todayStr, formatDateTR, addDays } from '../../core/utils.js';
import { openModal, confirmDialog } from '../../ui/modal.js';
import { showToast } from '../../ui/toast.js';

const PRIORITY_LABELS = {
  low: { text: 'Düşük', cls: 'badge' },
  normal: { text: 'Normal', cls: 'badge badge-primary' },
  high: { text: 'Yüksek', cls: 'badge badge-warning' },
  urgent: { text: 'Acil', cls: 'badge badge-danger' }
};

function calcStreak(completions = []) {
  const set = new Set(completions);
  let streak = 0;
  let cursor = todayStr();
  if (!set.has(cursor)) {
    cursor = addDays(cursor, -1);
  }
  while (set.has(cursor)) {
    streak++;
    cursor = addDays(cursor, -1);
  }
  return streak;
}

export const dailyModule = {
  id: 'daily',
  title: 'Günlük Yaşam',
  icon: '📅',
  order: 2,

  state: {
    tab: 'tasks',
    filter: 'all',
    calMonth: todayStr().slice(0, 7),
    selectedDate: todayStr()
  },

  async mount(container) {
    this.container = container;
    await this.render();
  },

  unmount() {},

  async render() {
    const [tasks, habits, projects] = await Promise.all([
      db.getAll('tasks'),
      db.getAll('habits'),
      db.getAll('projects')
    ]);
    const projectMap = new Map(projects.map((p) => [p.id, p.title]));

    this.container.innerHTML = `
      <div class="tabs">
        <button class="tab-btn ${this.state.tab === 'tasks' ? 'active' : ''}" data-tab="tasks">✅ Yapılacaklar & Hatırlatıcılar</button>
        <button class="tab-btn ${this.state.tab === 'habits' ? 'active' : ''}" data-tab="habits">🔥 Rutinler & Alışkanlıklar</button>
        <button class="tab-btn ${this.state.tab === 'calendar' ? 'active' : ''}" data-tab="calendar">🗓️ Takvim</button>
      </div>
      <div id="daily-body"></div>
    `;

    this.container.querySelectorAll('[data-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.state.tab = btn.dataset.tab;
        this.render();
      });
    });

    const body = this.container.querySelector('#daily-body');
    if (this.state.tab === 'tasks') {
      this.renderTasks(body, tasks, projectMap);
    } else if (this.state.tab === 'habits') {
      this.renderHabits(body, habits);
    } else {
      this.renderCalendar(body, tasks);
    }
  },

  renderTasks(body, tasks, projectMap) {
    const today = todayStr();
    const filtered = tasks
      .filter((t) => {
        if (this.state.filter === 'today') return t.dueDate === today;
        if (this.state.filter === 'pending') return t.status !== 'done';
        if (this.state.filter === 'done') return t.status === 'done';
        return true;
      })
      .sort((a, b) => {
        if (a.status !== b.status) return a.status === 'done' ? 1 : -1;
        return (a.dueDate || '9999-12-31').localeCompare(b.dueDate || '9999-12-31');
      });

    body.innerHTML = `
      <div class="flex flex-wrap items-center justify-between gap-2 mb-4">
        <div class="flex flex-wrap gap-2">
          <button class="btn btn-sm ${this.state.filter === 'all' ? 'btn-primary' : 'btn-secondary'}" data-filter="all">Tümü (${tasks.length})</button>
          <button class="btn btn-sm ${this.state.filter === 'today' ? 'btn-primary' : 'btn-secondary'}" data-filter="today">Bugün</button>
          <button class="btn btn-sm ${this.state.filter === 'pending' ? 'btn-primary' : 'btn-secondary'}" data-filter="pending">Bekleyen</button>
          <button class="btn btn-sm ${this.state.filter === 'done' ? 'btn-primary' : 'btn-secondary'}" data-filter="done">Tamamlanan</button>
        </div>
        <button class="btn btn-primary btn-sm" id="add-task-btn">+ Yeni Görev</button>
      </div>

      <div class="list">
        ${
          filtered.length === 0
            ? '<div class="empty-state">Bu filtrede henüz görev yok.</div>'
            : filtered
                .map((t) => {
                  const pr = PRIORITY_LABELS[t.priority || 'normal'] || PRIORITY_LABELS.normal;
                  const projTitle = t.projectId ? projectMap.get(t.projectId) : null;
                  return `
                  <div class="list-item ${t.status === 'done' ? 'done' : ''}">
                    <div class="flex items-center gap-3" style="min-width:0;flex:1;">
                      <input type="checkbox" data-toggle-task="${t.id}" ${t.status === 'done' ? 'checked' : ''} aria-label="Görevi tamamla" />
                      <div style="min-width:0;">
                        <div class="item-title font-bold">${escapeHtml(t.title)}</div>
                        <div class="flex flex-wrap gap-2 mt-1 text-xs text-muted">
                          <span class="${pr.cls}">${pr.text}</span>
                          ${t.dueDate ? `<span>📅 ${formatDateTR(t.dueDate)}</span>` : ''}
                          ${t.reminderTime ? `<span>⏰ ${escapeHtml(t.reminderTime)}</span>` : ''}
                          ${projTitle ? `<span class="badge">📁 ${escapeHtml(projTitle)}</span>` : ''}
                        </div>
                      </div>
                    </div>
                    <div class="flex gap-1">
                      <button class="btn btn-ghost btn-sm" data-edit-task="${t.id}" title="Düzenle">✏️</button>
                      <button class="btn btn-ghost btn-sm" data-del-task="${t.id}" title="Sil">🗑️</button>
                    </div>
                  </div>
                `;
                })
                .join('')
        }
      </div>
    `;

    body.querySelectorAll('[data-filter]').forEach((b) => {
      b.addEventListener('click', () => {
        this.state.filter = b.dataset.filter;
        this.render();
      });
    });

    body.querySelector('#add-task-btn').addEventListener('click', () => this.openTaskModal());

    body.querySelectorAll('[data-toggle-task]').forEach((cb) => {
      cb.addEventListener('change', async () => {
        const task = await db.get('tasks', cb.dataset.toggleTask);
        if (!task) return;
        task.status = cb.checked ? 'done' : 'pending';
        task.completedAt = cb.checked ? new Date().toISOString() : null;
        await db.put('tasks', task);
        showToast(cb.checked ? 'Görev tamamlandı!' : 'Görev tekrar açıldı.', 'success');
        this.render();
      });
    });

    body.querySelectorAll('[data-edit-task]').forEach((b) => {
      b.addEventListener('click', async () => {
        const task = await db.get('tasks', b.dataset.editTask);
        if (task) this.openTaskModal(task);
      });
    });

    body.querySelectorAll('[data-del-task]').forEach((b) => {
      b.addEventListener('click', async () => {
        const ok = await confirmDialog({
          title: 'Görevi Sil',
          message: 'Bu görevi silmek istediğinize emin misiniz?',
          confirmText: 'Sil',
          danger: true
        });
        if (ok) {
          await db.delete('tasks', b.dataset.delTask);
          showToast('Görev silindi.', 'info');
          this.render();
        }
      });
    });
  },

  async openTaskModal(task = null, defaultDate = todayStr()) {
    const projects = await db.getAll('projects');
    openModal({
      title: task ? 'Görevi Düzenle' : 'Yeni Görev / Hatırlatıcı',
      contentHtml: `
        <form id="task-form">
          <div class="form-group">
            <label class="form-label">Görev Başlığı *</label>
            <input class="input" name="title" required value="${escapeHtml(task?.title || '')}" placeholder="Örn: Fatura ödemelerini kontrol et" />
          </div>
          <div class="grid grid-2">
            <div class="form-group">
              <label class="form-label">Son Tarih</label>
              <input class="input" type="date" name="dueDate" value="${escapeHtml(task?.dueDate || defaultDate)}" />
            </div>
            <div class="form-group">
              <label class="form-label">Hatırlatma Saati</label>
              <input class="input" type="time" name="reminderTime" value="${escapeHtml(task?.reminderTime || '')}" />
            </div>
          </div>
          <div class="grid grid-2">
            <div class="form-group">
              <label class="form-label">Öncelik</label>
              <select class="select" name="priority">
                <option value="low" ${task?.priority === 'low' ? 'selected' : ''}>Düşük</option>
                <option value="normal" ${!task || task.priority === 'normal' ? 'selected' : ''}>Normal</option>
                <option value="high" ${task?.priority === 'high' ? 'selected' : ''}>Yüksek</option>
                <option value="urgent" ${task?.priority === 'urgent' ? 'selected' : ''}>Acil</option>
              </select>
            </div>
            <div class="form-group">
              <label class="form-label">İlişkili Proje (İsteğe bağlı)</label>
              <select class="select" name="projectId">
                <option value="">— Proje Yok —</option>
                ${projects
                  .map(
                    (p) =>
                      `<option value="${p.id}" ${task?.projectId === p.id ? 'selected' : ''}>${escapeHtml(p.title)}</option>`
                  )
                  .join('')}
              </select>
            </div>
          </div>
          <div class="form-group">
            <label class="form-label">Notlar</label>
            <textarea class="textarea" name="notes" placeholder="Ayrıntılar...">${escapeHtml(task?.notes || '')}</textarea>
          </div>
          <div class="flex justify-end gap-2">
            <button type="button" class="btn btn-secondary" data-close>İptal</button>
            <button type="submit" class="btn btn-primary">${task ? 'Güncelle' : 'Kaydet'}</button>
          </div>
        </form>
      `,
      onMount: (body, close) => {
        body.querySelector('[data-close]').addEventListener('click', close);
        body.querySelector('#task-form').addEventListener('submit', async (e) => {
          e.preventDefault();
          const fd = new FormData(e.target);
          const payload = {
            ...(task || {}),
            title: String(fd.get('title')).trim(),
            dueDate: fd.get('dueDate') || '',
            reminderTime: fd.get('reminderTime') || '',
            priority: fd.get('priority') || 'normal',
            projectId: fd.get('projectId') || '',
            notes: String(fd.get('notes') || '').trim(),
            status: task?.status || 'pending'
          };
          await db.put('tasks', payload);
          showToast(task ? 'Görev güncellendi.' : 'Görev eklendi.', 'success');
          close();
          this.render();
        });
      }
    });
  },

  renderHabits(body, habits) {
    const today = todayStr();
    const last7 = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));

    body.innerHTML = `
      <div class="flex items-center justify-between mb-4">
        <p class="text-sm text-muted" style="margin:0;">Günlük rutinlerinizi işaretleyerek zinciri kırmadan ilerleyin.</p>
        <button class="btn btn-primary btn-sm" id="add-habit-btn">+ Yeni Alışkanlık</button>
      </div>
      <div class="list">
        ${
          habits.length === 0
            ? '<div class="empty-state">Henüz takip edilen bir alışkanlık veya rutin yok.</div>'
            : habits
                .map((h) => {
                  const comps = new Set(h.completions || []);
                  const doneToday = comps.has(today);
                  const streak = calcStreak(h.completions || []);
                  return `
                  <div class="list-item">
                    <div style="flex:1;min-width:0;">
                      <div class="flex items-center gap-2">
                        <strong>${escapeHtml(h.title)}</strong>
                        <span class="badge badge-success">🔥 ${streak} gün seri</span>
                      </div>
                      <div class="flex gap-1 mt-2">
                        ${last7
                          .map((d) => {
                            const ok = comps.has(d);
                            const dayNum = d.slice(8, 10);
                            return `<span class="badge ${ok ? 'badge-primary' : ''}" title="${d}">${dayNum}</span>`;
                          })
                          .join('')}
                      </div>
                    </div>
                    <div class="flex items-center gap-2">
                      <button class="btn btn-sm ${doneToday ? 'btn-primary' : 'btn-secondary'}" data-toggle-habit="${h.id}">
                        ${doneToday ? '✓ Bugün Tamam' : 'Bugünü İşaretle'}
                      </button>
                      <button class="btn btn-ghost btn-sm" data-del-habit="${h.id}" title="Sil">🗑️</button>
                    </div>
                  </div>
                `;
                })
                .join('')
        }
      </div>
    `;

    body.querySelector('#add-habit-btn').addEventListener('click', () => {
      openModal({
        title: 'Yeni Alışkanlık / Rutin',
        size: 'sm',
        contentHtml: `
          <form id="habit-form">
            <div class="form-group">
              <label class="form-label">Alışkanlık Adı *</label>
              <input class="input" name="title" required placeholder="Örn: 30 dk kitap oku" />
            </div>
            <div class="form-group">
              <label class="form-label">Sıklık</label>
              <select class="select" name="frequency">
                <option value="daily">Günlük</option>
                <option value="weekly">Haftalık</option>
              </select>
            </div>
            <div class="flex justify-end gap-2">
              <button type="button" class="btn btn-secondary" data-close>İptal</button>
              <button type="submit" class="btn btn-primary">Ekle</button>
            </div>
          </form>
        `,
        onMount: (mBody, close) => {
          mBody.querySelector('[data-close]').addEventListener('click', close);
          mBody.querySelector('#habit-form').addEventListener('submit', async (e) => {
            e.preventDefault();
            const fd = new FormData(e.target);
            await db.put('habits', {
              title: String(fd.get('title')).trim(),
              frequency: fd.get('frequency') || 'daily',
              completions: []
            });
            showToast('Alışkanlık eklendi.', 'success');
            close();
            this.render();
          });
        }
      });
    });

    body.querySelectorAll('[data-toggle-habit]').forEach((b) => {
      b.addEventListener('click', async () => {
        const h = await db.get('habits', b.dataset.toggleHabit);
        if (!h) return;
        const set = new Set(h.completions || []);
        if (set.has(today)) set.delete(today);
        else set.add(today);
        h.completions = Array.from(set).sort();
        await db.put('habits', h);
        this.render();
      });
    });

    body.querySelectorAll('[data-del-habit]').forEach((b) => {
      b.addEventListener('click', async () => {
        await db.delete('habits', b.dataset.delHabit);
        showToast('Alışkanlık silindi.', 'info');
        this.render();
      });
    });
  },

  renderCalendar(body, tasks) {
    const [yearStr, monthStr] = this.state.calMonth.split('-');
    const year = Number(yearStr);
    const month = Number(monthStr); // 1-12
    const firstDay = new Date(year, month - 1, 1);
    const daysInMonth = new Date(year, month, 0).getDate();
    // Pazartesi = 0 ... Pazar = 6
    const startOffset = (firstDay.getDay() + 6) % 7;
    const today = todayStr();

    const monthTitle = firstDay.toLocaleDateString('tr-TR', { month: 'long', year: 'numeric' });
    const tasksByDate = new Map();
    for (const t of tasks) {
      if (!t.dueDate) continue;
      if (!tasksByDate.has(t.dueDate)) tasksByDate.set(t.dueDate, []);
      tasksByDate.get(t.dueDate).push(t);
    }

    let cells = '';
    for (let i = 0; i < startOffset; i++) {
      cells += `<div class="calendar-cell" style="opacity:0.35;cursor:default;"></div>`;
    }
    for (let day = 1; day <= daysInMonth; day++) {
      const dateStr = `${yearStr}-${monthStr}-${String(day).padStart(2, '0')}`;
      const dayTasks = tasksByDate.get(dateStr) || [];
      const isToday = dateStr === today;
      const isSel = dateStr === this.state.selectedDate;
      cells += `
        <div class="calendar-cell ${isToday ? 'today' : ''} ${isSel ? 'selected' : ''}" data-cal-date="${dateStr}">
          <div class="flex justify-between items-center">
            <span class="calendar-day-num">${day}</span>
            ${dayTasks.length ? `<span class="badge badge-primary">${dayTasks.length}</span>` : ''}
          </div>
          ${dayTasks
            .slice(0, 2)
            .map((t) => `<div class="text-xs" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">• ${escapeHtml(t.title)}</div>`)
            .join('')}
        </div>
      `;
    }

    const selectedTasks = tasksByDate.get(this.state.selectedDate) || [];

    body.innerHTML = `
      <div class="card mb-4">
        <div class="card-header">
          <div class="flex items-center gap-2">
            <button class="btn btn-secondary btn-sm" id="cal-prev">◀</button>
            <strong style="text-transform:capitalize;">${escapeHtml(monthTitle)}</strong>
            <button class="btn btn-secondary btn-sm" id="cal-next">▶</button>
          </div>
          <button class="btn btn-primary btn-sm" id="cal-add-task">+ Seçili Güne Görev Ekle</button>
        </div>
        <div class="calendar-grid">
          <div class="calendar-head">Pzt</div>
          <div class="calendar-head">Sal</div>
          <div class="calendar-head">Çar</div>
          <div class="calendar-head">Per</div>
          <div class="calendar-head">Cum</div>
          <div class="calendar-head">Cmt</div>
          <div class="calendar-head">Paz</div>
          ${cells}
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <h3 class="card-title">${formatDateTR(this.state.selectedDate)} Görevleri</h3>
        </div>
        ${
          selectedTasks.length === 0
            ? '<div class="text-sm text-muted">Bu gün için planlanmış görev yok.</div>'
            : `<div class="list">${selectedTasks
                .map(
                  (t) => `
                  <div class="list-item ${t.status === 'done' ? 'done' : ''}">
                    <span>${escapeHtml(t.title)} ${t.reminderTime ? `<small class="text-muted">(${escapeHtml(t.reminderTime)})</small>` : ''}</span>
                    <span class="badge">${t.status === 'done' ? 'Tamamlandı' : 'Bekliyor'}</span>
                  </div>`
                )
                .join('')}</div>`
        }
      </div>
    `;

    const shiftMonth = (delta) => {
      const d = new Date(year, month - 1 + delta, 1);
      this.state.calMonth = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      this.render();
    };

    body.querySelector('#cal-prev').addEventListener('click', () => shiftMonth(-1));
    body.querySelector('#cal-next').addEventListener('click', () => shiftMonth(1));
    body.querySelector('#cal-add-task').addEventListener('click', () =>
      this.openTaskModal(null, this.state.selectedDate)
    );
    body.querySelectorAll('[data-cal-date]').forEach((c) => {
      c.addEventListener('click', () => {
        this.state.selectedDate = c.dataset.calDate;
        this.render();
      });
    });
  }
};
