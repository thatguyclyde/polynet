import { useState, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { motion, AnimatePresence } from 'framer-motion'
import { useBackClose } from './UseBackClose'
import {
  subscribe, isStandalone, markInstalled, wasInstalled, getPlatform, canPromptInstall, promptInstall,
} from './installManager'

// A pop-up in the middle of the screen asking people to put PolyNet on their
// home screen. It appears on the log-in / sign-up page and again once they are
// signed in, but only while PolyNet is NOT installed: never inside the installed
// app, and never after it has been installed.
//
// Browsers only allow the install request after a tap, so the pop-up's "Install"
// button is what opens the browser's own install box.
//
// Set to false to take away the "Not now" button (people then must install, or
// use the phone's back button). Most people close the whole app instead, so
// true is recommended.
const ALLOW_DISMISS = true

const DISMISS_KEY = 'polynet_install_popup_dismissed' // sessionStorage: hidden for this visit only
const SHOW_DELAY_MS = 1200 // a beat after the screen settles
const BROWSER_WAIT_MS = 4500 // how long to wait for the browser's install signal before showing steps

function readDismissed() {
  try { return sessionStorage.getItem(DISMISS_KEY) === '1' } catch { return false }
}

function ShareIcon() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ verticalAlign: '-3px', margin: '0 2px' }}>
      <path d="M12 3v12M8 7l4-4 4 4" /><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7" />
    </svg>
  )
}

function Step({ n, children }) {
  return (
    <div style={{ display: 'flex', alignItems: 'flex-start', gap: '10px', textAlign: 'left', marginBottom: '10px' }}>
      <div style={{
        width: '22px', height: '22px', borderRadius: '50%', flexShrink: 0, marginTop: '1px',
        background: 'var(--app-accent-soft)', color: 'var(--app-accent)', fontSize: '12px', fontWeight: 800,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
      }}>{n}</div>
      <div style={{ fontSize: '13.5px', lineHeight: 1.5, color: 'var(--text-body)' }}>{children}</div>
    </div>
  )
}

