// Service worker: keeps the app itself available offline.
// The notes are not here: they live in IndexedDB (PouchDB) and sync through /db.
//
// Strategy: answer from the cache at once, then refresh the cache from the network
// in the background, so a new version is used at the next launch.
const CACHE = 'easy-notes-v1';

const SHELL = [
    '/',
    '/index.html',
    '/manifest.webmanifest',
    '/css/app.css',
    '/js/app.js',
    '/js/conflicts.js',
    '/js/format.js',
    '/js/markdown.js',
    '/js/parser.js',
    '/js/query.js',
    '/js/store.js',
    '/js/sync.js',
    '/js/types.js',
    '/vendor/pouchdb.min.js',
    '/vendor/marked.esm.js',
    '/vendor/purify.es.mjs',
    '/icons/icon-192.png',
    '/icons/icon-512.png',
    '/icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
    event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys()
            .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
            .then(() => self.clients.claim()),
    );
});

self.addEventListener('fetch', (event) => {
    const url = new URL(event.request.url);
    // Sync traffic and other origins go straight to the network.
    if (event.request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/db')) {
        return;
    }
    // Every page of the app is index.html (routes live in the #hash).
    const key = event.request.mode === 'navigate' ? '/index.html' : url.pathname;

    event.respondWith(
        caches.open(CACHE).then(async (cache) => {
            const cached = await cache.match(key);
            const network = fetch(event.request)
                .then((response) => {
                    if (response.ok) cache.put(key, response.clone());
                    return response;
                })
                .catch(() => cached);
            if (cached) {
                event.waitUntil(network);
                return cached;
            }
            return network;
        }),
    );
});
