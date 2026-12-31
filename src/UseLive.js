import { RECONNECTED } from './useReconnect'
import { useEffect, useRef } from 'react'
import { supabase } from './supabase'

// Calls `refresh` only when something changes (Supabase Realtime), instead of
// asking the server every few seconds. `key` restarts the subscription; pass a
// falsy key to switch it off.
//
// Safety nets: while the live connection is down it checks every 15s, even
// when connected it checks once a minute, and it checks on returning to the app.
export function useLive(key, listeners, refresh) {
  const latest = useRef({})
  latest.current = { listeners, refresh }

  useEffect(() => {
    if (!key) return
    let live = false
    let wasLive = false
    let timer = null
    let last = Date.now()

    const run = () => {
      clearTimeout(timer)
      timer = setTimeout(() => {
        last = Date.now()
        latest.current.refresh()
      }, 250)
    }

    const channel = supabase.channel(`${key}:${Math.random().toString(36).slice(2)}`)
    latest.current.listeners.forEach(({ table, event = '*', filter }, i) => {
      channel.on(
        'postgres_changes',
        { event, schema: 'public', table, ...(filter ? { filter } : {}) },
        (payload) => {
          const match = latest.current.listeners[i]?.match
          if (!match || match(payload)) run()
        }
      )
    })
    channel.subscribe((status) => {
      live = status === 'SUBSCRIBED'
      // After a dropped connection, pick up whatever was missed.
      if (live && wasLive) run()
      if (live) wasLive = true
    })

    // Back from no internet: refresh now instead of waiting for the next check.
    window.addEventListener(RECONNECTED, run)

    const onVisible = () => { if (document.visibilityState === 'visible') run() }
    document.addEventListener('visibilitychange', onVisible)
    const fallback = setInterval(() => {
      if (document.visibilityState !== 'visible') return
      if (Date.now() - last >= (live ? 60000 : 15000)) run()
    }, 5000)

    return () => {
      clearTimeout(timer)
      clearInterval(fallback)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener(RECONNECTED, run)
      supabase.removeChannel(channel)
    }
  }, [key])
}

// Both sides of a person's conversations.
export const myConversations = (userId) => [
  { table: 'conversations', filter: `buyer_id=eq.${userId}` },
  { table: 'conversations', filter: `seller_id=eq.${userId}` },
]
