import { useState, useEffect, useRef } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Home, Handshake, Store, MessageCircle, UserCircle, WifiOff } from 'lucide-react'
import { supabase } from './supabase'
import { isExpiredAuthError, recoverExpiredSession } from './authRecovery'
import { fetchNotifications, markNotificationsRead, groupNotifications } from './notifications'
import { clearCache, cacheGet, cacheSet, cacheReady } from './screenCache'
import { useLive, myConversations } from './UseLive'
import SplashScreen from './SplashScreen'
import AuthScreen from './AuthScreen'
import Onboarding from './Onboarding'
import TermsScreen from './TermsScreen'
import ResetPasswordScreen from './ResetPasswordScreen'
import useBackClose, { useSomethingOpen } from './UseBackClose'
import InstallPopup from './InstallPopup'
import ConfirmEmailScreen from './ConfirmEmailScreen'
import { savePendingSignup, readPendingSignup, clearPendingSignup } from './pendingSignup'
import React, { Suspense, lazy } from 'react'

const Feed = lazy(() => import('./Feed'))
const SkillSearch = lazy(() => import('./SkillSearch'))
const Walkthrough = lazy(() => import('./Walkthrough'))
const Polymart = lazy(() => import('./Polymart'))
const Profile = lazy(() => import('./Profile'))
const Chats = lazy(() => import('./Chats'))

const TABS = [
  { id: 'feed', icon: Home, label: 'Home' },
  { id: 'skills', icon: Handshake, label: 'Skills' },
  { id: 'polymart', icon: Store, label: 'Polymart' },
  { id: 'chats', icon: MessageCircle, label: 'Chats' },
]

function ComingSoonDots() {
  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--page-bg)' }}>
      <div style={{ display: 'flex', gap: '10px' }}>
        {[0, 1, 2].map((i) => (
          <div key={i} style={{
            width: '10px',
            height: '10px',
            borderRadius: '50%',
            background: '#7C3AED',
            animation: `dotPulse 1.2s ease-in-out ${i * 0.2}s infinite`,
          }} />
        ))}
      </div>
      <style>{`
        @keyframes dotPulse {
          0%, 100% { opacity: 0.2; transform: scale(0.8); }
          50% { opacity: 1; transform: scale(1.2); }
        }
      `}</style>
    </div>
  )
}

// Shown when a profile fetch genuinely fails (no connection), instead of
// silently falling back to the Onboarding screen. Retry re-runs the same
// check without a full page reload.
function NetworkErrorScreen({ onRetry, retrying }) {
  return (
    <div style={{
      minHeight: '100vh', display: 'flex', flexDirection: 'column',
      alignItems: 'center', justifyContent: 'center', background: 'var(--page-bg)',
      padding: '24px', textAlign: 'center',
    }}>
      <div style={{
        width: '68px', height: '68px', borderRadius: '50%',
        background: 'var(--app-accent-soft)', display: 'flex',
        alignItems: 'center', justifyContent: 'center', marginBottom: '20px',
      }}>
        <WifiOff size={30} color="var(--app-accent)" />
      </div>
      <h2 style={{ margin: '0 0 8px', fontSize: '17px', fontWeight: 800, color: 'var(--text-strong)' }}>
        No Connection
      </h2>
      <p style={{ margin: '0 0 24px', fontSize: '13.5px', color: 'var(--text-muted)', maxWidth: '260px', lineHeight: 1.5 }}>
        We couldn't reach PolyNet. Check your internet connection and try again.
      </p>
      <button
        onClick={onRetry}
        disabled={retrying}
        style={{
          padding: '13px 32px', borderRadius: '14px', border: 'none',
          background: 'var(--app-accent)', color: '#fff', fontWeight: 700, fontSize: '14.5px',
          cursor: retrying ? 'default' : 'pointer', boxShadow: '0 6px 20px rgba(124,58,237,0.35)',
          display: 'flex', alignItems: 'center', gap: '8px',
        }}
      >
        {retrying ? (
          <>
            <div style={{ display: 'flex', gap: '4px' }}>
              {[0, 1, 2].map(i => (
                <div key={i} style={{ width: '5px', height: '5px', borderRadius: '50%', background: '#fff', animation: `dotPulse 1.2s ease-in-out ${i * 0.15}s infinite` }} />
              ))}
            </div>
            Retrying...
          </>
        ) : (
          'Retry'
        )}
      </button>
      <style>{`
        @keyframes dotPulse {
          0%, 100% { opacity: 0.3; transform: scale(0.8); }
          50% { opacity: 1; transform: scale(1.15); }
        }
      `}</style>
    </div>
  )
}

// The sentence shown for a notification: who did it, and what.
function notificationText(n) {
  const who = n.source_name || 'Someone'
  const m = n.metadata || {}
  // Rows made before the detailed triggers hold a generic sentence: don't quote it.
  const text = /^(Someone |You have a new)/.test(n.content || '') ? '' : n.content
  const quote = text ? `: “${text}”` : ''
  const count = n.others ?? m.others ?? 0
  const others = count > 0 ? ` and ${count} ${count === 1 ? 'other' : 'others'}` : ''
  if (n.type === 'like') return `${who}${others} liked your post${quote}`
  if (n.type === 'comment') return `${who}${others} commented on your post${quote}`
  if (m.help_skill) return `${who} needs help with ${m.help_skill}${quote}`
  if (n.type === 'message') {
    if (n.count > 1) return `${n.count} new messages from ${who}${quote}`
    if (m.listing_title) return `${who} asked about ${m.listing_title}${quote}`
    if (m.is_request) return `New message request from ${who}${quote}`
    return `New message from ${who}${quote}`
  }
  return n.content
}

