// Tiny cache for screen data, held in memory and copied to IndexedDB so it
// survives closing the app. In memory it lives at module level, so it
// survives a screen unmounting when you switch tabs: coming back shows the
// last data instantly instead of reloading, and the screen only re-fetches
// (quietly, in the background) once the data is older than STALE_MS.
// Chats deliberately doesn't use this — it needs to stay live.
//
// Keys should start with the user's id so one person's data is never shown to
// another after signing out and in.

const store = new Map()

export const STALE_MS = 30000

// ── Saved copy on the phone ─────────────────────────────────────────
// Every failure is ignored: without storage the cache is just in memory.
const db = new Promise((resolve) => {
  try {
    const open = indexedDB.open('polynet-screens', 1)
    open.onupgradeneeded = () => open.result.createObjectStore('screens')
    open.onsuccess = () => resolve(open.result)
    open.onerror = () => resolve(null)
  } catch { resolve(null) }
})

function save(action) {
  db.then((d) => {
    if (d) action(d.transaction('screens', 'readwrite').objectStore('screens'))
  }).catch(() => {})
}

// Resolves once the saved copy is back in memory (or after 1.5s at most).
export const cacheReady = Promise.race([
  db.then((d) => d && new Promise((resolve) => {
    const req = d.transaction('screens').objectStore('screens').openCursor()
    req.onsuccess = () => {
      const c = req.result
      if (!c) return resolve()
      if (!store.has(c.key)) store.set(c.key, c.value)
      c.continue()
    }
    req.onerror = () => resolve()
  })).catch(() => {}),
  new Promise((resolve) => setTimeout(resolve, 1500)),
])

function put(key, entry) {
  store.set(key, entry)
  save((s) => s.put(entry, key))
}

// -> { data, at } or null
export function cacheGet(key) {
  return store.get(key) || null
}

// Save freshly fetched data (stamps it with the current time).
export function cacheSet(key, data) {
  put(key, { data, at: Date.now() })
}

// Save a local edit (a like, a deleted post) WITHOUT making the data look
// fresher than it is. Only updates an entry that already exists.
export function cacheUpdate(key, data) {
  const entry = store.get(key)
  if (entry) put(key, { data, at: entry.at })
}

export function isStale(entry, ms = STALE_MS) {
  return !entry || Date.now() - entry.at > ms
}

// Optional: call on sign-out to drop everything.
export function clearCache() {
  store.clear()
  save((s) => s.clear())
}
