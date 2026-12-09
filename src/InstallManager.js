// Everything about "install PolyNet to the home screen" that must live for the
// whole time the app is open, not just while a screen is on display.
//
// Why a separate module: the browser fires `beforeinstallprompt` only once,
// soon after the page loads. If nothing is listening at that moment the install
// request is lost for the visit. This file is loaded with the app, so the
// listener is already waiting, and it keeps the event until the person taps
// "Install" (browsers only allow the install request after a tap).

const INSTALLED_KEY = 'polynet_installed' // localStorage: PolyNet has been installed / opened from the home screen

let deferredPrompt = typeof window !== 'undefined' ? (window.__deferredInstall || null) : null
const listeners = new Set()
const notify = () => listeners.forEach(fn => fn())

export function subscribe(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

// True when PolyNet is running as an installed app (home screen icon), not in a browser tab.
export function isStandalone() {
  try {
    return (
      window.matchMedia('(display-mode: standalone)').matches ||
      window.matchMedia('(display-mode: minimal-ui)').matches ||
      window.matchMedia('(display-mode: fullscreen)').matches ||
      window.navigator.standalone === true
    )
  } catch {
    return false
  }
}

export function markInstalled() {
  try { localStorage.setItem(INSTALLED_KEY, '1') } catch {}
}
export function clearInstalled() {
  try { localStorage.removeItem(INSTALLED_KEY) } catch {}
}
export function wasInstalled() {
  try { return localStorage.getItem(INSTALLED_KEY) === '1' } catch { return false }
}

// What kind of browser this is, as far as installing goes:
//  'ios'            Safari / iPhone: no install request exists, show the Share steps
//  'android-manual' Firefox, Huawei, UC, Xiaomi: may not offer an install request, show menu steps
//  'inapp'          browsers inside Facebook / Instagram / WhatsApp: cannot install at all
//  'operamini'      Opera Mini: cannot install web apps
//  'other'          Chrome, Edge, Samsung Internet, Opera, desktop: they send the install request themselves
export function getPlatform() {
  const ua = (typeof navigator !== 'undefined' && navigator.userAgent) || ''
  const isIOS =
    /iPhone|iPad|iPod/i.test(ua) ||
    (typeof navigator !== 'undefined' && navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  if (isIOS) return 'ios'
  if (/Opera Mini/i.test(ua)) return 'operamini'
  if (/FBAN|FBAV|Instagram|MicroMessenger|; wv\)/i.test(ua)) return 'inapp'
  if (/Android/i.test(ua) && /Firefox|HuaweiBrowser|UCBrowser|MiuiBrowser/i.test(ua)) return 'android-manual'
  return 'other'
}

export function canPromptInstall() {
  return !!deferredPrompt
}

// Opens the browser's own "Install app?" box. Must be called from a tap.
export async function promptInstall() {
  if (!deferredPrompt) return 'unavailable'
  const event = deferredPrompt
  deferredPrompt = null // the browser allows one use per event
  notify()
  try {
    event.prompt()
    const choice = await event.userChoice
    if (choice?.outcome === 'accepted') markInstalled()
    return choice?.outcome || 'dismissed'
  } catch {
    return 'dismissed'
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault() // we show our own pop-up instead of the browser's small bar
    deferredPrompt = e
    // The browser only offers an install when PolyNet is NOT installed, so any
    // old "installed" note on this phone is out of date (e.g. app was removed).
    clearInstalled()
    notify()
  })
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null
    markInstalled()
    notify()
  })
  if (isStandalone()) markInstalled()
}
