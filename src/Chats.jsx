import { createPortal } from 'react-dom'
import { getDisplayName } from './DisplayName'
import { useState, useEffect, useLayoutEffect, useRef } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { supabase } from './supabase'
import VerifiedBadge from './VerifiedBadge'
import Icon from './Icon'
import { useBackClose } from './UseBackClose'
import PublicProfileCard from './PublicProfileCard'
import { useTheme } from './ThemeContext'
import { useLive, myConversations } from './UseLive'
import { fetchAllRows } from './skillNames'

const CHAT_BORDER_PURPLE = 'rgba(124,58,237,0.35)'
const UNREAD_BLUE = '#1D9BF0'
const BRAND_PURPLE = '#7C3AED'
const CONV_FIELDS = 'id, listing_id, buyer_id, seller_id, status, last_message_at, buyer_last_read_at, seller_last_read_at, last_sender_id'

// A long-press only counts if the finger stays roughly still — past this
// many px of drift, it's a scroll gesture, not a hold, and the pending
// timer gets cancelled.
const MOVE_THRESHOLD = 10

const CHAT_REPORT_REASONS = [
  'Harassment or bullying',
  'Explicit or sexual content',
  'Hate speech or discrimination',
  'Threats or violent language',
  'Unwanted contact',
  'Spam or scam',
  'Something else',
]

// In-memory caches so reopening a chat / the inbox paints instantly from
// what we already have, then refreshes quietly. Scoped to one user and
// wiped if a different account signs in.
// Messages are loaded a page at a time, newest first.
const MESSAGE_PAGE = 50
const MESSAGE_FIELDS = 'id, sender_id, content, created_at, ref_listing_id, ref_listing_title, ref_listing_image'

const chatCache = { owner: null, inbox: null, threads: new Map() }
function cacheFor(userId) {
  if (chatCache.owner !== userId) {
    chatCache.owner = userId
    chatCache.inbox = null
    chatCache.threads = new Map()
  }
  return chatCache
}

const DOODLE = 'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'160\' height=\'160\' viewBox=\'0 0 160 160\' fill=\'none\' stroke=\'black\' stroke-width=\'2.2\' stroke-linecap=\'round\' stroke-linejoin=\'round\'%3E%3Cpath d=\'M18 22h26a5 5 0 0 1 5 5v14a5 5 0 0 1-5 5H32l-8 7v-7h-6a5 5 0 0 1-5-5V27a5 5 0 0 1 5-5z\'/%3E%3Cpath d=\'M112 28l4.2 8.6 9.5 1.4-6.9 6.7 1.6 9.4-8.4-4.4-8.4 4.4 1.6-9.4-6.9-6.7 9.5-1.4z\'/%3E%3Cpath d=\'M30 104l-14-7 14-7 14 7zM22 100v9c0 3 16 3 16 0v-9\'/%3E%3Cpath d=\'M126 100c-6-8-17-2-11 6l11 11 11-11c6-8-5-14-11-6z\'/%3E%3Cpath d=\'M84 70l-9 14h8l-3 12 10-15h-8z\'/%3E%3Cpath d=\'M80 134l14 14M94 134l-14 14\'/%3E%3Ccircle cx=\'140\' cy=\'150\' r=\'3\'/%3E%3Ccircle cx=\'52\' cy=\'72\' r=\'3\'/%3E%3C/svg%3E")'

function dayLabel(dateStr) {
  const d = new Date(dateStr)
  const today = new Date()
  const startOf = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime()
  const diffDays = Math.round((startOf(today) - startOf(d)) / 86400000)
  if (diffDays === 0) return 'Today'
  if (diffDays === 1) return 'Yesterday'
  if (diffDays > 1 && diffDays < 7) return d.toLocaleDateString([], { weekday: 'long' })
  return d.toLocaleDateString([], { day: 'numeric', month: 'short', year: d.getFullYear() === today.getFullYear() ? undefined : 'numeric' })
}

function sameDay(a, b) {
  const x = new Date(a), y = new Date(b)
  return x.getFullYear() === y.getFullYear() && x.getMonth() === y.getMonth() && x.getDate() === y.getDate()
}

