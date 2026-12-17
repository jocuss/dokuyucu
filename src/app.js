/**
 * DOKUYUCU - Ana Uygulama Baslatici ve Yonlendirici
 */

import { db } from './core/db.js';
import { moduleRegistry } from './core/moduleRegistry.js';
import { ensurePeriodicAutoBackup } from './core/backup.js';
import { syncEngine } from './core/syncEngine.js';
import { eventBus } from './core/eventBus.js';
import { todayStr } from './core/utils.js';
import { isNotificationsEnabled, sendBrowserNotification } from './core/notifications.js';
import { restoreSessionIfAny, getActiveProfile, logoutProfile } from './core/family.js';
import { initAutoCloudSync, setSessionCloudPassword } from './core/cloudSync.js';
import { initSupabaseSync, syncNow as syncSupabaseNow } from './core/supabaseSync.js';
import { showFamilyGate } from './ui/familyGate.js';
import { showToast } from './ui/toast.js';

import { dashboardModule } from './modules/dashboard/index.js';
import { dailyModule } from './modules/daily/index.js';
import { notesModule } from './modules/notes/index.js';
import { vaultModule } from './modules/vault/index.js';
import { budgetModule } from './modules/budget/index.js';
import { projectsModule } from './modules/projects/index.js';
import { reportsModule } from './modules/reports/index.js';
import { settingsModule } from './modules/settings/index.js';

// Modulleri kaydet
[
  dashboardModule,
  dailyModule,
  notesModule,
  vaultModule,
  budgetModule,
  projectsModule,
  reportsModule,
  settingsModule
].forEach((m) => moduleRegistry.register(m));

let currentModule = null;
let deferredInstallPrompt = null;
let uiInitialized = false;
const notifiedReminders = new Set();

function updateActiveProfileUI() {
  const prof = getActiveProfile();
  const box = document.getElementById('active-profile-box');
  const nameEl = document.getElementById('active-profile-name');
  if (!box || !nameEl) return;
  if (prof) {
    box.style.display = 'flex';
    nameEl.textContent = `${prof.avatar || '🧑'} ${prof.name}`;
  } else {
    box.style.display = 'none';
  }
}

function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme === 'dark' ? 'dark' : 'light');
}

function renderNav(activeId) {
  const modules = moduleRegistry.list();
  const sidebarNav = document.getElementById('sidebar-nav');
  sidebarNav.innerHTML = modules
    .map(
      (m) => `
      <button class="nav-item ${m.id === activeId ? 'active' : ''}" data-route="${m.id}">
        <span class="nav-icon">${m.icon}</span>
        <span>${m.title}</span>
      </button>
    `
    )
    .join('');

  sidebarNav.querySelectorAll('[data-route]').forEach((btn) => {
    btn.addEventListener('click', () => {
      navigate(btn.dataset.route);
      closeMobileSidebar();
    });
  });

  // Mobil alt gezinme: en sik kullanilan 5 modul
  const mobileIds = ['dashboard', 'daily', 'notes', 'budget', 'vault'];
  const bottomNav = document.getElementById('bottom-nav');
  bottomNav.innerHTML = mobileIds
    .map((id) => moduleRegistry.get(id))
    .filter(Boolean)
    .map(
      (m) => `
      <button class="bottom-nav-btn ${m.id === activeId ? 'active' : ''}" data-route="${m.id}">
        <span>${m.icon}</span>
        <span>${m.title.split(' ')[0]}</span>
      </button>
    `
    )
    .join('');

  bottomNav.querySelectorAll('[data-route]').forEach((btn) => {
    btn.addEventListener('click', () => navigate(btn.dataset.route));
  });
}

async function navigate(moduleId) {
  const mod = moduleRegistry.get(moduleId) || moduleRegistry.get('dashboard');
  if (!mod) return;

  if (currentModule && typeof currentModule.unmount === 'function') {
    currentModule.unmount();
  }
  currentModule = mod;
  window.location.hash = `#${mod.id}`;

  document.getElementById('page-title').textContent = `${mod.icon} ${mod.title}`;
  renderNav(mod.id);

  const container = document.getElementById('app-content');
  await mod.mount(container, { navigate, applyTheme });
}

function closeMobileSidebar() {
  document.getElementById('sidebar').classList.remove('open');
  document.getElementById('sidebar-backdrop').classList.remove('open');
}

function updateSyncBadge() {
  const el = document.getElementById('sync-status-badge');
  if (!el) return;
  const st = syncEngine.getStatus();
  el.textContent = st.online ? '🟢 Yerel Depo (Çevrimiçi)' : '🟠 Çevrimdışı Mod (Aktif)';
}

