import { useState, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { motion, AnimatePresence } from 'framer-motion'
import { usePushNotifications } from './usePushNotifications'
import { useBackClose } from './UseBackClose'

// A pop-up in the middle of the screen that asks to turn on notifications, so
// people never have to dig through Settings. It shows the first time someone
// reaches the app, and again if they still haven't turned notifications on.
// Tapping "Turn on" is what triggers the real browser prompt (browsers only
// allow that after a tap, and a "Block" there can't be undone from inside the
// app — so we ask nicely first).
//
// Shows only when notifications can actually work on this device and aren't
// on yet. "Not now" hides it; it comes back once, 3 days later, then stops.
const RETRY_AFTER_MS = 3 * 24 * 60 * 60 * 1000
const MAX_DISMISSALS = 2
const SHOW_DELAY_MS = 900 // a beat after the screen settles, so it doesn't jump in

function readState(uid) {
  try { return JSON.parse(localStorage.getItem(`polynet_push_prompt:${uid}`)) || { count: 0, ts: 0 } }
  catch { return { count: 0, ts: 0 } }
}
function writeState(uid, state) {
  try { localStorage.setItem(`polynet_push_prompt:${uid}`, JSON.stringify(state)) } catch {}
}

export default function PushPrompt({ session }) {
  const uid = session?.user?.id
  const { supported, ready, permission, isSubscribed, subscribing, subscribe } = usePushNotifications(session)
  const [hidden, setHidden] = useState(() => {
    if (!uid) return true
    const s = readState(uid)
    if (s.count === 0) return false
    if (s.count >= MAX_DISMISSALS) return true
    return Date.now() - s.ts < RETRY_AFTER_MS
  })
  const [delayDone, setDelayDone] = useState(false)
  const [failure, setFailure] = useState('')
  useEffect(() => {
    const t = setTimeout(() => setDelayDone(true), SHOW_DELAY_MS)
    return () => clearTimeout(t)
  }, [])

  const visible = delayDone && !hidden && !!uid && supported && ready && !isSubscribed && permission !== 'denied'

  function dismiss() {
    const s = readState(uid)
    writeState(uid, { count: s.count + 1, ts: Date.now() })
    setHidden(true)
  }

  // Phone back button closes the pop-up like "Not now".
  useBackClose(visible, dismiss, 'push-prompt')

  async function turnOn() {
    setFailure('')
    try {
      const result = await subscribe()
      if (result?.ok) { setHidden(true); return }
      if (result?.reason === 'denied') { setHidden(true); return }
      setFailure(result?.reason === 'misconfigured'
        ? 'Notifications are not configured yet. Please try again later.'
        : 'Could not save your notification settings. Check your connection and try again.')
    } catch (e) {
      console.warn('[push] could not subscribe:', e?.message || e)
      setFailure('Could not turn on notifications. Check your connection and try again.')
    }
  }

  if (typeof document === 'undefined') return null

  // Rendered straight into the page body so it always sits in the middle of
  // the screen, above everything, whatever tab or scroll area it was mounted in.
  return createPortal(
    <AnimatePresence>
      {visible && (
        <motion.div
          key="push-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          style={{
            position: 'fixed', inset: 0, zIndex: 500, background: 'rgba(0,0,0,0.5)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '24px',
            touchAction: 'none',
          }}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="Turn on notifications"
            initial={{ opacity: 0, scale: 0.92, y: 14 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 8 }}
            transition={{ type: 'spring', stiffness: 320, damping: 28 }}
            style={{
              width: '100%', maxWidth: '340px', boxSizing: 'border-box',
              background: 'var(--card-bg)', borderRadius: '24px', padding: '26px 22px 18px',
              textAlign: 'center', boxShadow: '0 20px 50px rgba(0,0,0,0.35)',
              fontFamily: '-apple-system, BlinkMacSystemFont, sans-serif',
            }}
          >
            <div style={{
              width: '60px', height: '60px', borderRadius: '50%', margin: '0 auto 14px',
              background: 'linear-gradient(135deg, #7C3AED 0%, #A855F7 55%, #EC4899 100%)', color: '#fff',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              boxShadow: '0 8px 20px rgba(124,58,237,0.4)',
            }}>
              <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M15 17h5l-1.4-1.4A2 2 0 0 1 18 14.2V11a6 6 0 1 0-12 0v3.2a2 2 0 0 1-.6 1.4L4 17h5" />
                <path d="M10 21a2 2 0 0 0 4 0" />
              </svg>
            </div>

            <h3 style={{ margin: '0 0 8px', fontSize: '18px', fontWeight: 800, color: 'var(--text-strong)' }}>
              Turn on notifications
            </h3>
            <p role={failure ? 'alert' : undefined} style={{ margin: '0 0 20px', fontSize: '13.5px', lineHeight: 1.5, color: failure ? 'var(--danger, #dc2626)' : 'var(--text-muted)' }}>
              {failure || 'Get alerts for new messages, likes and comments, even when PolyNet is closed.'}
            </p>

            <button
              onClick={turnOn}
              disabled={subscribing}
              style={{
                width: '100%', padding: '14px', borderRadius: '14px', border: 'none',
                background: 'var(--app-accent)', color: '#fff', fontWeight: 700, fontSize: '14.5px',
                cursor: subscribing ? 'default' : 'pointer', opacity: subscribing ? 0.7 : 1,
              }}
            >
              {subscribing ? 'Turning on…' : 'Turn on'}
            </button>
            <button
              onClick={dismiss}
              style={{
                width: '100%', marginTop: '6px', padding: '12px', border: 'none', background: 'transparent',
                color: 'var(--text-muted)', fontWeight: 700, fontSize: '13.5px', cursor: 'pointer',
              }}
            >
              Not now
            </button>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  )
}
