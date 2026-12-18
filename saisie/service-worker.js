'use strict';

const CACHE_NAME = 'gestion-flotte-saisie-shell-v3';
const SHELL_PATHS = [
  '/saisie/',
  '/saisie/app.css',
  '/saisie/app.js',
  '/saisie/manifest.webmanifest',
  '/saisie/icons/icon-192.png',
  '/saisie/icons/icon-512.png',
  '/saisie/icons/icon-maskable-512.png'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(SHELL_PATHS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(names => Promise.all(names
        .filter(name => name.startsWith('gestion-flotte-saisie-shell-') && name !== CACHE_NAME)
        .map(name => caches.delete(name))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin ||
      url.search || !SHELL_PATHS.includes(url.pathname)) return;

  event.respondWith(
    caches.open(CACHE_NAME).then(async cache => {
      const cached = await cache.match(url.pathname);
      if (cached) return cached;
      const response = await fetch(request);
      if (response.ok) await cache.put(url.pathname, response.clone());
      return response;
    })
  );
});
