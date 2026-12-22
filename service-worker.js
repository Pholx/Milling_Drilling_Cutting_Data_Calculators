// =================================================================
// SERVICE WORKER - Cutting Data PRO
// Manages offline caching of all application resources.
//
// IMPORTANT: All paths are relative to the service worker location
// (the application root), ensuring compatibility locally, on GitHub
// Pages, and on custom domains without changes.
//
// When updating any file in the app, bump CACHE_NAME (e.g., v1.48.0)
// so old user caches are cleaned up and replaced.
//
// Set DEBUG = true to view logs in DevTools -> Application ->
// Service Workers (requires tab reload).
// =================================================================

const DEBUG = false;

const log   = (...args) => { if (DEBUG) console.log('[SW]', ...args); };
const warn  = (...args) => { if (DEBUG) console.warn('[SW]', ...args); };
const error = (...args) => console.error('[SW]', ...args); // Errors are always logged

// Bumped cache version (v1.53.0 - Add independent Theoretical Max Feed (Edge Limit) across all 10 calculators)
const CACHE_NAME = 'cutting-data-pro-cache-v1.53.0';

// List of all files cached on install (App Shell).
// All paths are relative to this file's location.
const urlsToCache = [
    // Root files (start page, manifest, icons)
    './',
    './index.html',
    './manifest.json',
    './icon-192.png',
    './icon-512.png',

    // Shared CSS and JS
    './kalkylatorer/style.css',
    './kalkylatorer/theme.js',

    // Calculators (HTML - exact casing matching folder contents)
    './kalkylatorer/Face_Milling_Data_Calculator-Pro.html',
    './kalkylatorer/Drilling_Data_Calculator-Pro.html',
    './kalkylatorer/Reaming_Data_Calculator-Pro.html',
    './kalkylatorer/Milling_Data_Calculator-Pro.html',
    './kalkylatorer/Bull-Nose_Milling_Data_Calculator-Pro.html',
    './kalkylatorer/Ball-Nose_3D_Data_Calculator-Pro.html',
    './kalkylatorer/Chamfer_Data_Calculator-Pro.html',
    './kalkylatorer/Helical-Chamfer_Data_Calculator-Pro.html',
    './kalkylatorer/T-slot_Milling_Data_Calculator-Pro.html',
    './kalkylatorer/Slitting-cutter_Data_Calculator-Pro.html',

    // Calculators (Data/Logic)
    './kalkylatorer/face_milling_tool_data.js',
    './kalkylatorer/drilling_tool_data.js',
    './kalkylatorer/reaming_tool_data.js',
    './kalkylatorer/milling_tool_data.js',
    './kalkylatorer/bull-nose_milling_tool_data.js',
    './kalkylatorer/ball-nose_3d_tool_data.js',
    './kalkylatorer/chamfer_tool_data.js',
    './kalkylatorer/helical-chamfer_tool_data.js',
    './kalkylatorer/t-slot_milling_tool_data.js',
    './kalkylatorer/slitting-cutter_tool_data.js'
];

// =================================================================
// 1. INSTALL
// =================================================================
self.addEventListener('install', event => {
    event.waitUntil(
        caches.open(CACHE_NAME)
            .then(cache => {
                log('Caching app shell:', CACHE_NAME);

                const requests = urlsToCache.map(url =>
                    cache.add(new Request(url, { cache: 'reload' }))
                );

                return Promise.allSettled(requests);
            })
            .then(results => {
                const failed = results
                    .map((result, index) => ({ result, url: urlsToCache[index] }))
                    .filter(item => item.result.status === 'rejected');

                if (failed.length > 0) {
                    warn('Failed to cache the following resources:');
                    failed.forEach(item => {
                        warn('  -', item.url, '->', item.result.reason);
                    });
                } else {
                    log('All resources cached successfully.');
                }

                return self.skipWaiting();
            })
            .catch(err => {
                error('Unexpected error during install:', err);
            })
    );
});

// =================================================================
// 2. ACTIVATE
// =================================================================
self.addEventListener('activate', event => {
    event.waitUntil(
        caches.keys()
            .then(cacheNames => {
                return Promise.all(
                    cacheNames.map(cacheName => {
                        if (cacheName !== CACHE_NAME) {
                            log('Deleting old cache:', cacheName);
                            return caches.delete(cacheName);
                        }
                    })
                );
            })
            .then(() => {
                return self.clients.claim();
            })
    );
});

// =================================================================
// 3. FETCH
// =================================================================
self.addEventListener('fetch', event => {
    if (event.request.method !== 'GET') return;

    const requestUrl = new URL(event.request.url);
    if (requestUrl.origin !== self.location.origin) return;

    event.respondWith(
        caches.match(event.request)
            .then(cachedResponse => {
                if (cachedResponse) {
                    return cachedResponse;
                }

                return fetch(event.request)
                    .then(networkResponse => {
                        if (networkResponse && networkResponse.status === 200) {
                            const responseToCache = networkResponse.clone();
                            caches.open(CACHE_NAME).then(cache => {
                                cache.put(event.request, responseToCache);
                            });
                        }
                        return networkResponse;
                    })
                    .catch(() => {
                        if (event.request.mode === 'navigate') {
                            return caches.match('./index.html');
                        }
                        return Response.error();
                    });
            })
    );
});
