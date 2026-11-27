/* Routy service worker: cache offline + notificações (locais e push/FCM). */
const VERSION = 'routy-v4';
const SHELL = ['/', '/index.html', '/manifest.webmanifest', '/icons/icon.svg', '/icons/icon-192.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(VERSION)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

function putInCache(request, response) {
  if (!response || !response.ok || response.type === 'opaque') return;
  const copy = response.clone();
  caches.open(VERSION).then((cache) => cache.put(request, copy));
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // agenda (.ics), volta do login do Google e rotas reservadas do Firebase: sempre direto da rede
  if (/^\/(agenda|calendar|__)\//.test(url.pathname)) return;

  // Navegação: rede primeiro, cai para o app em cache quando offline
  if (req.mode === 'navigate') {
    // O app é sempre "/" (as telas usam #). Outras páginas (política, termos) ficam com cache próprio.
    const isApp = url.pathname === '/' || url.pathname === '/index.html';
    const key = isApp ? '/index.html' : url.pathname;
    event.respondWith(
      fetch(req)
        .then((res) => {
          if ((res.headers.get('content-type') || '').includes('text/html')) putInCache(key, res);
          return res;
        })
        .catch(() => caches.match(key).then((r) => r || caches.match('/index.html'))),
    );
    return;
  }

  // Arquivos com hash (imutáveis): cache primeiro
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            putInCache(req, res);
            return res;
          }),
      ),
    );
    return;
  }

  // Demais: devolve o cache e atualiza em segundo plano
  event.respondWith(
    caches.match(req).then((hit) => {
      const network = fetch(req)
        .then((res) => {
          putInCache(req, res);
          return res;
        })
        .catch(() => hit);
      return hit || network;
    }),
  );
});

// Push (Firebase Cloud Messaging ou Web Push padrão)
self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch (e) {
    payload = { body: event.data ? event.data.text() : '' };
  }
  // O Routy envia mensagens só de dados: { title, body, url, tag, alarm }
  const n = payload.data || payload.notification || payload;
  const url = n.url || '/#/today';
  const alarm = n.alarm === '1';
  event.waitUntil(
    self.registration.showNotification(n.title || 'Routy', {
      body: n.body || '',
      icon: '/icons/icon-192.png',
      badge: '/icons/badge-96.png',
      // mesma tag do lembrete local: se os dois chegarem, aparece um só
      tag: n.tag || undefined,
      requireInteraction: alarm,
      vibrate: alarm ? [300, 120, 300, 120, 300] : [120, 60, 120],
      data: { url },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || '/#/today';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const client of list) {
        if ('focus' in client) {
          client.postMessage({ type: 'routy:navigate', url });
          return client.focus();
        }
      }
      return self.clients.openWindow(url);
    }),
  );
});
