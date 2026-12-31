import { RECONNECTED } from './useReconnect'
import { useEffect, useRef, useState } from 'react'

// A thin strip that slides down from the top: red while there's no internet,
// green for a moment when it comes back. It never blocks taps.
function ConnectionBanner() {
  const [status, setStatus] = useState('offline')
  const [visible, setVisible] = useState(false)
  const offline = useRef(false)

  useEffect(() => {
    let stopped = false
    let checkTimer = null
    let hideTimer = null
    let failures = 0

    function goOffline() {
      clearTimeout(hideTimer)
      offline.current = true
      setStatus('offline')
      setVisible(true)
    }

    function goOnline() {
      failures = 0
      if (!offline.current) return
      offline.current = false
      setStatus('online')
      window.dispatchEvent(new Event(RECONNECTED))
      setVisible(true)
      hideTimer = setTimeout(() => setVisible(false), 2500)
    }

    // The phone can say it's connected when data has run out, so also try to
    // reach PolyNet. HEAD downloads no page and skips the saved offline copy.
    async function check() {
      clearTimeout(checkTimer)
      if (document.visibilityState === 'visible') {
        const controller = new AbortController()
        const timeout = setTimeout(() => controller.abort(), 8000)
        try {
          await fetch(`/?ping=${Date.now()}`, { method: 'HEAD', cache: 'no-store', signal: controller.signal })
          if (!stopped) goOnline()
        } catch {
          // Two misses in a row, so one slow moment doesn't raise an alarm.
          failures += 1
          if (!stopped && (failures >= 2 || !navigator.onLine)) goOffline()
        }
        clearTimeout(timeout)
      }
      if (stopped) return
      clearTimeout(checkTimer)
      checkTimer = setTimeout(check, offline.current || failures ? 5000 : 30000)
    }

    window.addEventListener('offline', goOffline)
    window.addEventListener('online', check)
    document.addEventListener('visibilitychange', check)
    if (!navigator.onLine) goOffline()
    check()

    return () => {
      stopped = true
      clearTimeout(checkTimer)
      clearTimeout(hideTimer)
      window.removeEventListener('offline', goOffline)
      window.removeEventListener('online', check)
      document.removeEventListener('visibilitychange', check)
    }
  }, [])

  return (
    <div
      role="status" aria-live="polite"
      style={{
        position: 'fixed', top: 0, left: 0, right: 0, zIndex: 2000, pointerEvents: 'none',
        paddingTop: 'env(safe-area-inset-top)',
        background: status === 'online' ? '#16A34A' : '#DC2626',
        color: '#fff', textAlign: 'center', fontSize: '11px', fontWeight: 700, lineHeight: '18px',
        transform: visible ? 'translateY(0)' : 'translateY(-100%)',
        visibility: visible ? 'visible' : 'hidden',
        transition: visible ? 'transform 0.25s ease' : 'transform 0.25s ease, visibility 0s linear 0.25s',
      }}
    >
      {visible ? (status === 'online' ? 'Back online' : 'No internet connection') : ''}
    </div>
  )
}

export default ConnectionBanner
