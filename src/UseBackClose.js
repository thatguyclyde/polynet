import { useEffect, useRef, useSyncExternalStore } from 'react'

/**
 * useBackClose
 * ------------
 * Makes the phone's back button close the top-most open layer (popup, sheet,
 * full-screen viewer, profile drawer, open chat, ...) instead of leaving the
 * screen you are on.
 *
 * One hook call per independently-closable layer:
 *
 *   useBackClose(showProfile, () => setShowProfile(false), 'profile')
 *
 * How it works (all layers share ONE tracker, so they cooperate):
 * - Every open layer is added to a shared stack, oldest first.
 * - Each layer gets its own history entry, numbered by depth.
 * - Back pops one entry, and we close the layers above the new depth.
 * - If the app closes a layer itself (X button, Cancel), we remove its unused
 *   entry with history.go(), and ignore the popstate that causes.
 * - Entries are only added right after a tap or key press. Chrome on Android
 *   skips entries added without one, which made back work only sometimes.
 *   So we never add entries from a timer or while handling a back press.
 *
 * In the installed Android app, enableExitGuard() (called from main.jsx) also
 * asks for a second back press before the app closes.
 *
 * `key` is only a label for debugging.
 */

const stack = []            // open layers, oldest first: { key, close }
let depth = 0               // how many layer entries are in history
let ignorePops = 0          // popstates caused by our own history.go()
let reconcileTimer = null
let listening = false

// True only just after a tap or key press (always true on older browsers).
const canPush = () => !navigator.userActivation || navigator.userActivation.isActive

// ---- "Press back again to exit" (installed Android app only) -----------------
// History while armed: [root] [guard] [one entry per open layer].
// Back on Home pops the guard and shows a hint. A second back within
// EXIT_WINDOW_MS has nothing left to pop, so Android closes the app. The guard
// is put back at the next tap.
const EXIT_WINDOW_MS = 2000
let guardEnabled = false
let guardPushed = false
let exitTimer = null
let toast = null

function isInstalledAndroid() {
  return /android/i.test(navigator.userAgent) &&
    ['standalone', 'fullscreen', 'minimal-ui'].some(
      (m) => window.matchMedia(`(display-mode: ${m})`).matches)
}

function showToast() {
  toast = document.createElement('div')
  toast.setAttribute('role', 'status')
  toast.textContent = 'Press back again to exit'
  toast.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);' +
    'bottom:calc(76px + env(safe-area-inset-bottom,0px));z-index:10000;' +
    'background:rgba(24,18,36,0.94);color:#fff;font:600 13px -apple-system,Roboto,sans-serif;' +
    'padding:9px 16px;border-radius:999px;white-space:nowrap;pointer-events:none;' +
    'box-shadow:0 4px 16px rgba(0,0,0,0.25)'
  document.body.appendChild(toast)
}

function endExitWindow() {
  clearTimeout(exitTimer)
  exitTimer = null
  if (toast) toast.remove()
  toast = null
}

function armGuard() {
  if (!guardEnabled || guardPushed || depth > 0 || !canPush()) return
  try {
    window.history.replaceState({ ...window.history.state, polynetRoot: true, polynetDepth: undefined }, '')
    window.history.pushState({ polynetDepth: 0, guarded: true }, '')
    guardPushed = true
    endExitWindow()
  } catch (e) { /* history not available */ }
}

// Adds a history entry for every open layer that doesn't have one yet.
function pushLayers() {
  if (!canPush()) return // the next tap will try again
  armGuard() // the guard must sit underneath
  try {
    if (depth === 0 && window.history.state?.polynetDepth === undefined) {
      window.history.replaceState({ ...window.history.state, polynetDepth: 0 }, '')
    }
    while (depth < stack.length) {
      window.history.pushState({ polynetDepth: depth + 1, guarded: guardPushed }, '')
      depth++
    }
  } catch (e) { /* history not available: back button just won't close layers */ }
}

function onGesture() {
  if (stack.length > depth) pushLayers()
  else armGuard()
}

export function enableExitGuard() {
  if (guardEnabled || typeof window === 'undefined' || !isInstalledAndroid()) return
  guardEnabled = true
  // After a reload the entries are still there: don't add them twice.
  const state = window.history.state
  depth = state?.polynetDepth || 0
  guardPushed = !!state?.guarded
  ensureListener()
  if (depth > 0) schedule(100) // drop them if nothing reopens a layer
}

// While any popup/sheet/viewer is open, freeze the page scrolling behind it
// (see the [data-layer-open] rule in App.jsx). This stops the page underneath
// from scrolling or flickering while you scroll inside a sheet.
// 'feed-comments' is an inline section inside the feed, and 'mart-listing' is a full page of its own
// (the listing details), so neither may freeze scrolling.
const NON_OVERLAY_KEYS = ['home-tab', 'skill-results', 'feed-comments', 'mart-listing']
function applyScrollLock() {
  if (typeof document === 'undefined') return
  const locked = stack.some(l => !NON_OVERLAY_KEYS.includes(l.key))
  document.documentElement.toggleAttribute('data-layer-open', locked)
}

function reconcile() {
  reconcileTimer = null
  applyScrollLock()
  // A history.go() of ours is still in flight; wait for it to land first.
  if (ignorePops > 0) { schedule(40); return }
  if (stack.length > depth) {
    pushLayers()
  } else if (stack.length < depth) {
    const extra = depth - stack.length
    depth = stack.length
    ignorePops++
    try { window.history.go(-extra) } catch (e) { ignorePops = 0 }
  }
}

const watchers = new Set()
const subscribe = (fn) => { watchers.add(fn); return () => watchers.delete(fn) }
const somethingOpen = () => stack.some(l => l.key !== 'home-tab')

// True while anything is open on top of a main tab screen.
export function useSomethingOpen() {
  return useSyncExternalStore(subscribe, somethingOpen, () => false)
}

function schedule(delay = 0) {
  applyScrollLock()
  watchers.forEach(fn => fn())
  if (reconcileTimer !== null) return
  reconcileTimer = setTimeout(reconcile, delay)
}

function onPopState(event) {
  if (ignorePops > 0) { ignorePops--; schedule(); return }
  // Back on Home with nothing open: the guard has just been popped.
  if (guardPushed && event.state?.polynetRoot && event.state.polynetDepth === undefined) {
    guardPushed = false
    depth = 0
    stack.splice(0).reverse().forEach(l => l.close())
    showToast()
    exitTimer = setTimeout(endExitWindow, EXIT_WINDOW_MS)
    return
  }
  const to = event.state?.polynetDepth
  if (to === undefined) return // not one of our entries (e.g. a #post- link)
  if (to < depth) {
    depth = to
    while (stack.length > to) stack.pop().close() // newest first
  } else {
    depth = to // moved forward: the extra entries get trimmed
  }
  schedule()
}

function ensureListener() {
  if (listening || typeof window === 'undefined') return
  window.addEventListener('popstate', onPopState)
  for (const type of ['pointerup', 'touchend', 'keydown']) {
    window.addEventListener(type, onGesture, true)
  }
  listening = true
}

export function useBackClose(isOpen, onClose, key = 'layer') {
  const closeRef = useRef(onClose)
  closeRef.current = onClose // always call the latest onClose

  useEffect(() => {
    if (!isOpen) return
    ensureListener()
    const entry = { key, close: () => closeRef.current && closeRef.current() }
    stack.push(entry)
    schedule()
    return () => {
      const i = stack.indexOf(entry)
      if (i !== -1) stack.splice(i, 1)
      schedule()
    }
  }, [isOpen, key])
}

export default useBackClose
