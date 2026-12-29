const CACHE_NAME = 'paie-mali-v1';
const URLS_TO_CACHE = [
    '/',
    '/landing.html',
    '/auth.html',
    '/app.html',
    'https://cdn.tailwindcss.com'
];

// Installation : mise en cache individuelle (ne bloque pas si un fichier échoue)
self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME).then(async (cache) => {
            for (const url of URLS_TO_CACHE) {
                try {
                    await cache.add(url);
                } catch (err) {
                    console.warn(`⚠️ Impossible de mettre en cache : ${url}`, err);
                }
            }
        })
    );
    self.skipWaiting();
});

// Activation : suppression des anciens caches
self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys().then((keys) =>
            Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k)))
        )
    );
    self.clients.claim();
});

// Interception des requêtes : réseau d'abord, cache en secours
self.addEventListener('fetch', (event) => {
    // Ne pas mettre en cache les requêtes API (POST, PATCH, etc.)
    if (event.request.method !== 'GET' || event.request.url.includes('/api/')) {
        return;
    }

    event.respondWith(
        fetch(event.request)
            .then((response) => {
                // Mettre à jour le cache avec la nouvelle réponse
                const clone = response.clone();
                caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
                return response;
            })
            .catch(() => caches.match(event.request))
    );
});