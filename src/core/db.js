/**
 * DOKUYUCU - IndexedDB Veritabani Katmani
 * Tum kullanici verileri tarayici icindeki IndexedDB'de yerel olarak saklanir.
 */

import { uuid, nowIso } from './utils.js';
import { eventBus } from './eventBus.js';

const DEFAULT_DB_NAME = 'dokuyucu_db';
const DB_VERSION = 2;

export const STORE_NAMES = [
  'tasks',
  'habits',
  'notes',
  'note_attachments',
  'vault_meta',
  'vault_items',
  'transactions',
  'budget_goals',
  'projects',
  'auto_backups',
  'settings'
];

class Database {
  constructor() {
    this.db = null;
    this.dbName = DEFAULT_DB_NAME;
  }

  setDatabaseName(name) {
    const next = name || DEFAULT_DB_NAME;
    if (this.dbName !== next) {
      this.close();
      this.dbName = next;
    }
  }

  close() {
    if (this.db) {
      this.db.close();
      this.db = null;
    }
  }

  async open() {
    if (this.db) return this.db;
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(this.dbName, DB_VERSION);

      req.onupgradeneeded = (event) => {
        const db = event.target.result;

        const ensureStore = (name, keyPath = 'id', indexes = []) => {
          let store;
          if (!db.objectStoreNames.contains(name)) {
            store = db.createObjectStore(name, { keyPath });
          } else {
            store = event.target.transaction.objectStore(name);
          }
          for (const idx of indexes) {
            if (!store.indexNames.contains(idx.name)) {
              store.createIndex(idx.name, idx.keyPath, { unique: !!idx.unique });
            }
          }
        };

        ensureStore('tasks', 'id', [
          { name: 'dueDate', keyPath: 'dueDate' },
          { name: 'status', keyPath: 'status' },
          { name: 'projectId', keyPath: 'projectId' }
        ]);
        ensureStore('habits', 'id', [{ name: 'frequency', keyPath: 'frequency' }]);
        ensureStore('notes', 'id', [
          { name: 'category', keyPath: 'category' },
          { name: 'projectId', keyPath: 'projectId' },
          { name: 'pinned', keyPath: 'pinned' }
        ]);
        ensureStore('note_attachments', 'id', [
          { name: 'noteId', keyPath: 'noteId' }
        ]);
        ensureStore('vault_meta', 'id');
        ensureStore('vault_items', 'id', [{ name: 'category', keyPath: 'category' }]);
        ensureStore('transactions', 'id', [
          { name: 'date', keyPath: 'date' },
          { name: 'type', keyPath: 'type' },
          { name: 'category', keyPath: 'category' }
        ]);
        ensureStore('budget_goals', 'id', [
          { name: 'kind', keyPath: 'kind' },
          { name: 'month', keyPath: 'month' }
        ]);
        ensureStore('projects', 'id', [
          { name: 'status', keyPath: 'status' },
          { name: 'deadline', keyPath: 'deadline' }
        ]);
        ensureStore('auto_backups', 'id', [{ name: 'createdAt', keyPath: 'createdAt' }]);
        ensureStore('settings', 'id');
      };

      req.onsuccess = () => {
        this.db = req.result;
        resolve(this.db);
      };
      req.onerror = () => reject(req.error);
    });
  }

  async _tx(storeName, mode = 'readonly') {
    const db = await this.open();
    return db.transaction(storeName, mode).objectStore(storeName);
  }

  async getAll(storeName) {
    const store = await this._tx(storeName, 'readonly');
    return new Promise((resolve, reject) => {
      const req = store.getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  }

  async getByIndex(storeName, indexName, value) {
    const store = await this._tx(storeName, 'readonly');
    const idx = store.index(indexName);
    return new Promise((resolve, reject) => {
      const req = idx.getAll(value);
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  }

  async get(storeName, id) {
    const store = await this._tx(storeName, 'readonly');
    return new Promise((resolve, reject) => {
      const req = store.get(id);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  }

  async put(storeName, item, { silent = false } = {}) {
    const existing = item.id ? await this.get(storeName, item.id) : null;
    const now = nowIso();
    const record = {
      ...item,
      id: item.id || uuid(),
      createdAt: existing?.createdAt || item.createdAt || now,
      updatedAt: now,
      version: (existing?.version || 0) + 1
    };

    const store = await this._tx(storeName, 'readwrite');
    await new Promise((resolve, reject) => {
      const req = store.put(record);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });

    if (!silent) {
      eventBus.emit('db:changed', { store: storeName, action: 'put', record });
    }
    return record;
  }

  async putRaw(storeName, record) {
    const store = await this._tx(storeName, 'readwrite');
    await new Promise((resolve, reject) => {
      const req = store.put(record);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
    return record;
  }

  async delete(storeName, id, { silent = false } = {}) {
    const store = await this._tx(storeName, 'readwrite');
    await new Promise((resolve, reject) => {
      const req = store.delete(id);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });

    if (!silent) {
      eventBus.emit('db:changed', { store: storeName, action: 'delete', id });
    }
  }

  async clear(storeName, { silent = false } = {}) {
    const store = await this._tx(storeName, 'readwrite');
    await new Promise((resolve, reject) => {
      const req = store.clear();
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
    if (!silent) {
      eventBus.emit('db:changed', { store: storeName, action: 'clear' });
    }
  }

  async getSetting(key, defaultValue = null) {
    const rec = await this.get('settings', key);
    return rec ? rec.value : defaultValue;
  }

  async setSetting(key, value, opts = {}) {
    return this.put('settings', { id: key, value }, opts);
  }

  async exportAllStores({ excludeAutoBackups = true } = {}) {
    const data = {};
    for (const name of STORE_NAMES) {
      if (excludeAutoBackups && name === 'auto_backups') continue;
      data[name] = await this.getAll(name);
    }
    return data;
  }

  async importAllStores(data, mode = 'replace') {
    for (const name of STORE_NAMES) {
      if (name === 'auto_backups') continue;
      const items = Array.isArray(data[name]) ? data[name] : [];
      if (mode === 'replace') {
        await this.clear(name, { silent: true });
      }
      const store = await this._tx(name, 'readwrite');
      for (const item of items) {
        if (!item || !item.id) continue;
        await new Promise((resolve, reject) => {
          const req = store.put(item);
          req.onsuccess = () => resolve();
          req.onerror = () => reject(req.error);
        });
      }
    }
    eventBus.emit('db:restored', { mode });
  }
}

export const db = new Database();