export default function InstallPopup() {
  const [, bump] = useState(0)
  useEffect(() => subscribe(() => bump(n => n + 1)), [])

  const [ready, setReady] = useState(false)
  const [waited, setWaited] = useState(false)
  const [dismissed, setDismissed] = useState(readDismissed)
  const [installing, setInstalling] = useState(false)

  useEffect(() => {
    const a = setTimeout(() => setReady(true), SHOW_DELAY_MS)
    const b = setTimeout(() => setWaited(true), BROWSER_WAIT_MS)
    return () => { clearTimeout(a); clearTimeout(b) }
  }, [])

  const platform = getPlatform()

  // What to show, if anything.
  let mode = null // 'native' | 'ios' | 'manual' | 'inapp' | 'operamini'
  if (!isStandalone() && !dismissed) {
    if (canPromptInstall()) {
      mode = 'native' // the browser has said PolyNet can be installed right now
    } else if (!wasInstalled()) {
      if (platform === 'ios') mode = 'ios'
      else if (platform === 'android-manual' && waited) mode = 'manual'
      else if (platform === 'inapp') mode = 'inapp'
      else if (platform === 'operamini') mode = 'operamini'
    }
  }
  const visible = ready && !!mode

  function dismiss() {
    try { sessionStorage.setItem(DISMISS_KEY, '1') } catch {}
    setDismissed(true)
  }
  function alreadyInstalled() {
    markInstalled()
    dismiss()
  }

  // The phone's back button closes the pop-up like "Not now".
  useBackClose(visible && ALLOW_DISMISS, dismiss, 'install-popup')

  async function handleInstall() {
    if (installing) return
    setInstalling(true)
    await promptInstall() // opens the browser's own install box
    setInstalling(false)
    dismiss() // whatever they chose, don't ask again this visit
  }

  if (typeof document === 'undefined') return null

  const copy = {
    native: { title: 'Install PolyNet', body: 'Add PolyNet to your home screen to open it like a real app: faster, full screen, and ready for notifications.' },
    ios: { title: 'Add PolyNet to your home screen', body: 'Open it like a real app, full screen and one tap away.' },
    manual: { title: 'Add PolyNet to your home screen', body: 'Open it like a real app, full screen and one tap away.' },
    inapp: { title: 'Open PolyNet in your browser', body: "Apps like Facebook and WhatsApp can't install PolyNet. Open this page in Chrome to add it to your home screen." },
    operamini: { title: 'Open PolyNet in Chrome', body: "Opera Mini can't install apps. Open this page in Chrome to add PolyNet to your home screen." },
  }[mode] || { title: '', body: '' }

  return createPortal(
    <AnimatePresence>
      {visible && (
        <motion.div
          key="install-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          style={{
            position: 'fixed', inset: 0, zIndex: 600, background: 'rgba(0,0,0,0.55)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '24px', touchAction: 'none',
          }}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={copy.title}
            initial={{ opacity: 0, scale: 0.92, y: 14 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 8 }}
            transition={{ type: 'spring', stiffness: 320, damping: 28 }}
            style={{
              width: '100%', maxWidth: '340px', boxSizing: 'border-box',
              background: 'var(--card-bg)', borderRadius: '24px', padding: '26px 22px 18px',
              textAlign: 'center', boxShadow: '0 20px 50px rgba(0,0,0,0.35)',
              fontFamily: '-apple-system, BlinkMacSystemFont, sans-serif',
            }}
          >
            <img
              src="/icons/icon-192.png"
              alt=""
              width="64" height="64"
              style={{ width: '64px', height: '64px', borderRadius: '16px', display: 'block', margin: '0 auto 14px', boxShadow: '0 8px 20px rgba(124,58,237,0.35)' }}
            />
            <h3 style={{ margin: '0 0 8px', fontSize: '18px', fontWeight: 800, color: 'var(--text-strong)' }}>{copy.title}</h3>
            <p style={{ margin: '0 0 18px', fontSize: '13.5px', lineHeight: 1.5, color: 'var(--text-muted)' }}>{copy.body}</p>

            {mode === 'ios' && (
              <div style={{ margin: '0 0 8px' }}>
                <Step n="1">Tap the <strong>Share</strong> button <ShareIcon /> at the bottom of Safari</Step>
                <Step n="2">Scroll down and tap <strong>Add to Home Screen</strong></Step>
                <Step n="3">Tap <strong>Add</strong></Step>
              </div>
            )}

            {mode === 'manual' && (
              <div style={{ margin: '0 0 8px' }}>
                <Step n="1">Tap the <strong>menu</strong> (⋮ or ≡) in your browser</Step>
                <Step n="2">Tap <strong>Install app</strong> or <strong>Add to Home screen</strong></Step>
              </div>
            )}

            {mode === 'native' && (
              <button
                onClick={handleInstall}
                disabled={installing}
                style={{
                  width: '100%', padding: '14px', borderRadius: '14px', border: 'none',
                  background: 'var(--app-accent)', color: '#fff', fontWeight: 700, fontSize: '14.5px',
                  cursor: installing ? 'default' : 'pointer', opacity: installing ? 0.7 : 1,
                  boxShadow: '0 4px 16px rgba(124,58,237,0.35)',
                }}
              >
                {installing ? 'Opening…' : 'Install PolyNet'}
              </button>
            )}

            {(mode === 'ios' || mode === 'manual') && (
              <button
                onClick={alreadyInstalled}
                style={{ width: '100%', padding: '8px', border: 'none', background: 'transparent', color: 'var(--app-accent)', fontWeight: 700, fontSize: '12.5px', cursor: 'pointer' }}
              >
                I've already installed it
              </button>
            )}

            {ALLOW_DISMISS && (
              <button
                onClick={dismiss}
                style={{
                  width: '100%', marginTop: '4px', padding: '11px', border: 'none', background: 'transparent',
                  color: 'var(--text-muted)', fontWeight: 700, fontSize: '13.5px', cursor: 'pointer',
                }}
              >
                {mode === 'ios' || mode === 'manual' || mode === 'native' ? 'Not now' : 'Got it'}
              </button>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  )
}
