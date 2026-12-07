import { useState, useEffect } from 'react'
import { supabase } from './supabase'
import Icon from './Icon'
import { getDisplayName } from './DisplayName'
import { useBackClose } from './UseBackClose'

function timeAgo(dateStr) {
  const diff = Math.floor((Date.now() - new Date(dateStr)) / 1000)
  if (diff < 60) return 'just now'
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`
  return `${Math.floor(diff / 86400)}d ago`
}

function whatsappNotifyUrl(number, text) {
  return `whatsapp://send?phone=${number}&text=${encodeURIComponent(text)}`
}
const WHATSAPP_NUMBER = '263787525495'

const PERMISSION_MSG = "That change didn't go through. Your account may not have permission yet — run the reports SQL in Supabase, then try again."

// Pulls the storage path back out of a public file URL so the file can be removed.
function extractStoragePath(publicUrl, bucket) {
  if (!publicUrl) return null
  const marker = `/object/public/${bucket}/`
  const idx = publicUrl.indexOf(marker)
  if (idx === -1) return null
  return publicUrl.slice(idx + marker.length)
}

const TABLES = { post: 'feed_posts', listing: 'marketplace_listings' }
const targetKey = (r) => `${r.target_type}:${r.target_id}`

// Which of these posts/listings still exist, and are they hidden? A missing
// "hidden" column (SQL not run yet) just means nothing is hidden.
async function loadTargets(table, ids) {
  if (ids.length === 0) return []
  let { data, error } = await supabase.from(table).select('id, hidden').in('id', ids)
  if (error) {
    ;({ data, error } = await supabase.from(table).select('id').in('id', ids))
  }
  return error ? [] : (data || [])
}