function timeAgo(dateStr) {
  if (!dateStr) return ''
  const diff = Math.floor((Date.now() - new Date(dateStr)) / 1000)
  if (diff < 60) return 'just now'
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`
  return `${Math.floor(diff / 86400)}d ago`
}

function messageTime(dateStr) {
  if (!dateStr) return ''
  return new Date(dateStr).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

// Small blue check badge — same visual language as the "Verified" badge in
// News.jsx, reused here to mark admin accounts wherever their name shows.
function InitialsAvatar({ name, url, size = 44, onClick }) {
  const initials = (name || 'S').split(' ').map(n => n[0]).slice(0, 2).join('')
  return (
    <div
      onClick={onClick}
      style={{
        width: size, height: size, borderRadius: '50%', flexShrink: 0, overflow: 'hidden',
        background: 'var(--app-accent-soft)', color: 'var(--app-accent)', fontWeight: 700,
        display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: size * 0.36,
        cursor: onClick ? 'pointer' : 'default',
      }}
    >
      {url ? (
        <img loading="lazy" decoding="async" src={url} alt={name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
      ) : (
        initials
      )}
    </div>
  )
}
// Shimmer keyframe shared by both skeleton components below.
import { SkeletonShimmerStyle, shimmerStyle as feedShimmer } from './Skeleton'

const shimmerBg = { ...feedShimmer }

// Inbox loading state — mimics the real row layout (avatar + two lines)
// so the list doesn't visibly "jump" once real conversations load in.
function InboxSkeleton() {
  return (
    <div style={{ padding: '4px 12px' }}>
      <SkeletonShimmerStyle />
      {[0, 1, 2, 3, 4, 5].map(i => (
        <div key={i} style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '12px 8px' }}>
          <div style={{ width: '48px', height: '48px', borderRadius: '50%', flexShrink: 0, ...shimmerBg }} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ width: '55%', height: '13px', borderRadius: '6px', marginBottom: '8px', ...shimmerBg }} />
            <div style={{ width: '80%', height: '11px', borderRadius: '6px', ...shimmerBg }} />
          </div>
        </div>
      ))}
    </div>
  )
}

// Message list loading state — a few alternating bubble placeholders,
// roughly matching how a real thread reads (mixed sender sides, varied
// widths) instead of a uniform block.
function MessagesSkeleton() {
  const bubbles = [
    { mine: false, width: '58%' },
    { mine: true, width: '42%' },
    { mine: false, width: '68%' },
    { mine: true, width: '35%' },
    { mine: false, width: '50%' },
  ]
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', paddingTop: '8px' }}>
      <SkeletonShimmerStyle />
      {bubbles.map((b, i) => (
        <div key={i} style={{ display: 'flex', justifyContent: b.mine ? 'flex-end' : 'flex-start' }}>
          <div style={{
            width: b.width, maxWidth: '75%', height: '38px',
            borderRadius: b.mine ? '18px 18px 4px 18px' : '18px 18px 18px 4px',
            ...shimmerBg,
          }} />
        </div>
      ))}
    </div>
  )
}

// Two-button confirmation — used for every "are you sure?" moment (delete
// chat, delete message, delete request, block user) instead of
// window.confirm().
function ConfirmSheet({ title, body, confirmLabel, danger, onConfirm, onCancel }) {
  return (
    <div
      onClick={onCancel}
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
        <div style={{ width: '40px', height: '4px', borderRadius: '2px', background: 'var(--app-border-soft)', margin: '6px auto 18px' }} />
        <h3 style={{ margin: '0 0 8px', fontSize: '16px', fontWeight: 800, color: 'var(--text-strong)', textAlign: 'center' }}>{title}</h3>
        <p style={{ margin: '0 0 22px', fontSize: '13.5px', color: 'var(--text-muted)', textAlign: 'center', lineHeight: 1.5 }}>{body}</p>
        <button
          onClick={onConfirm}
          style={{
            width: '100%', padding: '14px', borderRadius: '14px', border: 'none',
            background: danger ? '#EF4444' : BRAND_PURPLE, color: '#fff',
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
      </motion.div>
    </div>
  )
}

// Reason picker — used for reporting a chat, replacing the old plain
// alert().
function ReportReasonsSheet({ onSelect, onClose }) {
  // Drawn over the whole app, and fixed in place so touches can't drag it.
  return createPortal(
    <div
      onClick={onClose}
      onTouchStart={e => e.stopPropagation()}
      onTouchMove={e => e.stopPropagation()}
      onTouchEnd={e => e.stopPropagation()}
      style={{
        position: 'fixed', inset: 0, zIndex: 400, touchAction: 'none', overscrollBehavior: 'none',
        fontFamily: '-apple-system, BlinkMacSystemFont, sans-serif',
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
          padding: '6px 12px calc(12px + env(safe-area-inset-bottom, 0px))',
        }}
      >
        <div style={{ width: '40px', height: '4px', borderRadius: '2px', background: 'var(--app-border-soft)', margin: '6px auto 4px' }} />
        <h3 style={{ margin: '10px 12px 2px', fontSize: '14.5px', fontWeight: 800, color: 'var(--text-strong)' }}>Report chat</h3>
        <p style={{ margin: '0 12px 10px', fontSize: '12px', color: 'var(--text-muted)' }}>What's the issue?</p>
        {CHAT_REPORT_REASONS.map(reason => (
          <div
            key={reason}
            onClick={() => onSelect(reason)}
            style={{ padding: '9px 12px', cursor: 'pointer', borderRadius: '12px', fontSize: '13.5px', fontWeight: 600, color: 'var(--text-strong)' }}
          >
            {reason}
          </div>
        ))}
      </motion.div>
    </div>,
    document.body
  )
}

// Single-button acknowledgement — used for both success confirmations
// (e.g. "Reported") and error fallbacks, replacing plain alert().
function InfoSheet({ title, body, onClose }) {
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
        <div style={{ width: '40px', height: '4px', borderRadius: '2px', background: 'var(--app-border-soft)', margin: '6px auto 18px' }} />
        <h3 style={{ margin: '0 0 8px', fontSize: '16px', fontWeight: 800, color: 'var(--text-strong)', textAlign: 'center' }}>{title}</h3>
        <p style={{ margin: '0 0 22px', fontSize: '13.5px', color: 'var(--text-muted)', textAlign: 'center', lineHeight: 1.5 }}>{body}</p>
        <button
          onClick={onClose}
          style={{
            width: '100%', padding: '14px', borderRadius: '14px', border: 'none',
            background: BRAND_PURPLE, color: '#fff', fontWeight: 700, fontSize: '14.5px', cursor: 'pointer',
          }}
        >
          Got it
        </button>
      </motion.div>
    </div>
  )
}

async function findExistingDirectConversation(myId, otherId) {
  const [a, b] = await Promise.all([
    supabase.from('conversations').select(CONV_FIELDS)
      .eq('buyer_id', myId).eq('seller_id', otherId)
      .order('last_message_at', { ascending: false }).limit(1).maybeSingle(),
    supabase.from('conversations').select(CONV_FIELDS)
      .eq('buyer_id', otherId).eq('seller_id', myId)
      .order('last_message_at', { ascending: false }).limit(1).maybeSingle(),
  ])
  if (a.error) { console.error('Error checking conversation:', a.error.message); return { error: true } }
  if (b.error) { console.error('Error checking conversation:', b.error.message); return { error: true } }

  const candidates = [a.data, b.data].filter(Boolean)
  if (candidates.length === 0) return { data: null }
  candidates.sort((x, y) => new Date(y.last_message_at || 0) - new Date(x.last_message_at || 0))
  return { data: candidates[0] }
}

async function isBlockedEitherWay(myId, otherId) {
  const { data, error } = await supabase
    .from('blocked_users')
    .select('id')
    .or(`and(blocker_id.eq.${myId},blocked_id.eq.${otherId}),and(blocker_id.eq.${otherId},blocked_id.eq.${myId})`)
    .limit(1)
  if (error) {
    console.error('Error checking block status:', error.message)
    return false
  }
  return (data || []).length > 0
}

// Saves the last few messages of a conversation at the moment it is reported.
// Only what the reporter chose to report reaches the moderator, and it stays
// readable even if messages are deleted afterwards.
async function chatReportSnapshot(conversationId) {
  const { data, error } = await supabase
    .from('chat_messages')
    .select('sender_id, content, created_at')
    .eq('conversation_id', conversationId)
    .order('created_at', { ascending: false })
    .limit(10)
  if (error) {
    console.error('Error building chat report snapshot:', error.message)
    return null
  }
  return { messages: (data || []).filter(m => m.content).reverse() }
}

async function insertListingReferenceIfNeeded(conversationId, myId, listingId, listingTitle, listingImage) {
  if (!listingId) return

  const { data: existingRef, error: checkErr } = await supabase
    .from('chat_messages')
    .select('id')
    .eq('conversation_id', conversationId)
    .eq('ref_listing_id', listingId)
    .limit(1)

  if (checkErr) {
    console.error('Error checking existing listing reference:', checkErr.message)
    return
  }
  if ((existingRef || []).length > 0) return

  const { error: insertErr } = await supabase.from('chat_messages').insert({
    conversation_id: conversationId,
    sender_id: myId,
    content: '',
    ref_listing_id: listingId,
    ref_listing_title: listingTitle,
    ref_listing_image: listingImage,
  })
  if (insertErr) {
    console.error('Error inserting listing reference:', insertErr.message)
    return
  }

  await supabase.from('conversations').update({
    last_message: listingTitle ? `Asking about: ${listingTitle}` : 'Sent a product',
    last_message_at: new Date().toISOString(),
    last_sender_id: myId,
  }).eq('id', conversationId)
}

// Marks a chat started from Skills, so the other person can see it is a
// request for their service. Added once per skill in each conversation.
async function insertServiceRequestIfNeeded(conversationId, myId, title) {
  const { data: existing, error: checkErr } = await supabase
    .from('chat_messages')
    .select('id')
    .eq('conversation_id', conversationId)
    .eq('ref_listing_title', title)
    .limit(1)
  if (checkErr || existing?.length) return

  const { error } = await supabase.from('chat_messages').insert({
    conversation_id: conversationId,
    sender_id: myId,
    content: '',
    ref_listing_title: title,
  })
  if (error) {
    console.error('Error inserting service request:', error.message)
    return
  }
  await supabase.from('conversations').update({
    last_message: title,
    last_message_at: new Date().toISOString(),
    last_sender_id: myId,
  }).eq('id', conversationId)
}

// Creates a conversation, and gracefully recovers if a race condition means
// one was created by a concurrent request a split second earlier — the
// unique DB index guarantees only one row per pair can ever exist, so on
// conflict we just re-fetch and use that instead of erroring out.
async function findOrCreateConversation(session, pendingChat) {
  const { listingId = null, sellerId, sellerName, sellerAvatar = null, listingImage = null, listingTitle = null, serviceTitle = null } = pendingChat
  const myId = session.user.id
  const isSelfChat = sellerId === myId

  if (!isSelfChat) {
    const blocked = await isBlockedEitherWay(myId, sellerId)
    if (blocked) return { blocked: true }
  }

  const { data: existing, error: fetchErr } = await findExistingDirectConversation(myId, sellerId)
  if (fetchErr) return { error: true }

  let conversation = existing
  if (!conversation) {
    const { data: created, error: insertErr } = await supabase
      .from('conversations')
      .insert({
        listing_id: listingId,
        buyer_id: myId,
        seller_id: sellerId,
        status: isSelfChat ? 'accepted' : 'pending',
      })
      .select(CONV_FIELDS)
      .single()

    if (insertErr) {
      if (insertErr.code === '23505') {
        // Someone else's request beat us to it by milliseconds — fetch the
        // row that actually exists now instead of failing.
        const { data: recovered, error: recoverErr } = await findExistingDirectConversation(myId, sellerId)
        if (recoverErr || !recovered) {
          console.error('Error recovering from duplicate conversation conflict:', recoverErr?.message)
          return { error: true }
        }
        conversation = recovered
      } else {
        console.error('Error creating conversation:', insertErr.message)
        return { error: true }
      }
    } else {
      conversation = created
    }
  }
  if (!conversation) return { error: true }

  if (listingId) {
    await insertListingReferenceIfNeeded(conversation.id, myId, listingId, listingTitle, listingImage)
  }
  if (serviceTitle && !isSelfChat) {
    await insertServiceRequestIfNeeded(conversation.id, myId, serviceTitle)
  }

  return {
    id: conversation.id,
    otherName: isSelfChat ? 'You' : (sellerName || 'PolyNet Student'),
    otherAvatar: sellerAvatar,
    otherUserId: sellerId,
    status: conversation.status,
    buyerId: conversation.buyer_id,
    sellerId: conversation.seller_id,
  }
}

function isUnreadForMe(c, myId) {
  if (c.buyer_id === c.seller_id) return false
  if (!c.last_message_at || !c.last_sender_id) return false
  if (c.last_sender_id === myId) return false
  const myLastRead = myId === c.buyer_id ? c.buyer_last_read_at : c.seller_last_read_at
  if (!myLastRead) return true
  return new Date(c.last_message_at) > new Date(myLastRead)
}

// Removes a chat from your own list only. The other person keeps it, and the
// messages stay stored in case something needs to be checked later.
async function deleteConversationVerified(conversationId) {
  const { data, error } = await supabase.rpc('delete_chat_for_me', { p_id: conversationId })
  if (error || !data) {
    console.error('Error deleting chat:', error?.message)
    return { ok: false }
  }
  return { ok: true }
}

// True while a chat you deleted has had nothing new since.
function isClearedForMe(c, myId) {
  const cleared = myId === c.buyer_id ? c.buyer_cleared : c.seller_cleared
  if (!cleared) return false
  return new Date(c.last_message_at || c.created_at) <= new Date(cleared)
}

// The other person in a chat from the list: their id and the name to show.
function otherPartyOf(c, myId) {
  const isBuyer = c.buyer_id === myId
  const profile = isBuyer ? c.seller : c.buyer
  return {
    otherUserId: isBuyer ? c.seller_id : c.buyer_id,
    otherName: getDisplayName(profile, 'Deleted account'),
  }
}

function ChatActionSheet({ onClose, onDelete, onReport, onBlock, showBlock }) {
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

        <div onClick={onDelete} style={{ display: 'flex', alignItems: 'center', gap: '14px', padding: '14px 12px', cursor: 'pointer', borderRadius: '12px' }}>
          <Icon name="trash-2" size={19} color="var(--danger)" />
          <span style={{ fontSize: '14.5px', fontWeight: 600, color: 'var(--danger)' }}>Delete chat</span>
        </div>

        <div onClick={onReport} style={{ display: 'flex', alignItems: 'center', gap: '14px', padding: '14px 12px', cursor: 'pointer', borderRadius: '12px' }}>
          <Icon name="flag" size={19} color="var(--text-strong)" />
          <span style={{ fontSize: '14.5px', fontWeight: 600, color: 'var(--text-strong)' }}>Report</span>
        </div>

        {showBlock && (
          <div onClick={onBlock} style={{ display: 'flex', alignItems: 'center', gap: '14px', padding: '14px 12px', cursor: 'pointer', borderRadius: '12px' }}>
            <Icon name="ban" size={19} color="var(--danger)" />
            <span style={{ fontSize: '14.5px', fontWeight: 600, color: 'var(--danger)' }}>Block user</span>
          </div>
        )}
      </motion.div>
    </div>
  )
}

function Inbox({ session, onOpenThread, isDark, refreshSignal }) {
  const [conversations, setConversations] = useState(() => cacheFor(session.user.id).inbox || [])
  const [filter, setFilter] = useState('all') // 'all' | 'requests' | 'polymart'
  // Which chats hold a service request or a PolyMart item.
  const [kinds, setKinds] = useState(() => cacheFor(session.user.id).kinds || { requests: new Set(), polymart: new Set() })
  const [loading, setLoading] = useState(() => !cacheFor(session.user.id).inbox)
  const [actionSheetFor, setActionSheetFor] = useState(null)
  const [confirmDeleteChat, setConfirmDeleteChat] = useState(null)
  const [confirmBlockChat, setConfirmBlockChat] = useState(null)
  const [blockedIds, setBlockedIds] = useState(() => new Set())
  const [reportChatTarget, setReportChatTarget] = useState(null)
  const [infoNotice, setInfoNotice] = useState(null) // { title, body }
  const [deleting, setDeleting] = useState(false)

  useBackClose(!!actionSheetFor, () => setActionSheetFor(null), 'inbox-actions')
  useBackClose(!!confirmDeleteChat, () => setConfirmDeleteChat(null), 'inbox-confirm-delete')
  useBackClose(!!confirmBlockChat, () => setConfirmBlockChat(null), 'inbox-confirm-block')
  useBackClose(!!reportChatTarget, () => setReportChatTarget(null), 'inbox-report')
  useBackClose(!!infoNotice, () => setInfoNotice(null), 'inbox-info')

  const pressTimer = useRef(null)
  const longPressTriggered = useRef(false)
  const touchStartPos = useRef({ x: 0, y: 0 })

  // Header height is measured (not hardcoded) so the list's top padding
  // always matches the *actual* rendered header exactly — no matter the
  // font, safe-area insets, or text wrapping on a given device. This is
  // what makes the scroll-to-top boundary land exactly on the first chat
  // row instead of stopping halfway behind the header.
  const headerRef = useRef(null)
  const [headerHeight, setHeaderHeight] = useState(76)

  useEffect(() => {
    const el = headerRef.current
    if (!el) return
    const measure = () => setHeaderHeight(el.offsetHeight)
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const headerBg = isDark ? '#000000' : '#FFFFFF'

  const hasLoadedRef = useRef(!!cacheFor(session.user.id).inbox)
  useEffect(() => {
    // Only the very first load shows the skeleton. Coming back from a chat
    // refreshes quietly, so the list keeps its height and scroll position.
    fetchConversations(!hasLoadedRef.current)
  }, [refreshSignal])

  useLive(`inbox:${session.user.id}`, myConversations(session.user.id), () => fetchConversations(false))

  async function fetchConversations(showLoading = true) {
    if (showLoading) setLoading(true)
    supabase.from('blocked_users').select('blocked_id').eq('blocker_id', session.user.id)
      .then(({ data: rows }) => { if (rows) setBlockedIds(new Set(rows.map(r => r.blocked_id))) })
    const { data, error } = await supabase
      .from('conversations')
      .select(`
        id, listing_id, buyer_id, seller_id, status, last_message, last_message_at, created_at,
        buyer_last_read_at, seller_last_read_at, last_sender_id, buyer_cleared, seller_cleared,
        buyer:profiles!conversations_buyer_id_fkey(full_name, avatar_url, is_admin, admin_title),
        seller:profiles!conversations_seller_id_fkey(full_name, avatar_url, is_admin, admin_title)
      `)
      .or(`buyer_id.eq.${session.user.id},seller_id.eq.${session.user.id}`)
      .order('last_message_at', { ascending: false })
    if (error) console.error('Error fetching conversations:', error.message)
    if (!error) {
      const list = (data || []).filter(c => !isClearedForMe(c, session.user.id))
      // Don't preview a last message you've deleted.
      const { data: hidden } = await supabase.from('message_hidden')
        .select('conversation_id, latest_at').not('latest_at', 'is', null)
      const mine = list.map(c => (hidden || []).some(h => h.conversation_id === c.id && h.latest_at === c.last_message_at)
        ? { ...c, last_message: 'You deleted this message' } : c)
      cacheFor(session.user.id).inbox = mine
      setConversations(mine)
      fetchKinds(mine.map(c => c.id))
    }
    hasLoadedRef.current = true
    if (showLoading) setLoading(false)
  }

  async function fetchKinds(ids) {
    if (!ids.length) return
    const { data, error } = await fetchAllRows(() => supabase
      .from('chat_messages')
      .select('conversation_id, ref_listing_id, ref_listing_title')
      .in('conversation_id', ids)
      .or('ref_listing_id.not.is.null,ref_listing_title.not.is.null')
      .order('id'))
    if (error) { console.error('Error sorting chats:', error.message); return }
    const next = { requests: new Set(), polymart: new Set() }
    data.forEach(m => {
      const service = m.ref_listing_title?.startsWith('Service request')
      next[service ? 'requests' : 'polymart'].add(m.conversation_id)
    })
    cacheFor(session.user.id).kinds = next
    setKinds(next)
  }

  // How many chats have something unread under each filter, like the bell.
  const inFilter = (c, id) => id === 'all' || kinds[id].has(c.id) || (id === 'polymart' && !!c.listing_id)
  const unreadIn = id => conversations.filter(c => inFilter(c, id) && isUnreadForMe(c, session.user.id)).length
  const shown = conversations.filter(c => inFilter(c, filter))

  function openThread(c) {
    const isSelfChat = c.buyer_id === c.seller_id
    const isBuyer = c.buyer_id === session.user.id
    const otherProfile = isSelfChat ? c.buyer : (isBuyer ? c.seller : c.buyer)
    onOpenThread({
      id: c.id,
      otherName: isSelfChat ? 'You' : (getDisplayName(otherProfile, 'Deleted account')),
      otherAvatar: otherProfile?.avatar_url || null,
      otherUserId: isBuyer ? c.seller_id : c.buyer_id,
      otherIsAdmin: !isSelfChat && !!otherProfile?.is_admin,
      status: c.status,
      buyerId: c.buyer_id,
      sellerId: c.seller_id,
    })
  }

  // Long press only fires if the finger stays roughly still — a scroll
  // gesture that happens to last 480ms no longer gets misread as a hold,
  // since any real movement past MOVE_THRESHOLD cancels the pending timer.
  function handlePressStart(c, e) {
    longPressTriggered.current = false
    const touch = e?.touches?.[0]
    if (touch) touchStartPos.current = { x: touch.clientX, y: touch.clientY }
    pressTimer.current = setTimeout(() => {
      longPressTriggered.current = true
      if (navigator.vibrate) navigator.vibrate(10)
      setActionSheetFor(c)
    }, 480)
  }

  function handleTouchMove(e) {
    if (!pressTimer.current) return
    const touch = e.touches?.[0]
    if (!touch) return
    const dx = touch.clientX - touchStartPos.current.x
    const dy = touch.clientY - touchStartPos.current.y
    if (Math.sqrt(dx * dx + dy * dy) > MOVE_THRESHOLD) {
      clearTimeout(pressTimer.current)
      pressTimer.current = null
    }
  }

  function handlePressEnd() {
    clearTimeout(pressTimer.current)
    pressTimer.current = null
  }

  function handleRowClick(c) {
    if (longPressTriggered.current) {
      longPressTriggered.current = false
      return
    }
    openThread(c)
  }

  async function performDeleteChat() {
    const c = confirmDeleteChat
    setConfirmDeleteChat(null)
    if (!c) return
    setDeleting(true)
    const result = await deleteConversationVerified(c.id)
    setDeleting(false)
    if (!result.ok) {
      setInfoNotice({ title: 'Could not delete chat', body: 'Please try again.' })
      fetchConversations(false) // re-sync in case it was a false local removal
      return
    }
    setConversations(prev => prev.filter(x => x.id !== c.id))
  }

  function submitChatReport(reason) {
    const c = reportChatTarget
    setReportChatTarget(null)
    if (!c) return
    const { otherUserId } = otherPartyOf(c, session.user.id)
    chatReportSnapshot(c.id).then(snapshot => supabase.from('reports').insert({
      target_type: 'chat',
      target_id: c.id,
      reporter_id: session.user.id,
      reason,
      context_preview: c.last_message ? c.last_message.slice(0, 140) : null,
      context_author_id: otherUserId,
      content_snapshot: snapshot,
    })).then(({ error }) => {
      if (error) console.error('Error submitting report:', error.message)
    })
    setInfoNotice({ title: 'Reported', body: 'Thank you for helping keep our community safe.' })
  }

  // Same block flow as inside an open thread, just triggered from the
  // long-press sheet on an inbox row instead.
  async function performBlock() {
    const c = confirmBlockChat
    setConfirmBlockChat(null)
    if (!c) return
    const isSelfChat = c.buyer_id === c.seller_id
    if (isSelfChat) return

    const { otherUserId } = otherPartyOf(c, session.user.id)

    const { error: blockErr } = await supabase
      .from('blocked_users')
      .insert({ blocker_id: session.user.id, blocked_id: otherUserId })
    if (blockErr) {
      console.error('Error blocking user:', blockErr.message)
      setInfoNotice({ title: 'Could not block user', body: 'Please try again.' })
      return
    }
    // The chat stays, marked as blocked, so it can be undone.
    setBlockedIds(prev => new Set(prev).add(otherUserId))
  }

  const blockTargetName = confirmBlockChat ? otherPartyOf(confirmBlockChat, session.user.id).otherName : ''

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', overflow: 'hidden', background: 'var(--page-bg)', fontFamily: '-apple-system, BlinkMacSystemFont, sans-serif' }}>
      <div
        ref={headerRef}
        style={{
          padding: '18px 20px 20px',
          background: headerBg,
          position: 'relative', flexShrink: 0, zIndex: 120,
        }}
      >
        <div style={{ textAlign: 'left' }}>
          <h1 style={{
            margin: 0,
            fontFamily: "'Baloo 2', -apple-system, BlinkMacSystemFont, sans-serif",
            fontSize: '26px',
            fontWeight: 800,
            letterSpacing: '-0.4px',
            lineHeight: '1.35',
            background: 'linear-gradient(120deg, #7C3AED 0%, #A855F7 45%, #C084FC 100%)',
            WebkitBackgroundClip: 'text',
            backgroundClip: 'text',
            WebkitTextFillColor: 'transparent',
            color: 'transparent',
            display: 'inline-block',
          }}>
            Messages
          </h1>
        </div>
        <div style={{ display: 'flex', gap: '8px', marginTop: '10px' }}>
          {[['all', 'All'], ['requests', 'Requests'], ['polymart', 'PolyMart']].map(([id, label]) => (
            <button key={id} onClick={() => setFilter(id)} aria-pressed={filter === id} style={{
              padding: '6px 14px', borderRadius: '999px', fontSize: '12px', fontWeight: 700, cursor: 'pointer',
              border: filter === id ? '1px solid transparent' : '1px solid var(--app-border)',
              background: filter === id ? 'linear-gradient(135deg, #7C3AED, #A855F7)' : 'transparent',
              color: filter === id ? '#fff' : 'var(--text-muted)',
              display: 'inline-flex', alignItems: 'center', gap: '6px',
            }}>
              {label}
              {unreadIn(id) > 0 && (
                <span style={{
                  minWidth: '16px', height: '16px', borderRadius: '999px', background: '#EF4444', color: '#fff',
                  display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                  fontSize: '9px', fontWeight: 800, lineHeight: 1, padding: '0 4px',
                }}>{unreadIn(id) > 9 ? '9+' : unreadIn(id)}</span>
              )}
            </button>
          ))}
        </div>
      </div>

      {/* No independent scroll container here on purpose — App.jsx's page
          wrapper is already the one scrollable+draggable region shared by
          every tab (it's also what drives the swipe-to-switch-tabs
          gesture). Giving Inbox its own nested overflowY:auto region made
          two containers fight over the same touch gesture, which is what
          locked the tab swipe. minHeight:'100%' (the actual space left
          after the header/tab bar) instead of '100vh' (the raw device
          viewport, taller than that) is what stops the stray scroll when
          the list is short — no second scroll container needed for that. */}
      <div className="app-scroll" style={{ flex: 1, minHeight: 0, overflowY: 'auto', touchAction: 'pan-y', overscrollBehaviorY: 'contain' }}>
      {loading ? (
        <InboxSkeleton />
      ) : conversations.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '80px 30px' }}>
          <div style={{ marginBottom: '12px', opacity: 0.35, color: 'var(--app-accent)' }}>
            <Icon name="inbox" size={32} />
          </div>
          <p style={{ color: 'var(--text-muted)', fontSize: '14px' }}>No chats yet. Find someone in Skills and say hello.</p>
        </div>
      ) : shown.length === 0 ? (
        <p style={{ color: 'var(--text-muted)', fontSize: '13px', textAlign: 'center', padding: '60px 30px' }}>
          {filter === 'requests' ? 'No service requests yet.' : 'No PolyMart chats yet.'}
        </p>
      ) : (
        <div style={{ padding: '4px 12px' }}>
          {shown.map((c, idx) => {
            const isSelfChat = c.buyer_id === c.seller_id
            const isBuyer = c.buyer_id === session.user.id
            const otherProfile = isSelfChat ? c.buyer : (isBuyer ? c.seller : c.buyer)
            const otherName = isSelfChat ? 'You' : (getDisplayName(otherProfile, 'Deleted account'))
            const isOtherAdmin = !isSelfChat && !!otherProfile?.is_admin
            const isPendingForMe = c.status === 'pending' && !isSelfChat && session.user.id === c.seller_id
            const unread = isUnreadForMe(c, session.user.id)
            const isLast = idx === shown.length - 1
            return (
              <div
                key={c.id}
                onClick={() => handleRowClick(c)}
                onMouseDown={(e) => handlePressStart(c, e)}
                onMouseUp={handlePressEnd}
                onMouseLeave={handlePressEnd}
                onTouchStart={(e) => handlePressStart(c, e)}
                onTouchMove={handleTouchMove}
                onTouchEnd={handlePressEnd}
                style={{
                  display: 'flex', alignItems: 'center', gap: '12px', padding: '12px 8px', cursor: 'pointer',
                  borderBottom: isLast ? 'none' : '1px solid var(--app-border-soft)',
                  userSelect: 'none', WebkitUserSelect: 'none',
                }}
              >
                <InitialsAvatar name={otherName} url={otherProfile?.avatar_url} size={48} />
                <div style={{ flex: 1, minWidth: 0, textAlign: 'left' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', minWidth: 0 }}>
                      <span style={{
                        fontWeight: unread ? 800 : 700, fontSize: '13.5px', color: 'var(--text-strong)',
                        overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                      }}>
                        {otherName}
                      </span>
                      {isOtherAdmin && <VerifiedBadge size={12} />}
                      {blockedIds.has(isBuyer ? c.seller_id : c.buyer_id) && (
                        <span style={{ fontSize: '10px', fontWeight: 800, color: 'var(--danger)', border: '1px solid var(--danger)', borderRadius: '6px', padding: '0 5px', flexShrink: 0 }}>Blocked</span>
                      )}
                    </span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
                      {unread && (
                        <div style={{ width: '8px', height: '8px', borderRadius: '50%', background: UNREAD_BLUE, flexShrink: 0 }} />
                      )}
                      <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{timeAgo(c.last_message_at)}</span>
                    </div>
                  </div>
                  <div style={{ fontSize: '12px', color: isPendingForMe ? 'var(--app-accent)' : 'var(--text-muted)', fontWeight: isPendingForMe || unread ? 700 : 400, marginTop: '2px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {isPendingForMe ? 'Message request' : (c.last_message || 'Start the conversation')}
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}
      </div>

      <AnimatePresence>
        {actionSheetFor && (
          <ChatActionSheet
            onClose={() => setActionSheetFor(null)}
            onDelete={() => { const c = actionSheetFor; setActionSheetFor(null); setConfirmDeleteChat(c) }}
            onReport={() => { const c = actionSheetFor; setActionSheetFor(null); setReportChatTarget(c) }}
            onBlock={() => { const c = actionSheetFor; setActionSheetFor(null); setConfirmBlockChat(c) }}
            showBlock={actionSheetFor.buyer_id !== actionSheetFor.seller_id && !!otherPartyOf(actionSheetFor, session.user.id).otherUserId && !blockedIds.has(otherPartyOf(actionSheetFor, session.user.id).otherUserId)}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {confirmDeleteChat && (
          <ConfirmSheet
            title="Delete this chat?"
            body="This removes it from your chats only. The other person still has it."
            confirmLabel="Delete Chat"
            danger
            onConfirm={performDeleteChat}
            onCancel={() => setConfirmDeleteChat(null)}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {confirmBlockChat && (
          <ConfirmSheet
            title={`Block ${blockTargetName}?`}
            body="They won't be able to message you again."
            confirmLabel="Block User"
            danger
            onConfirm={performBlock}
            onCancel={() => setConfirmBlockChat(null)}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {reportChatTarget && (
          <ReportReasonsSheet
            onSelect={submitChatReport}
            onClose={() => setReportChatTarget(null)}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {infoNotice && (
          <InfoSheet
            title={infoNotice.title}
            body={infoNotice.body}
            onClose={() => setInfoNotice(null)}
          />
        )}
      </AnimatePresence>
    </div>
  )
}

function ChatThread({ session, conversation, onBack, onConversationDeleted }) {
  const [messages, setMessages] = useState(() => cacheFor(session.user.id).threads.get(conversation.id) || [])
  const [loading, setLoading] = useState(() => !cacheFor(session.user.id).threads.has(conversation.id))
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const [status, setStatus] = useState(conversation.status)
  const [deciding, setDeciding] = useState(false)
  const [viewingProfileId, setViewingProfileId] = useState(null)
  const [showActionSheet, setShowActionSheet] = useState(false)
  const [confirmDeleteChatOpen, setConfirmDeleteChatOpen] = useState(false)
  const [confirmDeleteRequestOpen, setConfirmDeleteRequestOpen] = useState(false)
  const [confirmBlockOpen, setConfirmBlockOpen] = useState(false)
  const [blockedByMe, setBlockedByMe] = useState(false)
  useEffect(() => {
    supabase.from('blocked_users').select('blocked_id')
      .eq('blocker_id', session.user.id).eq('blocked_id', conversation.otherUserId).limit(1)
      .then(({ data }) => setBlockedByMe(!!data?.length))
  }, [conversation.otherUserId])

  async function unblockUser() {
    const { error } = await supabase.from('blocked_users').delete()
      .eq('blocker_id', session.user.id).eq('blocked_id', conversation.otherUserId)
    if (error) setInfoNotice({ title: 'Could not unblock', body: 'Please try again.' })
    else setBlockedByMe(false)
  }
  const [reportSheetOpen, setReportSheetOpen] = useState(false)
  const [infoNotice, setInfoNotice] = useState(null) // { title, body }
  const [selected, setSelected] = useState(() => new Set())
  const [confirmDeleteMessages, setConfirmDeleteMessages] = useState(false)
  const [copied, setCopied] = useState(false)
  const selecting = selected.size > 0

  useBackClose(showActionSheet, () => setShowActionSheet(false), 'thread-actions')
  useBackClose(confirmDeleteChatOpen, () => setConfirmDeleteChatOpen(false), 'thread-confirm-delete')
  useBackClose(confirmDeleteRequestOpen, () => setConfirmDeleteRequestOpen(false), 'thread-confirm-request')
  useBackClose(confirmBlockOpen, () => setConfirmBlockOpen(false), 'thread-confirm-block')
  useBackClose(reportSheetOpen, () => setReportSheetOpen(false), 'thread-report')
  useBackClose(selected.size > 0, () => setSelected(new Set()), 'thread-select')
  useBackClose(confirmDeleteMessages, () => setConfirmDeleteMessages(false), 'thread-delete-message')
  useBackClose(!!infoNotice, () => setInfoNotice(null), 'thread-info')
  // Fetched independently of whatever the caller passed in — a chat opened
  // via "Message Seller" (Polymart/Feed) won't have otherIsAdmin set on the
  // conversation object the way one opened from the Inbox row does, so this
  // stays the single source of truth regardless of entry point.
  const [otherIsAdmin, setOtherIsAdmin] = useState(!!conversation.otherIsAdmin)
  const listRef = useRef(null)
  const stickRef = useRef(true)          // true while the reader is at/near the bottom
  const initialScrolledRef = useRef(false)
  // Date of the oldest message on screen. Refreshes load everything from here on.
  const sinceRef = useRef(null)
  const keepScrollRef = useRef(null)
  const [hasEarlier, setHasEarlier] = useState(() => (cacheFor(session.user.id).threads.get(conversation.id)?.length || 0) >= MESSAGE_PAGE)
  const [loadingEarlier, setLoadingEarlier] = useState(false)
  const lastIdRef = useRef(null)
  const prevLenRef = useRef(0)
  const [showJump, setShowJump] = useState(false)
  const [unseen, setUnseen] = useState(0)
  const inputRef = useRef(null)

  // Message long-press-to-delete — same stationary-finger requirement as
  // the Inbox row long press, so scrolling the message list never gets
  // misread as a hold on a bubble.
  const messagePressTimer = useRef(null)
  const messagePressTriggered = useRef(false)
  const messageTouchStart = useRef({ x: 0, y: 0 })

  const isSelfChat = conversation.buyerId === conversation.sellerId
  const isRecipient = !isSelfChat && session.user.id === conversation.sellerId
  const isInitiator = !isSelfChat && session.user.id === conversation.buyerId
  const isPendingForMe = status === 'pending' && isRecipient
  const showPendingBanner = isPendingForMe
  const showInitiatorNotice = status === 'pending' && isInitiator

  // --- Precise layout measurement -------------------------------------
  // Header and banner heights are measured off the real DOM (not assumed
  // pixel constants) so the message list's top padding — and therefore
  // where scrolling "stops" at the very top — lines up exactly with the
  // bottom edge of whatever is actually fixed above it. Same idea for the
  // input bar height, which sizes the list's bottom padding.
  const headerRef = useRef(null)
  const bannerRef = useRef(null)
  const inputBarRef = useRef(null)
  const [headerHeight, setHeaderHeight] = useState(64)
  const [bannerHeight, setBannerHeight] = useState(0)
  const [inputBarHeight, setInputBarHeight] = useState(72)

  useEffect(() => {
    const headerEl = headerRef.current
    const inputEl = inputBarRef.current
    if (!headerEl || !inputEl) return

    const measure = () => {
      setHeaderHeight(headerEl.offsetHeight)
      setBannerHeight(bannerRef.current ? bannerRef.current.offsetHeight : 0)
      setInputBarHeight(inputEl.offsetHeight)
    }
    measure()

    const ro = new ResizeObserver(measure)
    ro.observe(headerEl)
    ro.observe(inputEl)
    if (bannerRef.current) ro.observe(bannerRef.current)

    return () => ro.disconnect()
  }, [showPendingBanner, showInitiatorNotice])

  const topOffset = headerHeight + bannerHeight

  // --- Keyboard-aware bottom offset ------------------------------------
  // On mobile, the layout viewport doesn't shrink when the keyboard opens
  // (only visualViewport does), so a plain `bottom: 0` bar stays pinned
  // under the keyboard instead of riding above it, and anything else fixed
  // at the bottom of the screen (like nav tabs) can end up rendered on top
  // of the keyboard. Tracking visualViewport and nudging the input bar up
  // by the keyboard's height keeps it glued just above the keyboard.
  const [keyboardOffset, setKeyboardOffset] = useState(0)

  useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return
    const handleViewportChange = () => {
      const offset = Math.max(0, window.innerHeight - vv.height - vv.offsetTop)
      setKeyboardOffset(offset)
    }
    handleViewportChange()
    vv.addEventListener('resize', handleViewportChange)
    vv.addEventListener('scroll', handleViewportChange)
    return () => {
      vv.removeEventListener('resize', handleViewportChange)
      vv.removeEventListener('scroll', handleViewportChange)
    }
  }, [])

  useEffect(() => {
    sinceRef.current = cacheFor(session.user.id).threads.get(conversation.id)?.[0]?.created_at || null
    fetchMessages(!cacheFor(session.user.id).threads.has(conversation.id))
    markAsRead()
  }, [conversation.id])

  useLive(`thread:${conversation.id}`, [
    { table: 'chat_messages', event: 'INSERT', filter: `conversation_id=eq.${conversation.id}` },
    // Deletes can't be filtered, so only react to a message that is on screen.
    { table: 'chat_messages', event: 'DELETE', match: p => messages.some(m => m.id === p.old?.id) },
  ], () => fetchMessages(false))

  useEffect(() => {
    if (isSelfChat) return
    let cancelled = false
    supabase
      .from('profiles')
      .select('is_admin')
      .eq('id', conversation.otherUserId)
      .maybeSingle()
      .then(({ data, error }) => {
        if (cancelled) return
        if (error) { console.error('Error checking admin status:', error.message); return }
        setOtherIsAdmin(!!data?.is_admin)
      })
    return () => { cancelled = true }
  }, [conversation.otherUserId])

  // The message box grows with what's typed, up to its maxHeight.
  useLayoutEffect(() => {
    const el = inputRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight + 2}px`
  }, [text])

  function scrollToBottom(smooth) {
    const el = listRef.current
    if (!el) return
    el.scrollTo({ top: el.scrollHeight, behavior: smooth ? 'smooth' : 'auto' })
  }

  function handleListScroll() {
    const el = listRef.current
    if (!el) return
    const dist = el.scrollHeight - el.scrollTop - el.clientHeight
    stickRef.current = dist < 80
    setShowJump(dist > 240)
    if (dist < 80) setUnseen(0)
  }

  // After older messages are added on top, stay on the message being read.
  useLayoutEffect(() => {
    const keep = keepScrollRef.current
    const el = listRef.current
    if (!keep || !el) return
    keepScrollRef.current = null
    el.scrollTop = keep.top + (el.scrollHeight - keep.height)
  }, [messages])

  // Runs before paint: the first time messages are ready the list is placed
  // at the bottom instantly (no scroll animation). After that, new messages
  // glide down only if you sent them or were already at the bottom;
  // otherwise they add to the jump button's counter.
  useLayoutEffect(() => {
    if (loading) return
    const last = messages[messages.length - 1]
    if (!initialScrolledRef.current) {
      initialScrolledRef.current = true
      lastIdRef.current = last?.id
      prevLenRef.current = messages.length
      scrollToBottom(false)
      requestAnimationFrame(() => scrollToBottom(false))
      if (messages.length > 0) markAsRead()
      return
    }
    if (last && last.id !== lastIdRef.current) {
      const mine = last.sender_id === session.user.id
      const grew = messages.length > prevLenRef.current
      lastIdRef.current = last.id
      if (mine || stickRef.current) scrollToBottom(true)
      else if (grew) setUnseen(n => n + 1)
      if (!mine) markAsRead()
    }
    prevLenRef.current = messages.length
  }, [messages, loading])

  // Keep the latest message in view when the keyboard or input bar resizes.
  useLayoutEffect(() => {
    if (stickRef.current) scrollToBottom(false)
  }, [keyboardOffset, inputBarHeight, topOffset])

  async function markAsRead() {
    const isBuyer = conversation.buyerId === session.user.id
    const column = isBuyer ? 'buyer_last_read_at' : 'seller_last_read_at'
    const { error } = await supabase.from('conversations').update({ [column]: new Date().toISOString() }).eq('id', conversation.id)
    if (error) console.error('Error marking as read:', error.message)
  }

  async function loadEarlier() {
    if (loadingEarlier || !sinceRef.current) return
    setLoadingEarlier(true)
    const { data, error } = await supabase
      .from('chat_messages')
      .select(MESSAGE_FIELDS)
      .eq('conversation_id', conversation.id)
      .lt('created_at', sinceRef.current)
      .order('created_at', { ascending: false })
      .limit(MESSAGE_PAGE)
    setLoadingEarlier(false)
    if (error) { console.error('Error loading earlier messages:', error.message); return }
    const older = (data || []).reverse()
    setHasEarlier(older.length === MESSAGE_PAGE)
    if (older.length === 0) return
    sinceRef.current = older[0].created_at
    const el = listRef.current
    if (el) keepScrollRef.current = { height: el.scrollHeight, top: el.scrollTop }
    setMessages(prev => {
      const next = [...older, ...prev]
      cacheFor(session.user.id).threads.set(conversation.id, next)
      return next
    })
  }

  async function fetchMessages(showLoading) {
    if (showLoading) setLoading(true)
    const since = sinceRef.current
    // Newest first, so a row limit can only ever cut off the oldest ones.
    let query = supabase
      .from('chat_messages')
      .select(MESSAGE_FIELDS)
      .eq('conversation_id', conversation.id)
      .order('created_at', { ascending: false })
    query = since ? query.gte('created_at', since) : query.limit(MESSAGE_PAGE)
    const { data, error } = await query
    // "Load earlier" ran while we were waiting: this answer is out of date.
    if (since !== sinceRef.current) return
    if (error) {
      console.error('Error fetching messages:', error.message)
    } else {
      const next = (data || []).reverse()
      sinceRef.current = next[0]?.created_at || null
      if (!since) setHasEarlier(next.length === MESSAGE_PAGE)
      cacheFor(session.user.id).threads.set(conversation.id, next)
      // Only touch state if something actually changed, so a refresh
      // doesn't re-render (or disturb scrolling) when nothing is new.
      setMessages(prev => {
        const same = prev.length === next.length &&
          prev[prev.length - 1]?.id === next[next.length - 1]?.id &&
          prev.every((m, i) => m.id === next[i].id)
        return same ? prev : next
      })
    }
    if (showLoading) setLoading(false)
  }

  async function acceptRequest() {
    setDeciding(true)
    const { error } = await supabase.from('conversations').update({ status: 'accepted' }).eq('id', conversation.id)
    if (!error) setStatus('accepted')
    else console.error('Error accepting request:', error.message)
    setDeciding(false)
  }

  async function performDeleteRequest() {
    setConfirmDeleteRequestOpen(false)
    setDeciding(true)
    const result = await deleteConversationVerified(conversation.id)
    setDeciding(false)
    if (!result.ok) {
      setInfoNotice({ title: 'Could not delete request', body: 'Please try again.' })
      return
    }
    onBack()
  }

  async function sendMessage() {
    if (!text.trim() || sending) return
    setSending(true)
    const content = text.trim()
    const tempId = `tmp-${Date.now()}`
    // Show the bubble immediately; the next fetch swaps in the real row.
    setMessages(prev => [...prev, { id: tempId, sender_id: session.user.id, content, created_at: new Date().toISOString() }])
    setText('')

    const { error } = await supabase.from('chat_messages').insert({
      conversation_id: conversation.id,
      sender_id: session.user.id,
      content,
    })

    if (error) {
      console.error('Error sending message:', error.message)
      setMessages(prev => prev.filter(m => m.id !== tempId))
      setText(content) // keep the text so they can retry
      setInfoNotice({ title: 'Message not sent', body: 'Your message could not be delivered.' })
      setSending(false)
      return
    }

    if (isPendingForMe) {
      await supabase.from('conversations').update({ status: 'accepted' }).eq('id', conversation.id)
      setStatus('accepted')
    }
    const isBuyer = conversation.buyerId === session.user.id
    const myReadColumn = isBuyer ? 'buyer_last_read_at' : 'seller_last_read_at'
    await supabase.from('conversations').update({
      last_message: content,
      last_message_at: new Date().toISOString(),
      last_sender_id: session.user.id,
      [myReadColumn]: new Date().toISOString(),
    }).eq('id', conversation.id)
    await fetchMessages(false)
    setSending(false)
  }

  async function performDeleteChat() {
    setConfirmDeleteChatOpen(false)
    const result = await deleteConversationVerified(conversation.id)
    if (!result.ok) {
      setInfoNotice({ title: 'Could not delete chat', body: 'Please try again.' })
      return
    }
    onConversationDeleted?.()
    onBack()
  }

  function submitChatReport(reason) {
    setReportSheetOpen(false)
    chatReportSnapshot(conversation.id).then(snapshot => supabase.from('reports').insert({
      target_type: 'chat',
      target_id: conversation.id,
      reporter_id: session.user.id,
      reason,
      context_preview: `Chat with ${conversation.otherName}`,
      context_author_id: conversation.otherUserId,
      content_snapshot: snapshot,
    })).then(({ error }) => {
      if (error) console.error('Error submitting report:', error.message)
    })
    setInfoNotice({ title: 'Reported', body: 'Thank you for helping keep our community safe.' })
  }

  async function performBlockUser() {
    setConfirmBlockOpen(false)
    const { error: blockErr } = await supabase
      .from('blocked_users')
      .insert({ blocker_id: session.user.id, blocked_id: conversation.otherUserId })
    if (blockErr) {
      console.error('Error blocking user:', blockErr.message)
      setInfoNotice({ title: 'Could not block user', body: 'Please try again.' })
      return
    }
    setBlockedByMe(true)
  }

  function openOtherProfile() {
    if (isSelfChat) return
    setViewingProfileId(conversation.otherUserId)
  }

  // --- Long press to select messages ------------------------------------
  // Hold one message to start, then tap others to add or remove them.
  function toggleSelected(id) {
    setCopied(false)
    setSelected(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function handleMessagePressStart(m, e) {
    messagePressTriggered.current = false
    if (selecting || String(m.id).startsWith('tmp-')) return
    const touch = e?.touches?.[0]
    if (touch) messageTouchStart.current = { x: touch.clientX, y: touch.clientY }
    clearTimeout(messagePressTimer.current)
    messagePressTimer.current = setTimeout(() => {
      messagePressTriggered.current = true
      if (navigator.vibrate) navigator.vibrate(10)
      toggleSelected(m.id)
    }, 480)
  }

  function handleMessageClick(m, e) {
    // The tap that ends a long press must not undo the selection.
    if (messagePressTriggered.current) {
      messagePressTriggered.current = false
      e.stopPropagation()
      return
    }
    if (!selecting || String(m.id).startsWith('tmp-')) return
    e.stopPropagation()
    toggleSelected(m.id)
  }

  function handleMessageTouchMove(e) {
    if (!messagePressTimer.current) return
    const touch = e.touches?.[0]
    if (!touch) return
    const dx = touch.clientX - messageTouchStart.current.x
    const dy = touch.clientY - messageTouchStart.current.y
    if (Math.sqrt(dx * dx + dy * dy) > MOVE_THRESHOLD) {
      clearTimeout(messagePressTimer.current)
      messagePressTimer.current = null
    }
  }

  function handleMessagePressEnd() {
    clearTimeout(messagePressTimer.current)
    messagePressTimer.current = null
  }

  async function copySelected() {
    const text = messages.filter(m => selected.has(m.id))
      .map(m => m.content?.trim() || m.ref_listing_title || '').filter(Boolean).join('\n')
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      setTimeout(() => { setCopied(false); setSelected(new Set()) }, 700)
    } catch {
      setInfoNotice({ title: 'Could not copy', body: 'Your browser blocked copying.' })
    }
  }

  async function performDeleteMessages() {
    const ids = [...selected]
    setConfirmDeleteMessages(false)
    if (!ids.length) return
    const { error } = await supabase.rpc('delete_messages_for_me', { p_ids: ids })
    if (error) {
      console.error('Error deleting messages:', error.message)
      setInfoNotice({ title: 'Could not delete', body: 'Please try again.' })
      return
    }
    setSelected(new Set())
    setMessages(prev => {
      const next = prev.filter(m => !ids.includes(m.id))
      cacheFor(session.user.id).threads.set(conversation.id, next)
      return next
    })
  }
  // Swipe right (finger moving left→right) to exit the chat, matching
  // the gesture already used to close listing details elsewhere in the
  // app. Only responds to a rightward drag past a small threshold — a
  // leftward swipe or a short/accidental drag does nothing.
  function handleThreadDragEnd(event, info) {
    const distanceThreshold = 60
    const velocityThreshold = 500
    if (info.offset.x > distanceThreshold || info.velocity.x > velocityThreshold) {
      onBack()
    }
  }

  return (
    // height (not minHeight) + overflow:hidden bounds this to the viewport,
    // so the message list's overflowY:auto below is the thing that scrolls
    // — not the page. That's also what keeps the "PolyNet" watermark fixed:
    // it lives in a sibling container that no longer grows past the screen.
    <motion.div
      drag="x"
      dragConstraints={{ left: 0, right: 0 }}
      dragElastic={0.35}
      onDragEnd={handleThreadDragEnd}
      style={{ position: 'fixed', inset: 0, zIndex: 120, overflow: 'hidden', background: 'var(--page-bg)', touchAction: 'pan-y', fontFamily: '-apple-system, BlinkMacSystemFont, sans-serif' }}
    >
      {/* HEADER — fixed, stays put regardless of message-list scroll */}
      <div
        ref={headerRef}
        style={{
          padding: '10px 14px 10px 8px', background: 'var(--card-bg)', borderBottom: '1px solid var(--app-border)',
          display: 'flex', alignItems: 'center', gap: '6px',
          position: 'fixed', top: 0, left: 0, right: 0, zIndex: 130,
          boxShadow: '0 1px 12px rgba(0,0,0,0.04)',
        }}
      >
        <button
          onClick={onBack}
          aria-label="Back"
          style={{ width: '40px', height: '40px', borderRadius: '50%', border: 'none', background: 'transparent', cursor: 'pointer', color: 'var(--text-strong)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}
        >
          <Icon name="arrowLeft" size={20} />
        </button>
        <div
          onClick={!isSelfChat ? openOtherProfile : undefined}
          style={{
            display: 'flex', alignItems: 'center', gap: '11px', flex: 1, minWidth: 0,
            cursor: !isSelfChat ? 'pointer' : 'default', textAlign: 'left',
          }}
        >
          <InitialsAvatar name={conversation.otherName} url={conversation.otherAvatar} size={42} />
          <div style={{ minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
              <span style={{ fontWeight: 700, fontSize: '15px', color: 'var(--text-strong)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {conversation.otherName}
              </span>
              {otherIsAdmin && <VerifiedBadge size={13} />}
            </div>
            <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '1px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {isSelfChat ? 'Notes to self' : otherIsAdmin ? 'PolyNet team' : 'Tap to view profile'}
            </div>
          </div>
        </div>
        <button
          onClick={() => setShowActionSheet(true)}
          aria-label="Chat options"
          style={{ width: '40px', height: '40px', borderRadius: '50%', border: 'none', background: 'transparent', cursor: 'pointer', color: 'var(--text-strong)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}
        >
          <Icon name="ellipsis-vertical" size={20} />
        </button>
      </div>

      {/* PENDING-REQUEST BANNER — also fixed, sits directly under the
          header. Its "top" is the *measured* header height, not a
          hardcoded '64px', so it never gaps or overlaps. */}
      {isPendingForMe && (
        <div
          ref={bannerRef}
          style={{
            padding: '14px 20px', background: 'var(--app-accent-soft)', borderBottom: '1px solid var(--app-border)',
            position: 'fixed', top: `${headerHeight}px`, left: 0, right: 0, zIndex: 129,
          }}
        >
          <p style={{ margin: '0 0 10px', fontSize: '12.5px', fontWeight: 700, color: 'var(--app-accent)' }}>
            Message request — keep this conversation or delete it?
          </p>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button
              onClick={acceptRequest}
              disabled={deciding}
              style={{ flex: 1, padding: '10px', borderRadius: '12px', border: 'none', background: 'var(--app-accent)', color: '#fff', fontWeight: 700, fontSize: '13px', cursor: 'pointer' }}
            >
              Keep
            </button>
            <button
              onClick={() => setConfirmDeleteRequestOpen(true)}
              disabled={deciding}
              style={{ flex: 1, padding: '10px', borderRadius: '12px', border: '1px solid var(--danger)', background: 'transparent', color: 'var(--danger)', fontWeight: 700, fontSize: '13px', cursor: 'pointer' }}
            >
              Delete
            </button>
          </div>
        </div>
      )}

      {status === 'pending' && isInitiator && (
        <div
          ref={bannerRef}
          style={{
            padding: '10px 20px', background: 'var(--page-bg)', borderBottom: '1px solid var(--app-border)',
            position: 'fixed', top: `${headerHeight}px`, left: 0, right: 0, zIndex: 129,
          }}
        >
          <p style={{ margin: 0, fontSize: '11.5px', color: 'var(--text-muted)', textAlign: 'center' }}>
            Message request sent — they'll see it once they check their chats.
          </p>
        </div>
      )}

      <div style={{
        position: 'absolute', inset: 0, overflow: 'hidden', background: 'var(--page-bg)',
      }}>
        {/* Wallpaper: a soft accent wash, a faint doodle pattern (chat, star,
            cap, heart, bolt — painted in the accent colour through a mask so
            it follows light/dark theme), */}
        <div aria-hidden style={{ position: 'absolute', inset: 0, pointerEvents: 'none', overflow: 'hidden' }}>
          {/* The doodles are painted in the accent colour through a mask and
              kept very faint, so they sit quietly
              behind the messages instead of drawing the eye. */}
          <div style={{
            position: 'absolute', inset: 0, background: 'var(--app-accent)', opacity: 0.06,
            WebkitMaskImage: DOODLE, maskImage: DOODLE,
            WebkitMaskSize: '160px 160px', maskSize: '160px 160px',
            WebkitMaskPosition: 'center top', maskPosition: 'center top',
            WebkitMaskRepeat: 'repeat', maskRepeat: 'repeat',
          }} />
        </div>

        <div
          ref={listRef}
          onScroll={handleListScroll}
          style={{ position: 'absolute', left: 0, right: 0, top: `${topOffset}px`, bottom: `${inputBarHeight + keyboardOffset}px`, padding: '14px max(16px, calc((100% - 880px) / 2)) 18px', display: 'flex', flexDirection: 'column', overflowY: 'auto', WebkitOverflowScrolling: 'touch', overscrollBehavior: 'contain', touchAction: 'pan-y' }}
        >
          {loading ? (
            <MessagesSkeleton />
          ) : messages.length === 0 ? (
            <div style={{ margin: 'auto', textAlign: 'center', padding: '20px' }}>
              <div style={{ fontSize: '34px', marginBottom: '6px' }}>👋</div>
              <p style={{ margin: 0, color: 'var(--text-strong)', fontSize: '14px', fontWeight: 700 }}>Say hello</p>
              <p style={{ margin: '4px 0 0', color: 'var(--text-muted)', fontSize: '12.5px' }}>Start the conversation with {isSelfChat ? 'yourself' : conversation.otherName}.</p>
            </div>
          ) : (
            <>
            {hasEarlier && (
              <button
                type="button" onClick={loadEarlier} disabled={loadingEarlier}
                style={{ alignSelf: 'center', flexShrink: 0, marginBottom: '10px', padding: '7px 14px', borderRadius: '999px', border: '1px solid var(--app-border)', background: 'var(--card-bg)', color: 'var(--app-accent)', fontSize: '12px', fontWeight: 700, cursor: 'pointer' }}
              >
                {loadingEarlier ? 'Loading…' : 'Load earlier messages'}
              </button>
            )}
            {messages.map((m, i) => {
              const prev = messages[i - 1]
              const next = messages[i + 1]
              const mine = m.sender_id === session.user.id
              const isService = !!m.ref_listing_title?.startsWith('Service request')
              const hasRef = !!m.ref_listing_image || isService
              const hasText = m.content && m.content.trim().length > 0
              const newDay = !prev || !sameDay(prev.created_at, m.created_at)
              const groupedWithPrev = !newDay && prev && prev.sender_id === m.sender_id && !hasRef
              const groupedWithNext = next && sameDay(next.created_at, m.created_at) && next.sender_id === m.sender_id && !next.ref_listing_image && !next.ref_listing_title
              const showTime = !groupedWithNext || messageTime(next.created_at) !== messageTime(m.created_at)
              const r = 18, tight = 5
              const radius = mine
                ? `${r}px ${groupedWithPrev ? tight : r}px ${groupedWithNext ? tight : 4}px ${r}px`
                : `${groupedWithPrev ? tight : r}px ${r}px ${r}px ${groupedWithNext ? tight : 4}px`

              return (
                <div
                  key={m.id}
                  onMouseDown={(e) => handleMessagePressStart(m, e)}
                  onMouseUp={handleMessagePressEnd}
                  onMouseLeave={handleMessagePressEnd}
                  onTouchStart={(e) => handleMessagePressStart(m, e)}
                  onTouchMove={handleMessageTouchMove}
                  onTouchEnd={handleMessagePressEnd}
                  onClickCapture={(e) => handleMessageClick(m, e)}
                  onContextMenu={(e) => e.preventDefault()}
                  style={{
                    display: 'flex', flexDirection: 'column', alignItems: mine ? 'flex-end' : 'flex-start', marginTop: i === 0 ? 0 : (groupedWithPrev ? 2 : 10),
                    userSelect: 'none', WebkitUserSelect: 'none', WebkitTouchCallout: 'none', borderRadius: '10px',
                    background: selected.has(m.id) ? 'var(--app-accent-soft)' : 'transparent',
                    cursor: selecting ? 'pointer' : 'auto',
                  }}
                >
                  {newDay && (
                    <div style={{ alignSelf: 'center', margin: i === 0 ? '0 0 12px' : '10px 0 14px', padding: '4px 12px', borderRadius: '999px', background: 'var(--card-bg)', border: '1px solid var(--app-border)', fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)' }}>
                      {dayLabel(m.created_at)}
                    </div>
                  )}
                  {hasRef && (
                    <div style={{
                      display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px',
                      padding: '6px', borderRadius: '14px', background: 'var(--card-bg)',
                      border: '1px solid var(--app-border)', maxWidth: '75%',
                    }}>
                      {isService ? (
                        <div style={{ width: '38px', height: '38px', borderRadius: '10px', background: 'var(--app-accent-soft)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                          <Icon name="handshake" size={18} color="var(--app-accent)" />
                        </div>
                      ) : (
                        <img loading="lazy" decoding="async"
                          src={m.ref_listing_image}
                          alt={m.ref_listing_title || 'Listing'}
                          style={{ width: '38px', height: '38px', borderRadius: '10px', objectFit: 'cover', flexShrink: 0 }}
                        />
                      )}
                      <span style={{ fontSize: '11.5px', fontWeight: 700, color: 'var(--text-strong)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {m.ref_listing_title || 'Listing'}
                      </span>
                    </div>
                  )}
                  {hasText && (
                    <div style={{ display: 'flex', justifyContent: mine ? 'flex-end' : 'flex-start', alignItems: 'flex-end', gap: '6px', width: '100%' }}>
                      {!mine && (
                        groupedWithNext
                          ? <div style={{ width: 22, flexShrink: 0 }} />
                          : <InitialsAvatar
                              name={conversation.otherName}
                              url={conversation.otherAvatar}
                              size={22}
                              onClick={!isSelfChat ? openOtherProfile : undefined}
                            />
                      )}
                      <div
                        style={{
                          maxWidth: '75%', padding: '9px 13px', borderRadius: radius,
                          background: mine ? '#7c3aed' : 'var(--card-bg)',
                          color: mine ? '#fff' : 'var(--text-body)',
                          border: mine ? 'none' : '1px solid var(--app-border)',
                          fontSize: '14px', lineHeight: 1.45, textAlign: 'left',
                          whiteSpace: 'pre-wrap', overflowWrap: 'anywhere',
                          userSelect: 'none', WebkitUserSelect: 'none',
                          opacity: String(m.id).startsWith('tmp-') ? 0.7 : 1,
                        }}
                      >
                        {m.content}
                      </div>
                    </div>
                  )}
                  {showTime && (
                    <div style={{
                      fontSize: '10px', color: 'var(--text-muted)', marginTop: '3px',
                      marginRight: mine ? '4px' : 0, marginLeft: mine || !hasText ? 0 : '28px',
                    }}>
                      {messageTime(m.created_at)}
                    </div>
                  )}
                </div>
              )
            })}
            </>
          )}
        </div>

        {/* Jump-to-latest: right side, only when scrolled up. Shows how many
            new messages arrived while you were reading older ones. */}
        <AnimatePresence>
          {showJump && !loading && (
            <motion.button
              key="jump"
              initial={{ opacity: 0, scale: 0.8, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.8, y: 8 }}
              transition={{ duration: 0.2, ease: [0.32, 0.72, 0, 1] }}
              onClick={() => { scrollToBottom(true); setUnseen(0) }}
              aria-label="Jump to latest message"
              style={{
                position: 'absolute', right: '14px', bottom: `${inputBarHeight + keyboardOffset + 12}px`, zIndex: 5,
                width: '42px', height: '42px', borderRadius: '50%', cursor: 'pointer',
                background: 'var(--card-bg)', color: 'var(--app-accent)',
                border: '1px solid var(--app-border)', boxShadow: '0 4px 14px rgba(0,0,0,0.14)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
              }}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
                <path d="M6 9l6 6 6-6M6 15l6 6 6-6" opacity="0" />
                <path d="M6 7l6 6 6-6" /><path d="M6 13l6 6 6-6" />
              </svg>
              {unseen > 0 && (
                <span style={{ position: 'absolute', top: '-6px', right: '-4px', minWidth: '19px', height: '19px', padding: '0 5px', boxSizing: 'border-box', borderRadius: '999px', background: 'var(--app-accent)', color: '#fff', fontSize: '10.5px', fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  {unseen > 99 ? '99+' : unseen}
                </span>
              )}
            </motion.button>
          )}
        </AnimatePresence>
      </div>

      {/* MESSAGE INPUT BAR — fixed at the bottom, but its `bottom` offset
          tracks the visualViewport keyboard height, so it rides up flush
          above the keyboard instead of staying pinned under it (which is
          what let nav chrome/keyboard overlap look glitchy before). */}
      <div
        ref={inputBarRef}
        style={{
          padding: '12px max(16px, calc((100% - 880px) / 2))', background: 'var(--card-bg)', borderTop: '1px solid var(--app-border)',
          display: 'flex', gap: '8px', alignItems: 'flex-end',
          position: 'fixed', bottom: `${keyboardOffset}px`, left: 0, right: 0, zIndex: 130,
        }}
      >
        {!isSelfChat && !conversation.otherUserId ? (
          <div role="status" style={{ flex: 1, textAlign: 'center', fontSize: '13px', color: 'var(--text-muted)', padding: '10px 0' }}>
            This account was deleted.
          </div>
        ) : blockedByMe ? (
          <div role="status" style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', fontSize: '13px', color: 'var(--text-muted)' }}>
            <span>You blocked {conversation.otherName}.</span>
            <button onClick={unblockUser} style={{ padding: '8px 16px', borderRadius: '999px', border: '1px solid var(--app-accent)', background: 'transparent', color: 'var(--app-accent)', fontWeight: 700, fontSize: '13px', cursor: 'pointer' }}>Unblock</button>
          </div>
        ) : (<>
        <textarea
          ref={inputRef}
          rows={1}
          value={text}
          onChange={e => setText(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage() } }}
          enterKeyHint="send"
          placeholder="Message..."
          style={{ flex: 1, minWidth: 0, resize: 'none', maxHeight: '104px', boxSizing: 'border-box', fontFamily: 'inherit', lineHeight: '20px', padding: '11px 14px', borderRadius: '22px', border: '1px solid var(--app-border-soft)', background: 'var(--input-bg)', color: 'var(--text-strong)', outline: 'none', fontSize: '13.5px' }}
        />
        <button onClick={sendMessage} disabled={sending || !text.trim()} style={{ width: '44px', height: '44px', borderRadius: '50%', border: 'none', background: text.trim() ? 'var(--app-accent)' : 'var(--app-border-soft)', color: '#fff', cursor: text.trim() ? 'pointer' : 'default', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
          <Icon name="send" size={16} />
        </button>
        </>)}
      </div>

      {viewingProfileId && (
        <PublicProfileCard
          userId={viewingProfileId}
          session={session}
          onClose={() => setViewingProfileId(null)}
          hideMessageButton
        />
      )}

      <AnimatePresence>
        {showActionSheet && (
          <ChatActionSheet
            onClose={() => setShowActionSheet(false)}
            onDelete={() => { setShowActionSheet(false); setConfirmDeleteChatOpen(true) }}
            onReport={() => { setShowActionSheet(false); setReportSheetOpen(true) }}
            onBlock={() => { setShowActionSheet(false); setConfirmBlockOpen(true) }}
            showBlock={!isSelfChat && !!conversation.otherUserId && !blockedByMe}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {confirmDeleteChatOpen && (
          <ConfirmSheet
            title="Delete this chat?"
            body="This removes it from your chats only. The other person still has it."
            confirmLabel="Delete Chat"
            danger
            onConfirm={performDeleteChat}
            onCancel={() => setConfirmDeleteChatOpen(false)}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {confirmDeleteRequestOpen && (
          <ConfirmSheet
            title="Delete this message request?"
            body="This removes it from your chats only."
            confirmLabel="Delete Request"
            danger
            onConfirm={performDeleteRequest}
            onCancel={() => setConfirmDeleteRequestOpen(false)}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {confirmBlockOpen && (
          <ConfirmSheet
            title={`Block ${conversation.otherName}?`}
            body="They won't be able to message you again."
            confirmLabel="Block User"
            danger
            onConfirm={performBlockUser}
            onCancel={() => setConfirmBlockOpen(false)}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {reportSheetOpen && (
          <ReportReasonsSheet
            onSelect={submitChatReport}
            onClose={() => setReportSheetOpen(false)}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {confirmDeleteMessages && (
          <ConfirmSheet
            title={selected.size === 1 ? 'Delete this message?' : `Delete ${selected.size} messages?`}
            body="This only removes it from your side. The other person still has it."
            confirmLabel="Delete for me"
            danger
            onConfirm={performDeleteMessages}
            onCancel={() => setConfirmDeleteMessages(false)}
          />
        )}
      </AnimatePresence>

      {selecting && (
        <div style={{
          position: 'fixed', top: 0, left: 0, right: 0, zIndex: 160, display: 'flex', alignItems: 'center', gap: '18px',
          padding: 'calc(16px + env(safe-area-inset-top, 0px)) max(16px, calc((100% - 880px) / 2)) 16px',
          background: 'var(--card-bg)', borderBottom: '1px solid var(--app-border)',
        }}>
          <button type="button" aria-label="Cancel selection" onClick={() => setSelected(new Set())} style={{ background: 'none', border: 'none', padding: 4, fontSize: '18px', color: 'var(--text-strong)', cursor: 'pointer' }}>✕</button>
          <span style={{ flex: 1, fontWeight: 800, fontSize: '15px', color: 'var(--text-strong)', textAlign: 'left' }}>{selected.size} selected</span>
          <button type="button" onClick={copySelected} style={{ background: 'none', border: 'none', padding: 4, fontSize: '14px', fontWeight: 800, color: 'var(--app-accent)', cursor: 'pointer' }}>{copied ? 'Copied' : 'Copy'}</button>
          <button type="button" onClick={() => setConfirmDeleteMessages(true)} style={{ background: 'none', border: 'none', padding: 4, fontSize: '14px', fontWeight: 800, color: '#EF4444', cursor: 'pointer' }}>Delete</button>
        </div>
      )}

      <AnimatePresence>
        {infoNotice && (
          <InfoSheet
            title={infoNotice.title}
            body={infoNotice.body}
            onClose={() => setInfoNotice(null)}
          />
        )}
      </AnimatePresence>
    </motion.div>
  )
}

function Chats({ session, pendingChat, onClearPending, onThreadOpenChange }) {
  const { isDark } = useTheme()
  const [openConversation, setOpenConversation] = useState(null)
  const [resolving, setResolving] = useState(false)
  const [inboxRefreshKey, setInboxRefreshKey] = useState(0)
  const rootRef = useRef(null)
  const savedScroll = useRef(null)

  // The scrolling box is whichever ancestor scrolls (App's tab area).
  function findScroller() {
    return rootRef.current?.querySelector('.app-scroll') || null
  }
  function openThreadKeepingScroll(c) {
    const sc = findScroller()
    if (c && savedScroll.current === null && sc) savedScroll.current = sc.scrollTop
    setOpenConversation(c)
  }
  const [infoNotice, setInfoNotice] = useState(null) // { title, body }

  // Back from an open conversation returns to the inbox (not the home tab).
  useBackClose(!!openConversation, () => handleCloseThread(), 'chat-thread')
  useBackClose(!!infoNotice, () => setInfoNotice(null), 'chats-info')

  useEffect(() => {
    onThreadOpenChange?.(!!openConversation)
  }, [openConversation])

  useEffect(() => {
    if (!pendingChat) return
    let cancelled = false
    setResolving(true)
    findOrCreateConversation(session, pendingChat).then(result => {
      if (cancelled) return

      if (result?.blocked) {
        setInfoNotice({ title: "Can't message this user", body: "You can't message this user." })
      } else if (result?.error) {
        setInfoNotice({ title: 'Could not open chat', body: 'Please try again.' })
      } else if (result) {
        setOpenConversation(result)
      }

      onClearPending()
      setResolving(false)
    })
    return () => { cancelled = true }
  }, [pendingChat])

  function handleCloseThread() {
    setOpenConversation(null)
    setInboxRefreshKey(k => k + 1)
    // Put the inbox back exactly where it was. Retried a few times because
    // the page layout settles over a moment as the chat slides away.
    const target = savedScroll.current
    savedScroll.current = null
    if (target == null) return
    const restore = () => { const sc = findScroller(); if (sc) sc.scrollTop = target }
    requestAnimationFrame(() => { restore(); requestAnimationFrame(restore) })
    ;[60, 200, 400].forEach(ms => setTimeout(restore, ms))
  }

  return (
    <div ref={rootRef} style={{ position: 'relative', height: '100%', overflow: 'hidden' }}>
      <Inbox session={session} onOpenThread={openThreadKeepingScroll} isDark={isDark} refreshSignal={inboxRefreshKey} />

      {resolving && (
        <div style={{
          position: 'fixed', inset: 0, zIndex: 260,
          background: 'rgba(0,0,0,0.15)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}>
          <div style={{ display: 'flex', gap: '10px' }}>
            {[0, 1, 2].map(i => (
              <div key={i} style={{ width: '10px', height: '10px', borderRadius: '50%', background: 'var(--app-accent)', animation: `dotPulse 1.2s ease-in-out ${i * 0.2}s infinite` }} />
            ))}
          </div>
        </div>
      )}

      <AnimatePresence>
        {openConversation && (
          <motion.div
            key="thread-overlay"
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'tween', duration: 0.18, ease: 'easeOut' }}
            style={{ position: 'fixed', inset: 0, zIndex: 250, background: 'var(--page-bg)' }}
          >
            <ChatThread
              session={session}
              conversation={openConversation}
              onBack={handleCloseThread}
              onConversationDeleted={() => setInboxRefreshKey(k => k + 1)}
            />
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {infoNotice && (
          <InfoSheet
            title={infoNotice.title}
            body={infoNotice.body}
            onClose={() => setInfoNotice(null)}
          />
        )}
      </AnimatePresence>
    </div>
  )
}

export default Chats
