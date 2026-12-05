import { supabase } from './supabase'
import { getDisplayName } from './DisplayName'

export async function createNotification({
  user_id,
  type,
  content,
  source_user_id = null,
  source_type = null,
  source_id = null,
  metadata = {},
}) {
  if (!user_id) return { data: null, error: null }

  const { data, error } = await supabase
    .from('notifications')
    .insert({
      user_id,
      type,
      content,
      read: false,
      source_user_id,
      source_type,
      source_id,
      metadata,
    })
    .select()
    .single()

  return { data, error }
}

// Midnight at the start of today on the user's device, as an ISO string.
function startOfTodayISO() {
  const d = new Date()
  d.setHours(0, 0, 0, 0)
  return d.toISOString()
}

// What the user sees: every unread notification (however old), plus ones they
// opened TODAY. A notification opened on an earlier day is gone. Rows marked
// read before read_at existed have no read_at, so they stay hidden too.
// Each row also gets `source_name`: who caused it (the person who liked,
// commented or messaged), so the list can say "Tendai liked your post".
export async function fetchNotifications(userId, limit = 20) {
  if (!userId) return { data: [], error: null }

  const { data, error } = await supabase
    .from('notifications')
    .select('*')
    .eq('user_id', userId)
    .or(`read.eq.false,read_at.gte.${startOfTodayISO()}`)
    .order('created_at', { ascending: false })
    .limit(limit)

  // The database also writes its own like/comment/message rows, and the app
  // writes one too, so the same event can arrive twice within seconds. Keep
  // one per event, preferring the one with the real message text.
  const GENERIC = 'You have a new message'
  const kept = []
  const seen = new Map() // key -> index in kept
  for (const n of data || []) {
    const target = n.metadata?.post_id || n.metadata?.conversation_id || n.source_id || ''
    const key = `${n.type}|${n.source_user_id || ''}|${target}`
    const i = seen.get(key)
    if (i !== undefined && Math.abs(new Date(kept[i].created_at) - new Date(n.created_at)) < 15000) {
      if (kept[i].content === GENERIC && n.content !== GENERIC) kept[i] = n
      continue
    }
    seen.set(key, kept.length)
    kept.push(n)
  }
  const rows = kept
  const ids = [...new Set(rows.map(n => n.source_user_id).filter(Boolean))]
  if (ids.length > 0) {
    const { data: people, error: peopleErr } = await supabase
      .from('profiles')
      .select('id, full_name, is_admin, admin_title')
      .in('id', ids)
    // Names are a bonus: if this lookup fails, notifications still show.
    if (!peopleErr) {
      const nameById = Object.fromEntries((people || []).map(p => [p.id, getDisplayName(p, null)]))
      rows.forEach(n => { n.source_name = nameById[n.source_user_id] || null })
    }
  }

  return { data: rows, error }
}

export async function markNotificationsRead(userId) {
  if (!userId) return { error: null }

  const { error } = await supabase
    .from('notifications')
    .update({ read: true, read_at: new Date().toISOString() })
    .eq('user_id', userId)
    .eq('read', false)

  return { error }
}
