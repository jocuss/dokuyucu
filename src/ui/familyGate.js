/**
 * DOKUYUCU - Aile Giris Ekrani (Ilk Kurulum & Sifreli Profil Secimi)
 */

import {
  listProfiles,
  createProfile,
  authenticateProfile,
  AVATAR_OPTIONS
} from '../core/family.js';
import { escapeHtml } from '../core/utils.js';
import { showToast } from './toast.js';

export async function showFamilyGate() {
  const shell = document.querySelector('.app-shell');
  if (shell) shell.style.display = 'none';

  let gate = document.getElementById('family-gate');
  if (gate) gate.remove();

  gate = document.createElement('div');
  gate.id = 'family-gate';
  gate.style.cssText =
    'min-height:100vh;display:flex;align-items:center;justify-content:center;padding:20px;background:var(--bg);';
  document.body.appendChild(gate);

  return new Promise((resolve) => {
    const renderGate = async (selectedId = null) => {
      const profiles = await listProfiles();

      if (profiles.length === 0) {
        gate.innerHTML = `
          <div class="card" style="max-width:460px;width:100%;">
            <div class="flex items-center gap-3 mb-3">
              <img src="./assets/icon.svg" alt="DOKUYUCU" style="width:42px;height:42px;" />
              <div>
                <h2 style="margin:0;">DOKUYUCU Ailesi</h2>
                <div class="text-xs text-muted">İlk Yönetici Profilini Oluşturun</div>
              </div>
            </div>
            <p class="text-sm text-muted mb-4">
              Her aile ferdi kendi şifreli hesabına ve tamamen izole kişisel veritabanına sahip olur.
              Daha sonra Ayarlar panelinden diğer aile fertlerini ekleyebilirsiniz.
            </p>
            <form id="family-init-form">
              <div class="form-group">
                <label class="form-label">Avatar Seçin</label>
                <div class="flex flex-wrap gap-2" id="avatar-picker">
                  ${AVATAR_OPTIONS.map(
                    (av, i) => `
                    <button type="button" class="btn btn-sm ${i === 0 ? 'btn-primary' : 'btn-secondary'}" data-av="${av}" style="font-size:1.2rem;">${av}</button>`
                  ).join('')}
                </div>
                <input type="hidden" name="avatar" value="${AVATAR_OPTIONS[0]}" />
              </div>
              <div class="form-group">
                <label class="form-label">Ad Soyad *</label>
                <input class="input" name="name" required placeholder="Örn: Sinan DOKUYUCU" autofocus />
              </div>
              <div class="grid grid-2">
                <div class="form-group">
                  <label class="form-label">Giriş Şifresi (min 4) *</label>
                  <input class="input" type="password" name="pw" minlength="4" required autocomplete="new-password" />
                </div>
                <div class="form-group">
                  <label class="form-label">Şifre Tekrar *</label>
                  <input class="input" type="password" name="pw2" minlength="4" required autocomplete="new-password" />
                </div>
              </div>
              <button type="submit" class="btn btn-primary w-full">Yönetici Hesabını Oluştur ve Başla</button>
            </form>
          </div>
        `;

        const avInput = gate.querySelector('input[name="avatar"]');
        gate.querySelectorAll('[data-av]').forEach((btn) => {
          btn.addEventListener('click', () => {
            avInput.value = btn.dataset.av;
            gate.querySelectorAll('[data-av]').forEach((b) => {
              b.className = `btn btn-sm ${b === btn ? 'btn-primary' : 'btn-secondary'}`;
            });
          });
        });

        gate.querySelector('#family-init-form').addEventListener('submit', async (e) => {
          e.preventDefault();
          const fd = new FormData(e.target);
          const pw = String(fd.get('pw'));
          const pw2 = String(fd.get('pw2'));
          if (pw !== pw2) {
            showToast('Şifreler eşleşmiyor.', 'error');
            return;
          }
          try {
            const prof = await createProfile({
              name: String(fd.get('name')),
              role: 'Yönetici',
              avatar: String(fd.get('avatar')),
              password: pw,
              useDefaultDb: true
            });
            await authenticateProfile(prof.id, pw);
            gate.remove();
            if (shell) shell.style.display = 'flex';
            resolve(prof);
          } catch (err) {
            showToast(err.message, 'error');
          }
        });
        return;
      }

      const activeSel = profiles.find((p) => p.id === selectedId) || profiles[0];
      gate.innerHTML = `
        <div class="card" style="max-width:560px;width:100%;">
          <div class="flex items-center gap-3 mb-3">
            <img src="./assets/icon.svg" alt="DOKUYUCU" style="width:42px;height:42px;" />
            <div>
              <h2 style="margin:0;">DOKUYUCU Ailesi</h2>
              <div class="text-xs text-muted">Hesabınıza girmek için profilinizi seçin</div>
            </div>
          </div>

          <div class="grid grid-2 mb-4">
            ${profiles
              .map(
                (p) => `
              <button type="button" class="list-item" data-pick-prof="${p.id}"
                style="cursor:pointer;text-align:left;${p.id === activeSel.id ? 'border-color:var(--primary);background:var(--primary-soft);' : ''}">
                <div class="flex items-center gap-3">
                  <span style="font-size:1.7rem;">${escapeHtml(p.avatar || '🧑')}</span>
                  <div>
                    <div class="font-bold">${escapeHtml(p.name)}</div>
                    <div class="text-xs text-muted">${escapeHtml(p.role || 'Aile Ferdi')}</div>
                  </div>
                </div>
                ${p.id === activeSel.id ? '<span class="badge badge-primary">Seçili</span>' : ''}
              </button>`
              )
              .join('')}
          </div>

          <form id="family-login-form">
            <div class="form-group">
              <label class="form-label">🔒 ${escapeHtml(activeSel.name)} — Giriş Şifresi</label>
              <input class="input" type="password" name="pw" required autofocus autocomplete="current-password" placeholder="Şifrenizi girin..." />
            </div>
            <button type="submit" class="btn btn-primary w-full">Giriş Yap</button>
          </form>
        </div>
      `;

      gate.querySelectorAll('[data-pick-prof]').forEach((btn) => {
        btn.addEventListener('click', () => renderGate(btn.dataset.pickProf));
      });

      gate.querySelector('#family-login-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const pw = String(new FormData(e.target).get('pw'));
        try {
          const prof = await authenticateProfile(activeSel.id, pw);
          gate.remove();
          if (shell) shell.style.display = 'flex';
          showToast(`Hoş geldin, ${prof.name}!`, 'success');
          resolve(prof);
        } catch (err) {
          showToast(err.message || 'Şifre hatalı.', 'error');
        }
      });
    };

    renderGate();
  });
}
