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
  event.waitUntil(showPush(data))
})

async function showPush(raw) {
  // The sender may wrap the notification row ({ record: {...} }) or send it
  // flat, and the text may be called body, message or content. Accept all.
  const data = Object.assign({}, raw && (raw.record || raw.notification || raw.payload), raw)
  const text = data.body || data.message || data.content || data.text || ''
  const type = data.type || 'general'
  const isChat = type === 'message' || type === 'listing_message'
  const tag = data.tag || 'polynet-' + type
  const name = data.actor_name || 'Someone'
  const defaultTitles = {
    message: name !== 'Someone' ? name : 'New message',
    listing_message: name !== 'Someone' ? name : 'New message about your listing',
    like: 'New like',
    comment: 'New comment',
  }
  let title = data.title && data.title !== 'PolyNet' ? data.title : (defaultTitles[type] || 'PolyNet')
  let count = 1

  // Several chat alerts in a row become one: "3 new messages from Tendai"
  // instead of three separate pop-ups. Nothing is stored; the count rides
  // on the notification that is already showing.
  if (isChat) {
    const existing = await self.registration.getNotifications({ tag })
    if (existing.length > 0) {
      count = ((existing[0].data && existing[0].data.count) || 1) + 1
    }
    if (count > 1) {
      title = type === 'message'
        ? count + ' new messages from ' + name
        : count + ' new messages about your listing'
    }
  }

  const options = {
    body: text || 'Open PolyNet to see what\'s new',
    icon: '/icons/icon-192.png',
    badge: '/icons/badge-96.png', // small white silhouette for the Android status bar
    tag, // same tag replaces the earlier alert instead of piling up
    renotify: isChat, // still buzz when a new message replaces the old alert
    vibrate: isChat ? [120, 60, 120] : [80],
    timestamp: Date.now(),
    data: { url: data.url || '/', count, type },
    // No action buttons on purpose: people open PolyNet to read and reply.
  }
  return self.registration.showNotification(title, options)
}

// Tapping an alert opens PolyNet on the right page: it reuses an open
// window if there is one, or opens a new one.
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = (event.notification.data && event.notification.data.url) || '/'

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (clientList) => {
      const open = clientList.find((client) => 'focus' in client)
      if (open) {
        await open.focus()
        try {
          if ('navigate' in open) await open.navigate(url)
        } catch (e) {
          // if navigating fails, the window is still brought to the front
        }
        return
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(url)
      }
    })
  )
})
