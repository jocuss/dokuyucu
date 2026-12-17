/**
 * DOKUYUCU - Sifre Yonetimi (Parola Kasasi) Modulu
 * PBKDF2-HMAC-SHA256 + AES-GCM-256 ile uctan uca yerel sifreleme,
 * Ana parola ve otomatik kilitleme.
 */

import { db } from '../../core/db.js';
import {
  createVaultVerifier,
  verifyMasterPassword,
  encryptJson,
  decryptJson,
  generateStrongPassword,
  evaluatePasswordStrength
} from '../../core/crypto.js';
import { escapeHtml, debounce } from '../../core/utils.js';
import { openModal, confirmDialog } from '../../ui/modal.js';
import { showToast } from '../../ui/toast.js';

const VAULT_CATEGORIES = ['Genel', 'E-Posta', 'Banka / Finans', 'Sosyal Medya', 'İş', 'Diğer'];

export const vaultModule = {
  id: 'vault',
  title: 'Şifre Kasası',
  icon: '🔐',
  order: 4,

  state: {
    key: null, // Yalnizca kasa acikken bellekte tutulur
    items: [],
    search: '',
    autoLockMinutes: 5,
    lockTimer: null,
    activityBound: false
  },

  async mount(container) {
    this.container = container;
    this.state.autoLockMinutes = Number(await db.getSetting('vaultAutoLockMinutes', 5));
    this.bindActivityListeners();
    await this.render();
  },

  unmount() {},

  bindActivityListeners() {
    if (this.state.activityBound) return;
    this.state.activityBound = true;
    const reset = () => {
      if (this.state.key) this.resetAutoLockTimer();
    };
    ['click', 'keydown', 'mousemove'].forEach((evt) => {
      document.addEventListener(evt, reset, { passive: true });
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.state.key) {
        this.lock('Sekme arka plana alındığı için kasa kilitlendi.');
      }
    });
  },

  resetAutoLockTimer() {
    clearTimeout(this.state.lockTimer);
    if (!this.state.key || this.state.autoLockMinutes <= 0) return;
    this.state.lockTimer = setTimeout(() => {
      this.lock('Hareketsizlik nedeniyle kasa otomatik kilitlendi.');
    }, this.state.autoLockMinutes * 60 * 1000);
  },

  lock(reason = 'Kasa kilitlendi.') {
    clearTimeout(this.state.lockTimer);
    this.state.key = null;
    this.state.items = [];
    showToast(reason, 'info');
    if (this.container && document.body.contains(this.container)) {
      this.render();
    }
  },

  async render() {
    const meta = await db.get('vault_meta', 'master');

    if (!meta) {
      this.renderSetup();
      return;
    }

    if (!this.state.key) {
      this.renderUnlock(meta);
      return;
    }

    await this.loadDecryptedItems();
    this.renderVaultList();
  },

  renderSetup() {
    this.container.innerHTML = `
      <div class="card" style="max-width:480px;margin:24px auto;">
        <h2 style="margin:0 0 8px 0;">🔐 Parola Kasası Kurulumu</h2>
        <p class="text-sm text-muted mb-4">
          Tüm şifreleriniz cihazınızda <strong>AES-GCM 256-bit</strong> ile şifrelenir.
          Ana parolanız hiçbir yerde saklanmaz; unutulursa veriler kurtarılamaz.
        </p>
        <form id="vault-setup-form">
          <div class="form-group">
            <label class="form-label">Ana Parola (en az 8 karakter) *</label>
            <input class="input" type="password" name="pw" minlength="8" required autocomplete="new-password" />
            <div id="setup-strength" class="text-xs text-muted mt-1"></div>
          </div>
          <div class="form-group">
            <label class="form-label">Ana Parola Tekrar *</label>
            <input class="input" type="password" name="pw2" minlength="8" required autocomplete="new-password" />
          </div>
          <button type="submit" class="btn btn-primary w-full">Kasayı Oluştur ve Aç</button>
        </form>
      </div>
    `;

    const pwInput = this.container.querySelector('input[name="pw"]');
    const strEl = this.container.querySelector('#setup-strength');
    pwInput.addEventListener('input', () => {
      const s = evaluatePasswordStrength(pwInput.value);
      strEl.textContent = `Parola Gücü: ${s.label}`;
    });

    this.container.querySelector('#vault-setup-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const pw = String(fd.get('pw'));
      const pw2 = String(fd.get('pw2'));
      if (pw !== pw2) {
        showToast('Ana parolalar eşleşmiyor.', 'error');
        return;
      }
      const { salt, verifier, key } = await createVaultVerifier(pw);
      await db.put('vault_meta', { id: 'master', salt, verifier });
      this.state.key = key;
      this.resetAutoLockTimer();
      showToast('Parola kasası oluşturuldu!', 'success');
      this.render();
    });
  },

  renderUnlock(meta) {
    this.container.innerHTML = `
      <div class="card" style="max-width:420px;margin:32px auto;">
        <h2 style="margin:0 0 8px 0;">🔒 Kasa Kilitli</h2>
        <p class="text-sm text-muted mb-4">Kayıtlı parolalarınıza erişmek için ana parolanızı girin.</p>
        <form id="vault-unlock-form">
          <div class="form-group">
            <label class="form-label">Ana Parola</label>
            <input class="input" type="password" name="pw" required autofocus autocomplete="current-password" />
          </div>
          <button type="submit" class="btn btn-primary w-full">Kilidi Aç</button>
        </form>
      </div>
    `;

    this.container.querySelector('#vault-unlock-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const pw = String(new FormData(e.target).get('pw'));
      try {
        this.state.key = await verifyMasterPassword(pw, meta);
        this.resetAutoLockTimer();
        showToast('Kasa açıldı.', 'success');
        this.render();
      } catch (err) {
        showToast(err.message || 'Ana parola hatalı.', 'error');
      }
    });
  },

  async loadDecryptedItems() {
    const encryptedRows = await db.getAll('vault_items');
    const decrypted = [];
    for (const row of encryptedRows) {
      try {
        const data = await decryptJson(this.state.key, row);
        decrypted.push({ id: row.id, category: row.category, updatedAt: row.updatedAt, ...data });
      } catch {
        decrypted.push({ id: row.id, title: '[Çözülemeyen Kayıt]', username: '', password: '', corrupted: true });
      }
    }
    this.state.items = decrypted.sort((a, b) => (a.title || '').localeCompare(b.title || '', 'tr'));
  },

  renderVaultList() {
    const q = this.state.search.trim().toLowerCase();
    const filtered = this.state.items.filter((i) => {
      if (!q) return true;
      return (
        (i.title || '').toLowerCase().includes(q) ||
        (i.username || '').toLowerCase().includes(q) ||
        (i.url || '').toLowerCase().includes(q)
      );
    });

    this.container.innerHTML = `
      <div class="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div class="flex flex-wrap items-center gap-2" style="flex:1;min-width:220px;">
          <input id="vault-search" class="input" style="max-width:300px;" type="search" placeholder="Kasa içinde ara..." value="${escapeHtml(this.state.search)}" />
          <span class="badge badge-success">🔓 Açık (Oto-kilit: ${this.state.autoLockMinutes} dk)</span>
        </div>
        <div class="flex gap-2">
          <button id="vault-lock-btn" class="btn btn-secondary btn-sm">🔒 Kilitle</button>
          <button id="vault-add-btn" class="btn btn-primary btn-sm">+ Yeni Parola</button>
        </div>
      </div>

      ${
        filtered.length === 0
          ? '<div class="empty-state">Kasada kayıtlı parola bulunmuyor.</div>'
          : `<div class="list">
              ${filtered
                .map(
                  (item) => `
                <div class="list-item flex-wrap">
                  <div style="flex:1;min-width:200px;">
                    <div class="flex items-center gap-2">
                      <strong>${escapeHtml(item.title)}</strong>
                      <span class="badge">${escapeHtml(item.category || 'Genel')}</span>
                    </div>
                    <div class="text-sm text-muted mt-1">${escapeHtml(item.username || '—')}</div>
                    ${item.url ? `<div class="text-xs text-muted">${escapeHtml(item.url)}</div>` : ''}
                  </div>
                  <div class="flex flex-wrap items-center gap-2">
                    <button class="btn btn-secondary btn-sm" data-copy-user="${item.id}">Kullanıcı Kopyala</button>
                    <button class="btn btn-primary btn-sm" data-copy-pw="${item.id}">Şifre Kopyala</button>
                    <button class="btn btn-ghost btn-sm" data-toggle-pw="${item.id}" title="Göster">👁️</button>
                    <button class="btn btn-ghost btn-sm" data-edit-vault="${item.id}" title="Düzenle">✏️</button>
                    <button class="btn btn-ghost btn-sm" data-del-vault="${item.id}" title="Sil">🗑️</button>
                  </div>
                  <div class="w-full text-xs mt-1" id="pw-reveal-${item.id}" style="display:none;font-family:monospace;"></div>
                </div>`
                )
                .join('')}
            </div>`
      }
    `;

    this.container.querySelector('#vault-search').addEventListener(
      'input',
      debounce((e) => {
        this.state.search = e.target.value;
        this.renderVaultList();
      }, 200)
    );

    this.container.querySelector('#vault-lock-btn').addEventListener('click', () => this.lock());
    this.container.querySelector('#vault-add-btn').addEventListener('click', () => this.openItemModal());

    this.container.querySelectorAll('[data-copy-user]').forEach((b) => {
      b.addEventListener('click', async () => {
        const item = this.state.items.find((x) => x.id === b.dataset.copyUser);
        if (item?.username) {
          await navigator.clipboard?.writeText(item.username);
          showToast('Kullanıcı adı kopyalandı.', 'success');
        }
      });
    });

    this.container.querySelectorAll('[data-copy-pw]').forEach((b) => {
      b.addEventListener('click', async () => {
        const item = this.state.items.find((x) => x.id === b.dataset.copyPw);
        if (item?.password) {
          await navigator.clipboard?.writeText(item.password);
          showToast('Parola panoya kopyalandı (15 sn içinde temizlenecek).', 'success');
          setTimeout(() => {
            navigator.clipboard?.writeText('').catch(() => {});
          }, 15000);
        }
      });
    });

    this.container.querySelectorAll('[data-toggle-pw]').forEach((b) => {
      b.addEventListener('click', () => {
        const item = this.state.items.find((x) => x.id === b.dataset.togglePw);
        const box = this.container.querySelector(`#pw-reveal-${b.dataset.togglePw}`);
        if (!box || !item) return;
        if (box.style.display === 'none') {
          box.textContent = `Parola: ${item.password || ''}`;
          box.style.display = 'block';
        } else {
          box.textContent = '';
          box.style.display = 'none';
        }
      });
    });

    this.container.querySelectorAll('[data-edit-vault]').forEach((b) => {
      b.addEventListener('click', () => {
        const item = this.state.items.find((x) => x.id === b.dataset.editVault);
        if (item) this.openItemModal(item);
      });
    });

    this.container.querySelectorAll('[data-del-vault]').forEach((b) => {
      b.addEventListener('click', async () => {
        const ok = await confirmDialog({
          title: 'Parola Kaydını Sil',
          message: 'Bu parola kaydı kalıcı olarak silinecek. Emin misiniz?',
          confirmText: 'Sil',
          danger: true
        });
        if (ok) {
          await db.delete('vault_items', b.dataset.delVault);
          showToast('Kayıt silindi.', 'info');
          this.render();
        }
      });
    });
  },

  openItemModal(item = null) {
    openModal({
      title: item ? 'Parolayı Düzenle' : 'Yeni Parola Kaydı',
      contentHtml: `
        <form id="vault-item-form">
          <div class="grid grid-2">
            <div class="form-group">
              <label class="form-label">Başlık / Hizmet *</label>
              <input class="input" name="title" required value="${escapeHtml(item?.title || '')}" placeholder="Örn: Gmail, e-Devlet" />
            </div>
            <div class="form-group">
              <label class="form-label">Kategori</label>
              <select class="select" name="category">
                ${VAULT_CATEGORIES.map((c) => `<option value="${c}" ${item?.category === c ? 'selected' : ''}>${c}</option>`).join('')}
              </select>
            </div>
          </div>
          <div class="form-group">
            <label class="form-label">Kullanıcı Adı / E-Posta *</label>
            <input class="input" name="username" required value="${escapeHtml(item?.username || '')}" />
          </div>
          <div class="form-group">
            <label class="form-label">Parola *</label>
            <div class="flex gap-2">
              <input class="input" id="v-pw-input" name="password" required value="${escapeHtml(item?.password || '')}" />
              <button type="button" id="gen-pw-btn" class="btn btn-secondary btn-sm">🎲 Üret</button>
            </div>
            <div id="v-pw-strength" class="text-xs text-muted mt-1"></div>
          </div>
          <div class="form-group">
            <label class="form-label">Web Adresi (URL)</label>
            <input class="input" name="url" value="${escapeHtml(item?.url || '')}" placeholder="https://..." />
          </div>
          <div class="form-group">
            <label class="form-label">Notlar</label>
            <textarea class="textarea" name="notes">${escapeHtml(item?.notes || '')}</textarea>
          </div>
          <div class="flex justify-end gap-2">
            <button type="button" class="btn btn-secondary" data-close>İptal</button>
            <button type="submit" class="btn btn-primary">Şifrele ve Kaydet</button>
          </div>
        </form>
      `,
      onMount: (body, close) => {
        const pwInput = body.querySelector('#v-pw-input');
        const strEl = body.querySelector('#v-pw-strength');
        const updateStr = () => {
          const s = evaluatePasswordStrength(pwInput.value);
          strEl.textContent = `Güç: ${s.label}`;
        };
        updateStr();
        pwInput.addEventListener('input', updateStr);

        body.querySelector('#gen-pw-btn').addEventListener('click', () => {
          pwInput.value = generateStrongPassword({ length: 16 });
          updateStr();
        });

        body.querySelector('[data-close]').addEventListener('click', close);
        body.querySelector('#vault-item-form').addEventListener('submit', async (e) => {
          e.preventDefault();
          const fd = new FormData(e.target);
          const category = fd.get('category') || 'Genel';
          const secretPayload = {
            title: String(fd.get('title')).trim(),
            username: String(fd.get('username')).trim(),
            password: String(fd.get('password')),
            url: String(fd.get('url') || '').trim(),
            notes: String(fd.get('notes') || '').trim()
          };
          const encrypted = await encryptJson(this.state.key, secretPayload);
          await db.put('vault_items', {
            id: item?.id,
            category,
            ...encrypted
          });
          showToast('Parola AES-GCM ile şifrelenip kaydedildi.', 'success');
          close();
          this.render();
        });
      }
    });
  }
};
