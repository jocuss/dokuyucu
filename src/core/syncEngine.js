/**
 * DOKUYUCU - Cevrimdisi ve Bulut Senkronizasyon Durum Katmani
 */

import { eventBus } from './eventBus.js';
import { getWebDavConfig } from './cloudSync.js';
import { getSupabaseConfig, getSupabaseSession } from './supabaseSync.js';

class SyncEngine {
  constructor() {
    this.online = typeof navigator !== 'undefined' ? navigator.onLine : true;
    this.mode = 'local-only';
    if (typeof window !== 'undefined') {
      window.addEventListener('online', () => {
        this.online = true;
        eventBus.emit('network:changed', { online: true });
      });
      window.addEventListener('offline', () => {
        this.online = false;
        eventBus.emit('network:changed', { online: false });
      });
    }
  }

  getStatus() {
    return {
      online: this.online,
      mode: this.mode,
      label: this.online ? 'Yerel Depo + WebDAV E2EE Hazır' : 'Çevrimdışı Mod (Tam Erişim)',
      syncSupported: true,
      note: 'Verileriniz birincil olarak cihazınızdaki IndexedDB veritabanında saklanır. Ayarlar bölümünden kendi WebDAV / Nextcloud sunucunuzu bağlayarak AES-GCM-256 şifreli bulut yedekleme ve cihazlar arası aktarım yapabilirsiniz.'
    };
  }

  async getDetailedStatus() {
    const supaCfg = getSupabaseConfig();
    const supaSession = getSupabaseSession();
    if (supaCfg.url && supaSession?.user) {
      return {
        ...this.getStatus(),
        mode: 'supabase-sql',
        label: this.online ? 'Supabase SQL (Otomatik Aktif)' : 'Çevrimdışı (Bağlantıda SQL Eşitlenir)'
      };
    }

    const cfg = await getWebDavConfig();
    const base = this.getStatus();
    if (cfg.enabled && cfg.url) {
      return {
        ...base,
        mode: 'webdav-e2ee',
        label: this.online ? 'WebDAV Bulut (E2EE) Bağlı' : 'Çevrimdışı (Bağlantıda Eşitlenir)',
        lastSyncAt: cfg.lastSyncAt,
        lastSyncStatus: cfg.lastSyncStatus
      };
    }
    return base;
  }
}

export const syncEngine = new SyncEngine();
