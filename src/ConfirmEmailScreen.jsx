import { useState, useEffect, useRef } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { supabase } from './supabase'
import { clearPendingSignup } from './pendingSignup'
import { useBackClose } from './UseBackClose'

const RESEND_COOLDOWN_S = 60
const LOGIN_COOLDOWN_MS = 2000

// Turns a sign-in error into a short title + sentence for the popup.
function describeLoginError(error, email, hadSavedPassword) {
  const msg = (error?.message || '').toLowerCase()
  const code = (error?.code || '').toLowerCase()
  if (msg.includes('failed to fetch') || msg.includes('network') || error?.name === 'AuthRetryableFetchError') {
    return { title: 'No connection', body: 'Check your data or Wi-Fi and try again.' }
  }
  if (code.includes('rate_limit') || msg.includes('rate limit') || msg.includes('too many')) {
    return { title: 'Too many attempts', body: 'Please wait a few minutes and try again.' }
  }
  if (code === 'email_not_confirmed' || msg.includes('email not confirmed')) {
    return {
      title: 'Not confirmed yet',
      body: `Open the email we sent to ${email} and tap "Confirm Signup", then try again.`,
    }
  }
  if (code === 'invalid_credentials' || msg.includes('invalid login credentials')) {
    return {
      title: 'Account not confirmed yet',
      body: hadSavedPassword
        ? "We couldn't log you in. Your email isn't confirmed yet, or the account doesn't exist yet. Check your inbox and spam folder, then try again."
        : "We couldn't log you in. Your email isn't confirmed yet, the account doesn't exist yet, or the password is wrong. Check your inbox and spam folder, then try again.",
    }
  }
  return { title: 'Could not log you in', body: 'Please try again.' }
}

function ErrorPopup({ title, body, onClose }) {
  useBackClose(true, onClose, 'confirm-email-error')
  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed', inset: 0, zIndex: 500,
        background: 'rgba(10,10,20,0.45)', backdropFilter: 'blur(10px)', WebkitBackdropFilter: 'blur(10px)',
        display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '24px',
      }}
    >
      <motion.div
        onClick={e => e.stopPropagation()}
        initial={{ opacity: 0, scale: 0.92, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.94, y: 8 }}
        transition={{ type: 'spring', stiffness: 320, damping: 26 }}
        style={{
          background: 'var(--card-bg)', borderRadius: '24px', padding: '30px 24px 22px',
          width: '100%', maxWidth: '340px', textAlign: 'center',
          boxShadow: '0 20px 60px rgba(0,0,0,0.3)', border: '1px solid var(--app-border)',
        }}
      >
        <div style={{
          width: '52px', height: '52px', borderRadius: '50%', margin: '0 auto 16px',
          background: 'rgba(239,68,68,0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}>
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#EF4444" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="12" cy="12" r="10" /><path d="M12 8v5" /><path d="M12 16.5h.01" />
          </svg>
        </div>
        <h3 style={{ margin: '0 0 8px', fontSize: '17px', fontWeight: 800, color: 'var(--text-strong)' }}>{title}</h3>
        <p style={{ margin: '0 0 20px', fontSize: '13.5px', color: 'var(--text-muted)', lineHeight: 1.55 }}>{body}</p>
        <button
          onClick={onClose}
          style={{
            width: '100%', padding: '13px', borderRadius: '14px', border: 'none',
            background: 'var(--app-accent)', color: '#fff', fontWeight: 700, fontSize: '14px', cursor: 'pointer',
          }}
        >
          Got it
        </button>
      </motion.div>
    </div>
  )
}

