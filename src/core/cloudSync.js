/**
 * DOKUYUCU - Uctan Uca Sifreli (E2EE) Bulut Disk Senkronizasyonu (WebDAV / Nextcloud)
 * Veriler sunucuya gitmeden once cihazda AES-GCM-256 ile sifrelenir.
 */

import { db } from './db.js';
import { generateSalt, deriveKey, encryptJson } from './crypto.js';
import { buildBackupPayload, parseAndRestoreBackup } from './backup.js';
import { eventBus } from './eventBus.js';
import { nowIso, debounce } from './utils.js';

const WEBDAV_CONFIG_KEY = 'webdavConfig';
let sessionEncryptionPassword = null;
let autoSyncBound = false;

function encodeBasicAuth(username, password) {
  const bytes = new TextEncoder().encode(`${username}:${password}`);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return `Basic ${btoa(bin)}`;
}

export async function getWebDavConfig() {
  return (
    (await db.getSetting(WEBDAV_CONFIG_KEY, null)) || {
      enabled: false,
      url: '',
      username: '',
      password: '',
      autoSync: false,
      lastSyncAt: null,
      lastSyncStatus: ''
    }
  );
}

export async function saveWebDavConfig(cfg) {
  const current = await getWebDavConfig();
  const next = { ...current, ...cfg };
  await db.setSetting(WEBDAV_CONFIG_KEY, next);
  eventBus.emit('sync:updated', next);
  return next;
}

export function setSessionCloudPassword(pw) {
  sessionEncryptionPassword = pw || null;
}

export function hasSessionCloudPassword() {
  return Boolean(sessionEncryptionPassword);
}

export async function testWebDavConnection(cfg) {
  if (!cfg?.url) throw new Error('WebDAV dosya URL adresi boş olamaz.');
  const headers = {};
  if (cfg.username) {
    headers.Authorization = encodeBasicAuth(cfg.username, cfg.password || '');
  }

  try {
    const res = await fetch(cfg.url, { method: 'HEAD', headers });
    // 200 (dosya var) veya 404 (klasor erisilebilir, dosya henuz olusturulmamis) basarili baglanti demektir
    if (res.ok || res.status === 404) {
      return { ok: true, exists: res.ok, status: res.status };
    }
    if (res.status === 401 || res.status === 403) {
      throw new Error(`Kimlik doğrulama hatası (HTTP ${res.status}). Kullanıcı adı veya uygulama parolasını kontrol edin.`);
    }
    throw new Error(`Sunucu yanıtı: HTTP ${res.status}`);
  } catch (err) {
    if (err.name === 'TypeError') {
      throw new Error(
        'Bağlantı engellendi (CORS veya ağ hatası). Nextcloud/WebDAV sunucunuzda bu alan adı için CORS izinlerinin açık olduğundan emin olun.'
      );
    }
    throw err;
  }
}

export async function pushEncryptedToWebDav(encryptionPassword) {
  const cfg = await getWebDavConfig();
  if (!cfg.url) throw new Error('Önce WebDAV URL ayarını kaydedin.');
  const pw = encryptionPassword || sessionEncryptionPassword;
  if (!pw || pw.length < 6) {
    throw new Error('Bulut şifreleme parolası en az 6 karakter olmalıdır.');
  }
  sessionEncryptionPassword = pw;

  const payload = await buildBackupPayload();
  const salt = generateSalt(16);
  const key = await deriveKey(pw, salt);
  const encrypted = await encryptJson(key, payload);
  const wrapper = {
    format: 'dokuyucu-encrypted-v1',
    salt,
    ...encrypted
  };

  const headers = { 'Content-Type': 'application/json;charset=utf-8' };
  if (cfg.username) {
    headers.Authorization = encodeBasicAuth(cfg.username, cfg.password || '');
  }

  let res;
  try {
    res = await fetch(cfg.url, {
      method: 'PUT',
      headers,
      body: JSON.stringify(wrapper)
    });
  } catch (err) {
    if (err.name === 'TypeError') {
      throw new Error('Buluta yükleme başarısız (CORS veya ağ hatası).');
    }
    throw err;
  }

  if (!res.ok) {
    throw new Error(`Buluta yükleme başarısız (HTTP ${res.status}). Hedef klasörün var olduğundan emin olun.`);
  }

  await saveWebDavConfig({
    enabled: true,
    lastSyncAt: nowIso(),
    lastSyncStatus: 'Başarılı (Buluta Gönderildi)'
  });
  return true;
}

export async function pullEncryptedFromWebDav(encryptionPassword, mode = 'replace') {
  const cfg = await getWebDavConfig();
  if (!cfg.url) throw new Error('Önce WebDAV URL ayarını kaydedin.');
  const pw = encryptionPassword || sessionEncryptionPassword;
  if (!pw) throw new Error('Şifreli bulut yedeğini çözmek için şifreleme parolasını girin.');

  const headers = {};
  if (cfg.username) {
    headers.Authorization = encodeBasicAuth(cfg.username, cfg.password || '');
  }

  let res;
  try {
    res = await fetch(cfg.url, { method: 'GET', headers });
  } catch (err) {
    if (err.name === 'TypeError') {
      throw new Error('Buluttan indirme başarısız (CORS veya ağ hatası).');
    }
    throw err;
  }

  if (res.status === 404) {
    throw new Error('Bulut sunucusunda henüz yüklenmiş bir yedek dosyası bulunamadı.');
  }
  if (!res.ok) {
    throw new Error(`Buluttan indirme başarısız (HTTP ${res.status}).`);
  }

  const text = await res.text();
  const exportedAt = await parseAndRestoreBackup(text, { password: pw, mode });
  sessionEncryptionPassword = pw;

  await saveWebDavConfig({
    enabled: true,
    lastSyncAt: nowIso(),
    lastSyncStatus: 'Başarılı (Buluttan Geri Yüklendi)'
  });
  return exportedAt;
}

export function initAutoCloudSync() {
  if (autoSyncBound) return;
  autoSyncBound = true;

  const schedulePush = debounce(async () => {
    if (!navigator.onLine || !sessionEncryptionPassword) return;
    const cfg = await getWebDavConfig();
    if (!cfg.enabled || !cfg.autoSync || !cfg.url) return;
    try {
      await pushEncryptedToWebDav(sessionEncryptionPassword);
    } catch (err) {
      console.warn('[CloudSync] Otomatik bulut yedekleme hatası:', err.message);
    }
  }, 15000);

  eventBus.on('db:changed', ({ store }) => {
    if (store === 'settings' || store === 'auto_backups') return;
    schedulePush();
  });
}
