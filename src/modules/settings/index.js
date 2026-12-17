/**
 * DOKUYUCU - Ayarlar, Yedekleme, Disa Aktarma ve Guvenlik Modulu
 */

import { db } from '../../core/db.js';
import {
  createAutoSnapshot,
  listAutoSnapshots,
  restoreAutoSnapshot,
  exportJsonBackup,
  exportEncryptedBackup,
  parseAndRestoreBackup,
  exportTransactionsCsv,
  exportTasksCsv
} from '../../core/backup.js';
import { syncEngine } from '../../core/syncEngine.js';
import {
  getWebDavConfig,
  saveWebDavConfig,
  testWebDavConnection,
  pushEncryptedToWebDav,
  pullEncryptedFromWebDav
} from '../../core/cloudSync.js';
import {
  getSupabaseConfig,
  saveSupabaseConfig,
  getSupabaseSession,
  signInSupabase,
  signUpSupabase,
  signOutSupabase,
  syncNow as syncSupabaseNow
} from '../../core/supabaseSync.js';
import {
  getNotificationPermission,
  requestNotificationPermission,
  sendBrowserNotification
} from '../../core/notifications.js';
import {
  listProfiles,
  createProfile,
  changeProfilePassword,
  deleteProfile,
  getActiveProfile,
  AVATAR_OPTIONS
} from '../../core/family.js';
import { escapeHtml, formatDateTimeTR } from '../../core/utils.js';
import { openModal, confirmDialog } from '../../ui/modal.js';
import { showToast } from '../../ui/toast.js';

