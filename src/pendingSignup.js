// Remembers a signup that is waiting for the person to confirm their email,
// so coming back to the app can offer "Have you confirmed your email?" and a
// one-tap Log In, instead of making them type everything again.
//
// What is kept, and where:
//  - the email + time: localStorage (survives the browser closing)
//  - the password: sessionStorage ONLY (gone when the tab/app session ends)
// Everything is deleted on login, on "Use a different email", or after 24 hours.
const PENDING_KEY = 'polynet_pending_signup'
const PASSWORD_KEY = 'polynet_pending_pw'
const MAX_AGE_MS = 24 * 60 * 60 * 1000

export function savePendingSignup(email, password) {
  try {
    localStorage.setItem(PENDING_KEY, JSON.stringify({ email, ts: Date.now() }))
  } catch {}
  try {
    if (password) sessionStorage.setItem(PASSWORD_KEY, password)
  } catch {}
}

export function clearPendingSignup() {
  try { localStorage.removeItem(PENDING_KEY) } catch {}
  try { sessionStorage.removeItem(PASSWORD_KEY) } catch {}
}

// Returns { email, password | null, ts } or null (nothing pending, or expired).
export function readPendingSignup() {
  try {
    const raw = localStorage.getItem(PENDING_KEY)
    if (!raw) return null
    const { email, ts } = JSON.parse(raw) || {}
    if (!email || !ts || Date.now() - ts > MAX_AGE_MS) {
      clearPendingSignup()
      return null
    }
    let password = null
    try { password = sessionStorage.getItem(PASSWORD_KEY) } catch {}
    return { email, password, ts }
  } catch {
    return null
  }
}
