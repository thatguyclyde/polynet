import { useState } from 'react'
import { usePushNotifications } from './usePushNotifications'

// A friendly one-tap card that asks to turn on notifications, so people don't
// have to dig through Settings. Tapping "Turn on" is what triggers the real
// browser prompt (browsers only allow that after a tap, and a "Block" there
// can't be undone from inside the app — so we ask nicely first).
//
// Shows only when notifications can actually work on this device and aren't
// on yet. "Not now" hides it; it comes back once, 3 days later, then stops.
const RETRY_AFTER_MS = 3 * 24 * 60 * 60 * 1000
const MAX_DISMISSALS = 2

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

  if (hidden || !uid || !supported || !ready || isSubscribed || permission === 'denied') return null

  function dismiss() {
    const s = readState(uid)
    writeState(uid, { count: s.count + 1, ts: Date.now() })
    setHidden(true)
  }

  async function turnOn() {
    try {
      const result = await subscribe()
      if (result?.ok) { setHidden(true); return }
    } catch (e) {
      // Some phones (e.g. Huawei without Google services) accept the
      // permission but can't receive push. Nothing more we can do there.
      console.warn('[push] could not subscribe:', e?.message || e)
    }
    dismiss()
  }

  return (
    <div style={{
      margin: '4px 20px 12px', padding: '12px 14px', borderRadius: '16px',
      background: 'var(--app-accent-soft)', border: '1px solid var(--app-border-soft)',
      display: 'flex', alignItems: 'center', gap: '12px',
    }}>
      <div style={{
        width: '36px', height: '36px', borderRadius: '50%', flexShrink: 0,
        background: 'var(--app-accent)', color: '#fff',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
      }}>
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M15 17h5l-1.4-1.4A2 2 0 0 1 18 14.2V11a6 6 0 1 0-12 0v3.2a2 2 0 0 1-.6 1.4L4 17h5" />
          <path d="M10 21a2 2 0 0 0 4 0" />
        </svg>
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: '13px', fontWeight: 800, color: 'var(--text-strong)' }}>Don't miss a message</div>
        <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '1px' }}>Get alerts for new chats and replies</div>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', alignItems: 'stretch', flexShrink: 0 }}>
        <button
          onClick={turnOn}
          disabled={subscribing}
          style={{
            padding: '7px 14px', borderRadius: '999px', border: 'none', cursor: subscribing ? 'default' : 'pointer',
            background: 'var(--app-accent)', color: '#fff', fontWeight: 700, fontSize: '12px',
            opacity: subscribing ? 0.7 : 1,
          }}
        >
          {subscribing ? '...' : 'Turn on'}
        </button>
        <button
          onClick={dismiss}
          style={{
            padding: '2px 0', border: 'none', background: 'transparent', cursor: 'pointer',
            color: 'var(--text-muted)', fontWeight: 700, fontSize: '11px',
          }}
        >
          Not now
        </button>
      </div>
    </div>
  )
}
