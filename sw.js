// sw.js - Service Worker untuk DUKOPS
const CACHE_NAME = 'dukops-v52';

const urlsToCache = [
    'index.html',
    'aktivasi.html',
    'app.js',
    'html2canvas.min.js',
    'thankyou.html',
    'js/indonesian-voice.js',
    'js/report-sync.js',
    'css/main.css',
    'icons/favicon-96x96.png',
    'icons/favicon.svg',
    'site.webmanifest'
];

self.addEventListener('install', event => {
    event.waitUntil(
        caches.open(CACHE_NAME)
            .then(cache => cache.addAll(urlsToCache))
    );
});

self.addEventListener('activate', event => {
    event.waitUntil(
        caches.keys().then(cacheNames => Promise.all(
            cacheNames.map(cacheName => cacheName.startsWith('dukops-') && cacheName !== CACHE_NAME ? caches.delete(cacheName) : Promise.resolve())
        )).then(() => self.clients.claim())
    );
});

self.addEventListener('message', event => {
    if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', event => {
    const request = event.request;
    const url = new URL(request.url);
    if (url.origin !== self.location.origin || request.method !== 'GET') return;

    // Try the network first for page navigations so users receive the latest
    // index.html / aktivasi.html; fall back to the cached page when offline.
    if (request.mode === 'navigate') {
        event.respondWith((async () => {
            try {
                const response = await fetch(request);
                if (response && response.ok) {
                    const cache = await caches.open(CACHE_NAME);
                    await cache.put(request, response.clone());
                }
                return response;
            } catch (error) {
                const cached = await caches.match(request) || await caches.match('index.html');
                if (cached) return cached;
                return new Response('Anda sedang offline. Hubungkan perangkat ke internet lalu coba lagi.', {
                    status: 503,
                    headers: { 'Content-Type': 'text/plain; charset=utf-8' }
                });
            }
        })());
        return;
    }

    // Cache-first for static assets, with a network fallback and cache update.
    event.respondWith((async () => {
        const cached = await caches.match(request);
        if (cached) return cached;
        try {
            const response = await fetch(request);
            if (response && response.ok) {
                const cache = await caches.open(CACHE_NAME);
                await cache.put(request, response.clone());
            }
            return response;
        } catch (error) {
            return new Response('', { status: 503, statusText: 'Service Unavailable' });
        }
    })());
});