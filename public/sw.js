// Uygulamanın "yüklenebilir" olması ve anlık bildirim alabilmesi için gereken en küçük service worker.
// Bilerek önbellek (offline) tutmaz: böylece yeni sürüm yayınlanınca eski ekran takılı kalmaz.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()))
self.addEventListener('fetch', () => {})

// Anlık bildirim (Web Push). İçerik bilerek genel tutulur: çocuğun adı veya mesaj metni bildirimde yer almaz.
self.addEventListener('push', event => {
  let data = {}
  try { data = event.data ? event.data.json() : {} } catch { data = { body: event.data ? event.data.text() : '' } }
  const title = data.title || 'Adım Adım'
  event.waitUntil(self.registration.showNotification(title, {
    body: data.body || '',
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    tag: data.tag || undefined,
    renotify: !!data.tag,
    data: { url: data.url || '/' },
  }))
})

self.addEventListener('notificationclick', event => {
  event.notification.close()
  const url = (event.notification.data && event.notification.data.url) || '/'
  event.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    for (const client of all) {
      if ('focus' in client) {
        await client.focus()
        // Açık pencereyi yalnızca öne almak yetmez; ilgili sekmeye yönlendir.
        try { client.postMessage({ type: 'notification-click', url }) } catch { /* eski istemci */ }
        return
      }
    }
    await self.clients.openWindow(url)
  })())
})
