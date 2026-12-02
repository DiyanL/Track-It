// sw.js — cache-first app shell service worker

const CACHE_NAME = 'trackit-shell-v5';

// All files that make up the app shell.
// Update CACHE_NAME whenever this list changes (forces SW update).
const APP_SHELL = [
  './',
  './index.html',
  './app.js',
  './styles/main.css',
  './manifest.json',
  './lib/parser.js',
  './lib/storage.js',
  './lib/utils.js',
  './lib/highlight.js',
  './screens/home.js',
  './screens/editor.js',
  './screens/edit-panel.js',
  './screens/workout.js',
  './screens/settings.js',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
];

// --- Install: pre-cache the app shell ---
self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => cache.addAll(APP_SHELL))
  );
  // Activate immediately; don't wait for old tabs to close.
  self.skipWaiting();
});

// --- Activate: delete stale caches ---
self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(
        keys.filter(key => key !== CACHE_NAME).map(key => caches.delete(key))
      )
    )
  );
  // Take control of all open clients immediately.
  self.clients.claim();
});

// --- Fetch: cache-first for everything ---
self.addEventListener('fetch', event => {
  // Only handle GET requests; let others pass through.
  if (event.request.method !== 'GET') return;

  event.respondWith(
    caches.match(event.request).then(cached => {
      if (cached) return cached;
      // Not in cache — try network (happens for first-time non-shell requests).
      return fetch(event.request).then(response => {
        // Only cache valid same-origin responses.
        if (
          response.ok &&
          response.type === 'basic' &&
          !event.request.url.includes('chrome-extension')
        ) {
          const clone = response.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(event.request, clone));
        }
        return response;
      });
    }).catch(() => {
      // Offline and not cached — return the app shell for navigation requests.
      if (event.request.mode === 'navigate') {
        return caches.match('./index.html');
      }
    })
  );
});

