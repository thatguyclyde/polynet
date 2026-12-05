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

function ReportsScreen({ onBack, onOpenTarget }) {
  const [reports, setReports] = useState([])
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState('open') // 'open' | 'resolved' | 'all'
  // A reported chat can't be opened live (the founder isn't in that
  // conversation), so View shows the saved copy of its messages instead.
  const [chatView, setChatView] = useState(null)
  const [loadError, setLoadError] = useState(null)
  useBackClose(!!chatView, () => setChatView(null), 'reports-chat-view')

  useEffect(() => {
    fetchReports()
  }, [])

  async function fetchReports() {
    setLoading(true)
    const { data, error } = await supabase
      .from('reports')
      .select('id, target_type, target_id, reporter_id, context_author_id, reason, context_preview, content_snapshot, status, created_at, reporter:profiles!reports_reporter_id_fkey(full_name, is_admin, admin_title), author:profiles!reports_context_author_id_fkey(full_name, is_admin, admin_title)')
      .order('created_at', { ascending: false })
    if (error) console.error('Error fetching reports:', error.message)
    setLoadError(error ? error.message : null)
    setReports(data || [])
    setLoading(false)
  }

  async function toggleResolved(report) {
    const nextStatus = report.status !== 'resolved' ? 'resolved' : 'open'
    const { error } = await supabase.from('reports').update({ status: nextStatus }).eq('id', report.id)
    if (error) {
      console.error('Error updating report status:', error.message)
      return
    }
    setReports(prev => prev.map(r => r.id === report.id ? { ...r, status: nextStatus } : r))
  }

  function handleView(report) {
    if (report.target_type === 'chat') {
      setChatView(report)
      return
    }
    // Posts and listings: hand off to the app, which closes this screen and
    // takes the founder straight to the item.
    onOpenTarget?.(report)
  }

  // Anything not explicitly resolved counts as open, so a report saved with an
  // unexpected status value (or none) never disappears from the default view.
  const filtered = reports.filter(r => filter === 'all' ? true : filter === 'resolved' ? r.status === 'resolved' : r.status !== 'resolved')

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
            const notifyText = `PolyNet report — ${r.target_type}: "${r.reason}"\n${r.context_preview ? `"${r.context_preview}"\n` : ''}${authorName ? `Posted by ${authorName}\n` : ''}Reported by ${reporterName} · ${timeAgo(r.created_at)}`
            return (
              <div key={r.id} style={{
                background: 'var(--card-bg)', borderRadius: '16px', border: '1px solid var(--app-border)',
                padding: '14px', marginBottom: '10px',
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

                {r.context_preview && (
                  <p style={{ margin: '8px 0 0', fontSize: '12.5px', color: 'var(--text-body)', lineHeight: 1.5, background: 'var(--input-bg)', padding: '8px 10px', borderRadius: '10px' }}>
                    "{r.context_preview}"
                  </p>
                )}

                <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '8px', lineHeight: 1.6 }}>
                  {authorName && <div>Posted by <strong style={{ color: 'var(--text-strong)' }}>{authorName}</strong></div>}
                  <div>Reported by {reporterName} · {timeAgo(r.created_at)}</div>
                </div>

                {(r.target_type === 'chat' || onOpenTarget) && (
                  <button
                    onClick={() => handleView(r)}
                    style={{
                      width: '100%', marginTop: '12px', padding: '10px', borderRadius: '10px',
                      border: '1.5px solid var(--app-accent)', background: 'var(--app-accent-soft)',
                      color: 'var(--app-accent)', fontWeight: 800, fontSize: '12.5px', cursor: 'pointer',
                    }}
                  >
                    View {r.target_type === 'chat' ? 'messages' : r.target_type}
                  </button>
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
                      flex: 1, padding: '9px', borderRadius: '10px', border: 'none',
                      background: r.status !== 'resolved' ? 'var(--app-accent)' : 'var(--app-border-soft)',
                      color: r.status !== 'resolved' ? '#fff' : 'var(--text-strong)',
                      fontWeight: 700, fontSize: '12px', cursor: 'pointer',
                    }}
                  >
                    {r.status !== 'resolved' ? 'Mark Resolved' : 'Reopen'}
                  </button>
                </div>
              </div>
            )
          })
        )}
      </div>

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
      `}</style>
    </div>
  )
}

export default ReportsScreen