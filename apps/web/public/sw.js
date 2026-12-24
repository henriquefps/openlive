// SPDX-License-Identifier: AGPL-3.0-only
// Openlive service worker: caches the app shell only, so the installed app opens fast and shows
// its own offline state. Never the API, the sockets or media (PLANO 10 "Celular"): those always go
// to the network. It also shows the notifications (docs/adr/0066). Plain JS served as is from
// public/.
const CACHE = 'openlive-shell-v1';
/** The number on the app's icon, shared with the page (src/push/browser.ts). */
const BADGE_CACHE = 'openlive-badge';
const BADGE_KEY = '/unread-mentions';
/** The instance's name and icon, which the page puts here (src/api/instance.ts, docs/adr/0069). */
const INSTANCE_CACHE = 'openlive-instance';
const KEPT = [CACHE, BADGE_CACHE, INSTANCE_CACHE];
/** Not the manifest: it has the instance's name, and the browser caches it for its five minutes. */
const SHELL = ['/', '/icon.svg', '/icon-192.png', '/icon-512.png', '/favicon.ico'];
/** Hashed build files kept at most; older ones are dropped first. */
const MAX_ASSETS = 150;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => !KEPT.includes(key)).map((key) => caches.delete(key))),
      )
      .then(() => self.clients.claim()),
  );
});

function bypass(request, url) {
  if (request.method !== 'GET' || url.origin !== self.location.origin) return true;
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/ws/')) return true;
  if (request.headers.has('range')) return true;
  return request.destination === 'video' || request.destination === 'audio';
}

async function trim(cache) {
  const keys = (await cache.keys()).filter((r) => new URL(r.url).pathname.startsWith('/assets/'));
  for (const key of keys.slice(0, Math.max(0, keys.length - MAX_ASSETS))) await cache.delete(key);
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (bypass(request, url)) return;

  // Pages: the network first (a deploy shows at once), the cached shell when offline.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            void caches.open(CACHE).then((cache) => cache.put('/', copy));
          }
          return response;
        })
        .catch(() => caches.match('/').then((cached) => cached ?? Response.error())),
    );
    return;
  }

  // Hashed build files never change: the cache first.
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.match(request).then(
        (cached) =>
          cached ??
          fetch(request).then((response) => {
            if (response.ok) {
              const copy = response.clone();
              void caches.open(CACHE).then(async (cache) => {
                await cache.put(request, copy);
                await trim(cache);
              });
            }
            return response;
          }),
      ),
    );
    return;
  }

  // Icons: the cache, refreshed in the background.
  if (SHELL.includes(url.pathname)) {
    event.respondWith(
      caches.match(request).then((cached) => {
        const fresh = fetch(request).then((response) => {
          if (response.ok) {
            const copy = response.clone();
            void caches.open(CACHE).then((cache) => cache.put(request, copy));
          }
          return response;
        });
        return cached ?? fresh;
      }),
    );
  }
});

// Notifications (docs/PROTOCOL.md 11.10). The words come in the message, which only this browser can
// read. Every push shows one: an iPhone ends the subscription of an app that stays silent.
self.addEventListener('push', (event) => {
  let message = {};
  try {
    message = event.data?.json() ?? {};
  } catch {
    // Shown without words.
  }
  event.waitUntil(notify(message));
});

async function notify({ title, body = '', url = '/', tag = '', kind }) {
  const instance = await instanceIdentity();
  await self.registration.showNotification(title ?? instance?.name ?? 'Openlive', {
    body,
    tag,
    data: { url },
    // The one address that always has the instance's current icon.
    icon: instance?.icon ? '/apple-touch-icon.png' : '/icon-192.png',
  });
  if (kind === 'mention') await countMention();
}

/** Null while it has neither, and before the first visit that learned it. */
async function instanceIdentity() {
  try {
    return await (await caches.match('/instance', { cacheName: INSTANCE_CACHE }))?.json();
  } catch {
    return null;
  }
}

/** One more on the icon; an open page then puts the real number there. */
async function countMention() {
  if (!navigator.setAppBadge) return;
  const cache = await caches.open(BADGE_CACHE);
  const before = Number(await (await cache.match(BADGE_KEY))?.text()) || 0;
  await cache.put(BADGE_KEY, new Response(String(before + 1)));
  await navigator.setAppBadge(before + 1);
  for (const page of await self.clients.matchAll()) page.postMessage({ type: 'mention' });
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(openRoom(event.notification.data?.url ?? '/'));
});

/** In the tab or installed app that is already open (its voice goes on), else in a new one. */
async function openRoom(path) {
  const url = new URL(path, self.location.origin);
  if (url.origin !== self.location.origin) return;
  const pages = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  const page = pages.find((p) => new URL(p.url).pathname === url.pathname) ?? pages[0];
  if (!page) return void (await self.clients.openWindow(url.href));
  await page.focus();
  page.postMessage({ type: 'open', path: url.pathname });
}
