/**
 * DOKUYUCU - Proje Yonetimi Modulu
 * Projeler, gorevler, oncelikler, son tarihler, ilerleme durumu ve proje notlari
 */

import { db } from '../../core/db.js';
import { escapeHtml, formatDateTR, todayStr } from '../../core/utils.js';
import { openModal, confirmDialog } from '../../ui/modal.js';
import { showToast } from '../../ui/toast.js';

const STATUS_MAP = {
  planned: { label: 'Planlanıyor', cls: 'badge' },
  active: { label: 'Aktif', cls: 'badge badge-primary' },
  paused: { label: 'Beklemede', cls: 'badge badge-warning' },
  completed: { label: 'Tamamlandı', cls: 'badge badge-success' }
};

const PRIORITY_MAP = {
  low: 'Düşük',
  normal: 'Normal',
  high: 'Yüksek',
  urgent: 'Acil'
};

export const projectsModule = {
  id: 'projects',
  title: 'Projeler',
  icon: '🚀',
  order: 6,

  state: {
    selectedProjectId: null
  },

  async mount(container) {
    this.container = container;
    await this.render();
  },

  unmount() {},

  async render() {
    const [projects, tasks, notes] = await Promise.all([
      db.getAll('projects'),
      db.getAll('tasks'),
      db.getAll('notes')
    ]);

    if (this.state.selectedProjectId) {
      const proj = projects.find((p) => p.id === this.state.selectedProjectId);
      if (proj) {
        this.renderDetail(proj, tasks, notes);
        return;
      }
      this.state.selectedProjectId = null;
    }

    this.container.innerHTML = `
      <div class="flex items-center justify-between mb-4">
        <p class="text-sm text-muted" style="margin:0;">Projelerinizi görevler ve proje notlarıyla tek yerden yönetin.</p>
        <button id="add-proj-btn" class="btn btn-primary btn-sm">+ Yeni Proje</button>
      </div>
      ${
        projects.length === 0
          ? '<div class="empty-state">Henüz bir proje oluşturulmadı.</div>'
          : `<div class="grid grid-2">
              ${projects
                .map((p) => {
                  const pTasks = tasks.filter((t) => t.projectId === p.id);
                  const doneCount = pTasks.filter((t) => t.status === 'done').length;
                  const pct = pTasks.length ? Math.round((doneCount / pTasks.length) * 100) : p.status === 'completed' ? 100 : 0;
                  const st = STATUS_MAP[p.status || 'active'] || STATUS_MAP.active;
                  return `
                  <div class="card">
                    <div class="flex items-center justify-between gap-2 mb-2">
                      <span class="${st.cls}">${st.label}</span>
                      <span class="badge">Öncelik: ${PRIORITY_MAP[p.priority || 'normal']}</span>
                    </div>
                    <h3 class="card-title mb-2">${escapeHtml(p.title)}</h3>
                    <p class="text-sm text-muted mb-3">${escapeHtml(p.description || 'Açıklama yok.')}</p>
                    <div class="flex justify-between text-xs text-muted mb-1">
                      <span>İlerleme (${doneCount}/${pTasks.length} görev)</span>
                      <strong>%${pct}</strong>
                    </div>
                    <div class="progress mb-3"><div class="progress-bar" style="width:${pct}%"></div></div>
                    <div class="flex items-center justify-between">
                      <span class="text-xs text-muted">Son Tarih: ${formatDateTR(p.deadline)}</span>
                      <div class="flex gap-2">
                        <button class="btn btn-secondary btn-sm" data-open-proj="${p.id}">Detay</button>
                        <button class="btn btn-ghost btn-sm" data-edit-proj="${p.id}">✏️</button>
                        <button class="btn btn-ghost btn-sm" data-del-proj="${p.id}">🗑️</button>
                      </div>
                    </div>
                  </div>
                `;
                })
                .join('')}
            </div>`
      }
    `;

    this.container.querySelector('#add-proj-btn').addEventListener('click', () => this.openProjectModal());
    this.container.querySelectorAll('[data-open-proj]').forEach((b) => {
      b.addEventListener('click', () => {
        this.state.selectedProjectId = b.dataset.openProj;
        this.render();
      });
    });
    this.container.querySelectorAll('[data-edit-proj]').forEach((b) => {
      b.addEventListener('click', async () => {
        const p = await db.get('projects', b.dataset.editProj);
        if (p) this.openProjectModal(p);
      });
    });
    this.container.querySelectorAll('[data-del-proj]').forEach((b) => {
      b.addEventListener('click', async () => {
        const ok = await confirmDialog({
          title: 'Projeyi Sil',
          message: 'Proje silinecek (bağlı görev ve notlar korunur). Devam edilsin mi?',
          confirmText: 'Sil',
          danger: true
        });
        if (ok) {
          await db.delete('projects', b.dataset.delProj);
          showToast('Proje silindi.', 'info');
          this.render();
        }
      });
    });
  },

  renderDetail(proj, allTasks, allNotes) {
    const pTasks = allTasks.filter((t) => t.projectId === proj.id);
    const pNotes = allNotes.filter((n) => n.projectId === proj.id);
    const doneCount = pTasks.filter((t) => t.status === 'done').length;
    const pct = pTasks.length ? Math.round((doneCount / pTasks.length) * 100) : 0;

    this.container.innerHTML = `
      <div class="flex items-center justify-between mb-4">
        <button id="back-projects" class="btn btn-secondary btn-sm">← Projelere Dön</button>
        <span class="${(STATUS_MAP[proj.status] || STATUS_MAP.active).cls}">${(STATUS_MAP[proj.status] || STATUS_MAP.active).label}</span>
      </div>

      <div class="card mb-4">
        <h2 style="margin:0 0 8px 0;">${escapeHtml(proj.title)}</h2>
        <p class="text-sm text-muted mb-3">${escapeHtml(proj.description || '')}</p>
        <div class="flex justify-between text-xs text-muted mb-1">
          <span>Tamamlanma (${doneCount}/${pTasks.length})</span>
          <strong>%${pct}</strong>
        </div>
        <div class="progress"><div class="progress-bar" style="width:${pct}%"></div></div>
      </div>

      <div class="grid grid-2">
        <div class="card">
          <div class="card-header">
            <h3 class="card-title">Proje Görevleri</h3>
            <button id="add-proj-task" class="btn btn-primary btn-sm">+ Görev Ekle</button>
          </div>
          <div class="list">
            ${
              pTasks.length === 0
                ? '<div class="text-sm text-muted">Bu projeye bağlı görev yok.</div>'
                : pTasks
                    .map(
                      (t) => `
                  <div class="list-item ${t.status === 'done' ? 'done' : ''}">
                    <label class="flex items-center gap-2" style="cursor:pointer;flex:1;">
                      <input type="checkbox" data-toggle-ptask="${t.id}" ${t.status === 'done' ? 'checked' : ''} />
                      <span class="item-title">${escapeHtml(t.title)}</span>
                    </label>
                    <span class="text-xs text-muted">${t.dueDate ? formatDateTR(t.dueDate) : ''}</span>
                  </div>`
                    )
                    .join('')
            }
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <h3 class="card-title">Proje Notları</h3>
            <button id="add-proj-note" class="btn btn-primary btn-sm">+ Not Ekle</button>
          </div>
          <div class="list">
            ${
              pNotes.length === 0
                ? '<div class="text-sm text-muted">Bu projeye bağlı not yok.</div>'
                : pNotes
                    .map(
                      (n) => `
                  <div class="list-item" style="flex-direction:column;align-items:flex-start;">
                    <strong>${escapeHtml(n.title)}</strong>
                    <span class="text-sm text-muted">${escapeHtml(n.content)}</span>
                  </div>`
                    )
                    .join('')
            }
          </div>
        </div>
      </div>
    `;

    this.container.querySelector('#back-projects').addEventListener('click', () => {
      this.state.selectedProjectId = null;
      this.render();
    });

    this.container.querySelectorAll('[data-toggle-ptask]').forEach((cb) => {
      cb.addEventListener('change', async () => {
        const t = await db.get('tasks', cb.dataset.togglePtask);
        if (!t) return;
        t.status = cb.checked ? 'done' : 'pending';
        await db.put('tasks', t);
        this.render();
      });
    });

    this.container.querySelector('#add-proj-task').addEventListener('click', () => {
      openModal({
        title: 'Projeye Görev Ekle',
        size: 'sm',
        contentHtml: `
          <form id="ptask-form">
            <div class="form-group">
              <label class="form-label">Görev Başlığı *</label>
              <input class="input" name="title" required />
            </div>
            <div class="form-group">
              <label class="form-label">Son Tarih</label>
              <input class="input" type="date" name="dueDate" value="${todayStr()}" />
            </div>
            <div class="flex justify-end gap-2">
              <button type="button" class="btn btn-secondary" data-close>İptal</button>
              <button type="submit" class="btn btn-primary">Ekle</button>
            </div>
          </form>
        `,
        onMount: (body, close) => {
          body.querySelector('[data-close]').addEventListener('click', close);
          body.querySelector('#ptask-form').addEventListener('submit', async (e) => {
            e.preventDefault();
            const fd = new FormData(e.target);
            await db.put('tasks', {
              title: String(fd.get('title')).trim(),
              dueDate: fd.get('dueDate') || '',
              priority: 'normal',
              status: 'pending',
              projectId: proj.id
            });
            showToast('Proje görevi eklendi.', 'success');
            close();
            this.render();
          });
        }
      });
    });

    this.container.querySelector('#add-proj-note').addEventListener('click', () => {
      openModal({
        title: 'Proje Notu Ekle',
        size: 'sm',
        contentHtml: `
          <form id="pnote-form">
            <div class="form-group">
              <label class="form-label">Not Başlığı *</label>
              <input class="input" name="title" required />
            </div>
            <div class="form-group">
              <label class="form-label">İçerik *</label>
              <textarea class="textarea" name="content" required></textarea>
            </div>
            <div class="flex justify-end gap-2">
              <button type="button" class="btn btn-secondary" data-close>İptal</button>
              <button type="submit" class="btn btn-primary">Kaydet</button>
            </div>
          </form>
        `,
        onMount: (body, close) => {
          body.querySelector('[data-close]').addEventListener('click', close);
          body.querySelector('#pnote-form').addEventListener('submit', async (e) => {
            e.preventDefault();
            const fd = new FormData(e.target);
            await db.put('notes', {
              title: String(fd.get('title')).trim(),
              content: String(fd.get('content')).trim(),
              category: 'Proje',
              projectId: proj.id,
              tags: []
            });
            showToast('Proje notu eklendi.', 'success');
            close();
            this.render();
          });
        }
      });
    });
  },

  openProjectModal(proj = null) {
    openModal({
      title: proj ? 'Projeyi Düzenle' : 'Yeni Proje',
      contentHtml: `
        <form id="proj-form">
          <div class="form-group">
            <label class="form-label">Proje Adı *</label>
            <input class="input" name="title" required value="${escapeHtml(proj?.title || '')}" placeholder="Örn: Ev Yenileme / Web Sitesi" />
          </div>
          <div class="form-group">
            <label class="form-label">Açıklama</label>
            <textarea class="textarea" name="description">${escapeHtml(proj?.description || '')}</textarea>
          </div>
          <div class="grid grid-3">
            <div class="form-group">
              <label class="form-label">Durum</label>
              <select class="select" name="status">
                <option value="planned" ${proj?.status === 'planned' ? 'selected' : ''}>Planlanıyor</option>
                <option value="active" ${!proj || proj.status === 'active' ? 'selected' : ''}>Aktif</option>
                <option value="paused" ${proj?.status === 'paused' ? 'selected' : ''}>Beklemede</option>
                <option value="completed" ${proj?.status === 'completed' ? 'selected' : ''}>Tamamlandı</option>
              </select>
            </div>
            <div class="form-group">
              <label class="form-label">Öncelik</label>
              <select class="select" name="priority">
                <option value="low" ${proj?.priority === 'low' ? 'selected' : ''}>Düşük</option>
                <option value="normal" ${!proj || proj.priority === 'normal' ? 'selected' : ''}>Normal</option>
                <option value="high" ${proj?.priority === 'high' ? 'selected' : ''}>Yüksek</option>
                <option value="urgent" ${proj?.priority === 'urgent' ? 'selected' : ''}>Acil</option>
              </select>
            </div>
            <div class="form-group">
              <label class="form-label">Son Tarih</label>
              <input class="input" type="date" name="deadline" value="${escapeHtml(proj?.deadline || '')}" />
            </div>
          </div>
          <div class="flex justify-end gap-2">
            <button type="button" class="btn btn-secondary" data-close>İptal</button>
            <button type="submit" class="btn btn-primary">${proj ? 'Güncelle' : 'Oluştur'}</button>
          </div>
        </form>
      `,
      onMount: (body, close) => {
        body.querySelector('[data-close]').addEventListener('click', close);
        body.querySelector('#proj-form').addEventListener('submit', async (e) => {
          e.preventDefault();
          const fd = new FormData(e.target);
          await db.put('projects', {
            ...(proj || {}),
            title: String(fd.get('title')).trim(),
            description: String(fd.get('description') || '').trim(),
            status: fd.get('status') || 'active',
            priority: fd.get('priority') || 'normal',
            deadline: fd.get('deadline') || ''
          });
          showToast(proj ? 'Proje güncellendi.' : 'Proje oluşturuldu.', 'success');
          close();
          this.render();
        });
      }
    });
  }
};
