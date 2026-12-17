/**
 * DOKUYUCU - Supabase (PostgreSQL + Auth) Otomatik Bulut Senkronizasyon Motoru
 * Sifir harici SDK bagimliligiyla dogrudan Supabase REST ve GoTrue API kullanir.
 */

import { db, STORE_NAMES } from './db.js';
import { getActiveProfile } from './family.js';
import { eventBus } from './eventBus.js';
import { nowIso } from './utils.js';

const CFG_KEY = 'dokuyucu_supa_cfg';
const SYNC_STORES = STORE_NAMES.filter((s) => s !== 'auto_backups');

let initialized = false;
let isPulling = false;

function sessionKey() {
  const prof = getActiveProfile();
  return `dokuyucu_supa_session_${prof?.id || 'default'}`;
}

export function getSupabaseConfig() {
  try {
    return JSON.parse(localStorage.getItem(CFG_KEY) || 'null') || { url: '', anonKey: '' };
  } catch {
    return { url: '', anonKey: '' };
  }
}

export function saveSupabaseConfig({ url, anonKey }) {
  const cleanUrl = String(url || '').trim().replace(/\/+$/, '');
  const cleanKey = String(anonKey || '').trim();
  const cfg = { url: cleanUrl, anonKey: cleanKey };
  localStorage.setItem(CFG_KEY, JSON.stringify(cfg));
  eventBus.emit('sync:updated', cfg);
  return cfg;
}

export function getSupabaseSession() {
  try {
    return JSON.parse(localStorage.getItem(sessionKey()) || 'null');
  } catch {
    return null;
  }
}

function saveSession(data) {
  if (!data) {
    localStorage.removeItem(sessionKey());
    return null;
  }
  const expiresAt = data.expires_at
    ? Number(data.expires_at) * 1000
    : Date.now() + Number(data.expires_in || 3600) * 1000;
  const session = {
    access_token: data.access_token,
    refresh_token: data.refresh_token,
    expires_at: expiresAt,
    user: data.user
  };
  localStorage.setItem(sessionKey(), JSON.stringify(session));
  return session;
}

