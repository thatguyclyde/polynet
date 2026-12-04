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
 * `key` is only a label for debugging.
 */

const stack = []            // open layers, oldest first: { key, close }
let sentinelPushed = false  // is our extra history entry currently on top?
let ignorePops = 0          // popstates caused by our own history.back()
let reconcileTimer = null
let listening = false

function pushSentinel() {
  try {
    window.history.pushState({ polynetBackLayer: true }, '')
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
  }
}

function schedule(delay = 0) {
  applyScrollLock()
  if (reconcileTimer !== null) return
  reconcileTimer = setTimeout(reconcile, delay)
}

function onPopState() {
  if (ignorePops > 0) { ignorePops--; return }
  if (!sentinelPushed) return // ordinary navigation, nothing of ours to do
  sentinelPushed = false
  const top = stack.pop()     // newest layer only
  if (top) top.close()
  if (stack.length > 0) pushSentinel() // more layers open: arm the next back press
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
