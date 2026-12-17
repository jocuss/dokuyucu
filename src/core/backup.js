/**
 * DOKUYUCU - Yedekleme, Geri Yukleme ve Disa Aktarma Motoru
 */

import { db } from './db.js';
import { generateSalt, deriveKey, encryptJson, decryptJson } from './crypto.js';
import { nowIso, todayStr, csvCell, downloadBlob } from './utils.js';

const BACKUP_FORMAT = 'dokuyucu-backup-v1';
const MAX_AUTO_SNAPSHOTS = 10;

export async function buildBackupPayload() {
  const stores = await db.exportAllStores({ excludeAutoBackups: true });
  return {
    format: BACKUP_FORMAT,
    app: 'DOKUYUCU',
    exportedAt: nowIso(),
    stores
  };
}

export async function createAutoSnapshot(reason = 'Otomatik') {
  const payload = await buildBackupPayload();
  await db.put(
    'auto_backups',
    {
      reason,
      createdAt: nowIso(),
      summary: {
        tasks: payload.stores.tasks?.length || 0,
        notes: payload.stores.notes?.length || 0,
        transactions: payload.stores.transactions?.length || 0,
        projects: payload.stores.projects?.length || 0,
        vault_items: payload.stores.vault_items?.length || 0
      },
      payload
    },
    { silent: true }
  );

  // En fazla MAX_AUTO_SNAPSHOTS kadar tut
  const all = await db.getAll('auto_backups');
  all.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  if (all.length > MAX_AUTO_SNAPSHOTS) {
    for (const old of all.slice(MAX_AUTO_SNAPSHOTS)) {
      await db.delete('auto_backups', old.id, { silent: true });
    }
  }
  await db.setSetting('lastAutoBackupAt', nowIso());
}

export async function ensurePeriodicAutoBackup(hoursThreshold = 12) {
  const last = await db.getSetting('lastAutoBackupAt', null);
  if (!last) {
    await createAutoSnapshot('İlk açılış yedeği');
    return true;
  }
  const diffHours = (Date.now() - new Date(last).getTime()) / (1000 * 60 * 60);
  if (diffHours >= hoursThreshold) {
    await createAutoSnapshot('Periyodik otomatik yedek');
    return true;
  }
  return false;
}

export async function listAutoSnapshots() {
  const list = await db.getAll('auto_backups');
  return list.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
}

export async function restoreAutoSnapshot(snapshotId, mode = 'replace') {
  const snap = await db.get('auto_backups', snapshotId);
  if (!snap || !snap.payload?.stores) {
    throw new Error('Anlık görüntü bulunamadı.');
  }
  await db.importAllStores(snap.payload.stores, mode);
}

export async function exportJsonBackup() {
  const payload = await buildBackupPayload();
  const filename = `dokuyucu-yedek-${todayStr()}.json`;
  downloadBlob(filename, JSON.stringify(payload, null, 2), 'application/json;charset=utf-8');
  await db.setSetting('lastManualBackupAt', nowIso());
  return filename;
}

export async function exportEncryptedBackup(password) {
  if (!password || password.length < 6) {
    throw new Error('Yedekleme parolası en az 6 karakter olmalıdır.');
  }
  const payload = await buildBackupPayload();
  const salt = generateSalt(16);
  const key = await deriveKey(password, salt);
  const encrypted = await encryptJson(key, payload);
  const wrapper = {
    format: 'dokuyucu-encrypted-v1',
    salt,
    ...encrypted
  };
  const filename = `dokuyucu-sifreli-yedek-${todayStr()}.dokuyucu`;
  downloadBlob(filename, JSON.stringify(wrapper), 'application/json;charset=utf-8');
  await db.setSetting('lastManualBackupAt', nowIso());
  return filename;
}

export async function parseAndRestoreBackup(fileText, { password = '', mode = 'replace' } = {}) {
  let parsed;
  try {
    parsed = JSON.parse(fileText);
  } catch {
    throw new Error('Geçersiz yedek dosyası biçimi (JSON okunamadı).');
  }

  let payload = parsed;
  if (parsed.format === 'dokuyucu-encrypted-v1') {
    if (!password) {
      throw new Error('ENCRYPTED_NEEDS_PASSWORD');
    }
    const key = await deriveKey(password, parsed.salt);
    try {
      payload = await decryptJson(key, parsed);
    } catch {
      throw new Error('Yedek parolası hatalı veya dosya bozuk.');
    }
  }

  if (!payload || payload.format !== BACKUP_FORMAT || !payload.stores) {
    throw new Error('Tanınmayan DOKUYUCU yedek sürümü.');
  }

  // Guvenlik icin geri yukleme oncesi mevcut durumun anlik goruntusunu al
  await createAutoSnapshot('Geri yükleme öncesi güvenlik yedeği');
  await db.importAllStores(payload.stores, mode);
  return payload.exportedAt;
}

export async function exportTransactionsCsv() {
  const list = await db.getAll('transactions');
  list.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  const headers = ['Tarih', 'Tür', 'Kategori', 'Açıklama', 'Tutar'];
  const rows = list.map((t) => [
    csvCell(t.date),
    csvCell(t.type === 'income' ? 'Gelir' : 'Gider'),
    csvCell(t.category),
    csvCell(t.description),
    csvCell(t.amount)
  ]);
  const csv = '\uFEFF' + [headers.join(';'), ...rows.map((r) => r.join(';'))].join('\r\n');
  const filename = `dokuyucu-butce-${todayStr()}.csv`;
  downloadBlob(filename, csv, 'text/csv;charset=utf-8');
  return filename;
}

export async function exportTasksCsv() {
  const list = await db.getAll('tasks');
  const headers = ['Başlık', 'Durum', 'Öncelik', 'Son Tarih', 'Hatırlatma', 'Açıklama'];
  const rows = list.map((t) => [
    csvCell(t.title),
    csvCell(t.status === 'done' ? 'Tamamlandı' : 'Bekliyor'),
    csvCell(t.priority || 'normal'),
    csvCell(t.dueDate || ''),
    csvCell(t.reminderTime || ''),
    csvCell(t.notes || '')
  ]);
  const csv = '\uFEFF' + [headers.join(';'), ...rows.map((r) => r.join(';'))].join('\r\n');
  const filename = `dokuyucu-gorevler-${todayStr()}.csv`;
  downloadBlob(filename, csv, 'text/csv;charset=utf-8');
  return filename;
}
