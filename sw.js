const CACHE_NAME = 'dokuyucu-v1.5.0';
const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './assets/icon.svg',
  './styles/tokens.css',
  './styles/layout.css',
  './styles/components.css',
  './src/app.js',
  './src/core/utils.js',
  './src/core/markdown.js',
  './src/core/notifications.js',
  './src/core/family.js',
  './src/core/cloudSync.js',
  './src/core/supabaseSync.js',
  './src/core/eventBus.js',
  './src/core/db.js',
  './src/core/crypto.js',
  './src/core/backup.js',
  './src/core/moduleRegistry.js',
  './src/core/syncEngine.js',
  './src/ui/toast.js',
  './src/ui/modal.js',
  './src/ui/charts.js',
  './src/ui/familyGate.js',
  './src/modules/dashboard/index.js',
  './src/modules/daily/index.js',
  './src/modules/notes/index.js',
  './src/modules/vault/index.js',
  './src/modules/budget/index.js',
  './src/modules/projects/index.js',
  './src/modules/reports/index.js',
  './src/modules/settings/index.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached) return cached;
      return fetch(event.request).then((response) => {
        if (response && response.status === 200 && response.type === 'basic') {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        }
        return response;
      }).catch(() => caches.match('./index.html'));
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetHash = event.notification.data?.hash || '#daily';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ('focus' in client) {
          client.focus();
          client.navigate(`./index.html${targetHash}`).catch(() => {});
          return;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(`./index.html${targetHash}`);
      }
    })
  );
});
