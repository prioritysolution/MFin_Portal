/**
 * PrioSuite LTE Service Worker
 * Registers lifecycle and fetch listeners to satisfy PWA installability requirements
 * without interfering with network requests or cluttering DevTools.
 */

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

// Fetch listener satisfies Chromium's PWA installability criteria.
// Leaving it transparent lets the browser handle requests natively.
self.addEventListener('fetch', () => {});
