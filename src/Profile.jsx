import { Component } from 'react'
import { useReconnect } from './useReconnect'
import { skillMatches, MAX_SKILLS } from './skillNames'
import { useState, useRef, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { supabase } from './supabase'
import { compressImage } from './image'
import VerifiedBadge from './VerifiedBadge'
import Icon from './Icon'
import { useTheme } from './ThemeContext'
import { usePushNotifications } from './usePushNotifications'
import { getDisplayName } from './DisplayName'
import ReportsScreen from './ReportsScreen'
import { useBackClose } from './UseBackClose'
import { isStandalone, getPlatform, canPromptInstall, promptInstall } from './installManager'
import { normalizeWhatsAppNumber, formatWhatsAppDisplay } from './whatsapp'

const DEPARTMENTS = [
  'Accountancy',
  'Administration',
  'Applied Biological Technology',
  'Applied Chemical Technology',
  'Architectural Technology',
  'Art and Design',
  'Auto Electrics',
  'Automotive Engineering',
  'Bakery Studies',
  'Baking Technology and Management',
  'Banking and Finance',
  'Beauty Therapy',
  'Brick and Block Laying',
  'Broadcast Journalism',
  'Carpentry and Joinery',
  'Cartography',
  'Chemical Engineering',
  'Chemical Technology',
  'Civil Engineering',
  'Computer Systems',
  'Construction Technology',
  'Culinary Arts',
  'Design for Print',
  'Diesel Plant Fitting',
  'Draughting and Design Technology',
  'Electric Communication Systems',
  'Electrical Power',
  'Fabrication Engineering',
  'Fine Art',
  'Food Science',
  'Further Education',
  'Hairdressing',
  'Health Information Management',
  'Health Service Management',
  'Horticulture',
  'Human Resources Management',
  'Industrial Clothing Design and Construction',
  'Information Technology',
  'Instrumentation & Control Systems',
  'Library and Information Science',
  'Machine Shop',
  'Marketing Management',
  'Mass Communication',
  'Mechanical Engineering',
  'Metallurgical Assaying',
  'Microwave & Satellite Systems',
  'Mobile & Satellite Systems',
  'Motor Cycle',
  'Motor Mechanics',
  'Motor Vehicle Body Repairs',
  'Office Management',
  'Painting & Decoration',
  'Payroll Management',
  'Pensions and Investment Management',
  'Pharmaceutical Technology',
  'Plant Engineering',
  'Plastics & Rubber Technology',
  'Plastics Technology',
  'Plumbing & Drain Laying',
  'Precision',
  'Print Journalism',
  'Printing and Photography',
  'Production Engineering',
  'Professional Cookery',
  'Purchasing and Supply Management',
  'Quantity Surveying',
  'Records and Information Management',
  'Refrigeration and Air Conditioning',
  'Science Technology/Lab Technology',
  'Surveying and Geomatics',
  'Tourism and Hospitality',
  'Transport Management',
  'Trainer\'s Certificate',
  'Urban and Regional Planning',
  'Valuation and Estate Management',
  'Vehicle Body Building',
  'Water Engineering',
]

const WHATSAPP_GREEN = '#25D366'

const WHATSAPP_NUMBER = '263711881821'
const CONTACT_EMAIL = 'polynetzim@gmail.com'
const FOUNDER_EMAIL = 'clydechiruka4@gmail.com'

function whatsappAppUrl(text) {
  return `whatsapp://send?phone=${WHATSAPP_NUMBER}&text=${encodeURIComponent(text)}`
}

// Storage stays on a fixed byte budget per user so one heavy uploader can't
// eat the shared 1GB bucket. Checked client-side before any new upload; the
// trigger-maintained `storage_usage` table (see the SQL migration) is the
// source of truth and updates automatically as files are added/removed.
const MAX_STORAGE_BYTES_PER_USER = 20 * 1024 * 1024 // 20MB

async function checkStorageQuota(userId) {
  const { data, error } = await supabase
    .from('storage_usage')
    .select('bytes_used')
    .eq('user_id', userId)
    .maybeSingle()
  if (error) {
    console.error('Error checking storage quota:', error.message)
    return { ok: true } // fail open — don't block on a quota-check hiccup
  }
  const used = data?.bytes_used || 0
  if (used >= MAX_STORAGE_BYTES_PER_USER) {
    return { ok: false, usedMB: (used / (1024 * 1024)).toFixed(1) }
  }
  return { ok: true }
}

function InfoPage({ title, onBack, children }) {
  return (
    <div style={{ minHeight: '100vh', background: 'var(--page-bg)', fontFamily: 'inherit' }}>
      <div style={{ padding: '18px 20px', background: 'var(--card-bg)', borderBottom: '1px solid var(--app-border)', display: 'flex', alignItems: 'center', gap: '12px', position: 'sticky', top: 0, zIndex: 20 }}>
        <div onClick={onBack} style={{ cursor: 'pointer', color: 'var(--text-strong)' }}>
          <Icon name="arrowLeft" size={20} />
        </div>
        <span style={{ fontWeight: 700, fontSize: '15px', color: 'var(--text-strong)' }}>{title}</span>
      </div>
      <div style={{ padding: '20px', fontSize: '13.5px', lineHeight: 1.6, color: 'var(--text-body)', textAlign: 'left' }}>
        {children}
      </div>
    </div>
  )
}

function ConfirmModal({ title, body, confirmLabel, danger, onConfirm, onCancel }) {
  return (
    <div style={{
      position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)',
      display: 'flex', alignItems: 'flex-end', justifyContent: 'center', zIndex: 200,
    }} onClick={onCancel}>
      <div
        onClick={e => e.stopPropagation()}
        style={{
          background: 'var(--card-bg)', width: '100%', maxWidth: '420px',
          borderRadius: '24px 24px 0 0', padding: '24px 20px 28px',
          animation: 'slideUp 0.25s ease',
        }}
      >
        <div style={{ width: '40px', height: '4px', borderRadius: '2px', background: 'var(--app-border-soft)', margin: '0 auto 18px' }} />
        <h3 style={{ margin: '0 0 8px', fontSize: '16px', fontWeight: 800, color: 'var(--text-strong)', textAlign: 'center' }}>{title}</h3>
        <p style={{ margin: '0 0 22px', fontSize: '13.5px', color: 'var(--text-muted)', textAlign: 'center', lineHeight: 1.5 }}>{body}</p>
        <button
          onClick={onConfirm}
          style={{
            width: '100%', padding: '14px', borderRadius: '14px', border: 'none',
            background: danger ? '#EF4444' : 'var(--app-accent)', color: '#fff',
            fontWeight: 700, fontSize: '14.5px', cursor: 'pointer', marginBottom: '10px',
          }}
        >
          {confirmLabel}
        </button>
        <button
          onClick={onCancel}
          style={{
            width: '100%', padding: '14px', borderRadius: '14px',
            border: '1px solid var(--app-border-soft)', background: 'transparent',
            color: 'var(--text-strong)', fontWeight: 700, fontSize: '14.5px', cursor: 'pointer',
          }}
        >
          Cancel
        </button>
      </div>
      <style>{`
        @keyframes slideUp {
          from { transform: translateY(100%); }
          to { transform: translateY(0); }
        }
      `}</style>
    </div>
  )
}

// Asks for the account password before anything is deleted, so a stray tap
// on "Delete Account" can never do it by accident.
function DeleteAccountSheet({ onCancel, onConfirm }) {
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function handleDelete() {
    if (!password || busy) return
    setBusy(true)
    setError('')
    const problem = await onConfirm(password) // returns null when it worked
    if (problem) {
      setError(problem)
      setBusy(false)
    }
    // On success the app signs out and this screen goes away by itself.
  }

  return (
    <div style={{
      position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)',
      display: 'flex', alignItems: 'flex-end', justifyContent: 'center', zIndex: 200,
    }} onClick={busy ? undefined : onCancel}>
      <div
        onClick={e => e.stopPropagation()}
        style={{
          background: 'var(--card-bg)', width: '100%', maxWidth: '420px',
          borderRadius: '24px 24px 0 0', padding: '24px 20px 28px',
          animation: 'slideUp 0.25s ease',
        }}
      >
        <div style={{ width: '40px', height: '4px', borderRadius: '2px', background: 'var(--app-border-soft)', margin: '0 auto 18px' }} />
        <h3 style={{ margin: '0 0 8px', fontSize: '16px', fontWeight: 800, color: 'var(--text-strong)', textAlign: 'center' }}>Delete your account?</h3>
        <p style={{ margin: '0 0 16px', fontSize: '13.5px', color: 'var(--text-muted)', textAlign: 'center', lineHeight: 1.5 }}>
          This permanently deletes your account, profile, posts, listings and chats. You won't be able to log in again with it. This can't be undone.
        </p>

        <label style={miniLabel}>Enter your password to confirm</label>
        <input
          type="password"
          value={password}
          onChange={e => { setPassword(e.target.value); setError('') }}
          onKeyDown={e => { if (e.key === 'Enter') handleDelete() }}
          autoComplete="current-password"
          placeholder="Your password"
          style={{ ...compactInput, marginBottom: error ? '8px' : '16px' }}
        />
        {error && <p style={{ fontSize: '12.5px', color: '#EF4444', margin: '0 0 12px', fontWeight: 600 }}>{error}</p>}

        <button
          onClick={handleDelete}
          disabled={!password || busy}
          style={{
            width: '100%', padding: '14px', borderRadius: '14px', border: 'none',
            background: '#EF4444', color: '#fff', fontWeight: 700, fontSize: '14.5px',
            cursor: !password || busy ? 'default' : 'pointer', marginBottom: '10px',
            opacity: !password || busy ? 0.5 : 1,
          }}
        >
          {busy ? 'Deleting…' : 'Delete Account'}
        </button>
        <button
          onClick={onCancel}
          disabled={busy}
          style={{
            width: '100%', padding: '14px', borderRadius: '14px',
            border: '1px solid var(--app-border-soft)', background: 'transparent',
            color: 'var(--text-strong)', fontWeight: 700, fontSize: '14.5px', cursor: 'pointer',
          }}
        >
          Cancel
        </button>
      </div>
      <style>{`
        @keyframes slideUp {
          from { transform: translateY(100%); }
          to { transform: translateY(0); }
        }
      `}</style>
    </div>
  )
}