async function checkReminders() {
  const tasks = await db.getAll('tasks');
  const today = todayStr();
  const now = new Date();
  const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const notifyBrowser = await isNotificationsEnabled();

  for (const t of tasks) {
    if (t.status === 'done' || !t.reminderTime) continue;
    const due = t.dueDate || today;
    if (due === today && t.reminderTime <= hhmm && !notifiedReminders.has(t.id)) {
      notifiedReminders.add(t.id);
      showToast(`⏰ Hatırlatıcı: ${t.title} (${t.reminderTime})`, 'warning', 6000);
      if (notifyBrowser) {
        sendBrowserNotification({
          title: 'DOKUYUCU — Görev Hatırlatıcısı',
          body: `${t.title} (${t.reminderTime})`,
          tag: `dokuyucu-task-${t.id}`,
          hash: '#daily'
        });
      }
    }
  }
}

async function startProfileSession() {
  await db.open();
  const theme = await db.getSetting('theme', 'light');
  applyTheme(theme);
  updateActiveProfileUI();

  // Periyodik otomatik yerel anlik goruntu
  await ensurePeriodicAutoBackup(12);

  // Supabase oturumu varsa arka planda SQL ile esitle
  syncSupabaseNow().catch((err) => console.warn('[SupabaseSync] Başlangıç eşitleme hatası:', err.message));

  const initialRoute = (window.location.hash || '#dashboard').replace('#', '');
  await navigate(initialRoute);
  checkReminders();
}

async function handleSwitchProfile() {
  // Guvenlik: Parola kasasi ve bulut sifreleme anahtarini bellekten temizle
  clearTimeout(vaultModule.state.lockTimer);
  vaultModule.state.key = null;
  vaultModule.state.items = [];
  setSessionCloudPassword(null);
  notifiedReminders.clear();
  logoutProfile();
  updateActiveProfileUI();
  closeMobileSidebar();
  await showFamilyGate();
  await startProfileSession();
}

async function bootstrap() {
  // Ilk giris veya mevcut oturumu yukle
  const restored = await restoreSessionIfAny();
  if (!restored) {
    await showFamilyGate();
  }

  if (!uiInitialized) {
    uiInitialized = true;

    // Profil degistir / Cikis
    document.getElementById('switch-profile-btn').addEventListener('click', handleSwitchProfile);

    // Mobil menu
    document.getElementById('mobile-menu-btn').addEventListener('click', () => {
      document.getElementById('sidebar').classList.add('open');
      document.getElementById('sidebar-backdrop').classList.add('open');
    });
    document.getElementById('sidebar-backdrop').addEventListener('click', closeMobileSidebar);

    // Tema degistirici
    document.getElementById('theme-toggle-btn').addEventListener('click', async () => {
      const cur = document.documentElement.getAttribute('data-theme');
      const next = cur === 'dark' ? 'light' : 'dark';
      applyTheme(next);
      await db.setSetting('theme', next);
    });

    // Ag durumu
    updateSyncBadge();
    eventBus.on('network:changed', updateSyncBadge);
    initAutoCloudSync();
    initSupabaseSync();

    // PWA Yukleme butonu
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      deferredInstallPrompt = e;
      const btn = document.getElementById('install-pwa-btn');
      btn.style.display = 'inline-flex';
      btn.onclick = async () => {
        if (!deferredInstallPrompt) return;
        deferredInstallPrompt.prompt();
        await deferredInstallPrompt.userChoice;
        deferredInstallPrompt = null;
        btn.style.display = 'none';
      };
    });

    // Service Worker
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('./sw.js').catch((err) => {
        console.warn('Service Worker kaydı yapılamadı:', err);
      });
    }

    // Hash yonlendirme
    window.addEventListener('hashchange', () => {
      if (!getActiveProfile()) return;
      const id = (window.location.hash || '#dashboard').replace('#', '');
      if (currentModule?.id !== id) navigate(id);
    });

    // Hatirlatici kontrolu (her 30 sn)
    setInterval(() => {
      if (getActiveProfile()) checkReminders();
    }, 30000);
  }

  await startProfileSession();
}

bootstrap().catch((err) => {
  console.error('DOKUYUCU başlatma hatası:', err);
  document.getElementById('app-content').innerHTML = `
    <div class="card">
      <h2 class="text-danger">Başlatma Hatası</h2>
      <p class="text-sm text-muted">${err?.message || 'Bilinmeyen hata'}</p>
    </div>
  `;
});
