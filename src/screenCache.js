// Tiny in-memory cache for screen data. It lives at module level, so it
// survives a screen unmounting when you switch tabs: coming back shows the
// last data instantly instead of reloading, and the screen only re-fetches
// (quietly, in the background) once the data is older than STALE_MS.
// Chats deliberately doesn't use this — it needs to stay live.
//
// Keys should start with the user's id so one person's data is never shown to
// another after signing out and in.

const store = new Map()

export const STALE_MS = 30000

// -> { data, at } or null
export function cacheGet(key) {
  return store.get(key) || null
}

// Save freshly fetched data (stamps it with the current time).
export function cacheSet(key, data) {
  store.set(key, { data, at: Date.now() })
}

// Save a local edit (a like, a deleted post) WITHOUT making the data look
// fresher than it is. Only updates an entry that already exists.
export function cacheUpdate(key, data) {
  const entry = store.get(key)
  if (entry) store.set(key, { data, at: entry.at })
}

export function isStale(entry, ms = STALE_MS) {
  return !entry || Date.now() - entry.at > ms
}

// Optional: call on sign-out to drop everything.
export function clearCache() {
  store.clear()
}