export const settingsModule = {
  id: 'settings',
  title: 'Yedekleme & Ayarlar',
  icon: '⚙️',
  order: 8,

  async mount(container, ctx) {
    this.container = container;
    this.ctx = ctx;
    await this.render();
  },

  unmount() {},

  async render() {
    const [theme, currency, autoLock, lastManual, snapshots, notifEnabled, familyProfiles, webdavCfg, syncInfo, lastSupaSync] =
      await Promise.all([
        db.getSetting('theme', 'light'),
        db.getSetting('currency', 'TRY'),
        db.getSetting('vaultAutoLockMinutes', 5),
        db.getSetting('lastManualBackupAt', null),
        listAutoSnapshots(),
        db.getSetting('browserNotificationsEnabled', true),
        listProfiles(),
        getWebDavConfig(),
        syncEngine.getDetailedStatus(),
        db.getSetting('lastSupabaseSyncAt', null)
      ]);
    const activeProf = getActiveProfile();
    const supaCfg = getSupabaseConfig();
    const supaSession = getSupabaseSession();
    const notifPerm = getNotificationPermission();
    const permBadge =
      notifPerm === 'granted'
        ? '<span class="badge badge-success">İzin Verildi</span>'
        : notifPerm === 'denied'
          ? '<span class="badge badge-danger">Engellendi</span>'
          : notifPerm === 'default'
            ? '<span class="badge badge-warning">İzin Bekleniyor</span>'
            : '<span class="badge">Desteklenmiyor</span>';

    this.container.innerHTML = `
      <div class="grid grid-2 mb-4">
        <div class="card">
          <div class="card-header"><h3 class="card-title">🎨 Görünüm & Tercihler</h3></div>
          <div class="form-group">
            <label class="form-label">Tema</label>
            <select id="set-theme" class="select">
              <option value="light" ${theme === 'light' ? 'selected' : ''}>Açık Tema</option>
              <option value="dark" ${theme === 'dark' ? 'selected' : ''}>Koyu Tema</option>
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">Para Birimi</label>
            <select id="set-currency" class="select">
              <option value="TRY" ${currency === 'TRY' ? 'selected' : ''}>Türk Lirası (₺ TRY)</option>
              <option value="USD" ${currency === 'USD' ? 'selected' : ''}>ABD Doları ($ USD)</option>
              <option value="EUR" ${currency === 'EUR' ? 'selected' : ''}>Euro (€ EUR)</option>
            </select>
          </div>
          <div class="form-group" style="margin-bottom:0;">
            <label class="form-label">Parola Kasası Otomatik Kilitleme</label>
            <select id="set-autolock" class="select">
              <option value="1" ${Number(autoLock) === 1 ? 'selected' : ''}>1 dakika</option>
              <option value="5" ${Number(autoLock) === 5 ? 'selected' : ''}>5 dakika (Önerilen)</option>
              <option value="15" ${Number(autoLock) === 15 ? 'selected' : ''}>15 dakika</option>
              <option value="30" ${Number(autoLock) === 30 ? 'selected' : ''}>30 dakika</option>
              <option value="0" ${Number(autoLock) === 0 ? 'selected' : ''}>Kapalı</option>
            </select>
          </div>
        </div>

        <div class="card">
          <div class="card-header"><h3 class="card-title">💾 Manuel Yedekleme & Dışa Aktarma</h3></div>
          <p class="text-sm text-muted mb-3">
            Son manuel yedek: <strong>${lastManual ? formatDateTimeTR(lastManual) : 'Henüz alınmadı'}</strong>
          </p>
          <div class="flex flex-col gap-2">
            <button id="exp-enc-btn" class="btn btn-primary">🔐 Şifreli Tam Yedek İndir (.dokuyucu)</button>
            <button id="exp-json-btn" class="btn btn-secondary">📦 Standart JSON Yedek İndir (.json)</button>
            <div class="grid grid-2">
              <button id="exp-csv-budget" class="btn btn-secondary btn-sm">📊 Bütçe CSV İndir</button>
              <button id="exp-csv-tasks" class="btn btn-secondary btn-sm">✅ Görevler CSV İndir</button>
            </div>
          </div>
        </div>
      </div>

      <div class="grid grid-2 mb-4">
        <div class="card">
          <div class="card-header"><h3 class="card-title">📥 Yedekten Geri Yükle</h3></div>
          <p class="text-sm text-muted mb-3">
            Daha önce aldığınız <code>.dokuyucu</code> (şifreli) veya <code>.json</code> yedek dosyasını seçin.
            Geri yüklemeden önce mevcut verileriniz otomatik anlık görüntü olarak korunur.
          </p>
          <div class="form-group">
            <label class="form-label">Geri Yükleme Modu</label>
            <select id="restore-mode" class="select">
              <option value="replace">Mevcut verilerin üzerine yaz (Tam Geri Yükleme)</option>
              <option value="merge">Mevcut verilerle birleştir</option>
            </select>
          </div>
          <input id="restore-file" type="file" accept=".json,.dokuyucu" class="input" />
        </div>

        <div class="card">
          <div class="card-header"><h3 class="card-title">🌐 Çevrimdışı & Senkronizasyon Durumu</h3></div>
          <div class="mb-2">
            <span class="badge badge-success">${escapeHtml(syncInfo.label)}</span>
          </div>
          <p class="text-sm text-muted">${escapeHtml(syncInfo.note)}</p>
        </div>
      </div>

      <div class="card mb-4">
        <div class="card-header">
          <h3 class="card-title">🗄️ Supabase — Otomatik SQL Bulut Veritabanı</h3>
          ${supaSession?.user ? '<span class="badge badge-success">Bağlı (Otomatik Aktif)</span>' : '<span class="badge">Bağlı Değil</span>'}
        </div>
        <p class="text-sm text-muted mb-3">
          Bağlandığınızda tüm kayıtlarınız otomatik olarak kendi <strong>PostgreSQL</strong> veritabanınıza kaydedilir.
          Kurulum için <code>docs/SUPABASE_GUIDE.md</code> adımlarını izleyebilirsiniz.
        </p>
        <form id="supa-cfg-form" class="mb-3">
          <div class="grid grid-2">
            <div class="form-group">
              <label class="form-label">Supabase Project URL</label>
              <input class="input" name="supaUrl" value="${escapeHtml(supaCfg.url || '')}" placeholder="https://xxxx.supabase.co" />
            </div>
            <div class="form-group">
              <label class="form-label">Anon / Public Key</label>
              <input class="input" name="supaKey" value="${escapeHtml(supaCfg.anonKey || '')}" placeholder="eyJhbGci..." />
            </div>
          </div>
          <button type="submit" class="btn btn-secondary btn-sm">💾 Proje Bağlantısını Kaydet</button>
        </form>

        ${
          supaSession?.user
            ? `<div class="list-item flex-wrap">
                <div>
                  <strong>👤 ${escapeHtml(supaSession.user.email || 'Bağlı Kullanıcı')}</strong>
                  <div class="text-xs text-muted">Son SQL eşitleme: ${lastSupaSync ? formatDateTimeTR(lastSupaSync) : 'Az önce'}</div>
                </div>
                <div class="flex gap-2">
                  <button type="button" id="supa-sync-btn" class="btn btn-primary btn-sm">🔄 Şimdi SQL ile Eşitle</button>
                  <button type="button" id="supa-logout-btn" class="btn btn-secondary btn-sm">Çıkış Yap</button>
                </div>
              </div>`
            : `<form id="supa-auth-form">
                <div class="grid grid-2">
                  <div class="form-group">
                    <label class="form-label">E-Posta</label>
                    <input class="input" type="email" name="email" required placeholder="burak@dokuyucu.com" />
                  </div>
                  <div class="form-group">
                    <label class="form-label">Şifre (min 6 karakter)</label>
                    <input class="input" type="password" name="password" minlength="6" required />
                  </div>
                </div>
                <div class="flex flex-wrap gap-2">
                  <button type="submit" class="btn btn-primary btn-sm" data-supa-mode="login">🔑 Giriş Yap ve Eşitle</button>
                  <button type="button" id="supa-signup-btn" class="btn btn-secondary btn-sm">✨ Yeni Hesap Oluştur</button>
                </div>
              </form>`
        }
      </div>

      <div class="card mb-4">
        <div class="card-header">
          <h3 class="card-title">☁️ Bulut Disk Senkronizasyonu (WebDAV / Nextcloud — E2EE)</h3>
          ${webdavCfg.enabled ? '<span class="badge badge-success">Yapılandırıldı</span>' : '<span class="badge">Pasif</span>'}
        </div>
        <p class="text-sm text-muted mb-3">
          Verileriniz sunucuya gönderilmeden önce cihazınızda <strong>AES-GCM-256</strong> ile şifrelenir.
          Nextcloud, OwnCloud, Synology NAS veya herhangi bir HTTPS WebDAV sunucusu kullanabilirsiniz.
        </p>
        <form id="webdav-form">
          <div class="form-group">
            <label class="form-label">WebDAV Dosya URL Adresi *</label>
            <input class="input" name="url" value="${escapeHtml(webdavCfg.url || '')}" placeholder="https://cloud.ornek.com/remote.php/dav/files/kullanici/DOKUYUCU/yedek.dokuyucu" />
          </div>
          <div class="grid grid-3">
            <div class="form-group">
              <label class="form-label">Kullanıcı Adı</label>
              <input class="input" name="username" value="${escapeHtml(webdavCfg.username || '')}" autocomplete="username" />
            </div>
            <div class="form-group">
              <label class="form-label">Uygulama Parolası (App Password)</label>
              <input class="input" type="password" name="password" value="${escapeHtml(webdavCfg.password || '')}" autocomplete="current-password" />
            </div>
            <div class="form-group">
              <label class="form-label">Bulut Şifreleme Parolası (E2EE)</label>
              <input class="input" type="password" id="webdav-enc-pw" placeholder="En az 6 karakter (diske yazılmaz)" />
            </div>
          </div>
          <label class="flex items-center gap-2 text-sm mb-3" style="cursor:pointer;">
            <input type="checkbox" name="autoSync" ${webdavCfg.autoSync ? 'checked' : ''} />
            <span>Değişikliklerde 15 sn sonra otomatik buluta şifreli yedekle (oturum açıkken)</span>
          </label>
          <div class="flex flex-wrap items-center gap-2">
            <button type="submit" class="btn btn-secondary btn-sm">💾 Ayarları Kaydet</button>
            <button type="button" id="webdav-test-btn" class="btn btn-secondary btn-sm">🔌 Bağlantıyı Test Et</button>
            <button type="button" id="webdav-push-btn" class="btn btn-primary btn-sm">☁️ Buluta Şifreli Gönder</button>
            <button type="button" id="webdav-pull-btn" class="btn btn-secondary btn-sm">⬇️ Buluttan Geri Yükle</button>
          </div>
        </form>
        ${
          webdavCfg.lastSyncAt
            ? `<div class="text-xs text-muted mt-3">Son senkronizasyon: ${formatDateTimeTR(webdavCfg.lastSyncAt)} — ${escapeHtml(webdavCfg.lastSyncStatus || '')}</div>`
            : ''
        }
      </div>

      <div class="card mb-4">
        <div class="card-header">
          <h3 class="card-title">👨‍👩‍👧‍👦 Dokuyucu Ailesi — Aile Fertleri</h3>
          <button id="add-family-btn" class="btn btn-primary btn-sm">+ Yeni Aile Ferdi Ekle</button>
        </div>
        <p class="text-sm text-muted mb-3">
          Her aile ferdi girişte kendi şifresiyle oturum açar ve tamamen izole kendi veritabanında çalışır.
        </p>
        <div class="list">
          ${familyProfiles
            .map(
              (p) => `
            <div class="list-item flex-wrap">
              <div class="flex items-center gap-3">
                <span style="font-size:1.4rem;">${escapeHtml(p.avatar || '🧑')}</span>
                <div>
                  <strong>${escapeHtml(p.name)}</strong>
                  ${activeProf?.id === p.id ? '<span class="badge badge-success">Aktif Oturum</span>' : ''}
                  <div class="text-xs text-muted">${escapeHtml(p.role || 'Aile Ferdi')}</div>
                </div>
              </div>
              <div class="flex gap-2">
                <button class="btn btn-secondary btn-sm" data-chpw-prof="${p.id}">🔑 Şifre Değiştir</button>
                ${
                  activeProf?.id !== p.id
                    ? `<button class="btn btn-ghost btn-sm" data-del-prof="${p.id}" title="Profili Sil">🗑️</button>`
                    : ''
                }
              </div>
            </div>`
            )
            .join('')}
        </div>
      </div>

      <div class="card mb-4">
        <div class="card-header">
          <h3 class="card-title">🔔 Bildirimler (Masaüstü & Mobil)</h3>
          ${permBadge}
        </div>
        <p class="text-sm text-muted mb-3">
          Uygulama veya sekme açıkken saati gelen görev hatırlatıcıları için tarayıcı bildirimleri gönderilir.
        </p>
        <div class="flex flex-wrap items-center gap-2">
          ${
            notifPerm === 'granted'
              ? `<button id="toggle-notif-btn" class="btn btn-secondary btn-sm">
                  ${notifEnabled ? '🔕 Bildirimleri Duraklat' : '🔔 Bildirimleri Etkinleştir'}
                 </button>
                 <button id="test-notif-btn" class="btn btn-primary btn-sm">📨 Test Bildirimi Gönder</button>`
              : `<button id="req-notif-btn" class="btn btn-primary btn-sm" ${notifPerm === 'unsupported' || notifPerm === 'denied' ? 'disabled' : ''}>
                  🔔 Bildirim İzni İste
                 </button>`
          }
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <h3 class="card-title">🕒 Otomatik Yerel Anlık Görüntüler (Son 10)</h3>
          <button id="take-snap-btn" class="btn btn-primary btn-sm">+ Şimdi Anlık Görüntü Al</button>
        </div>
        ${
          snapshots.length === 0
            ? '<div class="text-sm text-muted">Henüz anlık görüntü yok.</div>'
            : `<div class="list">
                ${snapshots
                  .map(
                    (s) => `
                  <div class="list-item flex-wrap">
                    <div>
                      <strong>${formatDateTimeTR(s.createdAt)}</strong>
                      <div class="text-xs text-muted">
                        ${escapeHtml(s.reason || 'Otomatik')} —
                        Görev: ${s.summary?.tasks ?? 0}, Not: ${s.summary?.notes ?? 0},
                        İşlem: ${s.summary?.transactions ?? 0}, Proje: ${s.summary?.projects ?? 0}
                      </div>
                    </div>
                    <button class="btn btn-secondary btn-sm" data-restore-snap="${s.id}">Bu Noktaya Dön</button>
                  </div>`
                  )
                  .join('')}
              </div>`
        }
      </div>
    `;

    this.container.querySelector('#set-theme').addEventListener('change', async (e) => {
      await db.setSetting('theme', e.target.value);
      this.ctx.applyTheme(e.target.value);
      showToast('Tema güncellendi.', 'success');
    });

    this.container.querySelector('#set-currency').addEventListener('change', async (e) => {
      await db.setSetting('currency', e.target.value);
      showToast('Para birimi güncellendi.', 'success');
    });

    this.container.querySelector('#set-autolock').addEventListener('change', async (e) => {
      await db.setSetting('vaultAutoLockMinutes', Number(e.target.value));
      showToast('Otomatik kilitleme süresi güncellendi.', 'success');
    });

    const reqNotifBtn = this.container.querySelector('#req-notif-btn');
    if (reqNotifBtn) {
      reqNotifBtn.addEventListener('click', async () => {
        const res = await requestNotificationPermission();
        showToast(res.ok ? 'Bildirim izni verildi!' : res.reason, res.ok ? 'success' : 'warning');
        this.render();
      });
    }

    const toggleNotifBtn = this.container.querySelector('#toggle-notif-btn');
    if (toggleNotifBtn) {
      toggleNotifBtn.addEventListener('click', async () => {
        const next = !notifEnabled;
        await db.setSetting('browserNotificationsEnabled', next);
        showToast(next ? 'Tarayıcı bildirimleri etkinleştirildi.' : 'Tarayıcı bildirimleri duraklatıldı.', 'info');
        this.render();
      });
    }

    const testNotifBtn = this.container.querySelector('#test-notif-btn');
    if (testNotifBtn) {
      testNotifBtn.addEventListener('click', async () => {
        const sent = await sendBrowserNotification({
          title: 'DOKUYUCU — Test Bildirimi',
          body: 'Masaüstü ve mobil hatırlatıcı bildirimleri aktif!',
          tag: 'dokuyucu-test',
          hash: '#settings'
        });
        showToast(sent ? 'Test bildirimi gönderildi.' : 'Bildirim gönderilemedi.', sent ? 'success' : 'error');
      });
    }

    this.container.querySelector('#supa-cfg-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      saveSupabaseConfig({ url: fd.get('supaUrl'), anonKey: fd.get('supaKey') });
      showToast('Supabase proje ayarları kaydedildi.', 'success');
      this.render();
    });

    const supaAuthForm = this.container.querySelector('#supa-auth-form');
    if (supaAuthForm) {
      supaAuthForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        try {
          await signInSupabase(String(fd.get('email')).trim(), String(fd.get('password')));
          showToast('Supabase SQL bağlantısı kuruldu ve veriler eşitlendi!', 'success');
          this.render();
        } catch (err) {
          showToast(err.message, 'error', 5000);
        }
      });

      this.container.querySelector('#supa-signup-btn').addEventListener('click', async () => {
        const fd = new FormData(supaAuthForm);
        const email = String(fd.get('email') || '').trim();
        const pw = String(fd.get('password') || '');
        if (!email || pw.length < 6) {
          showToast('Geçerli bir e-posta ve en az 6 karakter şifre girin.', 'warning');
          return;
        }
        try {
          const res = await signUpSupabase(email, pw);
          if (res.needsEmailConfirm) {
            showToast('Kayıt oluşturuldu! E-postanızı doğrulayıp giriş yapın.', 'info', 6000);
          } else {
            showToast('Supabase hesabı oluşturuldu ve eşitlendi!', 'success');
            this.render();
          }
        } catch (err) {
          showToast(err.message, 'error', 5000);
        }
      });
    }

    const supaSyncBtn = this.container.querySelector('#supa-sync-btn');
    if (supaSyncBtn) {
      supaSyncBtn.addEventListener('click', async () => {
        try {
          const res = await syncSupabaseNow();
          showToast(`SQL eşitleme tamamlandı! (Gönderilen: ${res.pushed || 0})`, 'success');
          this.render();
        } catch (err) {
          showToast(err.message, 'error', 5000);
        }
      });
    }

    const supaLogoutBtn = this.container.querySelector('#supa-logout-btn');
    if (supaLogoutBtn) {
      supaLogoutBtn.addEventListener('click', async () => {
        await signOutSupabase();
        showToast('Supabase oturumu kapatıldı.', 'info');
        this.render();
      });
    }

    const getWebDavFormValues = () => {
      const form = this.container.querySelector('#webdav-form');
      const fd = new FormData(form);
      return {
        url: String(fd.get('url') || '').trim(),
        username: String(fd.get('username') || '').trim(),
        password: String(fd.get('password') || ''),
        autoSync: Boolean(fd.get('autoSync')),
        encPw: String(this.container.querySelector('#webdav-enc-pw').value || '')
      };
    };

    this.container.querySelector('#webdav-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const v = getWebDavFormValues();
      await saveWebDavConfig({
        enabled: Boolean(v.url),
        url: v.url,
        username: v.username,
        password: v.password,
        autoSync: v.autoSync
      });
      showToast('WebDAV ayarları kaydedildi.', 'success');
      this.render();
    });

    this.container.querySelector('#webdav-test-btn').addEventListener('click', async () => {
      const v = getWebDavFormValues();
      try {
        const res = await testWebDavConnection(v);
        showToast(
          res.exists ? 'Bağlantı başarılı! Bulut yedek dosyası bulundu.' : 'Bağlantı başarılı! (Henüz yedek dosyası yüklenmemiş.)',
          'success'
        );
      } catch (err) {
        showToast(err.message, 'error', 5000);
      }
    });

    this.container.querySelector('#webdav-push-btn').addEventListener('click', async () => {
      const v = getWebDavFormValues();
      await saveWebDavConfig({
        enabled: Boolean(v.url),
        url: v.url,
        username: v.username,
        password: v.password,
        autoSync: v.autoSync
      });
      try {
        await pushEncryptedToWebDav(v.encPw);
        showToast('Şifreli yedek bulut diskinize başarıyla gönderildi!', 'success');
        this.render();
      } catch (err) {
        showToast(err.message, 'error', 5000);
      }
    });

    this.container.querySelector('#webdav-pull-btn').addEventListener('click', async () => {
      const v = getWebDavFormValues();
      const ok = await confirmDialog({
        title: 'Buluttan Geri Yükle',
        message: 'Bulut diskinizdeki şifreli yedek indirilecek ve mevcut yerel verilerin üzerine yazılacak (önce otomatik güvenlik yedeği alınır). Devam edilsin mi?',
        confirmText: 'Geri Yükle',
        danger: true
      });
      if (!ok) return;
      await saveWebDavConfig({
        enabled: Boolean(v.url),
        url: v.url,
        username: v.username,
        password: v.password,
        autoSync: v.autoSync
      });
      try {
        await pullEncryptedFromWebDav(v.encPw, 'replace');
        showToast('Bulut yedeği başarıyla geri yüklendi!', 'success');
        this.render();
      } catch (err) {
        showToast(err.message, 'error', 5000);
      }
    });

    this.container.querySelector('#add-family-btn').addEventListener('click', () => {
      openModal({
        title: 'Yeni Aile Ferdi Ekle',
        size: 'sm',
        contentHtml: `
          <form id="add-fam-form">
            <div class="form-group">
              <label class="form-label">Avatar</label>
              <div class="flex flex-wrap gap-1">
                ${AVATAR_OPTIONS.map(
                  (av, i) =>
                    `<button type="button" class="btn btn-sm ${i === 2 ? 'btn-primary' : 'btn-secondary'}" data-fam-av="${av}">${av}</button>`
                ).join('')}
              </div>
              <input type="hidden" name="avatar" value="${AVATAR_OPTIONS[2]}" />
            </div>
            <div class="form-group">
              <label class="form-label">Ad Soyad *</label>
              <input class="input" name="name" required placeholder="Örn: Burak DOKUYUCU" />
            </div>
            <div class="form-group">
              <label class="form-label">Rol</label>
              <select class="select" name="role">
                <option value="Aile Ferdi">Aile Ferdi</option>
                <option value="Yönetici">Yönetici</option>
              </select>
            </div>
            <div class="form-group">
              <label class="form-label">Giriş Şifresi (min 4 karakter) *</label>
              <input class="input" type="password" name="pw" minlength="4" required autocomplete="new-password" />
            </div>
            <div class="flex justify-end gap-2">
              <button type="button" class="btn btn-secondary" data-close>İptal</button>
              <button type="submit" class="btn btn-primary">Ekle</button>
            </div>
          </form>
        `,
        onMount: (body, close) => {
          const avInp = body.querySelector('input[name="avatar"]');
          body.querySelectorAll('[data-fam-av]').forEach((b) => {
            b.addEventListener('click', () => {
              avInp.value = b.dataset.famAv;
              body.querySelectorAll('[data-fam-av]').forEach((x) => {
                x.className = `btn btn-sm ${x === b ? 'btn-primary' : 'btn-secondary'}`;
              });
            });
          });
          body.querySelector('[data-close]').addEventListener('click', close);
          body.querySelector('#add-fam-form').addEventListener('submit', async (e) => {
            e.preventDefault();
            const fd = new FormData(e.target);
            try {
              await createProfile({
                name: String(fd.get('name')),
                role: String(fd.get('role')),
                avatar: String(fd.get('avatar')),
                password: String(fd.get('pw'))
              });
              showToast('Aile ferdi eklendi!', 'success');
              close();
              this.render();
            } catch (err) {
              showToast(err.message, 'error');
            }
          });
        }
      });
    });

    this.container.querySelectorAll('[data-chpw-prof]').forEach((b) => {
      b.addEventListener('click', () => {
        const profId = b.dataset.chpwProf;
        openModal({
          title: 'Giriş Şifresini Değiştir',
          size: 'sm',
          contentHtml: `
            <form id="chpw-form">
              <div class="form-group">
                <label class="form-label">Yeni Şifre (min 4 karakter) *</label>
                <input class="input" type="password" name="pw" minlength="4" required />
              </div>
              <div class="flex justify-end gap-2">
                <button type="button" class="btn btn-secondary" data-close>İptal</button>
                <button type="submit" class="btn btn-primary">Güncelle</button>
              </div>
            </form>
          `,
          onMount: (body, close) => {
            body.querySelector('[data-close]').addEventListener('click', close);
            body.querySelector('#chpw-form').addEventListener('submit', async (e) => {
              e.preventDefault();
              try {
                await changeProfilePassword(profId, String(new FormData(e.target).get('pw')));
                showToast('Giriş şifresi güncellendi.', 'success');
                close();
              } catch (err) {
                showToast(err.message, 'error');
              }
            });
          }
        });
      });
    });

    this.container.querySelectorAll('[data-del-prof]').forEach((b) => {
      b.addEventListener('click', async () => {
        const ok = await confirmDialog({
          title: 'Aile Ferdini Sil',
          message: 'Bu profil ve bu profile ait tüm yerel veriler silinecek. Emin misiniz?',
          confirmText: 'Sil',
          danger: true
        });
        if (ok) {
          try {
            await deleteProfile(b.dataset.delProf);
            showToast('Profil silindi.', 'info');
            this.render();
          } catch (err) {
            showToast(err.message, 'error');
          }
        }
      });
    });

    this.container.querySelector('#exp-json-btn').addEventListener('click', async () => {
      const f = await exportJsonBackup();
      showToast(`Yedek indirildi: ${f}`, 'success');
      this.render();
    });

    this.container.querySelector('#exp-enc-btn').addEventListener('click', () => {
      openModal({
        title: 'Şifreli Yedek Oluştur',
        size: 'sm',
        contentHtml: `
          <form id="enc-backup-form">
            <p class="text-sm text-muted mb-3">Yedek dosyasını AES-GCM 256-bit ile korumak için bir parola belirleyin (en az 6 karakter).</p>
            <div class="form-group">
              <label class="form-label">Yedek Parolası *</label>
              <input class="input" type="password" name="pw" minlength="6" required />
            </div>
            <div class="flex justify-end gap-2">
              <button type="button" class="btn btn-secondary" data-close>İptal</button>
              <button type="submit" class="btn btn-primary">Şifrele ve İndir</button>
            </div>
          </form>
        `,
        onMount: (body, close) => {
          body.querySelector('[data-close]').addEventListener('click', close);
          body.querySelector('#enc-backup-form').addEventListener('submit', async (e) => {
            e.preventDefault();
            const pw = String(new FormData(e.target).get('pw'));
            try {
              const f = await exportEncryptedBackup(pw);
              showToast(`Şifreli yedek indirildi: ${f}`, 'success');
              close();
              this.render();
            } catch (err) {
              showToast(err.message, 'error');
            }
          });
        }
      });
    });

    this.container.querySelector('#exp-csv-budget').addEventListener('click', async () => {
      const f = await exportTransactionsCsv();
      showToast(`CSV indirildi: ${f}`, 'success');
    });

    this.container.querySelector('#exp-csv-tasks').addEventListener('click', async () => {
      const f = await exportTasksCsv();
      showToast(`CSV indirildi: ${f}`, 'success');
    });

    this.container.querySelector('#take-snap-btn').addEventListener('click', async () => {
      await createAutoSnapshot('Kullanıcı tarafından alınan anlık görüntü');
      showToast('Anlık görüntü kaydedildi.', 'success');
      this.render();
    });

    this.container.querySelectorAll('[data-restore-snap]').forEach((b) => {
      b.addEventListener('click', async () => {
        const ok = await confirmDialog({
          title: 'Anlık Görüntüye Dön',
          message: 'Mevcut veriler seçilen anlık görüntüyle değiştirilecek. Devam edilsin mi?',
          confirmText: 'Geri Yükle',
          danger: true
        });
        if (ok) {
          await restoreAutoSnapshot(b.dataset.restoreSnap, 'replace');
          showToast('Veritabanı geri yüklendi!', 'success');
          this.render();
        }
      });
    });

    this.container.querySelector('#restore-file').addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const mode = this.container.querySelector('#restore-mode').value;
      const text = await file.text();
      e.target.value = '';

      const runRestore = async (password = '') => {
        try {
          await parseAndRestoreBackup(text, { password, mode });
          showToast('Yedek başarıyla geri yüklendi!', 'success');
          this.render();
        } catch (err) {
          if (err.message === 'ENCRYPTED_NEEDS_PASSWORD') {
            openModal({
              title: 'Şifreli Yedek Parolası',
              size: 'sm',
              contentHtml: `
                <form id="dec-backup-form">
                  <div class="form-group">
                    <label class="form-label">Yedek Parolası</label>
                    <input class="input" type="password" name="pw" required autofocus />
                  </div>
                  <div class="flex justify-end gap-2">
                    <button type="button" class="btn btn-secondary" data-close>İptal</button>
                    <button type="submit" class="btn btn-primary">Çöz ve Yükle</button>
                  </div>
                </form>
              `,
              onMount: (body, close) => {
                body.querySelector('[data-close]').addEventListener('click', close);
                body.querySelector('#dec-backup-form').addEventListener('submit', async (ev) => {
                  ev.preventDefault();
                  const pw = String(new FormData(ev.target).get('pw'));
                  close();
                  await runRestore(pw);
                });
              }
            });
          } else {
            showToast(err.message || 'Geri yükleme başarısız.', 'error');
          }
        }
      };

      await runRestore();
    });
  }
};