async function authFetch(path, body) {
  const cfg = getSupabaseConfig();
  if (!cfg.url || !cfg.anonKey) {
    throw new Error('Önce Supabase Project URL ve Anon Key bilgilerini kaydedin.');
  }
  const res = await fetch(`${cfg.url}/auth/v1${path}`, {
    method: 'POST',
    headers: {
      apikey: cfg.anonKey,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(body)
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(json.error_description || json.msg || json.message || `Auth hatası (${res.status})`);
  }
  return json;
}

export async function signInSupabase(email, password) {
  const data = await authFetch('/token?grant_type=password', { email, password });
  const session = saveSession(data);
  await syncNow();
  return session;
}

export async function signUpSupabase(email, password) {
  const data = await authFetch('/signup', { email, password });
  if (data.access_token) {
    const session = saveSession(data);
    await syncNow();
    return { session, needsEmailConfirm: false };
  }
  return { session: null, needsEmailConfirm: true };
}

export async function signOutSupabase() {
  saveSession(null);
  eventBus.emit('sync:updated', {});
}

async function getValidToken() {
  const cfg = getSupabaseConfig();
  let session = getSupabaseSession();
  if (!cfg.url || !cfg.anonKey || !session) return null;

  if (Date.now() > (session.expires_at || 0) - 60000) {
    if (!session.refresh_token) return null;
    try {
      const refreshed = await authFetch('/token?grant_type=refresh_token', {
        refresh_token: session.refresh_token
      });
      session = saveSession(refreshed);
    } catch {
      saveSession(null);
      return null;
    }
  }
  return { cfg, session };
}

async function upsertRows(rows) {
  if (!rows.length) return;
  const auth = await getValidToken();
  if (!auth) return;

  const res = await fetch(`${auth.cfg.url}/rest/v1/dokuyucu_items`, {
    method: 'POST',
    headers: {
      apikey: auth.cfg.anonKey,
      Authorization: `Bearer ${auth.session.access_token}`,
      'Content-Type': 'application/json',
      Prefer: 'resolution=merge-duplicates'
    },
    body: JSON.stringify(rows)
  });

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Supabase yazma hatası (${res.status}): ${text}`);
  }
}

export async function syncNow() {
  const auth = await getValidToken();
  if (!auth || !navigator.onLine) return { synced: false };

  const uid = auth.session.user.id;
  const res = await fetch(
    `${auth.cfg.url}/rest/v1/dokuyucu_items?user_id=eq.${uid}&select=store,id,data,updated_at,deleted`,
    {
      headers: {
        apikey: auth.cfg.anonKey,
        Authorization: `Bearer ${auth.session.access_token}`
      }
    }
  );

  if (!res.ok) {
    throw new Error(`Supabase okuma hatası (${res.status})`);
  }

  const remoteRows = await res.json();
  const remoteMap = new Map(remoteRows.map((r) => [`${r.store}:${r.id}`, r]));
  const toPush = [];

  isPulling = true;
  try {
    // 1. Uzaktaki guncel veya silinmis kayitlari yerele uygula
    for (const r of remoteRows) {
      if (!SYNC_STORES.includes(r.store)) continue;
      const local = await db.get(r.store, r.id);
      const remoteTime = new Date(r.updated_at || 0).getTime();
      const localTime = new Date(local?.updatedAt || 0).getTime();

      if (r.deleted) {
        if (local && remoteTime >= localTime) {
          await db.delete(r.store, r.id, { silent: true });
        }
      } else if (!local || remoteTime > localTime) {
        await db.putRaw(r.store, r.data);
      }
    }

    // 2. Yerelde olup uzakta olmayan veya daha yeni olan kayitlari gonder
    for (const store of SYNC_STORES) {
      const localItems = await db.getAll(store);
      for (const item of localItems) {
        const key = `${store}:${item.id}`;
        const remote = remoteMap.get(key);
        const localTime = new Date(item.updatedAt || 0).getTime();
        const remoteTime = new Date(remote?.updated_at || 0).getTime();

        if (!remote || (!remote.deleted && localTime > remoteTime)) {
          toPush.push({
            user_id: uid,
            store,
            id: item.id,
            data: item,
            updated_at: item.updatedAt || nowIso(),
            deleted: false
          });
        }
      }
    }
  } finally {
    isPulling = false;
  }

  if (toPush.length > 0) {
    await upsertRows(toPush);
  }

  await db.setSetting('lastSupabaseSyncAt', nowIso(), { silent: true });
  eventBus.emit('db:restored', { mode: 'supabase' });
  return { synced: true, pushed: toPush.length, pulled: remoteRows.length };
}

export function initSupabaseSync() {
  if (initialized) return;
  initialized = true;

  eventBus.on('db:changed', async ({ store, action, record, id }) => {
    if (isPulling || !SYNC_STORES.includes(store) || !navigator.onLine) return;
    const auth = await getValidToken();
    if (!auth) return;

    const uid = auth.session.user.id;
    try {
      if (action === 'put' && record) {
        await upsertRows([
          {
            user_id: uid,
            store,
            id: record.id,
            data: record,
            updated_at: record.updatedAt || nowIso(),
            deleted: false
          }
        ]);
      } else if (action === 'delete' && id) {
        await upsertRows([
          {
            user_id: uid,
            store,
            id,
            data: {},
            updated_at: nowIso(),
            deleted: true
          }
        ]);
      }
    } catch (err) {
      console.warn('[SupabaseSync] Anlık gönderim hatası:', err.message);
    }
  });

  window.addEventListener('online', () => {
    syncNow().catch((err) => console.warn('[SupabaseSync] Yeniden bağlanma eşitleme hatası:', err.message));
  });
}