// The login Supabase keeps on the phone. Used only when it can't be refreshed
// for lack of signal; Supabase deletes it itself if it is really invalid.
function storedSession() {
  try {
    const key = Object.keys(localStorage).find(k => /^sb-.*-auth-token$/.test(k))
    const saved = key && JSON.parse(localStorage.getItem(key))
    return saved?.user ? saved : null
  } catch { return null }
}

function App() {
  // Show the splash only once per browser-tab session, so reloading the page
  // goes straight back into the app instead of replaying it.
  const [splash, setSplash] = useState(() => {
    try { return sessionStorage.getItem('polynet_splash_done') !== '1' } catch { return true }
  })
  const [session, setSession] = useState(null)
  // null = not yet known (still checking or errored), true/false = confirmed
  const [onboarded, setOnboarded] = useState(null)
  const [isAdminUser, setIsAdminUser] = useState(false)
  // Persisted (DB-backed) — whether this account has ever completed the
  // walkthrough. Defaults to true so a session that hasn't resolved yet
  // never briefly flashes the walkthrough before checkUserProfile corrects
  // it; checkUserProfile sets the real value once it knows.
  const [hasSeenWalkthrough, setHasSeenWalkthrough] = useState(true)
  // Persisted (DB-backed) — whether this account has accepted the Terms &
  // Conditions. Same "default true" reasoning as hasSeenWalkthrough above:
  // avoids a flash of TermsScreen before checkUserProfile has actually run.
  const [termsAccepted, setTermsAccepted] = useState(true)
  // True from the moment a PASSWORD_RECOVERY auth event fires until the
  // person finishes setting a new password on ResetPasswordScreen. Gates
  // rendering above everything else, including the normal session checks.
  const [passwordRecovery, setPasswordRecovery] = useState(false)
  const [checking, setChecking] = useState(true)
  const [networkError, setNetworkError] = useState(false)
  const [retrying, setRetrying] = useState(false)
  // Remember the current tab across a refresh (per browser tab session).
  const [page, setPageRaw] = useState(() => {
    try {
      // A shared post link (#post-…) always opens the Feed tab.
      if (/^#post-/.test(window.location.hash)) return 'feed'
      const saved = sessionStorage.getItem('polynet_tab')
      return TABS.some(t => t.id === saved) ? saved : 'feed'
    } catch { return 'feed' }
  })
  function setPage(next) {
    setPageRaw(next)
    try { sessionStorage.setItem('polynet_tab', typeof next === 'string' ? next : 'feed') } catch {}
  }
  // Which way the tab just moved, so the new screen can glide in from that side
  // with a little weight instead of snapping in.
  const prevPageRef = useRef(page)
  const slideDir = (() => {
    const from = TABS.findIndex(t => t.id === prevPageRef.current)
    const to = TABS.findIndex(t => t.id === page)
    return to === from ? 0 : (to > from ? 1 : -1)
  })()
  useEffect(() => { prevPageRef.current = page }, [page])
  // Remember whether the Profile overlay is open across a refresh (per browser
  // tab session), the same way the current tab is remembered above.
  const [openReports, setOpenReports] = useState(false)
  const [showProfile, setShowProfileRaw] = useState(() => {
    try {
      if (/^#post-/.test(window.location.hash)) return false // a shared post link wins
      return sessionStorage.getItem('polynet_profile_open') === '1'
    } catch { return false }
  })
  function setShowProfile(open) {
    setShowProfileRaw(open)
    try {
      if (open) sessionStorage.setItem('polynet_profile_open', '1')
      else sessionStorage.removeItem('polynet_profile_open')
    } catch {}
  }
  const [showNotifications, setShowNotifications] = useState(false)
  const [notifications, setNotifications] = useState([])
  const [myAvatar, setMyAvatar] = useState(null)

  const [pendingChat, setPendingChat] = useState(null)
  // Set when the founder taps View on a report: the post / listing to jump to.
  // Feed and Polymart pick it up, open it, then clear it.
  const [pendingPostId, setPendingPostId] = useState(null)
  const [pendingListingId, setPendingListingId] = useState(null)
  // Tapping the listings count on a profile card opens PolyMart on that seller.
  const [sellerFilter, setSellerFilter] = useState(null)
  useEffect(() => {
    const show = (e) => {
      setSellerFilter(e.detail)
      setChatThreadOpen(false)
      setSkillOpen(false)
      setListingDetailOpen(false)
      setPage('polymart')
    }
    window.addEventListener('polynet:seller-listings', show)
    return () => window.removeEventListener('polynet:seller-listings', show)
  }, [])
  useEffect(() => { if (page !== 'polymart') setSellerFilter(null) }, [page])
  // These two only reflect state that actually lives inside Chats.jsx and
  // Polymart.jsx (passed up via onThreadOpenChange / onListingOpenChange)
  // — so the back-button handling for "close the open thread" / "close the
  // open listing" belongs in those files, not here. Flipping these booleans
  // from App alone wouldn't actually close anything inside those screens.
  const [chatThreadOpen, setChatThreadOpen] = useState(false)
  const [listingDetailOpen, setListingDetailOpen] = useState(false)
  // True while a skill's results are open in Skills: the tabs must not swipe.
  const [skillOpen, setSkillOpen] = useState(false)
  // No swiping between tabs while a photo, sheet, comments, etc. is open.
  const somethingOpen = useSomethingOpen()

  // Now real counts, not booleans — drives the numbered badge on each tab.
  const [unreadChatsCount, setUnreadChatsCount] = useState(0)
  // Bumped by live updates; the loaders below re-run when they change.
  const [notifTick, setNotifTick] = useState(0)
  const [chatTick, setChatTick] = useState(0)
  const liveUserId = session?.user?.id
  useLive(liveUserId && `notifications:${liveUserId}`,
    [{ table: 'notifications', filter: `user_id=eq.${liveUserId}` }],
    () => setNotifTick(t => t + 1))
  useLive(liveUserId && `unread:${liveUserId}`, myConversations(liveUserId), () => setChatTick(t => t + 1))

  // True while the on-screen keyboard is visible (e.g. typing a comment).
  // The layout viewport doesn't shrink when the keyboard opens, but the
  // visual viewport does — comparing the two is the standard way to detect
  // it. Used to hide the fixed bottom tab bar so it doesn't float on top
  // of the keyboard.
  const [keyboardOpen, setKeyboardOpen] = useState(false)
  useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return
    const layoutHeight = window.innerHeight
    function handleViewportChange() {
      setKeyboardOpen(layoutHeight - vv.height > 120)
    }
    vv.addEventListener('resize', handleViewportChange)
    return () => vv.removeEventListener('resize', handleViewportChange)
  }, [])

  // After signup the person leaves to confirm their email. When they come back
  // (or reopen the app) with no session, we show "Have you confirmed your
  // email?" with a Log In button, instead of making them start over.
  const [pendingSignup, setPendingSignup] = useState(() => readPendingSignup())
  const [confirmScreenOpen, setConfirmScreenOpen] = useState(() => !!readPendingSignup())
  const [authStartView, setAuthStartView] = useState('login')

  const checkUserProfile = async (userSession) => {
    if (!userSession) {
      setChecking(false)
      return
    }
    // Open straight away from what we saved last time, then check again below.
    await cacheReady
    const gateKey = `${userSession.user.id}:app:gate`
    const gate = cacheGet(gateKey)?.data
    if (gate) {
      setIsAdminUser(gate.isAdmin)
      setOnboarded(true)
      setHasSeenWalkthrough(gate.seenWalkthrough)
      setTermsAccepted(gate.terms)
      if (gate.avatar) setMyAvatar(gate.avatar)
      setNetworkError(false)
      setChecking(false)
    }
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('full_name, department, year_of_study, avatar_url, is_admin, admin_title, has_seen_walkthrough, terms_accepted')
        .eq('id', userSession.user.id)
        .maybeSingle()

      if (error) throw error

      setNetworkError(false)
      const isAdmin = !!data?.is_admin
      setIsAdminUser(isAdmin)
      // Admins don't collect full_name during onboarding — only title +
      // department are required for them. Students still need all three.
      const complete = data && (
        isAdmin
          ? !!(data.department && data.admin_title)
          : !!(data.full_name && data.department && data.year_of_study)
      )
      setOnboarded(!!complete)
      setHasSeenWalkthrough(!!data?.has_seen_walkthrough)
      setTermsAccepted(!!data?.terms_accepted)
      if (data?.avatar_url) setMyAvatar(data.avatar_url)
      if (complete) cacheSet(gateKey, { isAdmin, seenWalkthrough: !!data.has_seen_walkthrough, terms: !!data.terms_accepted, avatar: data.avatar_url })
    } catch (err) {
      if (isExpiredAuthError(err)) {
        console.warn('Detected expired Supabase session; clearing it and returning to auth.')
        await recoverExpiredSession(supabase)
        setSession(null)
        setOnboarded(null)
        setIsAdminUser(false)
        setHasSeenWalkthrough(true)
        setTermsAccepted(true)
        setPasswordRecovery(false)
        setNetworkError(false)
        setChecking(false)
        return
      }

      // A genuine failure (no connection, DNS, etc.) — do NOT assume
      // "not onboarded". Surface a real network error screen instead.
      console.error('Error fetching profile:', err)
      if (!gate) setNetworkError(true)
    } finally {
      setChecking(false)
    }
  }

  // Single resolution path for the initial session — driven entirely by
  // onAuthStateChange (which always fires once immediately with whatever
  // session already exists, on subscribe). No separate manual getSession()
  // call, so there's no race between two competing resolutions.
  useEffect(() => {
    // No signal at launch: don't wait for Supabase to give up refreshing.
    const offline = !navigator.onLine && storedSession()
    if (offline) { setSession(offline); checkUserProfile(offline) }

    const { data: listener } = supabase.auth.onAuthStateChange((event, authSession) => {
      const newSession = authSession || (event !== 'SIGNED_OUT' ? storedSession() : null)
      setSession(newSession)

      // Stop this phone receiving the previous person's alerts after sign-out.
      if (event === 'SIGNED_OUT' && 'serviceWorker' in navigator) {
        navigator.serviceWorker.ready
          .then((reg) => reg.pushManager?.getSubscription())
          .then((sub) => sub?.unsubscribe())
          .catch((err) => console.warn('Could not remove push subscription:', err))
      }

      if (event === 'PASSWORD_RECOVERY') {
        // The person just landed back here after tapping the reset link in
        // their email. Supabase parsed the recovery tokens from the URL
        // automatically and handed us this event along with a temporary
        // session — good only for setting a new password via updateUser(),
        // not for using the app. Skip the normal onboarding/terms flow
        // entirely; the render gate for passwordRecovery short-circuits
        // everything else below until they finish.
        setPasswordRecovery(true)
        setChecking(false)
        return
      }

      if (newSession) {
        // Signed in (so any email confirmation is finished): forget the
        // pending signup and its saved password.
        clearPendingSignup()
        setPendingSignup(null)
        setConfirmScreenOpen(false)
        // A session just appeared (fresh login, or the initial mount fire).
        // Re-gate rendering behind the loading screen until we actually know
        // the real onboarding status — otherwise a stale `onboarded` value
        // left over from a previous session can flash the wrong screen.
        // (Not needed if this person's screens were saved: no blank flash.)
        cacheReady.then(() => {
          if (!cacheGet(`${newSession.user.id}:app:gate`)) setChecking(true)
          checkUserProfile(newSession)
        })
      } else {
        // Reset to "unknown" rather than false — false previously caused
        // Onboarding to flash on the NEXT login, because `session &&
        // onboarded === false` matched before checkUserProfile had a chance
        // to run and correct it.
        // Also drop every saved screen, so the next person to sign in on this
        // phone can never see the previous person's saved data.
        if (event === 'SIGNED_OUT') clearCache()
        try { sessionStorage.removeItem('polynet_tab') } catch {}
        try { sessionStorage.removeItem('polynet_profile_open') } catch {}
        setPageRaw('feed')
        setShowProfileRaw(false)
        setOnboarded(null)
        setIsAdminUser(false)
        setHasSeenWalkthrough(true)
        setTermsAccepted(true)
        setPasswordRecovery(false)
        setChecking(false)
      }
    })

    return () => listener.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (!session?.user?.id) {
      setNotifications([])
      setShowNotifications(false)
      return
    }

    async function loadNotifications() {
      const { data, error } = await fetchNotifications(session.user.id, 20)
      if (error) {
        console.error('Error loading notifications:', error.message)
        return
      }
      setNotifications(data || [])
    }

    loadNotifications()
  }, [session?.user?.id, notifTick])

  const grouped = groupNotifications(notifications)
  const unreadNotifications = grouped.filter(n => !n.read).length

  async function handleNotificationsToggle() {
    const next = !showNotifications
    setShowNotifications(next)
    if (!next || !session?.user?.id) return

    const { error } = await markNotificationsRead(session.user.id)
    if (error) {
      console.error('Error marking notifications as read:', error.message)
      return
    }
    setNotifications(prev => prev.map(n => ({ ...n, read: true })))
  }

  async function handleRetry() {
    setRetrying(true)
    setNetworkError(false)
    setChecking(true) // show the loading dots for the whole retry, not the error screen's own spinner
    const hadSessionBefore = !!session

    try {
      const { data: { session: freshSession }, error } = await supabase.auth.getSession()
      if (error) {
        if (isExpiredAuthError(error)) {
          await recoverExpiredSession(supabase)
          setSession(null)
          setOnboarded(null)
          setIsAdminUser(false)
          setHasSeenWalkthrough(true)
          setTermsAccepted(true)
          setPasswordRecovery(false)
          setNetworkError(false)
          setChecking(false)
          setRetrying(false)
          return
        }
        throw error
      }

      if (!freshSession && hadSessionBefore) {
        // We had a session before this error — a null result now almost
        // certainly means we're still offline, not a genuine sign-out.
        console.warn('Retry: no session returned but one existed before — treating as still offline.')
        setNetworkError(true)
        setChecking(false)
        setRetrying(false)
        return
      }

      setSession(freshSession)
      await checkUserProfile(freshSession) // sets checking back to false once resolved
    } catch (err) {
      console.error('Retry failed:', err)
      setNetworkError(true)
      setChecking(false)
    }
    setRetrying(false)
  }

  // Called by AuthScreen right after a successful signUp(): remember the
  // signup so coming back later can offer a one-tap Log In.
  async function handleAwaitingConfirmation(creds) {
    if (!creds?.email) return
    // With email confirmation switched off, signUp already signed them in.
    const { data: { session: existing } } = await supabase.auth.getSession()
    if (existing) return
    savePendingSignup(creds.email, creds.password)
    setPendingSignup(readPendingSignup())
  }

  // Coming back to the app (e.g. from their email app) while a signup is
  // still pending and nobody is signed in: show the confirm screen.
  useEffect(() => {
    function handleVisibility() {
      if (document.visibilityState !== 'visible' || session) return
      const p = readPendingSignup()
      if (p) {
        setPendingSignup(p)
        setConfirmScreenOpen(true)
      }
    }
    document.addEventListener('visibilitychange', handleVisibility)
    return () => document.removeEventListener('visibilitychange', handleVisibility)
  }, [session])

  // "Use a different email": drop the pending signup and go to Create Account.
  function handleStartOver() {
    clearPendingSignup()
    setPendingSignup(null)
    setConfirmScreenOpen(false)
    setAuthStartView('signup')
  }

  // Persists "seen walkthrough" to the DB before letting the person into the
  // app proper — so a refresh mid-flow never causes it to re-show or get
  // silently skipped, and it survives across devices/sessions for the same
  // account. Walkthrough.jsx itself stays purely presentational and doesn't
  // need to know about Supabase at all.
  async function handleWalkthroughFinish() {
    const { error } = await supabase
      .from('profiles')
      .update({ has_seen_walkthrough: true })
      .eq('id', session.user.id)
    if (error) {
      // Don't trap the person here over a non-critical write failing — log
      // it and let them through anyway; worst case they see this once more
      // on their next login.
      console.error('Error marking walkthrough as seen:', error.message)
    }
    setHasSeenWalkthrough(true)
  }

  // TermsScreen persists acceptance to the DB itself before calling this —
  // so by the time we get here it's already durable, and this just needs
  // to flip local state to let the person through to the Walkthrough.
  function handleTermsAgree() {
    setTermsAccepted(true)
  }

  // TermsScreen already called supabase.auth.signOut() before this fires —
  // that triggers the onAuthStateChange listener above, which resets
  // session/onboarded/etc. and sends the person back to AuthScreen. Nothing
  // further to do here.
  function handleTermsReject() {}

  useEffect(() => {
    if (!session) return

    // Counts conversations that are genuinely unread (one per conversation,
    // not per individual message — matches the data actually tracked:
    // buyer_last_read_at / seller_last_read_at per thread).
    async function checkUnreadChats() {
      const { data, error } = await supabase
        .from('conversations')
        .select('buyer_id, seller_id, last_message_at, last_sender_id, buyer_last_read_at, seller_last_read_at')
        .or(`buyer_id.eq.${session.user.id},seller_id.eq.${session.user.id}`)
      if (error) {
        if (isExpiredAuthError(error)) {
          await recoverExpiredSession(supabase)
          setSession(null)
          return
        }
        console.error('Error checking unread chats:', error.message)
        return
      }
      const myId = session.user.id
      const unreadCount = (data || []).filter(c => {
        if (c.buyer_id === c.seller_id) return false
        if (!c.last_message_at || !c.last_sender_id || c.last_sender_id === myId) return false
        const myLastRead = myId === c.buyer_id ? c.buyer_last_read_at : c.seller_last_read_at
        if (!myLastRead) return true
        return new Date(c.last_message_at) > new Date(myLastRead)
      }).length
      setUnreadChatsCount(unreadCount)
    }

    checkUnreadChats()
  }, [session, page, chatTick])

  // Phone back button/gesture returns to the Home tab instead of leaving
  // the app, and closes the Profile overlay instead of leaving the app.
  // Placed before the early returns below (splash/checking/onboarding/etc.)
  // so these hooks run on every render — both are no-ops (isOpen === false)
  // whenever page is already 'feed' or Profile isn't open, which covers
  // all of those earlier screens automatically.
  useBackClose(page !== 'feed', () => setPage('feed'), 'home-tab')
  useBackClose(showProfile, () => setShowProfile(false), 'profile')
  useBackClose(showNotifications, () => setShowNotifications(false), 'notifications')
  // The open chat thread and the open listing are closed by back inside
  // Chats.jsx and PolyMart.jsx themselves, because that is where their state
  // lives. They only report open/closed up to here (to hide the tab bar).

  // A shared post link opened while the app is already running: go to the Feed
  // (Feed.jsx then scrolls to the post), closing Profile/notifications on top.
  useEffect(() => {
    function onHash() {
      if (/^#post-/.test(window.location.hash)) {
        setPage('feed')
        setShowProfile(false)
        setShowNotifications(false)
      }
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  // A tapped phone alert for a message opens PolyNet at  /?chat=<id>&name=...
  // Once the person is fully signed in, open that chat and tidy the address.
  useEffect(() => {
    if (!(session && onboarded === true && termsAccepted && hasSeenWalkthrough)) return
    try {
      const params = new URLSearchParams(window.location.search)
      const chatWith = params.get('chat')
      if (!chatWith) return
      const name = params.get('name') || 'PolyNet Student'
      window.history.replaceState(window.history.state, '', window.location.pathname + window.location.hash)
      handleStartChat({ listingId: null, listingTitle: null, sellerId: chatWith, sellerName: name, sellerAvatar: null })
    } catch {}
  }, [session, onboarded, termsAccepted, hasSeenWalkthrough])

  function handleTabClick(targetId) {
    if (navigator.vibrate) navigator.vibrate(8)
    setPage(targetId)
  }

  // WhatsApp-style swipe: either a longer drag OR a fast flick triggers the
  // switch — matching just one of the two is enough, rather than requiring
  // a full 90px drag every time regardless of how quickly it happened.
  function handleDragEnd(event, info) {
    const distanceThreshold = 50
    const velocityThreshold = 500 // px/s — a quick flick counts even if short
    const currentIndex = TABS.findIndex(t => t.id === page)

    const flickedNext = info.offset.x < -distanceThreshold || info.velocity.x < -velocityThreshold
    const flickedPrev = info.offset.x > distanceThreshold || info.velocity.x > velocityThreshold

    if (flickedNext && currentIndex < TABS.length - 1) {
      setPage(TABS[currentIndex + 1].id)
    } else if (flickedPrev && currentIndex > 0) {
      setPage(TABS[currentIndex - 1].id)
    }
  }

  // Founder's Reports screen -> View. Closes the Profile overlay and takes
  // them straight to the reported post or listing.
  function handleOpenReportTarget(report) {
    if (report.target_type === 'post') {
      setPendingPostId(report.target_id)
      setPage('feed')
    } else if (report.target_type === 'listing') {
      setPendingListingId(report.target_id)
      setPage('polymart')
    } else {
      return
    }
    setShowProfile(false)
    setShowNotifications(false)
  }

  // Tapping a notification takes you to what it is about: the chat for a
  // message, the post for a like or comment.
  function handleNotificationOpen(n) {
    if (n.metadata?.founder_alert) {
      setShowNotifications(false)
      setOpenReports(true)
      setShowProfile(true)
    } else if (n.type === 'message' && n.source_user_id) {
      setShowNotifications(false)
      handleStartChat({
        listingId: null, listingTitle: null,
        sellerId: n.source_user_id, sellerName: n.source_name || 'PolyNet Student', sellerAvatar: null,
      })
    } else if (n.type === 'like' || n.type === 'comment' || n.metadata?.help_skill) {
      const postId = n.metadata?.post_id || n.source_id
      if (!postId) return
      setShowNotifications(false)
      setPendingPostId(postId)
      setPage('feed')
    }
  }

  function handleStartChat(chatDetails) {
    setPendingChat(chatDetails)
    setPage('chats')
  }

  if (splash) return (
    <SplashScreen
      onDone={() => {
        try { sessionStorage.setItem('polynet_splash_done', '1') } catch {}
        setSplash(false)
      }}
    />
  )
  if (checking) return <ComingSoonDots />
  if (networkError) return <NetworkErrorScreen onRetry={handleRetry} retrying={retrying} />

  // Takes priority over everything below, including onboarding — a person
  // resetting their password isn't trying to use the app yet.
  if (passwordRecovery) {
    return (
      <ResetPasswordScreen
        onComplete={() => {
          setPasswordRecovery(false)
          // They now have a normal, valid session (the recovery session
          // becomes a real one once the password's been set) — re-run the
          // usual profile check so they land wherever they'd normally land.
          setChecking(true)
          checkUserProfile(session)
        }}
      />
    )
  }

  if (session && onboarded === false) {
    // Onboarding writes directly to the DB itself — once it calls onComplete,
    // we know the profile row is genuinely complete, so it's safe to flip
    // this locally rather than re-fetching.
    return <Onboarding session={session} onComplete={() => setOnboarded(true)} />
  }

  // Shown once, right after onboarding finishes, before the Walkthrough.
  if (session && onboarded === true && !termsAccepted) {
    return <TermsScreen session={session} onAgree={handleTermsAgree} onReject={handleTermsReject} />
  }

  if (session && onboarded === true && termsAccepted && !hasSeenWalkthrough) {
    return <Walkthrough onFinish={handleWalkthroughFinish} />
  }

  if (!session) {
    if (confirmScreenOpen && pendingSignup) {
      return <ConfirmEmailScreen pending={pendingSignup} onStartOver={handleStartOver} />
    }
    return (
      <>
        <AuthScreen key={authStartView} initialView={authStartView} onSignUpSuccess={handleAwaitingConfirmation} />
        <InstallPopup />
      </>
    )
  }

  if (session && onboarded === true && termsAccepted && hasSeenWalkthrough) {
    const hideChrome = chatThreadOpen || listingDetailOpen

    return (
      <div className="app-shell" style={{
        background: 'var(--page-bg)',
        // A fixed-size frame (not minHeight) so each screen can pin its header
        // and scroll only its own content area; the page itself never scrolls.
        height: '100vh',
        maxHeight: '100dvh',
        overflow: 'hidden',
        fontFamily: '-apple-system, BlinkMacSystemFont, sans-serif',
        display: 'flex',
        flexDirection: 'column',
      }}>
        <style>{`
          @keyframes dotPulse {
            0%, 100% { opacity: 0.2; transform: scale(0.8); }
            50% { opacity: 1; transform: scale(1.2); }
          }
          /* A popup/sheet is open: freeze the page behind it. */
          html[data-layer-open] .app-scroll { overflow: hidden !important; }
          html[data-layer-open], html[data-layer-open] body { overflow: hidden; }
        `}</style>

        <Suspense fallback={<div style={{minHeight: '100vh', background: 'var(--page-bg)'}} /> }>
          {/* Tap anywhere outside the notifications panel to close it. Sits
              above the page and tab bar (so nothing else can be tapped), but
              below the bell, which stays tappable. */}
          {showNotifications && (
            <div
              onClick={() => setShowNotifications(false)}
              style={{ position: 'fixed', inset: 0, zIndex: 149, background: 'transparent', touchAction: 'none' }}
            />
          )}
          {!hideChrome && <InstallPopup />}
          {!hideChrome && (
          <div style={{
            position: 'fixed', top: 0, left: 0, right: 0, zIndex: 150,
            display: 'flex', justifyContent: 'flex-end', padding: '14px 16px',
            pointerEvents: 'none',
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', pointerEvents: 'auto' }}>
              <div style={{ position: 'relative' }}>
                <motion.button
                  whileTap={{ scale: 0.85 }}
                  onClick={handleNotificationsToggle}
                  aria-label="Notifications"
                  style={{
                    width: '38px', height: '38px', borderRadius: '50%',
                    background: 'var(--app-accent-soft)', display: 'flex', alignItems: 'center', justifyContent: 'center',
                    cursor: 'pointer', border: '2px solid var(--card-bg)', boxShadow: '0 2px 10px rgba(0,0,0,0.15)',
                    color: 'var(--app-accent)',
                  }}
                >
                  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M15 17h5l-1.4-1.4A2 2 0 0 1 18 14.2V11a6 6 0 1 0-12 0v3.2a2 2 0 0 1-.6 1.4L4 17h5" />
                    <path d="M10 21a2 2 0 0 0 4 0" />
                  </svg>
                </motion.button>
                {unreadNotifications > 0 && (
                  <div style={{
                    position: 'absolute', top: '-6px', right: '-6px', minWidth: '16px', height: '16px',
                    borderRadius: '999px', background: '#EF4444', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontWeight: 800, fontSize: '9px', lineHeight: 1, padding: '0 4px', border: '2px solid var(--card-bg)',
                  }}>
                    {unreadNotifications > 9 ? '9+' : unreadNotifications}
                  </div>
                )}
                <AnimatePresence>
                  {showNotifications && (
                    <motion.div
                      initial={{ opacity: 0, y: -8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -8 }}
                      transition={{ duration: 0.15 }}
                      style={{
                        position: 'absolute', right: 0, top: '46px', width: '280px', maxHeight: '320px', overflowY: 'auto',
                        background: 'var(--card-bg)', border: '1px solid var(--app-border)', borderRadius: '16px', padding: '10px',
                        boxShadow: '0 12px 28px rgba(0,0,0,0.18)', zIndex: 20,
                      }}
                    >
                      {notifications.length === 0 ? (
                        <div style={{ padding: '16px 10px', fontSize: '12.5px', color: 'var(--text-muted)', textAlign: 'center' }}>
                          No notifications yet.
                        </div>
                      ) : (
                        grouped.map(n => (
                          <div key={n.id} onClick={() => handleNotificationOpen(n)} style={{
                            cursor: ['message', 'like', 'comment'].includes(n.type) || n.metadata?.help_skill || n.metadata?.founder_alert ? 'pointer' : 'default',
                            borderRadius: '12px', background: n.read ? 'transparent' : 'var(--app-accent-soft)',
                            border: n.read ? '1px solid var(--app-border-soft)' : '1px solid var(--app-accent)',
                            padding: '10px 10px', marginBottom: '8px',
                          }}>
                            <div style={{ fontSize: '12px', fontWeight: 800, color: 'var(--text-strong)', marginBottom: '4px' }}>
                              {n.type === 'message' ? 'Message' : n.type === 'like' ? 'Like' : n.type === 'comment' ? 'Comment' : n.metadata?.help_skill ? 'Help request' : n.metadata?.founder_alert ? 'Report' : n.metadata?.profile_views ? 'Profile views' : 'Update'}
                            </div>
                            <div style={{ fontSize: '12.5px', color: 'var(--text-body)', lineHeight: 1.4 }}>
                              {notificationText(n)}
                            </div>
                            <div style={{ fontSize: '10.5px', color: 'var(--text-muted)', marginTop: '6px' }}>
                              {new Date(n.created_at).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}
                            </div>
                          </div>
                        ))
                      )}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
              <motion.div
                whileTap={{ scale: 0.85 }}
                onClick={() => { if (showNotifications) { setShowNotifications(false); return } setShowProfile(true) }}
                style={{
                  width: '38px', height: '38px', borderRadius: '50%', overflow: 'hidden',
                  background: 'var(--app-accent-soft)', display: 'flex', alignItems: 'center', justifyContent: 'center',
                  cursor: 'pointer', pointerEvents: 'auto',
                  border: '2px solid var(--card-bg)', boxShadow: '0 2px 10px rgba(0,0,0,0.15)',
                }}
              >
                {myAvatar ? (
                  <img src={myAvatar} alt="Profile" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                ) : (
                  <UserCircle size={22} color="var(--app-accent)" />
                )}
              </motion.div>
            </div>
          </div>
        )}

        <div style={{ flex: 1, minHeight: 0, position: 'relative', overflow: 'hidden' }}>
          <motion.div
            key={page}
            data-page={page}
           drag={hideChrome || skillOpen || somethingOpen ? false : 'x'}
            dragConstraints={{ left: 0, right: 0 }}
            dragElastic={0.5}
            onDragEnd={handleDragEnd}
            // New tab: fades in while gliding ~24px from the side it lives on,
            // on an iOS-style ease (fast start, long soft landing).
            initial={{ opacity: 0, x: slideDir * 24 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{
              x: { type: 'spring', stiffness: 230, damping: 30, mass: 1 },
              opacity: { duration: 0.26, ease: [0.32, 0.72, 0, 1] },
            }}
            style={{
              position: 'absolute', top: 0, left: 0, right: 0, bottom: chatThreadOpen || (page === 'polymart' && listingDetailOpen) ? 0 : '58px',
              overflow: 'hidden', touchAction: 'pan-y',
            }}
          >
            {page === 'feed' && <Feed session={session} onOpenChats={() => setPage('chats')} onStartChat={handleStartChat} onOverlayChange={setListingDetailOpen} openPostId={pendingPostId} onOpenPostHandled={() => setPendingPostId(null)} />}
            {page === 'skills' && <SkillSearch session={session} onStartChat={handleStartChat} onSkillOpenChange={setSkillOpen} />}
            {page === 'polymart' && (
              <Polymart
                session={session}
                onMessageSeller={handleStartChat}
                onListingOpenChange={setListingDetailOpen}
                openListingId={pendingListingId}
                sellerFilter={sellerFilter}
                onClearSeller={() => setSellerFilter(null)}
                onOpenListingHandled={() => setPendingListingId(null)}
              />
            )}
            {page === 'chats' && (
              <Chats
                session={session}
                pendingChat={pendingChat}
                onClearPending={() => setPendingChat(null)}
                onThreadOpenChange={setChatThreadOpen}
              />
            )}
          </motion.div>
        </div>
        </Suspense>
        

        {/* Bottom tab bar — numbered badges instead of plain dots. Hidden
            while the keyboard is up so it doesn't float on top of it. */}
        {!hideChrome && !keyboardOpen && (
          <div style={{
            position: 'fixed',
            bottom: 0, left: 0, right: 0,
            background: 'var(--card-bg)',
            borderTop: '1px solid var(--app-border)',
            display: 'flex',
            padding: '8px max(0px, calc((100% - 720px) / 2)) 10px',
            zIndex: 100,
            boxShadow: '0 -4px 20px rgba(0,0,0,0.05)',
          }}>
            {TABS.map(tab => {
              const isActive = page === tab.id
              const IconComponent = tab.icon
              const badgeCount = tab.id === 'chats' ? unreadChatsCount : 0
              return (
                <motion.div
                  key={tab.id}
                  onClick={() => handleTabClick(tab.id)}
                  whileTap={{ scale: 0.85 }}
                  style={{
                    flex: 1, display: 'flex', flexDirection: 'column',
                    alignItems: 'center', gap: '3px', cursor: 'pointer', position: 'relative',
                  }}
                >
                  <div style={{ position: 'relative' }}>
                    <IconComponent
                      size={22}
                      strokeWidth={isActive ? 2.5 : 1.8}
                      color={isActive ? 'var(--text-strong)' : 'var(--text-muted)'}
                      style={{ transform: isActive ? 'scale(1.05)' : 'scale(1)', transition: 'transform 0.2s, color 0.2s' }}
                    />
                    {badgeCount > 0 && (
                      <div style={{
                        position: 'absolute', top: '-6px', right: '-9px',
                        minWidth: '16px', height: '16px', padding: '0 3px',
                        borderRadius: '999px', background: '#EF4444', border: '2px solid var(--card-bg)',
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        boxSizing: 'border-box',
                      }}>
                        <span style={{ fontSize: '9px', fontWeight: 800, color: '#fff', lineHeight: 1 }}>
                          {badgeCount > 9 ? '9+' : badgeCount}
                        </span>
                      </div>
                    )}
                  </div>
                  <span style={{
                    fontSize: '9px', fontWeight: 700, letterSpacing: '0.5px',
                    color: isActive ? 'var(--text-strong)' : 'var(--text-muted)',
                  }}>
                    {tab.label}
                  </span>
                </motion.div>
              )
            })}
          </div>
        )}

        <AnimatePresence>
          {showProfile && (
            <>
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setShowProfile(false)}
                style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', zIndex: 200 }}
              />

              <motion.div
                className="app-col"
                initial={{ x: '100%' }}
                animate={{ x: 0 }}
                exit={{ x: '100%' }}
                transition={{ type: 'spring', stiffness: 300, damping: 32 }}
                style={{
                  position: 'fixed', top: 0, bottom: 0, right: 0, width: '100%',
                  background: 'var(--page-bg)', zIndex: 201, overflowY: 'auto',
                }}
              >
                <Suspense fallback={<div style={{ minHeight: '100vh', background: 'var(--page-bg)' }} />}>
                  <Profile session={session} startOnReports={openReports} onReportsOpened={() => setOpenReports(false)} onBack={() => setShowProfile(false)} onOpenReportTarget={handleOpenReportTarget} />
                </Suspense>
              </motion.div>
            </>
          )}
        </AnimatePresence>
      </div>
    )
  }

  return null
}

export default App
