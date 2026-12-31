import { useEffect, useRef } from 'react'

// Sent by ConnectionBanner the moment the internet comes back.
export const RECONNECTED = 'polynet:reconnected'

// Runs `refresh` on reconnect, so a screen catches up without a page reload.
export function useReconnect(refresh) {
  const latest = useRef(refresh)
  latest.current = refresh
  useEffect(() => {
    const run = () => latest.current()
    window.addEventListener(RECONNECTED, run)
    return () => window.removeEventListener(RECONNECTED, run)
  }, [])
}