function ContactSheet({ onClose }) {
  const message = 'Hi, I have a question about PolyNet.'
  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed', inset: 0, zIndex: 400,
        background: 'rgba(0,0,0,0.45)',
        display: 'flex', alignItems: 'flex-end', justifyContent: 'center',
      }}
    >
      <motion.div
        onClick={e => e.stopPropagation()}
        initial={{ y: '100%' }}
        animate={{ y: 0 }}
        exit={{ y: '100%' }}
        transition={{ type: 'spring', stiffness: 340, damping: 32 }}
        style={{
          width: '100%', maxWidth: '420px',
          background: 'var(--card-bg)', borderRadius: '24px 24px 0 0',
          padding: '10px 12px 28px',
        }}
      >
        <div style={{ width: '40px', height: '4px', borderRadius: '2px', background: 'var(--app-border-soft)', margin: '6px auto 14px' }} />
        <h3 style={{ margin: '10px 12px 14px', fontSize: '14.5px', fontWeight: 800, color: 'var(--text-strong)' }}>Contact PolyNet</h3>

        <a
          href={whatsappAppUrl(message)}
          style={{ display: 'flex', alignItems: 'center', gap: '14px', padding: '13px 12px', textDecoration: 'none', borderRadius: '12px' }}
        >
          <div style={{ width: '38px', height: '38px', borderRadius: '50%', background: 'rgba(37,211,102,0.14)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
            <Icon name="whatsapp" size={19} color="#25D366" />
          </div>
          <div style={{ textAlign: 'left' }}>
            <div style={{ fontSize: '14.5px', fontWeight: 600, color: 'var(--text-strong)' }}>WhatsApp</div>
            <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '1px' }}>071 188 1821</div>
          </div>
        </a>

        <a
          href={`mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent('PolyNet Support')}`}
          style={{ display: 'flex', alignItems: 'center', gap: '14px', padding: '13px 12px', textDecoration: 'none', borderRadius: '12px' }}
        >
          <div style={{ width: '38px', height: '38px', borderRadius: '50%', background: 'var(--app-accent-soft)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
            <Icon name="mail" size={17} color="var(--app-accent)" />
          </div>
          <div style={{ textAlign: 'left' }}>
            <div style={{ fontSize: '14.5px', fontWeight: 600, color: 'var(--text-strong)' }}>Email</div>
            <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '1px' }}>{CONTACT_EMAIL}</div>
          </div>
        </a>
      </motion.div>
    </div>
  )
}

function AccountSheet({ onClose, onChangePassword, onDeleteAccount, onLogout }) {
  // Shown only if the browser can't open its own install box.
  const [installHelp, setInstallHelp] = useState('')

  async function handleInstall() {
    if (canPromptInstall()) {
      await promptInstall()
      onClose()
      return
    }
    const platform = getPlatform()
    setInstallHelp(
      platform === 'ios' ? 'In Safari, tap Share, then "Add to Home Screen".'
      : platform === 'inapp' || platform === 'operamini' ? 'Open polynet.co.zw in Chrome, then install it from there.'
      : 'Open your browser menu (⋮ or ≡) and tap "Install app" or "Add to Home screen". If you don\'t see it, PolyNet may already be installed.'
    )
  }

  const rows = [
    // Hidden inside the installed app, where there is nothing to install.
    ...(isStandalone() ? [] : [{ icon: 'download', label: 'Install App', onClick: handleInstall }]),
    { icon: 'lock', label: 'Change Password', onClick: onChangePassword },
    { icon: 'trash', label: 'Delete Account', onClick: onDeleteAccount, danger: true },
    { icon: 'logout', label: 'Log Out', onClick: onLogout, danger: true },
  ]
  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed', inset: 0, zIndex: 400,
        background: 'rgba(0,0,0,0.45)',
        display: 'flex', alignItems: 'flex-end', justifyContent: 'center',
      }}
    >
      <motion.div
        onClick={e => e.stopPropagation()}
        initial={{ y: '100%' }}
        animate={{ y: 0 }}
        exit={{ y: '100%' }}
        transition={{ type: 'spring', stiffness: 340, damping: 32 }}
        style={{
          width: '100%', maxWidth: '420px',
          background: 'var(--card-bg)', borderRadius: '24px 24px 0 0',
          padding: '10px 12px 28px',
        }}
      >
        <div style={{ width: '40px', height: '4px', borderRadius: '2px', background: 'var(--app-border-soft)', margin: '6px auto 14px' }} />
        <h3 style={{ margin: '10px 12px 14px', fontSize: '14.5px', fontWeight: 800, color: 'var(--text-strong)' }}>My Account</h3>

        {installHelp && (
          <p role="status" style={{ margin: '0 12px 8px', fontSize: '13px', lineHeight: 1.5, color: 'var(--text-body)' }}>{installHelp}</p>
        )}

        {rows.map(row => (
          <div
            key={row.label}
            onClick={row.onClick}
            style={{ display: 'flex', alignItems: 'center', gap: '14px', padding: '13px 12px', borderRadius: '12px', cursor: 'pointer' }}
          >
            <div style={{
              width: '38px', height: '38px', borderRadius: '50%',
              background: row.danger ? 'rgba(239,68,68,0.12)' : 'var(--app-accent-soft)',
              display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
            }}>
              <Icon name={row.icon} size={17} color={row.danger ? '#EF4444' : 'var(--app-accent)'} />
            </div>
            <div style={{ fontSize: '14.5px', fontWeight: 600, color: row.danger ? '#EF4444' : 'var(--text-strong)' }}>
              {row.label}
            </div>
          </div>
        ))}
      </motion.div>
    </div>
  )
}

// Asks for the current password first (same idea as deleting an account), so
// someone holding an unlocked phone can't quietly change it.
function ChangePasswordSheet({ onClose, email }) {
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)

  async function handleSave() {
    if (saving) return
    setError('')
    if (!currentPassword) return setError('Enter your current password')
    if (newPassword.length < 6) return setError('Password must be at least 6 characters')
    if (newPassword !== confirmPassword) return setError('Passwords do not match')
    if (newPassword === currentPassword) return setError('New password must be different from your current one')
    setSaving(true)

    // Check the current password by signing in with it. This only refreshes
    // the session; it does not log the person out.
    const { error: verifyErr } = await supabase.auth.signInWithPassword({ email, password: currentPassword })
    if (verifyErr) {
      setSaving(false)
      const msg = (verifyErr.message || '').toLowerCase()
      if (verifyErr.name === 'AuthRetryableFetchError' || msg.includes('fetch') || msg.includes('network')) {
        return setError('No internet connection. Check your data or Wi-Fi and try again.')
      }
      if (verifyErr.status === 429 || msg.includes('rate limit')) {
        return setError('Too many attempts. Please wait a few minutes and try again.')
      }
      return setError('Wrong current password. Please try again.')
    }

    const { error: updateErr } = await supabase.auth.updateUser({ password: newPassword })
    setSaving(false)
    if (updateErr) {
      setError(updateErr.message)
    } else {
      setDone(true)
      setTimeout(onClose, 1400)
    }
  }

  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed', inset: 0, zIndex: 400,
        background: 'rgba(0,0,0,0.45)',
        display: 'flex', alignItems: 'flex-end', justifyContent: 'center',
      }}
    >
      <motion.div
        onClick={e => e.stopPropagation()}
        initial={{ y: '100%' }}
        animate={{ y: 0 }}
        exit={{ y: '100%' }}
        transition={{ type: 'spring', stiffness: 340, damping: 32 }}
        style={{
          width: '100%', maxWidth: '420px',
          background: 'var(--card-bg)', borderRadius: '24px 24px 0 0',
          padding: '10px 20px 28px',
        }}
      >
        <div style={{ width: '40px', height: '4px', borderRadius: '2px', background: 'var(--app-border-soft)', margin: '6px auto 14px' }} />
        <h3 style={{ margin: '10px 0 14px', fontSize: '14.5px', fontWeight: 800, color: 'var(--text-strong)' }}>Change Password</h3>

        {done ? (
          <p style={{ fontSize: '13.5px', color: 'var(--text-body)', textAlign: 'center', padding: '10px 0' }}>✓ Password updated</p>
        ) : (
          <>
            <label style={miniLabel}>Current Password</label>
            <input
              type="password"
              value={currentPassword}
              onChange={e => { setCurrentPassword(e.target.value); setError('') }}
              autoComplete="current-password"
              style={{ ...compactInput, marginBottom: '12px' }}
              placeholder="Your current password"
            />
            <label style={miniLabel}>New Password</label>
            <input
              type="password"
              value={newPassword}
              onChange={e => setNewPassword(e.target.value)}
              autoComplete="new-password"
              style={{ ...compactInput, marginBottom: '12px' }}
              placeholder="At least 6 characters"
            />
            <label style={miniLabel}>Confirm Password</label>
            <input
              type="password"
              value={confirmPassword}
              onChange={e => setConfirmPassword(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') handleSave() }}
              autoComplete="new-password"
              style={{ ...compactInput, marginBottom: '10px' }}
              placeholder="Re-enter new password"
            />
            {error && <p style={{ fontSize: '12.5px', color: '#EF4444', margin: '0 0 10px' }}>{error}</p>}
            <button
              onClick={handleSave}
              disabled={saving}
              style={{
                width: '100%', padding: '13px', borderRadius: '14px', border: 'none',
                background: 'var(--app-accent)', color: '#fff', fontWeight: 700, fontSize: '14px',
                cursor: saving ? 'default' : 'pointer', opacity: saving ? 0.7 : 1, marginTop: '4px',
              }}
            >
              {saving ? 'Saving...' : 'Update Password'}
            </button>
          </>
        )}
      </motion.div>
    </div>
  )
}

