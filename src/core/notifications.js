/**
 * DOKUYUCU - Tarayici Bildirim (Notification API) Servisi
 * Sekme acikken masauestu ve mobil PWA bildirimleri gonderir.
 */

import { db } from './db.js';

export function isNotificationSupported() {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export function getNotificationPermission() {
  if (!isNotificationSupported()) return 'unsupported';
  return Notification.permission; // 'default' | 'granted' | 'denied'
}

export async function isNotificationsEnabled() {
  if (!isNotificationSupported()) return false;
  if (Notification.permission !== 'granted') return false;
  return Boolean(await db.getSetting('browserNotificationsEnabled', true));
}

export async function requestNotificationPermission() {
  if (!isNotificationSupported()) {
    return { ok: false, permission: 'unsupported', reason: 'Tarayıcınız bildirimleri desteklemiyor.' };
  }
  const permission = await Notification.requestPermission();
  if (permission === 'granted') {
    await db.setSetting('browserNotificationsEnabled', true);
    return { ok: true, permission };
  }
  return {
    ok: false,
    permission,
    reason:
      permission === 'denied'
        ? 'Bildirim izni tarayıcı tarafından engellendi. Site ayarlarından izin verebilirsiniz.'
        : 'Bildirim izni verilmedi.'
  };
}

export async function sendBrowserNotification({ title, body, tag = 'dokuyucu-reminder', hash = '#daily' }) {
  if (!isNotificationSupported() || Notification.permission !== 'granted') {
    return false;
  }

  const options = {
    body,
    icon: './assets/icon.svg',
    badge: './assets/icon.svg',
    tag,
    renotify: false,
    data: { hash }
  };

  // Mobil PWA ve masaustunde en guvenilir yol: aktif ServiceWorkerRegistration.showNotification
  if ('serviceWorker' in navigator) {
    try {
      const reg = await navigator.serviceWorker.ready;
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, options);
        return true;
      }
    } catch {
      // Fallback olarak dogrudan Notification API'ye gec
    }
  }

  const n = new Notification(title, options);
  n.onclick = () => {
    window.focus();
    if (hash) window.location.hash = hash;
    n.close();
  };
  return true;
}
