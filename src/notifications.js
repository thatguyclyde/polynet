import { supabase } from './supabase'
import { getDisplayName } from './DisplayName'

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

  const rows = data || []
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

// Folds repeats into one row: likes on the same post, comments on the same
// post, and messages from the same person. Expects newest first; each row
// keeps the newest details, plus `count` and, for likes and comments, `others`.
export function groupNotifications(rows) {
  const groups = new Map()
  for (const n of rows) {
    const m = n.metadata || {}
    const post = m.post_id || n.source_id
    const key = m.help_skill || m.founder_alert ? n.id
      : (n.type === 'like' || n.type === 'comment') && post ? `${n.type}:${post}`
      : n.type === 'message' && n.source_user_id ? `message:${n.source_user_id}`
      : n.id
    const g = groups.get(key)
    if (!g) {
      groups.set(key, { row: n, count: 1, unread: !n.read, people: new Set([n.source_user_id]), others: m.others || 0 })
    } else {
      g.count += 1
      g.unread = g.unread || !n.read
      g.people.add(n.source_user_id)
      g.others = Math.max(g.others, m.others || 0)
    }
  }
  return [...groups.values()].map(g => ({
    ...g.row,
    read: !g.unread,
    count: g.count,
    others: Math.max(g.others, g.people.size - 1),
  }))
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
