// PolyNet service worker.
//
// 1) Opening offline: keeps a copy of the app's own files (never your data or
//    anything from Supabase), so PolyNet still starts without a connection.
//    Online, the newest version is always used first.
// 2) Lock-screen notifications: shows the alerts sent by the send-push
//    function, even when PolyNet is closed, and opens the app when tapped.

const CACHE = 'polynet-shell-v1'
const EXTRAS = ['/manifest.json', '/icons/icon-192.png', '/icons/maskable-icon-512-v3.png', '/icons/badge-96.png', '/icons/favicon.svg']

// Saves every file of the current version. The page itself is saved last, so a
// half-finished download never leaves a copy that can't start.
async function saveApp() {
  const listRes = await fetch('/asset-list.json', { cache: 'no-store' })
  if (!listRes.ok) return
  const files = (await listRes.json()).map((f) => '/' + f).filter((f) => f.startsWith('/assets/'))
  const cache = await caches.open(CACHE)
  const have = new Set((await cache.keys()).map((r) => new URL(r.url).pathname))
  await cache.addAll(files.filter((f) => !have.has(f)))
  const page = await fetch('/index.html', { cache: 'no-store' })
  if (!page.ok) return
  await cache.put('/index.html', page)
  // Extras are nice to have: one missing icon mustn't stop anything.
  await Promise.all(EXTRAS.map((f) => cache.add(f).catch(() => {})))
  // Throw away files from older versions.
  const keep = new Set(files)
  for (const request of await cache.keys()) {
    const path = new URL(request.url).pathname
    if (path.startsWith('/assets/') && !keep.has(path)) await cache.delete(request)
  }
}

self.addEventListener('install', (event) => {
  self.skipWaiting()
  event.waitUntil(saveApp().catch(() => {}))
})

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim())
})

// The page: network first, saved copy if there's no connection or it takes
// more than 6 seconds.
async function openPage(request) {
  const saved = await caches.match('/index.html')
  if (!saved) return fetch(request)
  const network = fetch(request).then((res) => (res.ok ? res : saved.clone()))
  const slow = new Promise((resolve) => setTimeout(() => resolve(saved.clone()), 6000))
  return Promise.race([network, slow]).catch(() => saved)
}

// App files have a new name whenever they change, so a saved one is never stale.
async function appFile(request) {
  const saved = await caches.match(request)
  if (saved) return saved
  const res = await fetch(request)
  if (res.ok) {
    const cache = await caches.open(CACHE)
    await cache.put(request, res.clone())
  }
  return res
}

async function fontFile(request) {
  const cache = await caches.open('polynet-fonts')
  const saved = await cache.match(request)
  if (saved) return saved
  const res = await fetch(request)
  if (res.ok || res.type === 'opaque') await cache.put(request, res.clone()).catch(() => {})
  return res
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  const url = new URL(request.url)
  // Fonts are kept once loaded, so the logo keeps its look offline.
  if (request.method === 'GET' && (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com')) {
    event.respondWith(fontFile(request))
    return
  }
  // Supabase and uploads go straight to the network, untouched.
  if (request.method !== 'GET' || url.origin !== self.location.origin) return

  if (request.mode === 'navigate') {
    event.respondWith(openPage(request))
    event.waitUntil(saveApp().catch(() => {}))
  } else if (url.pathname.startsWith('/assets/')) {
    event.respondWith(appFile(request))
  } else if (EXTRAS.includes(url.pathname)) {
    event.respondWith(fetch(request).catch(async () => (await caches.match(url.pathname)) || Response.error()))
  }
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
