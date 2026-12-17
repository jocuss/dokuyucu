/**
 * DOKUYUCU - Zengin Not Yonetimi Modulu
 * Kategoriler, arama, sabitleme, Markdown onizleme, kontrol listesi ve IndexedDB dosya/gorsel ekleri
 */

import { db } from '../../core/db.js';
import { renderMarkdown } from '../../core/markdown.js';
import { escapeHtml, formatDateTimeTR, debounce, uuid, downloadBlob } from '../../core/utils.js';
import { openModal, confirmDialog } from '../../ui/modal.js';
import { showToast } from '../../ui/toast.js';

const CATEGORIES = ['Tümü', 'Kişisel', 'İş', 'Fikir', 'Proje', 'Diğer'];
const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024; // 5 MB

function formatBytes(bytes = 0) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

export const notesModule = {
  id: 'notes',
  title: 'Notlar',
  icon: '📝',
  order: 3,

  state: {
    search: '',
    category: 'Tümü'
  },

  async mount(container) {
    this.container = container;
    await this.render();
  },

  unmount() {},

  async render() {
    const [notes, projects, attachments] = await Promise.all([
      db.getAll('notes'),
      db.getAll('projects'),
      db.getAll('note_attachments')
    ]);
    const projectMap = new Map(projects.map((p) => [p.id, p.title]));
    const attByNote = new Map();
    for (const att of attachments) {
      if (!attByNote.has(att.noteId)) attByNote.set(att.noteId, []);
      attByNote.get(att.noteId).push(att);
    }

    const q = this.state.search.trim().toLowerCase();
    const filtered = notes
      .filter((n) => {
        if (this.state.category !== 'Tümü' && n.category !== this.state.category) return false;
        if (!q) return true;
        const clMatch = (n.checklist || []).some((c) => (c.text || '').toLowerCase().includes(q));
        return (
          (n.title || '').toLowerCase().includes(q) ||
          (n.content || '').toLowerCase().includes(q) ||
          (n.tags || []).some((t) => t.toLowerCase().includes(q)) ||
          clMatch
        );
      })
      .sort((a, b) => {
        if (!!a.pinned !== !!b.pinned) return a.pinned ? -1 : 1;
        return (b.updatedAt || '').localeCompare(a.updatedAt || '');
      });

    this.container.innerHTML = `
      <div class="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div class="flex flex-wrap items-center gap-2" style="flex:1;min-width:240px;">
          <input id="note-search" class="input" style="max-width:300px;" type="search" placeholder="Notlarda ara (başlık, içerik, madde, etiket)..." value="${escapeHtml(this.state.search)}" />
          <select id="note-cat" class="select" style="max-width:160px;">
            ${CATEGORIES.map((c) => `<option value="${c}" ${this.state.category === c ? 'selected' : ''}>${c}</option>`).join('')}
          </select>
        </div>
        <button id="add-note-btn" class="btn btn-primary btn-sm">+ Yeni Not</button>
      </div>

      ${
        filtered.length === 0
          ? '<div class="empty-state">Kriterlere uygun not bulunamadı.</div>'
          : `<div class="grid grid-3">
              ${filtered
                .map((n) => {
                  const projTitle = n.projectId ? projectMap.get(n.projectId) : null;
                  const noteAtts = attByNote.get(n.id) || [];
                  const cl = n.checklist || [];
                  const clDone = cl.filter((c) => c.done).length;
                  const firstImg = noteAtts.find((a) => (a.mimeType || '').startsWith('image/'));

                  return `
                  <article class="card flex flex-col justify-between" style="gap:10px;">
                    <div>
                      <div class="flex items-center justify-between gap-2 mb-2">
                        <span class="badge badge-primary">${escapeHtml(n.category || 'Diğer')}</span>
                        <div class="flex gap-1">
                          <button class="btn btn-ghost btn-sm" data-view-note="${n.id}" title="Önizle">👁️</button>
                          <button class="btn btn-ghost btn-sm" data-pin-note="${n.id}" title="${n.pinned ? 'Sabitlemeyi kaldır' : 'Sabitle'}">${n.pinned ? '📌' : '📍'}</button>
                          <button class="btn btn-ghost btn-sm" data-edit-note="${n.id}" title="Düzenle">✏️</button>
                          <button class="btn btn-ghost btn-sm" data-del-note="${n.id}" title="Sil">🗑️</button>
                        </div>
                      </div>
                      <h3 class="card-title mb-2" style="cursor:pointer;" data-view-note="${n.id}">${escapeHtml(n.title)}</h3>
                      <div class="text-sm text-muted" style="max-height:108px;overflow:hidden;">
                        ${renderMarkdown(n.content || '')}
                      </div>
                      ${
                        firstImg
                          ? `<div class="mt-2"><img src="${firstImg.dataUrl}" alt="${escapeHtml(firstImg.name)}" class="attachment-thumb" data-view-note="${n.id}" /></div>`
                          : ''
                      }
                    </div>
                    <div>
                      <div class="flex flex-wrap gap-1 mb-2">
                        ${cl.length ? `<span class="badge badge-success">☑ ${clDone}/${cl.length}</span>` : ''}
                        ${noteAtts.length ? `<span class="badge">📎 ${noteAtts.length} ek</span>` : ''}
                        ${projTitle ? `<span class="badge">📁 ${escapeHtml(projTitle)}</span>` : ''}
                        ${(n.tags || []).map((t) => `<span class="badge">#${escapeHtml(t)}</span>`).join('')}
                      </div>
                      <div class="text-xs text-muted">Güncelleme: ${formatDateTimeTR(n.updatedAt)}</div>
                    </div>
                  </article>
                `;
                })
                .join('')}
            </div>`
      }
    `;

    this.container.querySelector('#note-search').addEventListener(
      'input',
      debounce((e) => {
        this.state.search = e.target.value;
        this.render();
      }, 250)
    );

    this.container.querySelector('#note-cat').addEventListener('change', (e) => {
      this.state.category = e.target.value;
      this.render();
    });

    this.container.querySelector('#add-note-btn').addEventListener('click', () => this.openNoteModal());

    this.container.querySelectorAll('[data-view-note]').forEach((el) => {
      el.addEventListener('click', async () => {
        const note = await db.get('notes', el.dataset.viewNote);
        if (note) this.openPreviewModal(note);
      });
    });

    this.container.querySelectorAll('[data-pin-note]').forEach((b) => {
      b.addEventListener('click', async () => {
        const note = await db.get('notes', b.dataset.pinNote);
        if (!note) return;
        note.pinned = !note.pinned;
        await db.put('notes', note);
        this.render();
      });
    });

    this.container.querySelectorAll('[data-edit-note]').forEach((b) => {
      b.addEventListener('click', async () => {
        const note = await db.get('notes', b.dataset.editNote);
        if (note) this.openNoteModal(note);
      });
    });

    this.container.querySelectorAll('[data-del-note]').forEach((b) => {
      b.addEventListener('click', async () => {
        const ok = await confirmDialog({
          title: 'Notu Sil',
          message: 'Bu not ve ekleri kalıcı olarak silinecek. Devam edilsin mi?',
          confirmText: 'Sil',
          danger: true
        });
        if (ok) {
          const noteId = b.dataset.delNote;
          const atts = await db.getByIndex('note_attachments', 'noteId', noteId);
          for (const a of atts) {
            await db.delete('note_attachments', a.id, { silent: true });
          }
          await db.delete('notes', noteId);
          showToast('Not ve ekleri silindi.', 'info');
          this.render();
        }
      });
    });
  },

  async openPreviewModal(note) {
    const atts = await db.getByIndex('note_attachments', 'noteId', note.id);
    const cl = note.checklist || [];

    openModal({
      title: escapeHtml(note.title),
      size: 'lg',
      contentHtml: `
        <div class="flex flex-wrap gap-2 mb-3">
          <span class="badge badge-primary">${escapeHtml(note.category || 'Diğer')}</span>
          ${(note.tags || []).map((t) => `<span class="badge">#${escapeHtml(t)}</span>`).join('')}
        </div>

        <div class="card mb-3" style="background:var(--bg);">
          ${note.content ? renderMarkdown(note.content) : '<span class="text-sm text-muted">İçerik yok.</span>'}
        </div>

        ${
          cl.length
            ? `<div class="mb-3">
                <div class="form-label mb-2">Kontrol Listesi</div>
                <div class="list" id="preview-checklist">
                  ${cl
                    .map(
                      (c) => `
                    <label class="checklist-row ${c.done ? 'done' : ''}" style="cursor:pointer;">
                      <input type="checkbox" data-pv-check="${c.id}" ${c.done ? 'checked' : ''} />
                      <span>${escapeHtml(c.text)}</span>
                    </label>`
                    )
                    .join('')}
                </div>
              </div>`
            : ''
        }

        ${
          atts.length
            ? `<div class="mb-3">
                <div class="form-label mb-2">Ekler (${atts.length})</div>
                <div class="attachments-grid">
                  ${atts
                    .map((a) => {
                      const isImg = (a.mimeType || '').startsWith('image/');
                      return isImg
                        ? `<div class="flex flex-col items-center gap-1">
                            <img src="${a.dataUrl}" alt="${escapeHtml(a.name)}" class="attachment-thumb" data-dl-att="${a.id}" title="İndirmek için tıklayın" />
                            <span class="text-xs text-muted" style="max-width:80px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(a.name)}</span>
                          </div>`
                        : `<button type="button" class="attachment-chip" data-dl-att="${a.id}" style="cursor:pointer;">
                            📄 ${escapeHtml(a.name)} (${formatBytes(a.size)})
                          </button>`;
                    })
                    .join('')}
                </div>
              </div>`
            : ''
        }

        <div class="flex justify-end gap-2 mt-4">
          <button type="button" class="btn btn-secondary" data-edit-from-pv>✏️ Düzenle</button>
          <button type="button" class="btn btn-primary" data-close>Kapat</button>
        </div>
      `,
      onMount: (body, close) => {
        body.querySelector('[data-close]').addEventListener('click', close);
        body.querySelector('[data-edit-from-pv]').addEventListener('click', () => {
          close();
          this.openNoteModal(note);
        });

        body.querySelectorAll('[data-pv-check]').forEach((cb) => {
          cb.addEventListener('change', async () => {
            const item = (note.checklist || []).find((x) => x.id === cb.dataset.pvCheck);
            if (!item) return;
            item.done = cb.checked;
            cb.closest('.checklist-row').classList.toggle('done', cb.checked);
            await db.put('notes', note);
            this.render();
          });
        });

        body.querySelectorAll('[data-dl-att]').forEach((el) => {
          el.addEventListener('click', () => {
            const att = atts.find((a) => a.id === el.dataset.dlAtt);
            if (!att) return;
            fetch(att.dataUrl)
              .then((r) => r.blob())
              .then((blob) => downloadBlob(att.name, blob, att.mimeType));
          });
        });
      }
    });
  },

  async openNoteModal(note = null) {
    const [projects, existingAtts] = await Promise.all([
      db.getAll('projects'),
      note ? db.getByIndex('note_attachments', 'noteId', note.id) : Promise.resolve([])
    ]);

    const checklistDraft = (note?.checklist || []).map((c) => ({ ...c }));
    const attachmentsDraft = existingAtts.map((a) => ({ ...a }));
    const removedAttIds = [];

    openModal({
      title: note ? 'Notu Düzenle' : 'Yeni Zengin Not',
      size: 'lg',
      contentHtml: `
        <form id="note-form">
          <div class="form-group">
            <label class="form-label">Başlık *</label>
            <input class="input" name="title" required value="${escapeHtml(note?.title || '')}" placeholder="Not başlığı" />
          </div>
          <div class="grid grid-3">
            <div class="form-group">
              <label class="form-label">Kategori</label>
              <select class="select" name="category">
                ${CATEGORIES.filter((c) => c !== 'Tümü')
                  .map((c) => `<option value="${c}" ${note?.category === c ? 'selected' : ''}>${c}</option>`)
                  .join('')}
              </select>
            </div>
            <div class="form-group">
              <label class="form-label">Proje (İsteğe bağlı)</label>
              <select class="select" name="projectId">
                <option value="">— Proje Yok —</option>
                ${projects
                  .map(
                    (p) =>
                      `<option value="${p.id}" ${note?.projectId === p.id ? 'selected' : ''}>${escapeHtml(p.title)}</option>`
                  )
                  .join('')}
              </select>
            </div>
            <div class="form-group">
              <label class="form-label">Etiketler (virgülle)</label>
              <input class="input" name="tags" value="${escapeHtml((note?.tags || []).join(', '))}" placeholder="toplantı, fikir" />
            </div>
          </div>

          <div class="form-group">
            <div class="flex items-center justify-between mb-1">
              <label class="form-label" style="margin:0;">İçerik (Markdown destekler: # Başlık, **kalın**, - liste)</label>
              <div class="flex gap-1">
                <button type="button" class="btn btn-sm btn-primary" id="tab-write-btn">Yaz</button>
                <button type="button" class="btn btn-sm btn-secondary" id="tab-preview-btn">Markdown Önizle</button>
              </div>
            </div>
            <textarea id="note-content-input" class="textarea" name="content" style="min-height:150px;" placeholder="# Başlık&#10;**Kalın** veya *italik* metin, - liste maddesi...">${escapeHtml(note?.content || '')}</textarea>
            <div id="note-md-preview" class="card" style="display:none;min-height:150px;background:var(--bg);"></div>
          </div>

          <div class="form-group">
            <label class="form-label">Kontrol Listesi (Checklist)</label>
            <div class="flex gap-2 mb-2">
              <input id="cl-new-input" class="input" type="text" placeholder="Yeni kontrol maddesi yazın..." />
              <button type="button" id="cl-add-btn" class="btn btn-secondary btn-sm">+ Ekle</button>
            </div>
            <div id="cl-list" class="list"></div>
          </div>

          <div class="form-group">
            <label class="form-label">Yerel Görsel / Dosya Ekleri (Maks. 5 MB / dosya)</label>
            <input id="att-file-input" type="file" multiple class="input" />
            <div id="att-list" class="attachments-grid mt-2"></div>
          </div>

          <div class="flex justify-end gap-2">
            <button type="button" class="btn btn-secondary" data-close>İptal</button>
            <button type="submit" class="btn btn-primary">${note ? 'Güncelle' : 'Kaydet'}</button>
          </div>
        </form>
      `,
      onMount: (body, close) => {
        const contentInput = body.querySelector('#note-content-input');
        const previewBox = body.querySelector('#note-md-preview');
        const writeBtn = body.querySelector('#tab-write-btn');
        const prevBtn = body.querySelector('#tab-preview-btn');

        writeBtn.addEventListener('click', () => {
          contentInput.style.display = 'block';
          previewBox.style.display = 'none';
          writeBtn.className = 'btn btn-sm btn-primary';
          prevBtn.className = 'btn btn-sm btn-secondary';
        });

        prevBtn.addEventListener('click', () => {
          previewBox.innerHTML = contentInput.value.trim()
            ? renderMarkdown(contentInput.value)
            : '<span class="text-sm text-muted">Önizlenecek içerik yok.</span>';
          contentInput.style.display = 'none';
          previewBox.style.display = 'block';
          prevBtn.className = 'btn btn-sm btn-primary';
          writeBtn.className = 'btn btn-sm btn-secondary';
        });

        const renderChecklist = () => {
          const host = body.querySelector('#cl-list');
          if (!checklistDraft.length) {
            host.innerHTML = '<div class="text-xs text-muted">Henüz kontrol maddesi eklenmedi.</div>';
            return;
          }
          host.innerHTML = checklistDraft
            .map(
              (c) => `
            <div class="checklist-row ${c.done ? 'done' : ''}">
              <input type="checkbox" data-cl-toggle="${c.id}" ${c.done ? 'checked' : ''} />
              <span style="flex:1;">${escapeHtml(c.text)}</span>
              <button type="button" class="btn btn-ghost btn-sm" data-cl-del="${c.id}">✕</button>
            </div>`
            )
            .join('');

          host.querySelectorAll('[data-cl-toggle]').forEach((cb) => {
            cb.addEventListener('change', () => {
              const item = checklistDraft.find((x) => x.id === cb.dataset.clToggle);
              if (item) {
                item.done = cb.checked;
                renderChecklist();
              }
            });
          });
          host.querySelectorAll('[data-cl-del]').forEach((b) => {
            b.addEventListener('click', () => {
              const idx = checklistDraft.findIndex((x) => x.id === b.dataset.clDel);
              if (idx >= 0) {
                checklistDraft.splice(idx, 1);
                renderChecklist();
              }
            });
          });
        };

        const addClItem = () => {
          const inp = body.querySelector('#cl-new-input');
          const txt = inp.value.trim();
          if (!txt) return;
          checklistDraft.push({ id: uuid(), text: txt, done: false });
          inp.value = '';
          renderChecklist();
        };

        body.querySelector('#cl-add-btn').addEventListener('click', addClItem);
        body.querySelector('#cl-new-input').addEventListener('keydown', (e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            addClItem();
          }
        });
        renderChecklist();

        const renderAttachments = () => {
          const host = body.querySelector('#att-list');
          if (!attachmentsDraft.length) {
            host.innerHTML = '';
            return;
          }
          host.innerHTML = attachmentsDraft
            .map((a) => {
              const isImg = (a.mimeType || '').startsWith('image/');
              return `
              <div class="attachment-chip">
                ${isImg ? `<img src="${a.dataUrl}" alt="" style="width:24px;height:24px;object-fit:cover;border-radius:4px;" />` : '📄'}
                <span>${escapeHtml(a.name)} (${formatBytes(a.size)})</span>
                <button type="button" class="btn btn-ghost btn-sm" style="padding:0 4px;" data-att-del="${a.id}">✕</button>
              </div>`;
            })
            .join('');

          host.querySelectorAll('[data-att-del]').forEach((b) => {
            b.addEventListener('click', () => {
              const id = b.dataset.attDel;
              const idx = attachmentsDraft.findIndex((x) => x.id === id);
              if (idx >= 0) {
                if (!attachmentsDraft[idx]._isNew) removedAttIds.push(id);
                attachmentsDraft.splice(idx, 1);
                renderAttachments();
              }
            });
          });
        };
        renderAttachments();

        body.querySelector('#att-file-input').addEventListener('change', async (e) => {
          const files = Array.from(e.target.files || []);
          for (const f of files) {
            if (f.size > MAX_ATTACHMENT_BYTES) {
              showToast(`${f.name} 5 MB sınırını aşıyor.`, 'warning');
              continue;
            }
            const dataUrl = await readFileAsDataUrl(f);
            attachmentsDraft.push({
              id: uuid(),
              name: f.name,
              mimeType: f.type || 'application/octet-stream',
              size: f.size,
              dataUrl,
              _isNew: true
            });
          }
          e.target.value = '';
          renderAttachments();
        });

        body.querySelector('[data-close]').addEventListener('click', close);
        body.querySelector('#note-form').addEventListener('submit', async (e) => {
          e.preventDefault();
          const fd = new FormData(e.target);
          const tagsRaw = String(fd.get('tags') || '');
          const tags = tagsRaw
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean);

          const savedNote = await db.put('notes', {
            ...(note || {}),
            title: String(fd.get('title')).trim(),
            category: fd.get('category') || 'Kişisel',
            projectId: fd.get('projectId') || '',
            tags,
            content: String(fd.get('content') || '').trim(),
            checklist: checklistDraft,
            pinned: !!note?.pinned
          });

          for (const rid of removedAttIds) {
            await db.delete('note_attachments', rid, { silent: true });
          }
          for (const att of attachmentsDraft) {
            if (att._isNew) {
              const { _isNew, ...cleanAtt } = att;
              await db.put(
                'note_attachments',
                {
                  ...cleanAtt,
                  noteId: savedNote.id
                },
                { silent: true }
              );
            }
          }

          showToast(note ? 'Zengin not güncellendi.' : 'Zengin not kaydedildi.', 'success');
          close();
          this.render();
        });
      }
    });
  }
};