// Shown when someone comes back to PolyNet after signing up but before they
// have a session. Replaces the old "Finishing up…" wait.
export default function ConfirmEmailScreen({ pending, onStartOver }) {
  const email = pending.email
  const hasSavedPassword = !!pending.password
  const [manualPassword, setManualPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [cooling, setCooling] = useState(false)
  const [popup, setPopup] = useState(null) // { title, body }
  const [resendIn, setResendIn] = useState(0)
  const [resendNote, setResendNote] = useState('')
  const coolTimer = useRef(null)

  useEffect(() => () => clearTimeout(coolTimer.current), [])

  // Counts the resend cooldown down once a second.
  useEffect(() => {
    if (resendIn <= 0) return
    const t = setTimeout(() => setResendIn(s => s - 1), 1000)
    return () => clearTimeout(t)
  }, [resendIn])

  async function handleLogin() {
    if (loading || cooling) return
    const password = pending.password || manualPassword
    if (!password) {
      setPopup({ title: 'Enter your password', body: 'Type the password you chose when you signed up.' })
      return
    }
    setLoading(true)
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    setLoading(false)
    if (error) {
      setPopup(describeLoginError(error, email, hasSavedPassword))
      // Brief pause so repeated taps don't trip Supabase's rate limit.
      setCooling(true)
      coolTimer.current = setTimeout(() => setCooling(false), LOGIN_COOLDOWN_MS)
    }
    // On success, App's sign-in listener takes over and moves on to onboarding.
  }

  async function handleResend() {
    if (resendIn > 0) return
    setResendNote('')
    setResendIn(RESEND_COOLDOWN_S)
    const { error } = await supabase.auth.resend({ type: 'signup', email })
    if (error) {
      const msg = (error.message || '').toLowerCase()
      if (/error sending .*(email|mail)/.test(msg)) {
        setResendNote('We couldn’t send it. Today’s emails may be used up, so please try again tomorrow.')
      } else if (msg.includes('email rate limit')) {
        setResendNote('Lots of people are signing up right now. Please try again in an hour.')
      } else if (msg.includes('rate') || msg.includes('seconds')) {
        setResendNote('Please wait a little before asking for another email.')
      } else {
        setResendNote('Could not send the email. Please try again.')
      }
    } else {
      setResendNote('Email sent again. Check your inbox and spam folder.')
    }
  }

  function handleStartOver() {
    clearPendingSignup()
    onStartOver?.()
  }

  const busy = loading || cooling

  return (
    <div style={{
      minHeight: '100vh', background: 'var(--page-bg)',
      display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '24px',
      fontFamily: '-apple-system, BlinkMacSystemFont, sans-serif',
    }}>
      <motion.div
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, ease: [0.32, 0.72, 0, 1] }}
        style={{
          background: 'var(--card-bg)', borderRadius: '24px', padding: '36px 28px 26px',
          width: '100%', maxWidth: '360px', textAlign: 'center',
          border: '1.5px solid var(--app-border)', boxShadow: '0 8px 40px rgba(124,58,237,0.08)',
        }}
      >
        <div style={{
          width: '60px', height: '60px', borderRadius: '50%', margin: '0 auto 16px',
          background: 'var(--app-accent-soft)', display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}>
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="var(--app-accent)" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M4 4h16v16H4z" /><path d="M4 6l8 7 8-7" />
          </svg>
        </div>

        <h2 style={{ margin: '0 0 8px', fontSize: '19px', fontWeight: 800, color: 'var(--text-strong)' }}>
          Have you confirmed your email?
        </h2>
        <p style={{ margin: '0 0 22px', fontSize: '13.5px', color: 'var(--text-muted)', lineHeight: 1.6 }}>
          We sent a link to <strong style={{ color: 'var(--text-strong)', overflowWrap: 'anywhere' }}>{email}</strong>.
          Tap <strong style={{ color: 'var(--text-strong)' }}>"Confirm Signup"</strong> in that email, then come back and log in.
        </p>

        {!hasSavedPassword && (
          <input
            type="password"
            placeholder="Password"
            value={manualPassword}
            onChange={e => setManualPassword(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') handleLogin() }}
            autoComplete="current-password"
            style={{
              width: '100%', padding: '14px', marginBottom: '14px', borderRadius: '14px',
              border: '1.5px solid var(--app-border)', background: 'var(--input-bg)',
              color: 'var(--text-strong)', fontSize: '15px', boxSizing: 'border-box', outline: 'none',
            }}
          />
        )}

        <motion.button
          whileTap={{ scale: 0.96 }}
          onClick={handleLogin}
          disabled={busy}
          style={{
            width: '100%', padding: '15px', borderRadius: '14px', border: 'none',
            background: 'var(--app-accent)', color: '#fff', fontWeight: 700, fontSize: '16px',
            cursor: busy ? 'default' : 'pointer', opacity: busy ? 0.7 : 1,
            boxShadow: '0 4px 20px rgba(124,58,237,0.35)',
          }}
        >
          {loading ? 'Logging in…' : 'Log In'}
        </motion.button>

        <button
          onClick={handleResend}
          disabled={resendIn > 0}
          style={{
            width: '100%', marginTop: '14px', padding: '8px', border: 'none', background: 'transparent',
            color: resendIn > 0 ? 'var(--text-muted)' : 'var(--app-accent)', fontWeight: 700, fontSize: '13.5px',
            cursor: resendIn > 0 ? 'default' : 'pointer',
          }}
        >
          {resendIn > 0 ? `Resend email (${resendIn}s)` : 'Resend email'}
        </button>
        {resendNote && (
          <p style={{ margin: '2px 0 0', fontSize: '12px', color: 'var(--text-muted)', lineHeight: 1.5 }}>{resendNote}</p>
        )}

        <button
          onClick={handleStartOver}
          style={{
            width: '100%', marginTop: '10px', padding: '8px', border: 'none', background: 'transparent',
            color: 'var(--text-muted)', fontWeight: 700, fontSize: '13px', cursor: 'pointer',
          }}
        >
          Use a different email
        </button>
      </motion.div>

      <AnimatePresence>
        {popup && <ErrorPopup title={popup.title} body={popup.body} onClose={() => setPopup(null)} />}
      </AnimatePresence>
    </div>
  )
}
