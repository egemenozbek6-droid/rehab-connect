// Uygulamanın "yüklenebilir" olması için gereken en küçük service worker.
// Bilerek önbellek (offline) tutmaz: böylece yeni sürüm yayınlanınca eski ekran takılı kalmaz.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()))
self.addEventListener('fetch', () => {})