async function fetchBlockedUsers(myId) {
  const { data: rows, error } = await supabase
    .from('blocked_users')
    .select('id, blocked_id')
    .eq('blocker_id', myId)

  if (error) {
    console.error('Error fetching blocked users:', error.message)
    return []
  }
  if (!rows || rows.length === 0) return []

  const ids = rows.map(r => r.blocked_id)
  const { data: profilesData, error: profErr } = await supabase
    .from('profiles')
    .select('id, full_name, avatar_url, is_admin, admin_title')
    .in('id', ids)

  if (profErr) {
    console.error('Error fetching blocked profiles:', profErr.message)
    return rows.map(r => ({ rowId: r.id, userId: r.blocked_id, name: 'Unknown user', avatarUrl: null }))
  }

  const byId = {}
  ;(profilesData || []).forEach(p => { byId[p.id] = p })

  return rows.map(r => {
    const p = byId[r.blocked_id]
    return {
      rowId: r.id,
      userId: r.blocked_id,
      name: p ? getDisplayName({ full_name: p.full_name, is_admin: p.is_admin, admin_title: p.admin_title }, 'Unknown user') : 'Unknown user',
      avatarUrl: p ? p.avatar_url : null,
    }
  })
}

function BlockedUsersPage({ session, onBack }) {
  const [loading, setLoading] = useState(true)
  const [blocked, setBlocked] = useState([])
  const [unblockingId, setUnblockingId] = useState(null)

  useEffect(() => {
    let cancelled = false
    fetchBlockedUsers(session.user.id).then(list => {
      if (!cancelled) {
        setBlocked(list)
        setLoading(false)
      }
    })
    return () => { cancelled = true }
  }, [])

  async function handleUnblock(rowId) {
    setUnblockingId(rowId)
    const { error } = await supabase.from('blocked_users').delete().eq('id', rowId)
    if (!error) {
      setBlocked(prev => prev.filter(b => b.rowId !== rowId))
    } else {
      console.error('Error unblocking user:', error.message)
    }
    setUnblockingId(null)
  }

  return (
    <div style={{ minHeight: '100vh', background: 'var(--page-bg)', fontFamily: 'inherit' }}>
      <div style={{ padding: '18px 20px', background: 'var(--card-bg)', borderBottom: '1px solid var(--app-border)', display: 'flex', alignItems: 'center', gap: '12px', position: 'sticky', top: 0, zIndex: 20 }}>
        <div onClick={onBack} style={{ cursor: 'pointer', color: 'var(--text-strong)' }}>
          <Icon name="arrowLeft" size={20} />
        </div>
        <span style={{ fontWeight: 700, fontSize: '15px', color: 'var(--text-strong)' }}>Blocked Users</span>
      </div>

      <div style={{ padding: '16px 20px' }}>
        {loading ? (
          <div style={{ display: 'flex', justifyContent: 'center', padding: '40px 0' }}>
            <div style={{ display: 'flex', gap: '10px' }}>
              {[0, 1, 2].map(i => (
                <div key={i} style={{ width: '8px', height: '8px', borderRadius: '50%', background: 'var(--app-accent)', animation: `dotPulse 1.2s ease-in-out ${i * 0.2}s infinite` }} />
              ))}
            </div>
          </div>
        ) : blocked.length === 0 ? (
          <p style={{ fontSize: '13.5px', color: 'var(--text-muted)', textAlign: 'center', marginTop: '40px' }}>
            Your blocked list is empty. People you block will show up here.
          </p>
        ) : (
          blocked.map(b => (
            <div key={b.rowId} style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '12px 0', borderBottom: '1px solid var(--app-border)' }}>
              <div style={{
                width: '42px', height: '42px', borderRadius: '50%', overflow: 'hidden', flexShrink: 0,
                background: 'var(--app-accent-soft)', display: 'flex', alignItems: 'center', justifyContent: 'center',
                color: 'var(--app-accent)', fontWeight: 700, fontSize: '15px',
              }}>
                {b.avatarUrl ? (
                  <img loading="lazy" decoding="async" src={b.avatarUrl} alt={b.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                ) : (
                  b.name.split(' ').map(n => n[0]).slice(0, 2).join('')
                )}
              </div>
              <div style={{ flex: 1, fontSize: '13.5px', fontWeight: 600, color: 'var(--text-strong)' }}>{b.name}</div>
              <button
                onClick={() => handleUnblock(b.rowId)}
                disabled={unblockingId === b.rowId}
                style={{
                  padding: '7px 14px', borderRadius: '999px', border: '1px solid var(--app-border-soft)',
                  background: 'transparent', color: 'var(--text-strong)', fontWeight: 700, fontSize: '12px',
                  cursor: unblockingId === b.rowId ? 'default' : 'pointer', opacity: unblockingId === b.rowId ? 0.6 : 1,
                }}
              >
                {unblockingId === b.rowId ? '...' : 'Unblock'}
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  )
}

function Profile({ session, onBack, onOpenReportTarget, startOnReports = false, onReportsOpened }) {
  const [showPushHelp, setShowPushHelp] = useState(false)
  const { isDark, toggleTheme } = useTheme()
  const { supported: pushSupported, permission: pushPermission, isSubscribed, subscribing, subscribe, unsubscribe } = usePushNotifications(session)

  async function handlePushToggle(next) {
    if (next) {
      const result = await subscribe()
      if (!result.ok && result.reason === 'denied') {
        // Browser-level permission was denied — nothing more this app
        // can do until the person re-enables it in their browser's own
        // site settings, so no point retrying silently.
      }
    } else {
      await unsubscribe()
    }
  }
  const [editMode, setEditMode] = useState(false)
  const [allPlatformSkills, setAllPlatformSkills] = useState([])
  const [fullName, setFullName] = useState('')
  const [department, setDepartment] = useState('')
  const [deptSearch, setDeptSearch] = useState('')
  const [showDept, setShowDept] = useState(false)
  const [year, setYear] = useState(null)
  const [avatarUrl, setAvatarUrl] = useState(null)
  const [avatarFile, setAvatarFile] = useState(null)
  const [avatarPreview, setAvatarPreview] = useState(null)
  // True when the person tapped "Remove photo" and hasn't saved yet.
  const [avatarRemoved, setAvatarRemoved] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [skills, setSkills] = useState([])
  const [skillSearch, setSkillSearch] = useState('')
  const [showSkillList, setShowSkillList] = useState(false)
  // Optional WhatsApp number, shown to buyers on this person's PolyMart listings.
  const [whatsapp, setWhatsapp] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [message, setMessage] = useState('')
  const [infoPage, setInfoPage] = useState(null)
  const [confirmModal, setConfirmModal] = useState(null)
  const [viewingAvatar, setViewingAvatar] = useState(false)
  const [contactSheetOpen, setContactSheetOpen] = useState(false)
  const [accountSheetOpen, setAccountSheetOpen] = useState(false)
  const [changePasswordOpen, setChangePasswordOpen] = useState(false)
  const [showReports, setShowReports] = useState(startOnReports)
  // Forget the request, so opening Profile later doesn't jump to Reports.
  useEffect(() => { if (startOnReports) onReportsOpened?.() }, [])
  const [showBlockedUsers, setShowBlockedUsers] = useState(false)

  const [isAdmin, setIsAdmin] = useState(false)
  const [adminTitle, setAdminTitle] = useState('')
  const [loadError, setLoadError] = useState(false)
  // The last values known to be saved, so Cancel can put them back.
  const savedRef = useRef(null)

  // Phone back button/gesture closes whichever of these is open instead of
  // leaving the app. Placed before the early returns below (loading /
  // showReports / showBlockedUsers / infoPage) so these hooks run on every
  // render — each is a no-op (isOpen === false) whenever that particular
  // thing isn't open, which covers the loading state automatically.
  useBackClose(showReports, () => setShowReports(false))
  useBackClose(showBlockedUsers, () => setShowBlockedUsers(false))
  useBackClose(!!infoPage, () => setInfoPage(null))
  useBackClose(contactSheetOpen, () => setContactSheetOpen(false))
  useBackClose(accountSheetOpen, () => setAccountSheetOpen(false))
  useBackClose(changePasswordOpen, () => setChangePasswordOpen(false))
  useBackClose(viewingAvatar, () => setViewingAvatar(false))
  useBackClose(!!confirmModal, () => setConfirmModal(null))
  useBackClose(editMode && confirmModal !== 'discard', requestCancel)

  useEffect(() => {
    fetchProfile()
  }, [])

  // Not while editing, so typing is never overwritten.
  useReconnect(() => { if (!editMode) fetchProfile() })

  async function fetchProfile() {
    const [{ data, error: profileError }, { data: skillData, error: skillError }, { data: platformSkills }, { data: waData }] = await Promise.all([
      supabase
        .from('profiles')
        .select('full_name, department, year_of_study, avatar_url, is_admin, admin_title')
        .eq('id', session.user.id)
        .maybeSingle(),
      supabase
        .from('skills')
        .select('id, skill_name')
        .eq('user_id', session.user.id),
      supabase.rpc('skill_names', { p_region: null }),
      // Fetched on its own so a missing column can never break the rest of the profile.
      supabase
        .from('profiles')
        .select('whatsapp_number')
        .eq('id', session.user.id)
        .maybeSingle(),
    ])

    // A failed request must not look like an empty profile. If something was
    // already loaded, keep showing it.
    if (profileError || skillError) {
      if (!savedRef.current) setLoadError(true)
      setLoading(false)
      return
    }
    setLoadError(false)

    if (data) {
      setFullName(data.full_name || '')
      setDepartment(data.department || '')
      setYear(data.year_of_study || null)
      setAvatarUrl(data.avatar_url || null)
      setIsAdmin(!!data.is_admin)
      setAdminTitle(data.admin_title || '')
    }

    const savedWa = normalizeWhatsAppNumber(waData?.whatsapp_number)
    setWhatsapp(savedWa ? formatWhatsAppDisplay(savedWa) : '')

    setSkills(skillData || [])
    savedRef.current = {
      fullName: data?.full_name || '',
      department: data?.department || '',
      year: data?.year_of_study || null,
      adminTitle: data?.admin_title || '',
      whatsapp: savedWa ? formatWhatsAppDisplay(savedWa) : '',
      skills: skillData || [],
    }

    if (platformSkills) {
      const unique = [...new Set(platformSkills.map(s => s.name))].sort()
      setAllPlatformSkills(unique)
    }

    setLoading(false)
  }

  async function handleAvatarSelect(e) {
    const file = e.target.files[0]
    if (!file) return
    setMessage('')

    const quota = await checkStorageQuota(session.user.id)
    if (!quota.ok) {
      setMessage(`You've used your ${quota.usedMB}MB photo allowance. Delete an old post or listing with a photo to free up space.`)
      return
    }

    setUploading(true)
    try {
      const compressed = await compressImage(file)
      setAvatarFile(compressed)
      setAvatarPreview(URL.createObjectURL(compressed))
      setAvatarRemoved(false)
    } catch (err) {
      setMessage('Could not process that image. Try a different one.')
    }
    setUploading(false)
  }

  // Skill changes are only a draft until Save is tapped.
  function addSkill(name) {
    const trimmed = name.trim()
    if (!trimmed) return
    if (skills.find(s => s.skill_name.toLowerCase() === trimmed.toLowerCase())) {
      setSkillSearch('')
      return
    }
    if (skills.length >= MAX_SKILLS) return
    // If it was removed during this edit, bring the saved one back.
    const saved = savedRef.current?.skills.find(s => s.skill_name.toLowerCase() === trimmed.toLowerCase())
    setSkills(prev => [...prev, saved || { id: `new-${Date.now()}`, skill_name: trimmed, isNew: true }])
    setSkillSearch('')
    setShowSkillList(false)
  }

  function removeSkill(id) {
    setSkills(prev => prev.filter(s => s.id !== id))
  }

  // Writes the draft to the database. Returns false if anything failed.
  async function saveSkills() {
    const before = savedRef.current?.skills || []
    const removed = before.filter(b => !skills.some(s => s.id === b.id))
    const added = skills.filter(s => s.isNew)
    let kept = before

    if (removed.length) {
      const { error } = await supabase.from('skills').delete().in('id', removed.map(s => s.id))
      if (error) return false
      kept = before.filter(b => !removed.includes(b))
      savedRef.current.skills = kept
    }
    if (added.length) {
      const { data, error } = await supabase
        .from('skills')
        .insert(added.map(s => ({ user_id: session.user.id, skill_name: s.skill_name })))
        .select('id, skill_name')
      if (error) return false
      kept = [...kept, ...data]
    }
    savedRef.current.skills = kept
    setSkills(kept)
    return true
  }

  async function performSave() {
    setSaving(true)
    setMessage('')
    setConfirmModal(null)

    let newAvatarUrl = avatarUrl

    // "Remove photo" was tapped (and no new photo picked): clear it and tidy
    // up the stored file so it doesn't sit in storage unused.
    if (avatarRemoved && !avatarFile) {
      newAvatarUrl = null
      const { error: removeErr } = await supabase.storage.from('avatars').remove([`${session.user.id}/avatar.webp`])
      if (removeErr) console.error('Could not remove old avatar file:', removeErr.message)
    }

    if (avatarFile) {
      // Fixed path per user (not timestamped) so re-uploading overwrites the
      // same object instead of leaving the old file behind as dead storage.
      const fileName = `${session.user.id}/avatar.webp`
      const { error: uploadErr } = await supabase.storage
        .from('avatars')
        .upload(fileName, avatarFile, { contentType: 'image/webp', upsert: true })

      if (uploadErr) {
        setMessage(`Avatar upload failed: ${uploadErr.message}`)
        setSaving(false)
        return
      }
      const { data: urlData } = supabase.storage.from('avatars').getPublicUrl(fileName)
      // Same path every time means the CDN/browser would keep serving the
      // old cached image without this — the query param forces a fresh fetch.
      newAvatarUrl = `${urlData.publicUrl}?v=${Date.now()}`
    }

    const updatePayload = {
      department,
      avatar_url: newAvatarUrl,
    }
    if (isAdmin) {
      updatePayload.admin_title = adminTitle.trim()
    } else {
      updatePayload.full_name = fullName.trim()
      updatePayload.year_of_study = year
    }

    const { data: updateData, error } = await supabase
      .from('profiles')
      .update(updatePayload)
      .eq('id', session.user.id)
      .select()

    if (error) {
      setMessage(`Save failed: ${error.message}`)
    } else if (!updateData || updateData.length === 0) {
      setMessage('Save failed: no matching profile row found')
    } else {
      // WhatsApp is saved separately (empty = removed) so a missing column
      // can never block the rest of the profile from saving.
      const normalizedWa = normalizeWhatsAppNumber(whatsapp)
      // Only when changed, so a number that failed to load is never wiped.
      const { error: waErr } = whatsapp === savedRef.current?.whatsapp
        ? { error: null }
        : await supabase
          .from('profiles')
          .update({ whatsapp_number: normalizedWa })
          .eq('id', session.user.id)
      const skillsOk = await saveSkills()

      setAvatarUrl(newAvatarUrl)
      setAvatarFile(null)
      setAvatarPreview(null)
      setAvatarRemoved(false)
      setWhatsapp(normalizedWa ? formatWhatsAppDisplay(normalizedWa) : '')
      savedRef.current = {
        ...savedRef.current,
        fullName: fullName.trim(), department, year, adminTitle: adminTitle.trim(),
        whatsapp: waErr ? savedRef.current?.whatsapp : (normalizedWa ? formatWhatsAppDisplay(normalizedWa) : ''),
      }

      if (!skillsOk) {
        setMessage("Your skills couldn't be saved. Check your connection and tap Save again.")
        setSaving(false)
        return
      }
      if (waErr) {
        console.error('Could not save WhatsApp number:', waErr.message)
        setMessage("✓ Profile updated, but your WhatsApp number couldn't be saved yet.")
      } else {
        setMessage('✓ Profile updated')
      }
      setEditMode(false)
      setTimeout(() => setMessage(''), 2500)
    }
    setSaving(false)
  }

  function requestSave() {
    if (!isAdmin && !fullName.trim()) return setMessage('Full name is required')
    if (isAdmin && !adminTitle.trim()) return setMessage('Title is required')
    if (whatsapp.trim() && !normalizeWhatsAppNumber(whatsapp)) {
      return setMessage("That WhatsApp number doesn't look right. Example: 071 188 1821")
    }
    performSave()
  }

  // Really deletes the account. The password is checked by the server-side
  // delete-account function (so nothing signs in or out on this phone while
  // checking). Returns null on success, or a sentence to show if it failed.
  async function performDeleteAccount(password) {
    if (deleting) return 'Please wait…'
    setDeleting(true)

    const { error } = await supabase.functions.invoke('delete-account', { body: { password } })
    if (error) {
      setDeleting(false)
      let reason = null
      let status = null
      try {
        status = error.context?.status ?? null
        reason = (await error.context.json())?.error ?? null
      } catch {}
      console.error('Error deleting account:', error.message, status, reason)
      if (reason === 'wrong_password') return 'Wrong password. Please try again.'
      if (reason === 'rate_limited') return 'Too many attempts. Please wait a few minutes and try again.'
      if (status === 403 && reason) return reason
      if (status === 404) return "Deleting accounts isn't switched on yet. Please contact PolyNet from Settings."
      if (error.name === 'FunctionsFetchError') return 'No internet connection. Check your data or Wi-Fi and try again.'
      return "Couldn't delete your account. Please try again."
    }

    // Their login no longer exists, so just clear this device's session.
    await supabase.auth.signOut({ scope: 'local' })
    setDeleting(false)
    return null
  }

  function hasChanges() {
    const s = savedRef.current
    if (!s) return false
    return fullName !== s.fullName || department !== s.department || year !== s.year ||
      adminTitle !== s.adminTitle || whatsapp !== s.whatsapp || !!avatarFile || avatarRemoved ||
      skills.length !== s.skills.length || skills.some(k => k.isNew)
  }

  function requestCancel() {
    if (saving) return
    if (hasChanges()) setConfirmModal('discard')
    else cancelEdit()
  }

  function cancelEdit() {
    const s = savedRef.current
    if (s) {
      setFullName(s.fullName)
      setDepartment(s.department)
      setYear(s.year)
      setAdminTitle(s.adminTitle)
      setWhatsapp(s.whatsapp)
      setSkills(s.skills)
    }
    setDeptSearch('')
    setSkillSearch('')
    setConfirmModal(null)
    setEditMode(false)
    setAvatarFile(null)
    setAvatarPreview(null)
    setAvatarRemoved(false)
    setMessage('')
    fetchProfile()
  }

  function handleAvatarTap() {
    if (!editMode) setViewingAvatar(true)
  }

  const filteredDepts = DEPARTMENTS.filter(d => d.toLowerCase().includes(deptSearch.toLowerCase()))
  const filteredSkills = allPlatformSkills.filter(s =>
    skillMatches(s, skillSearch) &&
    !skills.find(ms => ms.skill_name.toLowerCase() === s.toLowerCase())
  )
  const displayName = getDisplayName(
    { full_name: fullName, is_admin: isAdmin, admin_title: adminTitle },
    isAdmin ? 'PolyNet Admin' : 'Your Name'
  )
  const initials = displayName.split(' ').map(n => n[0]).slice(0, 2).join('') || 'S'
  const isFounder = session.user.email === FOUNDER_EMAIL

  if (loading) {
    return (
      <div style={{ minHeight: '100vh', background: 'var(--page-bg)', fontFamily: 'inherit' }}>
        <div style={{ padding: '18px 20px 12px', background: 'var(--card-bg)', borderBottom: '1px solid var(--app-border)', position: 'sticky', top: 0, zIndex: 20, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>
          <h1 style={{ margin: 0, fontSize: '18px', fontWeight: 700, color: 'var(--text-strong)' }}>My Profile</h1>
          {/* Same Back pill as the loaded screen, so leaving never has to wait on the fetch. */}
          {onBack && (
            <button
              onClick={onBack}
              aria-label="Back"
              style={{
                cursor: 'pointer', padding: '7px 16px', borderRadius: '999px',
                border: '1px solid var(--app-border-soft)', background: 'var(--page-bg)',
                color: 'var(--text-strong)', fontWeight: 700, fontSize: '13px',
              }}
            >
              Back
            </button>
          )}
        </div>
        <ProfileLoadingSkeleton />
      </div>
    )
  }

  if (showReports) {
    return <ReportsScreen onBack={() => setShowReports(false)} onOpenTarget={onOpenReportTarget} />
  }

  if (showBlockedUsers) {
    return <BlockedUsersPage session={session} onBack={() => setShowBlockedUsers(false)} />
  }

  if (infoPage === 'about') {
    return (
      <InfoPage title="About PolyNet" onBack={() => setInfoPage(null)}>
        <p><strong>PolyNet</strong> connects every student's talent to the people who need it — starting on campus.</p>

        <p style={{ marginTop: '14px' }}>Talented students are often invisible to each other. Someone who can code, design, weld, or tutor has no easy way to be found by classmates who need exactly that skill — so collaborations, friendships, and small businesses that should happen, simply don't.</p>

        <p style={{ marginTop: '14px' }}>PolyNet gives every student a profile built around their real skills, department, and year of study. From there you can search for talent, message people directly, trade services and items in a peer marketplace, stay in the loop through a shared campus feed, and recommend the people who are good to deal with.</p>

        <p style={{ marginTop: '18px', fontWeight: 800, color: 'var(--text-strong)' }}>What you can do here</p>
        <ul style={{ margin: '8px 0 0', paddingLeft: '18px' }}>
          <li style={{ marginBottom: '6px' }}><strong>Student Profiles</strong> — your campus identity: your skills, department, and year of study</li>
          <li style={{ marginBottom: '6px' }}><strong>Skills Search</strong> — find any classmate by what they can do, browse by category, and sort by year of study or most recommended</li>
          <li style={{ marginBottom: '6px' }}><strong>Chats</strong> — message any student privately. New chats start as requests, and the other person chooses whether to accept</li>
          <li style={{ marginBottom: '6px' }}><strong>Recommendations</strong> — once you've chatted with someone, you can recommend them, so other students know who is good to deal with</li>
          <li style={{ marginBottom: '6px' }}><strong>PolyMart</strong> — list items and services with photos, and browse what other students are offering. Payment and handover are arranged directly between students</li>
          <li style={{ marginBottom: '6px' }}><strong>Community Feed</strong> — shoutouts, events, and opportunities in one place, with likes and comments</li>
          <li><strong>Safety tools</strong> — report posts, listings, or users, and block anyone you don't want messaging you</li>
        </ul>

        <p style={{ marginTop: '18px' }}>PolyNet is, and always will be, free for students to join and use. The goal is to make every student visible, connectable, and valuable — first to each other, and eventually to employers and institutions across Zimbabwe.</p>

        <p style={{ marginTop: '18px', color: 'var(--text-muted)' }}>Founded by Clyde Takunda Chiruka.</p>

        <p style={{ marginTop: '14px', color: 'var(--text-muted)' }}>Version 1.0.0</p>
      </InfoPage>
    )
  }

  if (infoPage === 'privacy') {
    return (
      <InfoPage title="Privacy Policy" onBack={() => setInfoPage(null)}>
        <p>This Privacy Policy explains what information PolyNet collects, how it's used, and the choices you have. PolyNet is built for polytechnic students in Zimbabwe, and it's designed to collect only what's needed to make the network useful.</p>

        <p style={{ marginTop: '18px', fontWeight: 800, color: 'var(--text-strong)' }}>Information we collect</p>
        <ul style={{ margin: '8px 0 0', paddingLeft: '18px' }}>
          <li style={{ marginBottom: '6px' }}><strong>Account info</strong> — your name, department, year of study, and the email you sign up with</li>
          <li style={{ marginBottom: '6px' }}><strong>Profile content</strong> — your avatar, skills, and anything else you choose to add to your profile</li>
          <li style={{ marginBottom: '6px' }}><strong>WhatsApp number (optional)</strong> — only if you choose to add one, so buyers can contact you about your PolyMart listings</li>
          <li style={{ marginBottom: '6px' }}><strong>Activity you create</strong> — feed posts, comments, likes, PolyMart listings, and messages you send</li>
          <li><strong>Basic usage data</strong> — things like when you signed up and when you were last active, used to keep the app working properly</li>
        </ul>
        <p style={{ marginTop: '10px' }}>We don't ask for or store payment details, national ID numbers, or any information beyond what's needed to run your profile and the features above.</p>

        <p style={{ marginTop: '18px', fontWeight: 800, color: 'var(--text-strong)' }}>How we use it</p>
        <p style={{ marginTop: '8px' }}>Your information is used to run the core features of PolyNet: showing your profile to other students, making you findable through Skills Search, publishing what you post to the Feed and PolyMart, and delivering your messages in Chats. We don't use your data for advertising, and we don't sell it to third parties.</p>

        <p style={{ marginTop: '18px', fontWeight: 800, color: 'var(--text-strong)' }}>PolyMart &amp; payments</p>
        <p style={{ marginTop: '8px' }}>PolyMart is a listings board for students to advertise items and services to each other — <strong>PolyNet does not process payments or handle any part of a transaction.</strong> If you buy or sell through PolyMart, you and the other student arrange payment and exchange directly between yourselves, outside the app. PolyNet only stores the listing details (title, price, description, photos, and category) that you choose to post.</p>

        <p style={{ marginTop: '18px', fontWeight: 800, color: 'var(--text-strong)' }}>Messaging</p>
        <p style={{ marginTop: '8px' }}>Chats messages are stored so your conversations stay available when you come back to the app, and so the person you're messaging can read them. Only the people in a conversation can see its messages.</p>

        <p style={{ marginTop: '18px', fontWeight: 800, color: 'var(--text-strong)' }}>Who can see what</p>
        <p style={{ marginTop: '8px' }}>Your profile, skills, feed posts, and PolyMart listings are visible to other signed-in students on PolyNet, since the whole point of the app is to make your skills discoverable. Your photo (or initials) may appear on a skill’s card in Skills. We count how many students view your profile and, if more than 5 do in a week, tell you the number. Nobody is shown who viewed. If you add a WhatsApp number, it is shown to other students on your PolyMart listings, and you can remove it at any time from Edit Profile. Direct messages are private to the conversation they're sent in.</p>

        <p style={{ marginTop: '18px', fontWeight: 800, color: 'var(--text-strong)' }}>Reporting &amp; moderation</p>
        <p style={{ marginTop: '8px' }}>If you report a post, listing, or user, the report (including the content reported and your account) is shared with PolyNet's moderators so it can be reviewed. You can also block another user, which stops them from messaging you.</p>

        <p style={{ marginTop: '18px', fontWeight: 800, color: 'var(--text-strong)' }}>Where your data lives</p>
        <p style={{ marginTop: '8px' }}>PolyNet is built on Supabase for its database, authentication, and file storage, and hosted on Vercel. Reasonable technical safeguards (including access controls on the database) are in place to keep your data secure, but no online service can guarantee absolute security.</p>

        <p style={{ marginTop: '18px', fontWeight: 800, color: 'var(--text-strong)' }}>Your control over your data</p>
        <p style={{ marginTop: '8px' }}>You can edit or remove your profile info, skills, WhatsApp number, posts, and listings at any time from within the app. You can delete individual chats, and you can delete your account at any time from Settings, which permanently removes your account and associated data.</p>

        <p style={{ marginTop: '18px', fontWeight: 800, color: 'var(--text-strong)' }}>Changes to this policy</p>
        <p style={{ marginTop: '8px' }}>As PolyNet grows, this policy may be updated to reflect new features. If changes are significant, we'll do our best to make that clear within the app.</p>

        <p style={{ marginTop: '18px', color: 'var(--text-muted)' }}>Questions about your data? Reach out via Contact PolyNet in Settings.</p>
      </InfoPage>
    )
  }

  return (
    <div style={{ minHeight: '100vh', background: 'var(--page-bg)', fontFamily: 'inherit', paddingBottom: '24px' }}>

      {/* Header — Save lives here, top-right, next to Cancel while editing.
          justify-content: space-between keeps the title pinned left and
          this action group flush against the right edge. */}
      <div style={{
        padding: '16px 20px',
        background: 'var(--card-bg)',
        borderBottom: '1px solid var(--app-border)',
        position: 'sticky',
        top: 0,
        zIndex: 20,
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
      }}>
        <h1 style={{ margin: 0, fontSize: '18px', fontWeight: 700, color: 'var(--text-strong)' }}>
          {editMode ? 'Edit Profile' : 'My Profile'}
        </h1>

        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <AnimatePresence mode="wait">
            {editMode ? (
              <motion.div
                key="edit-actions"
                initial={{ opacity: 0, x: 8 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 8 }}
                transition={{ duration: 0.18 }}
                style={{ display: 'flex', alignItems: 'center', gap: '14px' }}
              >
                <span
                  onClick={requestCancel}
                  style={{ color: 'var(--text-muted)', fontSize: '13px', fontWeight: 700, cursor: 'pointer' }}
                >
                  Cancel
                </span>
                <motion.button
                  onClick={requestSave}
                  disabled={saving || uploading}
                  whileTap={{ scale: 0.94 }}
                  style={{
                    display: 'flex', alignItems: 'center', gap: '6px',
                    padding: '7px 16px', borderRadius: '999px', border: 'none',
                    background: 'var(--app-accent)', color: '#fff', fontWeight: 700, fontSize: '13px',
                    cursor: saving || uploading ? 'default' : 'pointer',
                    opacity: saving || uploading ? 0.75 : 1,
                    boxShadow: 'var(--shadow-accent)',
                  }}
                >
                  {saving ? (
                    <>
                      <div style={{ display: 'flex', gap: '3px' }}>
                        {[0, 1, 2].map(i => (
                          <div key={i} style={{ width: '4px', height: '4px', borderRadius: '50%', background: '#fff', animation: `dotPulse 1.2s ease-in-out ${i * 0.15}s infinite` }} />
                        ))}
                      </div>
                      Saving
                    </>
                  ) : uploading ? (
                    'Processing...'
                  ) : (
                    <>
                      <Icon name="check" size={13} />
                      Save
                    </>
                  )}
                </motion.button>
              </motion.div>
            ) : (
              onBack && (
                <motion.button
                  key="back-button"
                  onClick={onBack}
                  aria-label="Back"
                  initial={{ opacity: 0, x: 8 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: 8 }}
                  transition={{ duration: 0.18 }}
                  style={{
                    cursor: 'pointer',
                    padding: '7px 16px',
                    borderRadius: '999px',
                    border: '1px solid var(--app-border-soft)',
                    background: 'var(--page-bg)',
                    color: 'var(--text-strong)',
                    fontWeight: 700,
                    fontSize: '13px',
                  }}
                >
                  Back
                </motion.button>
              )
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* Message banner — replaces the old bottom-bar toast. Slides down
          from under the header for both validation errors and success. */}
      <AnimatePresence>
        {message && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2 }}
            style={{ overflow: 'hidden' }}
          >
            <p style={{
              margin: 0, padding: '10px 20px', fontSize: '12.5px', textAlign: 'center', fontWeight: 700,
              background: message.startsWith('✓') ? 'rgba(22,163,74,0.1)' : 'rgba(239,68,68,0.1)',
              color: message.startsWith('✓') ? '#16A34A' : '#EF4444',
            }}>
              {message}
            </p>
          </motion.div>
        )}
      </AnimatePresence>

      <div style={{ padding: '16px' }}>

        {loadError ? (
          <div role="alert" style={{ ...cardStyle, marginTop: 0, textAlign: 'center' }}>
            <p style={{ margin: '0 0 10px', fontSize: '13.5px', color: 'var(--text-strong)' }}>Couldn't load your profile. Check your connection.</p>
            <button
              onClick={() => { setLoading(true); fetchProfile() }}
              style={{ padding: '9px 18px', borderRadius: '999px', border: 'none', background: 'var(--app-accent)', color: '#fff', fontWeight: 700, fontSize: '13px', cursor: 'pointer' }}
            >
              Retry
            </button>
          </div>
        ) : (
        <div style={{
          borderRadius: '22px', overflow: 'hidden', border: '1px solid var(--app-border)',
          boxShadow: '0 10px 32px rgba(124,58,237,0.28)',
          background: 'var(--card-bg)',
        }}>
          <div style={{ padding: '16px 14px 14px', textAlign: 'center' }}>
            <label style={{ position: 'relative', cursor: 'pointer', display: 'inline-block' }}>
              <motion.div
                onClick={handleAvatarTap}
                whileTap={{ scale: 0.96 }}
                style={{
                  width: '86px', height: '86px', borderRadius: '50%', overflow: 'hidden',
                  background: 'var(--app-accent-soft)', display: 'flex', alignItems: 'center', justifyContent: 'center',
                  boxShadow: '0 8px 24px rgba(124,58,237,0.45)',
                }}
              >
                {(!avatarRemoved && (avatarPreview || avatarUrl)) ? (
                  <motion.img
                    layoutId="profile-avatar-image"
                    src={avatarPreview || avatarUrl}
                    alt="avatar"
                    style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                    onError={(e) => { e.target.style.display = 'none' }}
                  />
                ) : (
                  <span style={{ color: 'var(--app-accent)', fontSize: '26px', fontWeight: 700 }}>{initials}</span>
                )}
              </motion.div>
              {editMode && (
                <div style={{ position: 'absolute', right: '0', bottom: '2px', width: '26px', height: '26px', borderRadius: '9px', background: 'var(--app-accent)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', border: '2px solid var(--card-bg)' }}>
                  <Icon name="camera" size={13} />
                </div>
              )}
              {editMode && <input type="file" accept="image/*" onChange={handleAvatarSelect} style={{ display: 'none' }} />}
            </label>

            {editMode && !avatarRemoved && (avatarPreview || avatarUrl) && (
              <div>
                <button
                  type="button"
                  onClick={() => { setAvatarRemoved(true); setAvatarFile(null); setAvatarPreview(null) }}
                  style={{
                    marginTop: '10px', padding: '6px 14px', borderRadius: '999px',
                    border: '1px solid var(--danger)', background: 'transparent',
                    color: 'var(--danger)', fontWeight: 700, fontSize: '12px', cursor: 'pointer',
                  }}
                >
                  Remove photo
                </button>
              </div>
            )}

            {!editMode ? (
              <>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px', marginTop: '8px' }}>
                  <div style={{ fontSize: '18px', fontWeight: 800, color: 'var(--text-strong)' }}>
                    {displayName}
                  </div>
                  {isAdmin && <VerifiedBadge size={15} />}
                </div>

                {(department || (!isAdmin && year)) && (
                  <div style={{ fontSize: '12.5px', color: 'var(--text-muted)', marginTop: '1px' }}>
                    {[department, !isAdmin && year ? `Year ${year}` : null].filter(Boolean).join(', ')}
                  </div>
                )}

                {skills.length > 0 ? (
                  <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '5px', marginTop: '10px' }}>
                    {skills.map(skill => (
                      <span key={skill.id} style={{ background: 'var(--app-accent-soft)', color: 'var(--app-accent)', borderRadius: '999px', padding: '5px 8px', fontSize: '11px', fontWeight: 700 }}>
                        {skill.skill_name}
                      </span>
                    ))}
                  </div>
                ) : !isAdmin && (
                  <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '8px' }}>
                    No skills yet. Add some so students can find you.
                  </div>
                )}

                {whatsapp && (
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '5px', marginTop: '8px', fontSize: '12.5px', color: 'var(--text-muted)' }}>
                    <Icon name="whatsapp" size={13} color={WHATSAPP_GREEN} />
                    {whatsapp}
                  </div>
                )}

                <ProfileActivity userId={session.user.id} />

                <button
                  onClick={() => setEditMode(true)}
                  style={{
                    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px',
                    width: 'fit-content', margin: '0 auto', padding: '9px 18px', borderRadius: '999px', border: 'none',
                    background: 'var(--app-accent)', color: '#fff', fontWeight: 700, fontSize: '13px', cursor: 'pointer',
                    boxShadow: 'var(--shadow-accent)',
                  }}
                >
                  <Icon name="edit" size={13} />
                  Edit Profile
                </button>
              </>
            ) : (
              !isAdmin && (
                <div style={{ marginTop: '10px', textAlign: 'left' }}>
                  <label style={miniLabel}>Full Name</label>
                  <input value={fullName} onChange={e => setFullName(e.target.value)} style={compactInput} />
                </div>
              )
            )}
          </div>
        </div>

        )}

        {editMode && (
          <>
            {isAdmin && (
              <div style={cardStyle}>
                <div style={miniLabel}>Title</div>
                <input
                  value={adminTitle}
                  onChange={e => setAdminTitle(e.target.value)}
                  placeholder="e.g. HOD Electrical Engineering, Principal, SRC President"
                  style={compactInput}
                />
              </div>
            )}

            <div style={cardStyle}>
              <div style={miniLabel}>Department{isAdmin ? ' you represent' : ''}</div>
              <div style={{ position: 'relative' }}>
                <input
                  value={department || deptSearch}
                  onChange={e => { setDeptSearch(e.target.value); setDepartment(''); setShowDept(true) }}
                  onFocus={() => { setShowDept(true); if (department) setDeptSearch('') }}
                  onBlur={() => setTimeout(() => setShowDept(false), 150)}
                  placeholder="Search department..."
                  style={compactInput}
                />
                {showDept && filteredDepts.length > 0 && (
                  <div style={dropdownStyle}>
                    {filteredDepts.map(d => (
                      <div key={d} onMouseDown={() => { setDepartment(d); setDeptSearch(''); setShowDept(false) }} style={dropdownItem}>
                        {d}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {!isAdmin && (
              <div style={cardStyle}>
                <div style={miniLabel}>Year of Study</div>
                <div style={{ display: 'flex', gap: '6px' }}>
                  {[1, 2, 3, 4, 5].map(y => (
                    <button key={y} type="button" onClick={() => setYear(y)} style={{ flex: 1, padding: '9px 0', borderRadius: '10px', border: year === y ? 'none' : '1px solid var(--app-border-soft)', background: year === y ? 'var(--app-accent)' : 'var(--page-bg)', color: year === y ? '#fff' : 'var(--text-muted)', fontWeight: 700, cursor: 'pointer', fontSize: '13px' }}>
                      {y}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div style={cardStyle}>
              <div style={miniLabel}>Skills ({skills.length}/{MAX_SKILLS})</div>
              {skills.length > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '8px' }}>
                  {skills.map(skill => (
                    <div key={skill.id} style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', background: 'var(--app-accent-soft)', border: '1px solid var(--app-border-soft)', borderRadius: '999px', padding: '5px 9px' }}>
                      <span style={{ color: 'var(--app-accent)', fontSize: '12px', fontWeight: 700 }}>{skill.skill_name}</span>
                      <span onClick={() => removeSkill(skill.id)} style={{ color: 'var(--danger)', cursor: 'pointer', fontWeight: 800, fontSize: '13px' }}>×</span>
                    </div>
                  ))}
                </div>
              )}
              {skills.length >= MAX_SKILLS ? (
                <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                  You can list up to {MAX_SKILLS} skills. Remove one to add another.
                </div>
              ) : (
              <div style={{ position: 'relative' }}>
                <input
                  value={skillSearch}
                  onChange={e => { setSkillSearch(e.target.value); setShowSkillList(true) }}
                  onFocus={() => setShowSkillList(true)}
                  onBlur={() => setTimeout(() => setShowSkillList(false), 150)}
                  onKeyDown={e => { if (e.key === 'Enter' && skillSearch.trim()) addSkill(skillSearch) }}
                  placeholder="Type to search or add a skill..."
                  style={compactInput}
                />
                {showSkillList && skillSearch.length > 0 && (
                  <div style={dropdownStyle}>
                    {!allPlatformSkills.find(s => s.toLowerCase() === skillSearch.toLowerCase()) && (
                      <div onMouseDown={() => addSkill(skillSearch)} style={{ ...dropdownItem, color: 'var(--app-accent)', fontWeight: 700 }}>
                        + Add "{skillSearch}" as a new skill
                      </div>
                    )}
                    {filteredSkills.length === 0 && skillSearch.length > 0 && (
                      <div style={{ padding: '10px 12px', fontSize: '12px', color: 'var(--text-muted)' }}>
                        No matches yet — be the first to add this skill!
                      </div>
                    )}
                    {filteredSkills.slice(0, 8).map(s => (
                      <div key={s} onMouseDown={() => addSkill(s)} style={dropdownItem}>{s}</div>
                    ))}
                  </div>
                )}
              </div>
              )}
            </div>

            <div style={cardStyle}>
              <div style={{ ...miniLabel, display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Icon name="whatsapp" size={12} color={WHATSAPP_GREEN} />
                WhatsApp number <span style={{ fontWeight: 600, textTransform: 'none', letterSpacing: 0 }}>(optional)</span>
              </div>
              <input
                type="tel"
                inputMode="tel"
                value={whatsapp}
                onChange={e => setWhatsapp(e.target.value.replace(/[^0-9+ ]/g, ''))}
                placeholder="e.g. 071 188 1821"
                autoComplete="tel"
                style={compactInput}
              />
              <p style={{ margin: '7px 0 0', fontSize: '11.5px', color: 'var(--text-muted)', lineHeight: 1.4 }}>
                Shown to buyers on your PolyMart listings. Leave it empty to keep it private.
              </p>
            </div>
          </>
        )}

        {!editMode && (
          <>
            <div style={{ fontSize: '11px', fontWeight: 800, letterSpacing: '1.2px', color: 'var(--text-muted)', textTransform: 'uppercase', textAlign: 'left', margin: '14px 4px 6px' }}>
              Preferences
            </div>
            <div style={{ background: 'var(--card-bg)', borderRadius: '18px', border: '1px solid var(--app-border)', padding: '4px 14px' }}>
              <SettingsRow icon="moon" label="Dark Mode" trailing={<Toggle checked={isDark} onChange={toggleTheme} />} />
              {pushSupported && (
                <SettingsRow
                  icon="bell"
                  label="Push Notifications"
                  onClick={pushPermission === 'denied' ? () => setShowPushHelp(v => !v) : undefined}
                  trailing={
                    pushPermission === 'denied' ? (
                      <Toggle checked={false} onChange={() => setShowPushHelp(v => !v)} />
                    ) : (
                      <Toggle checked={isSubscribed} onChange={handlePushToggle} disabled={subscribing} />
                    )
                  }
                />
              )}
              {pushSupported && pushPermission === 'denied' && showPushHelp && (
                <div style={{ textAlign: 'left', fontSize: '12px', lineHeight: 1.55, color: 'var(--text-body)', padding: '10px 0', borderBottom: '1px solid var(--app-border)' }}>
                  Your phone is blocking PolyNet’s notifications. To allow them:
                  <div><b>In Chrome:</b> tap the icon left of the web address, then Permissions, then allow Notifications.</div>
                  <div><b>Installed app:</b> open your phone’s Settings, then Apps, PolyNet, Notifications.</div>
                  Then close PolyNet and open it again.
                </div>
              )}
              <SettingsRow icon="info" label="About PolyNet" onClick={() => setInfoPage('about')} />
              <SettingsRow icon="shield" label="Privacy Policy" onClick={() => setInfoPage('privacy')} />
              <SettingsRow icon="ban" label="Blocked Users" onClick={() => setShowBlockedUsers(true)} />
              <SettingsRow icon="phone" label="Contact PolyNet" onClick={() => setContactSheetOpen(true)} isLast={!isFounder} />
              {isFounder && (
                <SettingsRow icon="flag" label="Reports" onClick={() => setShowReports(true)} isLast />
              )}
            </div>

            <button
              onClick={() => setAccountSheetOpen(true)}
              style={{
                width: '100%', padding: '13px', borderRadius: '14px',
                border: '1px solid var(--danger)', background: 'transparent',
                color: 'var(--danger)', fontWeight: 700, fontSize: '13.5px',
                cursor: 'pointer', marginTop: '14px',
              }}
            >
              My Account
            </button>

          </>
        )}
      </div>

      <AnimatePresence>
        {viewingAvatar && (
          <motion.div
            initial={{ opacity: 1 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={() => setViewingAvatar(false)}
            style={{
              position: 'fixed', inset: 0, zIndex: 300,
              background: 'rgba(10,10,14,0.97)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}
          >
            {avatarUrl ? (
              <motion.img
                layoutId="profile-avatar-image"
                transition={{ type: 'spring', stiffness: 260, damping: 28 }}
                src={avatarUrl}
                alt={displayName}
                onClick={(e) => e.stopPropagation()}
                style={{ maxWidth: '88%', maxHeight: '78vh', borderRadius: '24px', objectFit: 'contain' }}
              />
            ) : (
              <div style={{
                width: '180px', height: '180px', borderRadius: '50%',
                background: 'var(--app-accent-soft)', display: 'flex',
                alignItems: 'center', justifyContent: 'center',
              }}>
                <span style={{ fontSize: '56px', fontWeight: 700, color: 'var(--app-accent)' }}>{initials}</span>
              </div>
            )}

            <div
              onClick={() => setViewingAvatar(false)}
              style={{
                position: 'absolute', top: '16px', right: '16px',
                width: '38px', height: '38px', borderRadius: '50%',
                background: 'rgba(255,255,255,0.15)', backdropFilter: 'blur(6px)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                color: '#fff', cursor: 'pointer',
              }}
            >
              <Icon name="x" size={19} color="#fff" />
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {contactSheetOpen && (
          <ContactSheet onClose={() => setContactSheetOpen(false)} />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {accountSheetOpen && (
          <AccountSheet
            onClose={() => setAccountSheetOpen(false)}
            onChangePassword={() => { setAccountSheetOpen(false); setChangePasswordOpen(true) }}
            onDeleteAccount={() => { setAccountSheetOpen(false); setConfirmModal('delete') }}
            onLogout={() => { setAccountSheetOpen(false); setConfirmModal('logout') }}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {changePasswordOpen && (
          <ChangePasswordSheet email={session?.user?.email} onClose={() => setChangePasswordOpen(false)} />
        )}
      </AnimatePresence>

      {confirmModal === 'discard' && (
        <ConfirmModal
          title="Discard changes?"
          body="Your edits haven't been saved."
          confirmLabel="Discard"
          danger
          onConfirm={cancelEdit}
          onCancel={() => setConfirmModal(null)}
        />
      )}

      {confirmModal === 'logout' && (
        <ConfirmModal
          title="Log out of PolyNet?"
          body="You'll need to sign in again to access your profile, feed and messages."
          confirmLabel="Log Out"
          danger
          onConfirm={() => supabase.auth.signOut()}
          onCancel={() => setConfirmModal(null)}
        />
      )}

      {confirmModal === 'delete' && (
        <DeleteAccountSheet
          onConfirm={performDeleteAccount}
          onCancel={() => setConfirmModal(null)}
        />
      )}

      <style>{`
        @keyframes dotPulse {
          0%, 100% { opacity: 0.3; transform: scale(0.8); }
          50% { opacity: 1; transform: scale(1.15); }
        }
      `}</style>
    </div>
  )
}

// Posts, listings and recommendations under the profile. Tapping a number opens the list.
function ProfileActivity({ userId }) {
  const [data, setData] = useState({})
  const [open, setOpen] = useState(null)
  useBackClose(!!open, () => setOpen(null))

  useEffect(() => {
    let live = true
    const put = (key, rows) => live && setData(d => ({ ...d, [key]: rows }))
    supabase.from('feed_posts').select('id, content').eq('author_id', userId)
      // Same rule as the feed: expired posts are gone.
      .or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`)
      .order('created_at', { ascending: false })
      .then(({ data: rows, error }) => { if (!error) put('Posts', (rows || []).map(r => ({ id: r.id, text: r.content || 'Photo post' }))) })
    supabase.from('marketplace_listings').select('id, title').eq('seller_id', userId).eq('sold', false)
      .order('created_at', { ascending: false })
      .then(({ data: rows, error }) => { if (!error) put('Listings', (rows || []).map(r => ({ id: r.id, text: r.title }))) })
    supabase.from('recommendations').select('id, recommender_id').eq('recommended_id', userId)
      .then(async ({ data: rows, error }) => {
        if (error) return
        const ids = (rows || []).map(r => r.recommender_id)
        const { data: people } = ids.length
          ? await supabase.from('profiles').select('id, full_name').in('id', ids)
          : { data: [] }
        put('Recommendations', (rows || []).map(r => ({ id: r.id, text: people?.find(p => p.id === r.recommender_id)?.full_name || 'A student' })))
      })
    return () => { live = false }
  }, [userId])

  return (
    <>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', margin: '12px 0', borderTop: '1px solid var(--app-border)', borderBottom: '1px solid var(--app-border)' }}>
        {['Posts', 'Listings', 'Recommendations'].map((label, i) => (
          <button key={label} type="button" onClick={() => data[label] && setOpen(label)}
            style={{ padding: '9px 0', background: 'none', border: 'none', borderLeft: i ? '1px solid var(--app-border)' : 'none', cursor: 'pointer' }}>
            <div style={{ fontSize: '16px', fontWeight: 800, color: 'var(--text-strong)' }}>{data[label]?.length ?? '–'}</div>
            <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{label}</div>
          </button>
        ))}
      </div>
      {open && (
        <div onClick={() => setOpen(null)} style={{ position: 'fixed', inset: 0, zIndex: 200, background: 'rgba(0,0,0,0.45)', display: 'flex', alignItems: 'flex-end' }}>
          <div onClick={e => e.stopPropagation()} style={{ width: '100%', maxHeight: '70vh', overflowY: 'auto', background: 'var(--card-bg)', borderRadius: '22px 22px 0 0', padding: '16px 18px calc(16px + env(safe-area-inset-bottom, 0px))', textAlign: 'left' }}>
            <div style={{ fontSize: '16px', fontWeight: 800, color: 'var(--text-strong)', marginBottom: '6px' }}>
              {open === 'Recommendations' ? 'Recommended by' : `My ${open.toLowerCase()}`}
            </div>
            {data[open].length === 0 && <div style={{ fontSize: '13px', color: 'var(--text-muted)', padding: '8px 0' }}>Nothing here yet.</div>}
            {data[open].map(item => (
              <div key={item.id} style={{ fontSize: '13.5px', color: 'var(--text-body)', padding: '10px 0', borderTop: '1px solid var(--app-border)' }}>{item.text}</div>
            ))}
          </div>
        </div>
      )}
    </>
  )
}

function SettingsRow({ icon, label, onClick, trailing, isLast }) {
  return (
    <div onClick={onClick} style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '9px 0', borderBottom: isLast ? 'none' : '1px solid var(--app-border)', cursor: onClick ? 'pointer' : 'default' }}>
      <div style={{ width: '30px', height: '30px', borderRadius: '9px', background: 'var(--app-accent-soft)', color: 'var(--app-accent)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <Icon name={icon} size={14} />
      </div>
      <div style={{ flex: 1, fontSize: '13.5px', fontWeight: 600, textAlign: 'left', color: 'var(--text-strong)' }}>{label}</div>
      {trailing || <Icon name="chevronRight" size={15} color="var(--text-muted)" />}
    </div>
  )
}

function Toggle({ checked, onChange, disabled }) {
  return (
    <div
      onClick={disabled ? undefined : () => onChange(!checked)}
      style={{
        width: '42px', height: '24px', borderRadius: '12px',
        background: checked ? 'var(--app-accent)' : 'var(--app-border-soft)',
        position: 'relative', cursor: disabled ? 'default' : 'pointer',
        opacity: disabled ? 0.6 : 1, transition: 'background 0.2s',
      }}
    >
      <div style={{ width: '18px', height: '18px', borderRadius: '50%', background: '#fff', position: 'absolute', top: '3px', left: checked ? '21px' : '3px', transition: 'left 0.2s', boxShadow: '0 1px 3px rgba(0,0,0,0.2)' }} />
    </div>
  )
}

// Shimmering skeleton for the initial profile load — mirrors the real
// layout (avatar card + preferences list) so nothing visually "jumps"
// once the real data arrives, and replaces the old plain three-dot
// spinner that used to show here.
import { SkeletonShimmerStyle, shimmerStyle as feedShimmer } from './Skeleton'

const profileShimmerBg = { ...feedShimmer }

function ProfileLoadingSkeleton() {
  return (
    <div style={{ padding: '16px' }}>
      <SkeletonShimmerStyle />

      <div style={{
        borderRadius: '22px', border: '1px solid var(--app-border)', background: 'var(--card-bg)',
        padding: '28px 18px 24px', display: 'flex', flexDirection: 'column', alignItems: 'center',
      }}>
        <div style={{ width: '86px', height: '86px', borderRadius: '50%', ...profileShimmerBg }} />
        <div style={{ width: '140px', height: '16px', borderRadius: '6px', marginTop: '14px', ...profileShimmerBg }} />
        <div style={{ width: '100px', height: '12px', borderRadius: '6px', marginTop: '8px', ...profileShimmerBg }} />
        <div style={{ width: '110px', height: '32px', borderRadius: '999px', marginTop: '16px', ...profileShimmerBg }} />
      </div>

      <div style={{ width: '90px', height: '11px', borderRadius: '5px', margin: '20px 4px 8px', ...profileShimmerBg }} />
      <div style={{ background: 'var(--card-bg)', borderRadius: '18px', border: '1px solid var(--app-border)', padding: '4px 14px' }}>
        {[0, 1, 2, 3].map(i => (
          <div key={i} style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '12px 0', borderBottom: i === 3 ? 'none' : '1px solid var(--app-border)' }}>
            <div style={{ width: '30px', height: '30px', borderRadius: '9px', flexShrink: 0, ...profileShimmerBg }} />
            <div style={{ flex: 1, height: '13px', borderRadius: '6px', ...profileShimmerBg }} />
          </div>
        ))}
      </div>
    </div>
  )
}

const cardStyle = { background: 'var(--card-bg)', borderRadius: '18px', border: '1px solid var(--app-border)', padding: '14px', marginTop: '10px' }

const miniLabel = {
  fontSize: '10px', fontWeight: 800, letterSpacing: '1px', textTransform: 'uppercase',
  color: 'var(--text-muted)', marginBottom: '7px',
}

const compactInput = {
  width: '100%', padding: '10px 12px', borderRadius: '10px',
  border: '1px solid var(--app-border-soft)', background: 'var(--page-bg)', color: 'var(--text-strong)',
  outline: 'none', boxSizing: 'border-box', fontSize: '13.5px',
}

const dropdownStyle = {
  position: 'absolute', top: 'calc(100% + 4px)', left: 0, right: 0,
  background: 'var(--card-bg)', border: '1px solid var(--app-border)', borderRadius: '12px',
  maxHeight: '180px', overflowY: 'auto', zIndex: 50, boxShadow: 'var(--shadow-card)',
}

const dropdownItem = {
  padding: '10px 12px', fontSize: '12.5px', color: 'var(--text-strong)',
  cursor: 'pointer', borderBottom: '1px solid var(--app-border)',
}

// Shown instead of a blank page if part of the app crashes.
class CrashScreen extends Component {
  state = { crashed: false }

  static getDerivedStateFromError() {
    return { crashed: true }
  }

  componentDidCatch(error, info) {
    console.error('PolyNet crashed:', error, info.componentStack)
  }

  render() {
    if (!this.state.crashed) return this.props.children
    return (
      <div role="alert" style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '32px', textAlign: 'center', background: '#0B0714', color: '#fff', fontFamily: 'inherit' }}>
        <h1 style={{ margin: '0 0 10px', fontSize: '30px', color: '#C084FC', fontFamily: "'Baloo 2', sans-serif" }}>PolyNet</h1>
        <p style={{ margin: '0 0 20px', fontSize: '15px' }}>Something went wrong. Reload to carry on.</p>
        <button type="button" onClick={() => window.location.reload()} style={{ padding: '12px 26px', borderRadius: '999px', border: 'none', background: '#7C3AED', color: '#fff', fontWeight: 700, fontSize: '14px', cursor: 'pointer' }}>
          Reload
        </button>
      </div>
    )
  }
}

export default function ProfileWithCrashScreen(props) {
  return <CrashScreen><Profile {...props} /></CrashScreen>
}