function ConfirmSheet({ title, body, confirmLabel, onConfirm, onCancel }) {
  return (
    <div
      onClick={onCancel}
      style={{ position: 'fixed', inset: 0, zIndex: 400, background: 'rgba(0,0,0,0.45)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}
    >
      <div
        onClick={e => e.stopPropagation()}
        style={{
          width: '100%', maxWidth: '420px', background: 'var(--card-bg)', borderRadius: '24px 24px 0 0',
          padding: '10px 20px 28px', animation: 'reportsSlideUp 0.25s ease',
        }}
      >
        <div style={{ width: '40px', height: '4px', borderRadius: '2px', background: 'var(--app-border-soft)', margin: '6px auto 18px' }} />
        <h3 style={{ margin: '0 0 8px', fontSize: '16px', fontWeight: 800, color: 'var(--text-strong)', textAlign: 'center' }}>{title}</h3>
        <p style={{ margin: '0 0 22px', fontSize: '13.5px', color: 'var(--text-muted)', textAlign: 'center', lineHeight: 1.5 }}>{body}</p>
        <button
          onClick={onConfirm}
          style={{ width: '100%', padding: '14px', borderRadius: '14px', border: 'none', background: '#EF4444', color: '#fff', fontWeight: 700, fontSize: '14.5px', cursor: 'pointer', marginBottom: '10px' }}
        >
          {confirmLabel}
        </button>
        <button
          onClick={onCancel}
          style={{ width: '100%', padding: '14px', borderRadius: '14px', border: '1px solid var(--app-border-soft)', background: 'transparent', color: 'var(--text-strong)', fontWeight: 700, fontSize: '14.5px', cursor: 'pointer' }}
        >
          Cancel
        </button>
      </div>
    </div>
  )
}

function ReportsScreen({ onBack, onOpenTarget }) {
  const [reports, setReports] = useState([])
  const [targets, setTargets] = useState({}) // "post:<id>" -> { hidden } for items that still exist
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState('open') // 'open' | 'resolved' | 'all'
  const [loadError, setLoadError] = useState(null)
  const [actionError, setActionError] = useState('')
  const [busyId, setBusyId] = useState(null)
  const [confirm, setConfirm] = useState(null) // { kind: 'remove' | 'deleteReport', report }
  // A reported chat can't be opened live (the founder isn't in that
  // conversation), so View shows the saved copy of its messages instead.
  const [chatView, setChatView] = useState(null)
  useBackClose(!!chatView, () => setChatView(null), 'reports-chat-view')
  useBackClose(!!confirm, () => setConfirm(null), 'reports-confirm')

  useEffect(() => {
    fetchReports()
  }, [])

  async function fetchReports() {
    setLoading(true)
    const { data, error } = await supabase
      .from('reports')
      .select('id, target_type, target_id, reporter_id, context_author_id, reason, context_preview, content_snapshot, status, created_at')
      .order('created_at', { ascending: false })
    if (error) {
      console.error('Error fetching reports:', error.message)
      setLoadError(error.message)
      setReports([])
      setLoading(false)
      return
    }
    setLoadError(null)
    const rows = data || []

    // Names are looked up separately so the list never depends on the exact
    // names of the database links between the tables.
    const ids = [...new Set(rows.flatMap(r => [r.reporter_id, r.context_author_id]).filter(Boolean))]
    const byId = {}
    if (ids.length > 0) {
      const { data: people } = await supabase.from('profiles').select('id, full_name, is_admin, admin_title').in('id', ids)
      ;(people || []).forEach(p => { byId[p.id] = p })
    }
    rows.forEach(r => {
      r.reporter = byId[r.reporter_id] || null
      r.author = byId[r.context_author_id] || null
    })

    // Do the reported posts / listings still exist, and are they hidden?
    const postIds = [...new Set(rows.filter(r => r.target_type === 'post').map(r => r.target_id))]
    const listingIds = [...new Set(rows.filter(r => r.target_type === 'listing').map(r => r.target_id))]
    const [postRows, listingRows] = await Promise.all([
      loadTargets(TABLES.post, postIds),
      loadTargets(TABLES.listing, listingIds),
    ])
    const map = {}
    postRows.forEach(p => { map[`post:${p.id}`] = { hidden: !!p.hidden } })
    listingRows.forEach(l => { map[`listing:${l.id}`] = { hidden: !!l.hidden } })

    setTargets(map)
    setReports(rows)
    setLoading(false)
  }

  async function toggleResolved(report) {
    setActionError('')
    const nextStatus = report.status !== 'resolved' ? 'resolved' : 'open'
    const { data, error } = await supabase.from('reports').update({ status: nextStatus }).eq('id', report.id).select('id')
    if (error || !data || data.length === 0) {
      if (error) console.error('Error updating report status:', error.message)
      setActionError(PERMISSION_MSG)
      return
    }
    setReports(prev => prev.map(r => r.id === report.id ? { ...r, status: nextStatus } : r))
  }

  // Marks every report about the same post/listing as resolved.
  async function resolveAllFor(report) {
    await supabase.from('reports').update({ status: 'resolved' })
      .eq('target_type', report.target_type).eq('target_id', report.target_id)
    setReports(prev => prev.map(r => targetKey(r) === targetKey(report) ? { ...r, status: 'resolved' } : r))
  }

  // Puts a hidden post/listing back in view and closes its reports.
  async function restoreTarget(report) {
    setActionError('')
    setBusyId(report.id)
    const { data, error } = await supabase
      .from(TABLES[report.target_type]).update({ hidden: false }).eq('id', report.target_id).select('id')
    if (error || !data || data.length === 0) {
      if (error) console.error('Error restoring item:', error.message)
      setActionError(PERMISSION_MSG)
      setBusyId(null)
      return
    }
    setTargets(prev => ({ ...prev, [targetKey(report)]: { hidden: false } }))
    await resolveAllFor(report)
    setBusyId(null)
  }

  // Deletes the reported post/listing for good, and closes its reports.
  async function removeTarget(report) {
    setActionError('')
    setBusyId(report.id)
    const table = TABLES[report.target_type]

    // Note the photos first so they can be cleared from storage afterwards.
    const imageCols = report.target_type === 'post' ? 'image_url' : 'image_url, image_urls'
    const { data: before } = await supabase.from(table).select(imageCols).eq('id', report.target_id).maybeSingle()

    const { data, error } = await supabase.from(table).delete().eq('id', report.target_id).select('id')
    if (error || !data || data.length === 0) {
      if (error) console.error('Error removing item:', error.message)
      setActionError(PERMISSION_MSG)
      setBusyId(null)
      return
    }

    const bucket = report.target_type === 'post' ? 'post-images' : 'marketplace-images'
    const urls = [before?.image_url, ...(before?.image_urls || [])].filter(Boolean)
    const paths = [...new Set(urls.map(u => extractStoragePath(u, bucket)).filter(Boolean))]
    if (paths.length > 0) {
      supabase.storage.from(bucket).remove(paths).then(({ error: removeErr }) => {
        if (removeErr) console.error('Error removing photos from storage:', removeErr.message)
      })
    }

    setTargets(prev => { const next = { ...prev }; delete next[targetKey(report)]; return next })
    await resolveAllFor(report)
    setBusyId(null)
  }

  // Deletes the report itself (not the post/listing).
  async function deleteReport(report) {
    setActionError('')
    setBusyId(report.id)
    const { data, error } = await supabase.from('reports').delete().eq('id', report.id).select('id')
    if (error || !data || data.length === 0) {
      if (error) console.error('Error deleting report:', error.message)
      setActionError(PERMISSION_MSG)
      setBusyId(null)
      return
    }
    setReports(prev => prev.filter(r => r.id !== report.id))
    setBusyId(null)
  }

  function handleConfirm() {
    const c = confirm
    setConfirm(null)
    if (!c) return
    if (c.kind === 'remove') removeTarget(c.report)
    else deleteReport(c.report)
  }

  function handleView(report) {
    if (report.target_type === 'chat') {
      setChatView(report)
      return
    }
    // Posts and listings: hand off to the app, which closes this screen and
    // takes the founder straight to the item (even while it is hidden).
    onOpenTarget?.(report)
  }

  // How many different people have an open report on the same item.
  const openReportersByTarget = {}
  reports.forEach(r => {
    if (r.target_type === 'chat' || r.status === 'resolved') return
    const k = targetKey(r)
    if (!openReportersByTarget[k]) openReportersByTarget[k] = new Set()
    openReportersByTarget[k].add(r.reporter_id)
  })

  // Anything not explicitly resolved counts as open, so a report saved with an
  // unexpected status value (or none) never disappears from the default view.
  const filtered = reports.filter(r => filter === 'all' ? true : filter === 'resolved' ? r.status === 'resolved' : r.status !== 'resolved')

  const smallBtn = {
    flex: 1, padding: '9px', borderRadius: '10px', fontWeight: 700, fontSize: '12px', cursor: 'pointer',
  }

  return (
    <div style={{ minHeight: '100vh', background: 'var(--page-bg)', fontFamily: '-apple-system, BlinkMacSystemFont, sans-serif' }}>
      <div style={{ padding: '16px 20px', background: 'var(--card-bg)', borderBottom: '1px solid var(--app-border)', display: 'flex', alignItems: 'center', gap: '12px', position: 'sticky', top: 0, zIndex: 20 }}>
        <div onClick={onBack} style={{ cursor: 'pointer', color: 'var(--text-strong)' }}>
          <Icon name="arrowLeft" size={20} />
        </div>
        <span style={{ fontWeight: 700, fontSize: '15px', color: 'var(--text-strong)', flex: 1 }}>Reports</span>
      </div>

      <div style={{ padding: '14px 20px 0', display: 'flex', gap: '6px' }}>
        {['open', 'resolved', 'all'].map(f => (
          <div
            key={f}
            onClick={() => setFilter(f)}
            style={{
              padding: '6px 14px', borderRadius: '999px', fontSize: '12px', fontWeight: 700,
              cursor: 'pointer', textTransform: 'capitalize',
              border: filter === f ? '1.5px solid var(--app-accent)' : '1.5px solid var(--app-border-soft)',
              background: filter === f ? 'var(--app-accent-soft)' : 'transparent',
              color: filter === f ? 'var(--app-accent)' : 'var(--text-muted)',
            }}
          >
            {f}
          </div>
        ))}
      </div>

      {actionError && (
        <div
          onClick={() => setActionError('')}
          style={{ margin: '12px 20px 0', padding: '10px 12px', borderRadius: '12px', background: 'rgba(239,68,68,0.1)', color: '#EF4444', fontSize: '12.5px', fontWeight: 600, lineHeight: 1.45, cursor: 'pointer' }}
        >
          {actionError}
        </div>
      )}

      <div style={{ padding: '16px 20px 40px' }}>
        {loading ? (
          <div style={{ display: 'flex', justifyContent: 'center', padding: '60px 0' }}>
            <div style={{ display: 'flex', gap: '10px' }}>
              {[0, 1, 2].map(i => (
                <div key={i} style={{ width: '10px', height: '10px', borderRadius: '50%', background: 'var(--app-accent)', animation: `dotPulse 1.2s ease-in-out ${i * 0.2}s infinite` }} />
              ))}
            </div>
          </div>
        ) : loadError ? (
          <div style={{ textAlign: 'center', padding: '40px 20px' }}>
            <p style={{ color: '#EF4444', fontSize: '13.5px', fontWeight: 700, margin: '0 0 6px' }}>Couldn't load reports</p>
            <p style={{ color: 'var(--text-muted)', fontSize: '12.5px', margin: '0 0 14px', wordBreak: 'break-word' }}>{loadError}</p>
            <button onClick={fetchReports} style={{ padding: '9px 20px', borderRadius: '10px', border: 'none', background: 'var(--app-accent)', color: '#fff', fontWeight: 700, fontSize: '12.5px', cursor: 'pointer' }}>Retry</button>
          </div>
        ) : filtered.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '60px 20px' }}>
            <Icon name="flag" size={30} color="var(--text-muted)" style={{ opacity: 0.35, marginBottom: '10px' }} />
            <p style={{ color: 'var(--text-muted)', fontSize: '13.5px' }}>No {filter === 'all' ? '' : filter} reports.</p>
          </div>
        ) : (
          filtered.map(r => {
            const reporterName = getDisplayName(r.reporter, 'A user')
            const authorName = r.author ? getDisplayName(r.author, 'Unknown') : null
            const isChat = r.target_type === 'chat'
            const target = isChat ? null : targets[targetKey(r)]
            const removed = !isChat && !target
            const hidden = !!target?.hidden
            const reporterCount = openReportersByTarget[targetKey(r)]?.size || 0
            const busy = busyId === r.id
            const notifyText = `PolyNet report — ${r.target_type}: "${r.reason}"\n${r.context_preview ? `"${r.context_preview}"\n` : ''}${authorName ? `Posted by ${authorName}\n` : ''}Reported by ${reporterName} · ${timeAgo(r.created_at)}`
            return (
              <div key={r.id} style={{
                background: 'var(--card-bg)', borderRadius: '16px', border: '1px solid var(--app-border)',
                padding: '14px', marginBottom: '10px', opacity: busy ? 0.6 : 1,
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
                  <div>
                    <span style={{
                      fontSize: '10px', fontWeight: 800, padding: '3px 8px', borderRadius: '999px',
                      background: r.target_type === 'post' ? 'var(--app-accent-soft)' : 'rgba(29,155,240,0.14)',
                      color: r.target_type === 'post' ? 'var(--app-accent)' : '#1D9BF0',
                      textTransform: 'uppercase',
                    }}>
                      {r.target_type}
                    </span>
                    <div style={{ fontSize: '13.5px', fontWeight: 700, color: 'var(--text-strong)', marginTop: '6px' }}>
                      {r.reason}
                    </div>
                  </div>
                  <span style={{
                    fontSize: '10px', fontWeight: 700, padding: '3px 8px', borderRadius: '999px',
                    background: r.status !== 'resolved' ? 'rgba(239,68,68,0.12)' : 'rgba(22,163,74,0.12)',
                    color: r.status !== 'resolved' ? '#EF4444' : '#16A34A',
                    flexShrink: 0,
                  }}>
                    {r.status === 'resolved' ? 'Resolved' : 'Open'}
                  </span>
                </div>

                {(hidden || removed || reporterCount > 1) && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '8px' }}>
                    {hidden && (
                      <span style={{ fontSize: '10.5px', fontWeight: 800, padding: '3px 9px', borderRadius: '999px', background: 'rgba(239,68,68,0.12)', color: '#EF4444' }}>
                        Hidden from viewers
                      </span>
                    )}
                    {removed && (
                      <span style={{ fontSize: '10.5px', fontWeight: 800, padding: '3px 9px', borderRadius: '999px', background: 'var(--app-border-soft)', color: 'var(--text-muted)' }}>
                        Already removed
                      </span>
                    )}
                    {reporterCount > 1 && (
                      <span style={{ fontSize: '10.5px', fontWeight: 800, padding: '3px 9px', borderRadius: '999px', background: 'var(--app-accent-soft)', color: 'var(--app-accent)' }}>
                        {reporterCount} people reported this
                      </span>
                    )}
                  </div>
                )}

                {r.context_preview && (
                  <p style={{ margin: '8px 0 0', fontSize: '12.5px', color: 'var(--text-body)', lineHeight: 1.5, background: 'var(--input-bg)', padding: '8px 10px', borderRadius: '10px' }}>
                    "{r.context_preview}"
                  </p>
                )}

                <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '8px', lineHeight: 1.6 }}>
                  {authorName && <div>Posted by <strong style={{ color: 'var(--text-strong)' }}>{authorName}</strong></div>}
                  <div>Reported by {reporterName} · {timeAgo(r.created_at)}</div>
                </div>

                {!removed && (isChat || onOpenTarget) && (
                  <button
                    onClick={() => handleView(r)}
                    style={{
                      width: '100%', marginTop: '12px', padding: '10px', borderRadius: '10px',
                      border: '1.5px solid var(--app-accent)', background: 'var(--app-accent-soft)',
                      color: 'var(--app-accent)', fontWeight: 800, fontSize: '12.5px', cursor: 'pointer',
                    }}
                  >
                    View {isChat ? 'messages' : r.target_type}
                  </button>
                )}

                {!isChat && !removed && (
                  <div style={{ display: 'flex', gap: '8px', marginTop: '8px' }}>
                    {hidden && (
                      <button
                        onClick={() => restoreTarget(r)}
                        disabled={busy}
                        style={{ ...smallBtn, border: 'none', background: 'rgba(22,163,74,0.14)', color: '#16A34A' }}
                      >
                        Restore
                      </button>
                    )}
                    <button
                      onClick={() => setConfirm({ kind: 'remove', report: r })}
                      disabled={busy}
                      style={{ ...smallBtn, border: '1px solid #EF4444', background: 'transparent', color: '#EF4444' }}
                    >
                      Remove {r.target_type}
                    </button>
                  </div>
                )}

                <div style={{ display: 'flex', gap: '8px', marginTop: '8px' }}>
                  <a
                    href={whatsappNotifyUrl(WHATSAPP_NUMBER, notifyText)}
                    style={{
                      flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px',
                      padding: '9px', borderRadius: '10px', textDecoration: 'none',
                      background: 'rgba(37,211,102,0.14)', color: '#25D366', fontWeight: 700, fontSize: '12px',
                    }}
                  >
                    <Icon name="whatsapp" size={14} color="#25D366" />
                    Notify Me
                  </a>
                  <button
                    onClick={() => toggleResolved(r)}
                    style={{
                      ...smallBtn, border: 'none',
                      background: r.status !== 'resolved' ? 'var(--app-accent)' : 'var(--app-border-soft)',
                      color: r.status !== 'resolved' ? '#fff' : 'var(--text-strong)',
                    }}
                  >
                    {r.status !== 'resolved' ? 'Mark Resolved' : 'Reopen'}
                  </button>
                </div>

                <button
                  onClick={() => setConfirm({ kind: 'deleteReport', report: r })}
                  disabled={busy}
                  style={{ width: '100%', marginTop: '6px', padding: '8px', border: 'none', background: 'transparent', color: 'var(--text-muted)', fontWeight: 700, fontSize: '12px', cursor: 'pointer' }}
                >
                  Delete this report
                </button>
              </div>
            )
          })
        )}
      </div>

      {confirm && (
        <ConfirmSheet
          title={confirm.kind === 'remove' ? `Remove this ${confirm.report.target_type}?` : 'Delete this report?'}
          body={confirm.kind === 'remove'
            ? `This permanently deletes the ${confirm.report.target_type} for everyone, including its photos, and closes all reports about it. This can't be undone.`
            : "This removes the report from your list. The reported item itself is not touched."}
          confirmLabel={confirm.kind === 'remove' ? `Remove ${confirm.report.target_type}` : 'Delete report'}
          onConfirm={handleConfirm}
          onCancel={() => setConfirm(null)}
        />
      )}

      {chatView && (
        <div
          onClick={() => setChatView(null)}
          style={{ position: 'fixed', inset: 0, zIndex: 400, background: 'rgba(0,0,0,0.45)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}
        >
          <div
            onClick={e => e.stopPropagation()}
            style={{
              width: '100%', maxWidth: '480px', maxHeight: '80vh', display: 'flex', flexDirection: 'column',
              background: 'var(--card-bg)', borderRadius: '24px 24px 0 0', padding: '14px 18px 20px',
            }}
          >
            <div style={{ width: '40px', height: '4px', borderRadius: '2px', background: 'var(--app-border-soft)', margin: '0 auto 12px' }} />
            <div style={{ fontSize: '15px', fontWeight: 800, color: 'var(--text-strong)' }}>Reported chat</div>
            <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', margin: '4px 0 10px' }}>
              Last messages saved when this was reported. Reason: {chatView.reason}
            </div>
            <div style={{ overflowY: 'auto', flex: 1 }}>
              {(chatView.content_snapshot?.messages || []).length === 0 ? (
                <p style={{ fontSize: '13px', color: 'var(--text-muted)', textAlign: 'center', padding: '24px 0' }}>
                  No messages were saved with this report.
                </p>
              ) : (
                chatView.content_snapshot.messages.map((m, i) => {
                  const fromReporter = m.sender_id === chatView.reporter_id
                  const name = fromReporter
                    ? getDisplayName(chatView.reporter, 'Reporter')
                    : (chatView.author ? getDisplayName(chatView.author, 'Other person') : 'Other person')
                  return (
                    <div key={i} style={{ marginBottom: '10px', display: 'flex', flexDirection: 'column', alignItems: fromReporter ? 'flex-end' : 'flex-start' }}>
                      <div style={{ fontSize: '10.5px', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '3px' }}>
                        {name}{fromReporter ? ' (reporter)' : ''} · {timeAgo(m.created_at)}
                      </div>
                      <div style={{
                        maxWidth: '85%', padding: '8px 12px', borderRadius: '14px', fontSize: '13px', lineHeight: 1.45,
                        background: fromReporter ? 'var(--app-accent-soft)' : 'var(--input-bg)', color: 'var(--text-body)',
                        wordBreak: 'break-word',
                      }}>
                        {m.content}
                      </div>
                    </div>
                  )
                })
              )}
            </div>
            <button
              onClick={() => setChatView(null)}
              style={{ marginTop: '12px', width: '100%', padding: '12px', borderRadius: '12px', border: 'none', background: 'var(--app-accent)', color: '#fff', fontWeight: 700, fontSize: '13.5px', cursor: 'pointer' }}
            >
              Close
            </button>
          </div>
        </div>
      )}

      <style>{`
        @keyframes dotPulse {
          0%, 100% { opacity: 0.2; transform: scale(0.8); }
          50% { opacity: 1; transform: scale(1.2); }
        }
        @keyframes reportsSlideUp {
          from { transform: translateY(100%); }
          to { transform: translateY(0); }
        }
      `}</style>
    </div>
  )
}

export default ReportsScreen
