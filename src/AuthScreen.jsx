import { useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { supabase } from './supabase'
import { useBackClose } from './UseBackClose'

function GradientLogo() {
  return (
    <div style={{ textAlign: 'center', marginBottom: '32px' }}>
      <h1 style={{
        margin: 0,
        padding: '4px 0 10px', // extra bottom room so the "y" descender isn't clipped
        fontSize: '32px',
        fontWeight: 900,
        letterSpacing: '-0.6px',
        lineHeight: 1.3, // tight line-height was the actual cause of the clipping
        background: 'linear-gradient(120deg, #7C3AED 0%, #A855F7 45%, #C084FC 100%)',
        WebkitBackgroundClip: 'text',
        backgroundClip: 'text',
        WebkitTextFillColor: 'transparent',
        color: 'transparent',
        display: 'inline-block',
      }}>
        PolyNet
      </h1>
    </div>
  )
}

// Turns the technical errors Supabase returns into one plain sentence.
// Messages for when our email limits are reached. Returns null for anything else.
function emailLimitMessage(error) {
  const msg = (error?.message || '').toLowerCase()
  const code = (error?.code || '').toLowerCase()
  // The email service refused to send: usually today's quota is used up.
  if (/error sending .*(email|mail)/.test(msg)) {
    return 'We couldn’t send your email. Today’s sign-up spots may be full, so please try again tomorrow.'
  }
  // Supabase's hourly limit. (The "after 30 seconds" kind is just one person tapping twice.)
  if ((code === 'over_email_send_rate_limit' || msg.includes('email rate limit')) && !msg.includes('seconds')) {
    return 'Lots of people are signing up right now. Please try again in an hour.'
  }
  return null
}

function friendlyAuthError(error, mode) {
  const limit = emailLimitMessage(error)
  if (limit) return limit
  const msg = (error?.message || '').toLowerCase()
  const code = (error?.code || '').toLowerCase()
  // The server answered but failed or timed out (often the email service).
  // That is not the student's internet, so don't say it is.
  if (error?.status >= 500) {
    return mode === 'signup'
      ? 'We couldn’t send your confirmation email just now. Please try again later.'
      : 'PolyNet is having trouble right now. Please try again shortly.'
  }
  if (msg.includes('failed to fetch') || msg.includes('network') || error?.name === 'AuthRetryableFetchError') {
    return 'No internet connection. Check your data or Wi-Fi and try again.'
  }
  if (code === 'user_already_exists' || msg.includes('already registered') || msg.includes('already been registered')) {
    return 'That email already has an account. Tap Log In instead.'
  }
  if (code === 'invalid_credentials' || msg.includes('invalid login credentials')) {
    return 'Wrong email or password. Please try again.'
  }
  if (code === 'email_not_confirmed' || msg.includes('email not confirmed')) {
    return 'Please confirm your email first. Check your inbox and spam folder.'
  }
  if (code === 'weak_password' || msg.includes('at least')) {
    return 'Your password is too short. Use at least 6 characters.'
  }
  if (code === 'email_address_invalid' || code === 'validation_failed' || msg.includes('invalid format') || msg.includes('email address') && msg.includes('invalid')) {
    return 'That email address does not look right. Please check it.'
  }
  if (code.includes('rate_limit') || msg.includes('rate limit') || msg.includes('too many')) {
    return 'Too many attempts. Please wait a few minutes and try again.'
  }
  return mode === 'login'
    ? 'Could not log you in. Please try again.'
    : 'Could not create your account. Please try again.'
}

// Password field with a show/hide eye, so people can check what they typed.
function PasswordInput({ value, onChange, placeholder, autoComplete, marginBottom = '12px' }) {
  const [visible, setVisible] = useState(false)
  return (
    <div style={{ position: 'relative', marginBottom }}>
      <input
        type={visible ? 'text' : 'password'}
        placeholder={placeholder}
        value={value}
        onChange={onChange}
        autoComplete={autoComplete}
        style={{ ...inputStyle, marginBottom: 0, paddingRight: '48px' }}
      />
      <button
        type="button"
        onClick={() => setVisible(v => !v)}
        aria-label={visible ? 'Hide password' : 'Show password'}
        style={{
          position: 'absolute', right: '6px', top: '50%', transform: 'translateY(-50%)',
          width: '36px', height: '36px', border: 'none', background: 'transparent',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          cursor: 'pointer', color: 'var(--text-muted)',
        }}
      >
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          {visible ? (
            <>
              <path d="M3 3l18 18" />
              <path d="M10.6 6.1A9.8 9.8 0 0 1 12 6c6.5 0 10 6 10 6a17 17 0 0 1-3.2 3.9M6.6 6.7A17 17 0 0 0 2 12s3.5 6 10 6c1.5 0 2.8-.3 4-.8" />
              <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
            </>
          ) : (
            <>
              <path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12z" />
              <circle cx="12" cy="12" r="3" />
            </>
          )}
        </svg>
      </button>
    </div>
  )
}

function ConfirmEmailModal({ onDismiss }) {
  return (
    <div style={{
      position: 'fixed', inset: 0, zIndex: 500,
      background: 'rgba(10,10,20,0.45)',
      backdropFilter: 'blur(10px)',
      WebkitBackdropFilter: 'blur(10px)',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      padding: '24px',
    }}>
      <motion.div
        initial={{ opacity: 0, scale: 0.92, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.94, y: 8 }}
        transition={{ type: 'spring', stiffness: 320, damping: 26 }}
        style={{
          background: 'var(--card-bg)',
          borderRadius: '24px',
          padding: '32px 26px 26px',
          width: '100%', maxWidth: '340px',
          textAlign: 'center',
          boxShadow: '0 20px 60px rgba(0,0,0,0.3)',
          border: '1px solid var(--app-border)',
        }}
      >
        <div style={{
          width: '56px', height: '56px', borderRadius: '50%',
          background: 'var(--app-accent-soft)', margin: '0 auto 18px',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}>
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="var(--app-accent)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M4 4h16v16H4z" />
            <path d="M4 6l8 7 8-7" />
          </svg>
        </div>
        <h3 style={{ margin: '0 0 10px', fontSize: '18px', fontWeight: 800, color: 'var(--text-strong)' }}>
          Almost there
        </h3>
        <p style={{ margin: '0 0 24px', fontSize: '13.5px', color: 'var(--text-muted)', lineHeight: 1.6 }}>
          Open your new email and tap <strong style={{ color: 'var(--text-strong)' }}>"Confirm Signup"</strong> to secure your account.
        </p>
        <button
          onClick={onDismiss}
          style={{
            width: '100%', padding: '13px', borderRadius: '14px', border: 'none',
            background: 'var(--app-accent)', color: '#fff', fontWeight: 700, fontSize: '14px',
            cursor: 'pointer',
          }}
        >
          Got it
        </button>
      </motion.div>
    </div>
  )
}

function ForgotPasswordModal({ initialEmail, onClose }) {
  const [email, setEmail] = useState(initialEmail || '')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [sent, setSent] = useState(false)

  async function handleSubmit(e) {
    e.preventDefault()
    setError('')
    if (!email.trim()) {
      return setError('Enter your email first')
    }
    setLoading(true)
    // redirectTo points back at the app's own origin — since this is a
    // single-page app, Supabase's client (detectSessionInUrl: true in
    // supabase.js) picks up the recovery tokens from the URL automatically
    // once the person lands back here, no separate route needed.
    const { error: resetErr } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: window.location.origin,
    })
    setLoading(false)
    if (resetErr) {
      setError(emailLimitMessage(resetErr) || resetErr.message)
    } else {
      setSent(true)
    }
  }

  return (
    <div style={{
      position: 'fixed', inset: 0, zIndex: 500,
      background: 'rgba(10,10,20,0.45)',
      backdropFilter: 'blur(10px)',
      WebkitBackdropFilter: 'blur(10px)',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      padding: '24px',
    }}>
      <motion.div
        initial={{ opacity: 0, scale: 0.92, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.94, y: 8 }}
        transition={{ type: 'spring', stiffness: 320, damping: 26 }}
        style={{
          background: 'var(--card-bg)',
          borderRadius: '24px',
          padding: '32px 26px 26px',
          width: '100%', maxWidth: '340px',
          textAlign: 'center',
          boxShadow: '0 20px 60px rgba(0,0,0,0.3)',
          border: '1px solid var(--app-border)',
        }}
      >
        {sent ? (
          <>
            <div style={{
              width: '56px', height: '56px', borderRadius: '50%',
              background: 'var(--app-accent-soft)', margin: '0 auto 18px',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}>
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="var(--app-accent)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M4 4h16v16H4z" />
                <path d="M4 6l8 7 8-7" />
              </svg>
            </div>
            <h3 style={{ margin: '0 0 10px', fontSize: '18px', fontWeight: 800, color: 'var(--text-strong)' }}>
              Check your email
            </h3>
            <p style={{ margin: '0 0 24px', fontSize: '13.5px', color: 'var(--text-muted)', lineHeight: 1.6 }}>
              We sent a password reset link to <strong style={{ color: 'var(--text-strong)' }}>{email}</strong>. Open it to set a new password.
            </p>
            <button
              onClick={onClose}
              style={{
                width: '100%', padding: '13px', borderRadius: '14px', border: 'none',
                background: 'var(--app-accent)', color: '#fff', fontWeight: 700, fontSize: '14px',
                cursor: 'pointer',
              }}
            >
              Got it
            </button>
          </>
        ) : (
          <>
            <h3 style={{ margin: '0 0 8px', fontSize: '18px', fontWeight: 800, color: 'var(--text-strong)' }}>
              Reset your password
            </h3>
            <p style={{ margin: '0 0 20px', fontSize: '13.5px', color: 'var(--text-muted)', lineHeight: 1.6 }}>
              Enter your email and we'll send you a link to set a new password.
            </p>
            <form onSubmit={handleSubmit}>
              <input
                type="email"
                placeholder="Student email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                style={{ ...inputStyle, marginBottom: error ? '8px' : '18px' }}
                autoFocus
              />
              {error && (
                <p style={{ color: '#EF4444', fontSize: '12.5px', margin: '0 0 14px', fontWeight: 600 }}>{error}</p>
              )}
              <button
                type="submit"
                disabled={loading}
                style={{
                  width: '100%', padding: '13px', borderRadius: '14px', border: 'none',
                  background: 'var(--app-accent)', color: '#fff', fontWeight: 700, fontSize: '14px',
                  cursor: 'pointer', marginBottom: '10px', opacity: loading ? 0.7 : 1,
                }}
              >
                {loading ? 'Sending...' : 'Send Reset Link'}
              </button>
            </form>
            <button
              onClick={onClose}
              style={{
                width: '100%', padding: '13px', borderRadius: '14px',
                border: '1px solid var(--app-border-soft)', background: 'transparent',
                color: 'var(--text-strong)', fontWeight: 700, fontSize: '14px', cursor: 'pointer',
              }}
            >
              Cancel
            </button>
          </>
        )}
      </motion.div>
    </div>
  )
}

const footerLinkStyle = { color: 'var(--text-muted)', textDecoration: 'underline', textUnderlineOffset: '3px' }
const legalLinkStyle = { color: 'var(--app-accent)', fontWeight: 700, textDecoration: 'none' }

function AuthScreen({ onSignUpSuccess, initialView = 'login' }) {
  const [view, setView] = useState(initialView) // 'login' | 'signup'

  const [loginEmail, setLoginEmail] = useState('')
  const [loginPassword, setLoginPassword] = useState('')
  const [loginLoading, setLoginLoading] = useState(false)
  const [loginMessage, setLoginMessage] = useState('')

  const [suEmail, setSuEmail] = useState('')
  const [suPassword, setSuPassword] = useState('')
  const [suConfirmPassword, setSuConfirmPassword] = useState('')
  const [suLoading, setSuLoading] = useState(false)
  const [suMessage, setSuMessage] = useState('')
  const [showConfirmModal, setShowConfirmModal] = useState(false)
  const [forgotPasswordOpen, setForgotPasswordOpen] = useState(false)

  // Phone back button: close the popup first, and from Create Account go back
  // to Log In (instead of leaving the app).
  useBackClose(view === 'signup', () => setView('login'), 'auth-signup')
  useBackClose(forgotPasswordOpen, () => setForgotPasswordOpen(false), 'auth-forgot')
  useBackClose(showConfirmModal, () => dismissConfirmModal(), 'auth-confirm-email')

  async function handleLogin(e) {
    e.preventDefault()
    setLoginLoading(true)
    setLoginMessage('')
    const { error } = await supabase.auth.signInWithPassword({ email: loginEmail, password: loginPassword })
    if (error) setLoginMessage(friendlyAuthError(error, 'login'))
    setLoginLoading(false)
  }

  async function handleSignUp(e) {
    e.preventDefault()
    setSuMessage('')

    if (suPassword !== suConfirmPassword) {
      return setSuMessage("Passwords don't match")
    }
    if (suPassword.length < 6) {
      return setSuMessage('Password must be at least 6 characters')
    }

    setSuLoading(true)
    const { data, error } = await supabase.auth.signUp({ email: suEmail, password: suPassword })

    if (error) {
      setSuMessage(friendlyAuthError(error, 'signup'))
    } else if (data?.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      // Supabase hides "already registered" by returning a user with no
      // identities instead of an error, so catch it here.
      setSuMessage('That email already has an account. Tap Log In instead.')
    } else {
      setShowConfirmModal(true)
      // Hand the details up so that coming back later can offer a one-tap
      // Log In (the password is only kept for this browser session).
      onSignUpSuccess?.({ email: suEmail, password: suPassword })
    }
    setSuLoading(false)
  }

  function dismissConfirmModal() {
    setShowConfirmModal(false)
    setView('login')
    setSuEmail('')
    setSuPassword('')
    setSuConfirmPassword('')
    setSuMessage('')
  }

  const cardFaceStyle = {
    position: 'absolute', inset: 0,
    backfaceVisibility: 'hidden',
    WebkitBackfaceVisibility: 'hidden',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    padding: '8px',
  }

  return (
    <div style={{
      minHeight: '100vh',
      background: 'var(--page-bg)',
      display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
      fontFamily: '-apple-system, BlinkMacSystemFont, sans-serif',
      perspective: '1600px',
      padding: '24px',
      position: 'relative',
    }}>
      <motion.div
        initial={false}
        animate={{ rotateY: view === 'signup' ? 180 : 0 }}
        transition={{ duration: 0.7, ease: [0.65, 0, 0.35, 1] }}
        style={{
          position: 'relative',
          width: '100%',
          maxWidth: '360px',
          height: '600px',
          transformStyle: 'preserve-3d',
        }}
      >
        {/* FRONT — Log In */}
        <div style={{ ...cardFaceStyle, transform: 'rotateY(0deg)' }}>
          <div style={{
            background: 'var(--card-bg)',
            padding: '40px 32px',
            borderRadius: '24px',
            width: '100%',
            border: '1.5px solid var(--app-border)',
            boxShadow: '0 8px 40px rgba(124,58,237,0.08)',
          }}>
            <GradientLogo />

            <form onSubmit={handleLogin}>
              <input
                type="email"
                placeholder="Student email"
                value={loginEmail}
                onChange={e => setLoginEmail(e.target.value)}
                style={inputStyle}
              />
              <PasswordInput
                placeholder="Password"
                value={loginPassword}
                onChange={e => setLoginPassword(e.target.value)}
                autoComplete="current-password"
                marginBottom="20px"
              />
              <motion.button whileTap={{ scale: 0.96 }} type="submit" disabled={loginLoading} style={primaryButtonStyle}>
                {loginLoading ? 'Logging in...' : 'Log In'}
              </motion.button>
              <motion.button
                whileTap={{ scale: 0.96 }}
                type="button"
                onClick={() => setView('signup')}
                disabled={loginLoading}
                style={secondaryButtonStyle}
              >
                Create Account
              </motion.button>
            </form>

            {loginMessage && (
              <p style={{ color: '#EF4444', textAlign: 'center', marginTop: '16px', fontSize: '13px', fontWeight: 600 }}>
                {loginMessage}
              </p>
            )}

            <div style={{ textAlign: 'center', marginTop: '18px' }}>
              <span
                onClick={() => setForgotPasswordOpen(true)}
                style={{ fontSize: '12.5px', fontWeight: 600, color: 'var(--text-muted)', cursor: 'pointer' }}
              >
                Forgot password?
              </span>
            </div>
          </div>
        </div>

        {/* BACK — Sign Up */}
        <div style={{ ...cardFaceStyle, transform: 'rotateY(180deg)' }}>
          <div style={{
            background: 'var(--card-bg)',
            padding: '40px 32px',
            borderRadius: '24px',
            width: '100%',
            border: '1.5px solid var(--app-border)',
            boxShadow: '0 8px 40px rgba(124,58,237,0.08)',
          }}>
            <GradientLogo />

            <form onSubmit={handleSignUp}>
              <input
                type="email"
                placeholder="Student email"
                value={suEmail}
                onChange={e => setSuEmail(e.target.value)}
                style={inputStyle}
              />
              <PasswordInput
                placeholder="Password"
                value={suPassword}
                onChange={e => setSuPassword(e.target.value)}
                autoComplete="new-password"
              />
              <PasswordInput
                placeholder="Confirm password"
                value={suConfirmPassword}
                onChange={e => setSuConfirmPassword(e.target.value)}
                autoComplete="new-password"
                marginBottom="20px"
              />
              <motion.button whileTap={{ scale: 0.96 }} type="submit" disabled={suLoading} style={primaryButtonStyle}>
                {suLoading ? 'Creating account...' : 'Create Account'}
              </motion.button>
              <p style={{ margin: '12px 0 0', textAlign: 'center', fontSize: '11.5px', lineHeight: 1.6, color: 'var(--text-muted)' }}>
                By creating an account, you agree to our{' '}
                <a href="/terms.html" style={legalLinkStyle}>Terms and Conditions</a> and{' '}
                <a href="/privacy.html" style={legalLinkStyle}>Privacy Policy</a>.
              </p>
            </form>

            {suMessage && (
              <p style={{ color: '#EF4444', textAlign: 'center', margin: '14px 0 0', fontSize: '13px', fontWeight: 600 }}>
                {suMessage}
              </p>
            )}

            <div style={{ textAlign: 'center', fontSize: '13.5px', color: 'var(--text-muted)', marginTop: '18px' }}>
              Already have an account?{' '}
              <span onClick={() => setView('login')} style={{ color: 'var(--app-accent)', fontWeight: 700, cursor: 'pointer' }}>
                Log In
              </span>
            </div>
          </div>
        </div>
      </motion.div>

      <footer style={{ margin: '28px 0 0', textAlign: 'center', fontSize: '12px', lineHeight: 2, color: 'var(--text-muted)' }}>
        <div>© {new Date().getFullYear()} PolyNet. All rights reserved.</div>
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', columnGap: '16px' }}>
          <a href="/about.html" style={footerLinkStyle}>About PolyNet</a>
          <a href="/privacy.html" style={footerLinkStyle}>Privacy Policy</a>
          <a href="/terms.html" style={footerLinkStyle}>Terms and Conditions</a>
        </div>
      </footer>

      <AnimatePresence>
        {showConfirmModal && <ConfirmEmailModal onDismiss={dismissConfirmModal} />}
      </AnimatePresence>

      <AnimatePresence>
        {forgotPasswordOpen && (
          <ForgotPasswordModal
            initialEmail={loginEmail}
            onClose={() => setForgotPasswordOpen(false)}
          />
        )}
      </AnimatePresence>
    </div>
  )
}

const inputStyle = {
  width: '100%', padding: '14px', marginBottom: '12px',
  borderRadius: '14px', border: '1.5px solid var(--app-border)',
  background: 'var(--input-bg)', color: 'var(--text-strong)', fontSize: '15px',
  boxSizing: 'border-box', outline: 'none',
}

const primaryButtonStyle = {
  width: '100%', padding: '15px', borderRadius: '14px',
  border: 'none', background: 'var(--app-accent)', color: '#fff',
  fontWeight: 700, fontSize: '16px', marginBottom: '12px',
  cursor: 'pointer', boxShadow: '0 4px 20px rgba(124,58,237,0.35)',
}

const secondaryButtonStyle = {
  width: '100%', padding: '15px', borderRadius: '14px',
  border: '1.5px solid var(--app-accent)', background: 'transparent',
  color: 'var(--app-accent)', fontWeight: 700, fontSize: '16px', cursor: 'pointer',
}

export default AuthScreen
