const CACHE_NAME = 'active-recall-cache-v4';
const ASSETS = [
    './',
    './index.html',
    './review.html',
    './css/styles.css',
    './manifest.json',
    './icon.svg',
    './js/lib/jszip.min.js',
    './js/pages/library.js',
    './js/pages/review.js',
    './js/modules/storage.js',
    './js/modules/initData.js',
    './js/modules/fileUploader.js',
    './js/modules/activeRecall.js',
    './js/modules/deckExporter.js'
];

self.addEventListener('install', event => {
    event.waitUntil(
        caches.open(CACHE_NAME)
            .then(cache => {
                // Ignore missing files if not created yet by continuing on error
                return cache.addAll(ASSETS).catch(e => console.warn('Some assets missing for cache:', e));
            })
            .then(() => self.skipWaiting())
    );
});

self.addEventListener('activate', event => {
    event.waitUntil(
        caches.keys().then(keys => {
            return Promise.all(
                keys.filter(key => key !== CACHE_NAME)
                    .map(key => caches.delete(key))
            );
        })
    );
    self.clients.claim();
});

self.addEventListener('fetch', event => {
    // Only intercept same-origin requests
    if (event.request.url.startsWith(self.location.origin)) {
        event.respondWith(
            caches.match(event.request)
                .then(cachedResponse => {
                    return cachedResponse || fetch(event.request).catch(() => {
                        return new Response("Offline - Resource not found in cache", {
                            status: 503,
                            statusText: "Service Unavailable"
                        });
                    });
                })
        );
    }
});
