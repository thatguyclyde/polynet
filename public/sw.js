// PolyNet service worker.
//
// 1) Installability: a service worker that handles `fetch` is what Chrome and
//    Android need before "Add to Home Screen" gives a proper standalone app
//    instead of a browser shortcut. It caches nothing and passes every request
//    straight to the network, so it can never serve stale app files.
// 2) Lock-screen notifications: shows the alerts sent by the send-push
//    function, even when PolyNet is closed, and opens the app when tapped.

self.addEventListener('install', () => {
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim())
})

self.addEventListener('fetch', (event) => {
  event.respondWith(fetch(event.request))
})

// One push handler only. (Two of them would show every alert twice.)
self.addEventListener('push', (event) => {
  let data = {}
  try {
    data = event.data ? event.data.json() : {}
  } catch (e) {
    data = { body: event.data ? event.data.text() : '' }
  }

  const title = data.title || 'PolyNet'
  const options = {
    body: data.body || data.message || 'You have a new notification',
    icon: '/icons/icon-192.png',
    badge: '/icons/badge-96.png', // small white silhouette for the Android status bar
    tag: data.tag || 'polynet-notification', // same tag replaces the earlier alert instead of piling up
    data: { url: data.url || '/' },
  }
  event.waitUntil(self.registration.showNotification(title, options))
})

// Tapping an alert brings an open PolyNet window to the front, or opens one.
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = (event.notification.data && event.notification.data.url) || '/'

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (clientList) => {
      const open = clientList.find((client) => 'focus' in client)
      if (open) {
        await open.focus()
        return
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(url)
      }
    })
  )
})
