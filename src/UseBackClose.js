import { useEffect, useRef } from 'react'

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
 * - While the stack is not empty, exactly one extra history entry (a
 *   "sentinel") sits on top of the browser history.
 * - Back pops the sentinel. We then close ONLY the newest layer. If other
 *   layers are still open, a fresh sentinel is pushed so the next back press
 *   closes the next one.
 * - If a layer is closed by the app itself (X button, tapping outside, Cancel),
 *   it simply leaves the stack. When the stack becomes empty, the unused
 *   sentinel is removed with history.back() (its popstate is ignored), so no
 *   phantom "dead" back presses build up.
 * - Changes are reconciled one tick later, so closing one layer and opening
 *   another in the same moment (e.g. sheet -> next sheet) causes no history
 *   churn.
 *
 * In the installed Android app, enableExitGuard() (called from main.jsx) also
 * asks for a second back press before the app closes.
 *
 * `key` is only a label for debugging.
 */

const stack = []            // open layers, oldest first: { key, close }
let sentinelPushed = false  // is our extra history entry currently on top?
let ignorePops = 0          // popstates caused by our own history.back()
let reconcileTimer = null
let listening = false

// ---- "Press back again to exit" (installed Android app only) -----------------
// History while armed: [root] [guard] [sentinel, only while a layer is open].
// Back on Home pops the guard and shows a hint. A second back within
// EXIT_WINDOW_MS has nothing left to pop, so Android closes the app. Otherwise
// the guard is put back.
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
  if (!guardEnabled || guardPushed || sentinelPushed) return
  // Chrome skips history entries added before the person has touched the page.
  if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return
  try {
    window.history.replaceState({ ...window.history.state, polynetRoot: true }, '')
    window.history.pushState({ polynetExitGuard: true }, '')
    guardPushed = true
    endExitWindow()
  } catch (e) { /* history not available */ }
}

export function enableExitGuard() {
  if (guardEnabled || typeof window === 'undefined' || !isInstalledAndroid()) return
  guardEnabled = true
  // After a reload the entries are still there: don't add them twice.
  const state = window.history.state
  sentinelPushed = !!state?.polynetBackLayer
  guardPushed = !!(state?.polynetExitGuard || state?.guarded)
  ensureListener()
  for (const type of ['pointerup', 'touchend', 'keydown']) {
    window.addEventListener(type, armGuard, true)
  }
  if (sentinelPushed) schedule(100) // drop it if nothing reopens a layer
}

function pushSentinel() {
  armGuard() // the guard must sit underneath the sentinel
  try {
    window.history.pushState({ polynetBackLayer: true, guarded: guardPushed }, '')
    sentinelPushed = true
  } catch (e) { /* history not available: back button just won't close layers */ }
}

// While any popup/sheet/viewer is open, freeze the page scrolling behind it
// (see the [data-layer-open] rule in App.jsx). This stops the page underneath
// from scrolling or flickering while you scroll inside a sheet.
// 'feed-comments' is an inline section inside the feed, not an overlay, so the feed must keep scrolling.
const NON_OVERLAY_KEYS = ['home-tab', 'skill-results', 'feed-comments']
function applyScrollLock() {
  if (typeof document === 'undefined') return
  const locked = stack.some(l => !NON_OVERLAY_KEYS.includes(l.key))
  document.documentElement.toggleAttribute('data-layer-open', locked)
}

function reconcile() {
  reconcileTimer = null
  applyScrollLock()
  // A history.back() of ours is still in flight; wait for it to land first.
  if (ignorePops > 0) { schedule(40); return }
  if (stack.length > 0 && !sentinelPushed) {
    pushSentinel()
  } else if (stack.length === 0 && sentinelPushed) {
    sentinelPushed = false
    ignorePops++
    try { window.history.back() } catch (e) { ignorePops = 0 }
  } else if (stack.length === 0 && exitTimer === null) {
    armGuard()
  }
}

function schedule(delay = 0) {
  applyScrollLock()
  if (reconcileTimer !== null) return
  reconcileTimer = setTimeout(reconcile, delay)
}

function onPopState(event) {
  if (ignorePops > 0) { ignorePops--; schedule(); return }
  if (sentinelPushed) {
    sentinelPushed = false
    const top = stack.pop()     // newest layer only
    if (top) top.close()
    if (stack.length > 0) pushSentinel() // more layers open: arm the next back press
    else schedule()
    return
  }
  // Back on Home with nothing open: the guard has just been popped.
  if (guardPushed && event.state?.polynetRoot) {
    guardPushed = false
    showToast()
    exitTimer = setTimeout(() => { endExitWindow(); armGuard() }, EXIT_WINDOW_MS)
  }
}

function ensureListener() {
  if (listening || typeof window === 'undefined') return
  window.addEventListener('popstate', onPopState)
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
