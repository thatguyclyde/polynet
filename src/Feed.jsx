import { useReconnect } from './useReconnect'
import { createPortal } from 'react-dom'
import { useState, useEffect, useRef } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { supabase } from './supabase'
import { compressImage } from './image'
import VerifiedBadge from './VerifiedBadge'
import { notify } from './notify'
import Icon from './Icon'
import { useBackClose } from './UseBackClose'
import CampusSwitch from './CampusSwitch'
import { cacheGet, cacheSet, cacheUpdate, isStale } from './screenCache'
import { FeedSkeleton } from './Skeleton'
import PublicProfileCard from './PublicProfileCard'
import { useTheme } from './ThemeContext'
import { getDisplayName } from './DisplayName'
import PushPrompt from './PushPrompt'

// Choices on the New Post screen: one icon and one word each. Picking a type
// sets the category, a hint inside the text box, and a label (icon + word) that
// is saved with the post and shown on it. The person writes everything themselves.
const POST_STARTERS = [
  { id: 'help', title: 'Help', button: 'Ask for Help', color: '#E11D48', gradient: 'linear-gradient(135deg, #FB7185 0%, #E11D48 100%)', placeholder: 'What exactly do you need, and when?' },
  { id: 'question', title: 'Question', color: '#2563EB', gradient: 'linear-gradient(135deg, #60A5FA 0%, #2563EB 100%)', placeholder: 'What do you want to ask?' },
  { id: 'lost', title: 'Lost & Found', color: '#D97706', gradient: 'linear-gradient(135deg, #FBBF24 0%, #D97706 100%)', placeholder: 'What was lost or found, and where?' },
  { id: 'services', title: 'Services', color: '#0D9488', gradient: 'linear-gradient(135deg, #2DD4BF 0%, #0D9488 100%)', placeholder: 'What service do you offer?' },
  { id: 'event', title: 'Event', color: '#16A34A', gradient: 'linear-gradient(135deg, #4ADE80 0%, #16A34A 100%)', placeholder: "What's happening, when and where?" },
]
// Rows on the "What do you want to post?" sheet. General post has no category.
const POST_CHOICES = [
  ...['help', 'question', 'lost', 'services', 'event'].map((id, i) => ({ ...POST_STARTERS[i], desc: ['Everyone on your campus gets notified', 'Get answers from other students', 'Report something lost or found', 'Offer something you can do', 'Share what’s happening and when'][i] })),
  { id: 'general', title: 'General post', color: '#7C3AED', desc: 'Anything else' },
]
const POST_KINDS = Object.fromEntries(POST_STARTERS.map(st => [st.id, st]))

// Options in the feed's category filter: "All" first, then each category.
const FILTER_OPTIONS = [
  { id: 'all', title: 'All', color: '#A855F7', gradient: 'linear-gradient(135deg, #C084FC 0%, #7C3AED 100%)' },
  ...POST_STARTERS,
]

// The labels are saved in a feed_posts.post_kind column (see post_kind.sql). If the
// column hasn't been added yet, the app quietly carries on without labels.
let kindColumnOk = true
// Posts reported by 3 different people are hidden (feed_posts.hidden) until the
// founder reviews them. If the column hasn't been added yet, carry on without it.
let hiddenColumnOk = true
const isHiddenColumnError = (e) => !!e && /hidden/i.test(e.message || '')
const FEED_PAGE = 30

const feedSelect = () => `
  id, content, post_type, ${kindColumnOk ? 'post_kind, ' : ''}${hiddenColumnOk ? 'hidden, ' : ''}created_at, author_id, image_url, region, shared_all,
  profiles(full_name, department, avatar_url, is_admin, admin_title),
  likes:post_likes(count),
  comments:feed_comments(count)
`
const isKindColumnError = (e) => !!e && /post_kind/i.test(e.message || '')

// Small stroke icons for the New Post screen (self-contained, no icon file needed).
const COMPOSER_ICON_PATHS = {
  all: <><path d="m12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z" /><path d="m22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65" /><path d="m22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65" /></>,
  help: <path d="M7 5.5a1.4 1.4 0 0 1 2.8 0V11h.6V3.4a1.4 1.4 0 0 1 2.8 0V11h.6V4.4a1.4 1.4 0 0 1 2.8 0V12h.6V7.4a1.4 1.4 0 0 1 2.8 0V15c0 4.4-2.9 7.5-7 7.5-3 0-4.7-1.4-6.3-4L3 13.6c-.8-1.4 1-2.8 2.2-1.6L7 14z" />,
  question: <path fillRule="evenodd" d="M12 2.5c5.5 0 10 3.9 10 8.8S17.5 20 12 20c-1.1 0-2.100-.2-3.100-.5L3.500 22l1.2-4.700C3 15.700 2 13.600 2 11.300c0-4.900 4.500-8.800 10-8.800zM8.800 9h2.100c.1-.7.500-1.1 1.1-1.1s1.1.4 1.1 1c0 .5-.3.8-.9 1.200-.9.600-1.200 1.200-1.200 2.400h2c0-.6.2-.9.800-1.300.9-.6 1.500-1.300 1.500-2.400 0-1.700-1.400-2.800-3.300-2.800S8.900 7.200 8.800 9zM12 13.600a1.300 1.300 0 1 0 0 2.600 1.300 1.300 0 0 0 0-2.600z" />,
  lost: <path fillRule="evenodd" d="M7.5 6a6 6 0 0 1 5.65 4H22v4h-2v3h-3.500v-3h-3.35A6 6 0 1 1 7.5 6zm-1 4a2 2 0 1 0 0 4 2 2 0 0 0 0-4z" />,
  services: <path d="M9 3h6a2 2 0 0 1 2 2v2h3a2 2 0 0 1 2 2v3.500H2V9a2 2 0 0 1 2-2h3V5a2 2 0 0 1 2-2zm0 2v2h6V5zM2 14h8v2h4v-2h8v5a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2z" />,
  event: <path fillRule="evenodd" d="M6 2h2.5v2h7V2H18v2h1a2 2 0 0 1 2 2v2.5H3V6a2 2 0 0 1 2-2h1zM3 10h18v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zm9 1.5-1.3 2.800-3 .4 2.200 2.100-.6 3 2.700-1.500 2.700 1.500-.6-3 2.200-2.100-3-.4z" />,
  general: <path d="M3 21l1.2-5L15 5.200l3.800 3.800L8 19.800zM16.200 4l1.300-1.300a1.800 1.800 0 0 1 2.500 0L21.300 4a1.800 1.800 0 0 1 0 2.500L20 7.800z" />,
}
function ComposerIcon({ name, size = 22, color = 'currentColor' }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={name === 'all' ? 'none' : color} stroke={name === 'all' ? color : 'none'} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {COMPOSER_ICON_PATHS[name]}
    </svg>
  )
}

// The coloured icon + word label shown on a post (and in the composer).
function lostFoundOf(post) {
  return post.post_kind === 'lost' ? /^(Lost|Found): /.exec(post.content || '') : null
}

function KindPill({ kind, compact = false, label }) {
  const k = POST_KINDS[kind]
  if (!k) return null
  // compact = the smaller tag shown on posts in the feed; the full size is
  // kept for the composer.
  const box = compact ? 16 : 22
  return (
    <div style={{
      display: 'inline-flex', alignItems: 'center', gap: compact ? '5px' : '6px',
      padding: compact ? '2px 8px 2px 3px' : '3px 11px 3px 4px',
      borderRadius: '999px', background: `${k.color}1A`, border: `1px solid ${k.color}40`,
    }}>
      <span style={{ width: `${box}px`, height: `${box}px`, borderRadius: '50%', background: k.gradient, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <ComposerIcon name={kind} size={compact ? 9 : 12} color="#fff" />
      </span>
      <span style={{ fontSize: compact ? '10px' : '11.5px', fontWeight: 800, color: k.color, lineHeight: 1.2 }}>{label || k.title}</span>
    </div>
  )
}

// A shared link looks like  https://.../#post-<id>  — returns that id, or null.
function parsePostHash() {
  try {
    const m = window.location.hash.match(/^#post-([A-Za-z0-9-]+)$/)
    return m ? m[1] : null
  } catch { return null }
}

// Posts stay on the author's campus unless shared. Everyone (students and admins)
// gets the "my campus only / all campuses" switch on every kind of post. The
// database (stamp_post_region) has the final say: if it doesn't allow a student's
// share, the post stays on their campus and they are told so after posting.

// The founder can delete any post, whoever wrote it.
const FOUNDER_EMAIL = 'clydechiruka4@gmail.com'

const LIKE_RED = '#ED4956'
const BRAND_PURPLE = '#7C3AED'
const HEADER_HEIGHT_FALLBACK = 82 // used only until the real header height is measured
const COMMENT_PREVIEW_COUNT = 3

const REPORT_REASONS = [
  'Cyberbullying or harassment',
  'Explicit or sexual content',
  'Hate speech or discrimination',
  'Violence or dangerous behavior',
  'Spam or scam',
  'False information',
  'Something else',
]

function timeAgo(dateStr) {
  const diff = Math.floor((Date.now() - new Date(dateStr)) / 1000)
  if (diff < 60) return 'just now'
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`
  return `${Math.floor(diff / 86400)}d ago`
}

// Storage stays on a fixed byte budget per user so one heavy poster can't
// eat the shared bucket. Checked client-side before every image upload;
// the trigger-maintained `storage_usage` table (see the SQL migration) is
// the source of truth and updates automatically as files are added/removed.
const MAX_STORAGE_BYTES_PER_USER = 20 * 1024 * 1024 // 20MB

async function checkStorageQuota(userId) {
  const { data, error } = await supabase
    .from('storage_usage')
    .select('bytes_used')
    .eq('user_id', userId)
    .maybeSingle()
  if (error) {
    console.error('Error checking storage quota:', error.message)
    return { ok: true } // fail open — don't block posting over a quota-check hiccup
  }
  const used = data?.bytes_used || 0
  if (used >= MAX_STORAGE_BYTES_PER_USER) {
    return { ok: false, usedMB: (used / (1024 * 1024)).toFixed(1) }
  }
  return { ok: true }
}

// Pulls the storage path (e.g. "userId/169999.webp") back out of a public
// URL so it can be passed to storage.remove(). Returns null if the URL
// doesn't match the expected bucket shape.
function extractStoragePath(publicUrl, bucket) {
  if (!publicUrl) return null
  const marker = `/object/public/${bucket}/`
  const idx = publicUrl.indexOf(marker)
  if (idx === -1) return null
  return publicUrl.slice(idx + marker.length)
}

function Avatar({ url, name, size = 40, onClick }) {
  const initials = (name || 'S').split(' ').map(n => n[0]).slice(0, 2).join('')
  return (
    <div
      onClick={onClick}
      style={{
        width: size, height: size, borderRadius: '50%', overflow: 'hidden', flexShrink: 0,
        background: 'var(--app-accent-soft)', display: 'flex', alignItems: 'center', justifyContent: 'center',
        cursor: onClick ? 'pointer' : 'default',
      }}>
      {url ? (
        <img loading="lazy" decoding="async" src={url} alt={name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
      ) : (
        <span style={{ color: 'var(--app-accent)', fontWeight: 700, fontSize: size * 0.36 }}>{initials}</span>
      )}
    </div>
  )
}

// Small blue check badge marking admin authors — same visual language used
// in News.jsx and Chats.jsx, reused here for post headers and comments.
// Drawn directly instead of going through Icon.jsx — its icon-name mapping
// wasn't rendering "copy" reliably, so this sidesteps that entirely.
function CopyIcon({ size = 17, color = 'currentColor' }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
    </svg>
  )
}

function LikeButton({ isLiked, count, pulseKey, onClick }) {
  return (
    <div onClick={onClick} style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
      <motion.div
        key={pulseKey}
        initial={{ scale: 1 }}
        animate={{ scale: isLiked ? [1, 1.35, 0.9, 1.08, 1] : 1 }}
        transition={{ duration: 0.45, ease: 'easeInOut' }}
        whileTap={{ scale: 0.8 }}
        style={{ display: 'flex' }}
      >
        <Icon
          name="heart"
          size={22}
          color={isLiked ? LIKE_RED : 'var(--text-muted)'}
          fill={isLiked ? LIKE_RED : 'none'}
        />
      </motion.div>
      <span style={{ fontWeight: 700, fontSize: '13px', color: isLiked ? LIKE_RED : 'var(--text-muted)' }}>
        {count > 0 ? count : 'Like'}
      </span>
    </div>
  )
}

function CommentButton({ isOpen, count, onClick }) {
  return (
    <div onClick={onClick} style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
      <Icon name="comment" size={22} color={isOpen ? 'var(--app-accent)' : 'var(--text-muted)'} fill="none" />
      <span style={{ fontWeight: 700, fontSize: '13px', color: isOpen ? 'var(--app-accent)' : 'var(--text-muted)' }}>
        {count > 0 ? count : 'Comment'}
      </span>
    </div>
  )
}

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

function ShareSheet({ url, onClose }) {
  const [copied, setCopied] = useState(false)

  function shareToWhatsApp() {
    window.open(`https://wa.me/?text=${encodeURIComponent('Check out this post on PolyNet: ' + url)}`, '_blank')
    onClose()
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      setTimeout(() => { setCopied(false); onClose() }, 900)
    } catch {
      onClose()
    }
  }

  async function systemShare() {
    if (navigator.share) {
      try {
        await navigator.share({ title: 'PolyNet', text: 'Check out this post on PolyNet', url })
      } catch {}
    }
    onClose()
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
          padding: '10px 12px 28px',
        }}
      >
        <div style={{ width: '40px', height: '4px', borderRadius: '2px', background: 'var(--app-border-soft)', margin: '6px auto 4px' }} />
        <h3 style={{ margin: '10px 12px 14px', fontSize: '14.5px', fontWeight: 800, color: 'var(--text-strong)' }}>Share post</h3>

        <div onClick={shareToWhatsApp} style={{ display: 'flex', alignItems: 'center', gap: '14px', padding: '13px 12px', cursor: 'pointer', borderRadius: '12px' }}>
          <div style={{ width: '38px', height: '38px', borderRadius: '50%', background: 'rgba(37,211,102,0.14)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="whatsapp" size={19} color="#25D366" />
          </div>
          <span style={{ fontSize: '14.5px', fontWeight: 600, color: 'var(--text-strong)' }}>WhatsApp</span>
        </div>

        <div onClick={copyLink} style={{ display: 'flex', alignItems: 'center', gap: '14px', padding: '13px 12px', cursor: 'pointer', borderRadius: '12px' }}>
          <div style={{ width: '38px', height: '38px', borderRadius: '50%', background: 'var(--app-accent-soft)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <CopyIcon size={17} color="var(--app-accent)" />
          </div>
          <span style={{ fontSize: '14.5px', fontWeight: 600, color: 'var(--text-strong)' }}>{copied ? 'Link copied!' : 'Copy Link'}</span>
        </div>

        {typeof navigator !== 'undefined' && navigator.share && (
          <div onClick={systemShare} style={{ display: 'flex', alignItems: 'center', gap: '14px', padding: '13px 12px', cursor: 'pointer', borderRadius: '12px' }}>
            <div style={{ width: '38px', height: '38px', borderRadius: '50%', background: 'var(--app-accent-soft)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="share-2" size={18} color="var(--app-accent)" />
            </div>
            <span style={{ fontSize: '14.5px', fontWeight: 600, color: 'var(--text-strong)' }}>More options</span>
          </div>
        )}
      </motion.div>
    </div>
  )
}

// Reason picker for reporting a post — always available regardless of
// whether the post belongs to the person viewing it.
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
        <h3 style={{ margin: '10px 12px 2px', fontSize: '14.5px', fontWeight: 800, color: 'var(--text-strong)' }}>Report post</h3>
        <p style={{ margin: '0 12px 10px', fontSize: '12px', color: 'var(--text-muted)' }}>What's the issue?</p>
        {REPORT_REASONS.map(reason => (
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

// Single-button acknowledgement, same pattern used for News's report flow.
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

const TAGLINES = [
  'Turn your skill into cash',
  'Find talent. Share yours.',
  'Buy, sell, hire, learn.',
  'Someone here can help',
]

// Cycles a short campus-neutral tagline under the logo. Owns its own timer
// state so the 4-second tick only re-renders this tiny component, not Feed.
function RotatingTagline({ color }) {
  const [i, setI] = useState(0)
  useEffect(() => {
    const t = setInterval(() => setI(n => (n + 1) % TAGLINES.length), 4000)
    return () => clearInterval(t)
  }, [])
  return (
    <div style={{ height: '15px', marginTop: '2px', overflow: 'hidden' }}>
      <AnimatePresence mode="wait" initial={false}>
        <motion.p
          key={i}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.22 }}
          style={{ margin: 0, fontSize: '11px', color, fontWeight: 600, lineHeight: '15px', whiteSpace: 'nowrap' }}
        >
          {TAGLINES[i]}
        </motion.p>
      </AnimatePresence>
    </div>
  )
}

function Feed({ session, onStartChat, onOverlayChange, openPostId, onOpenPostHandled }) {
  const { isDark } = useTheme()
  // Note: keyboard-visibility detection for hiding the bottom tab bar now
  // lives in App.jsx (where the tab bar itself is rendered), so it works
  // consistently no matter which page is active.

  // Last-seen data survives switching tabs (see screenCache.js), so coming
  // back to Home shows posts instantly and only refreshes if they're over 30s old.
  const uid = session.user.id
  const isFounder = session.user.email === FOUNDER_EMAIL
  const keyProfile = `${uid}:feed:profile`
  const keyLikes = `${uid}:feed:likes`
  const keyPosts = (s) => `${uid}:feed:posts:${s}`
  const [init] = useState(() => {
    // The campus switch always opens on All, whatever was picked last time.
    const scope0 = 'all'
    return {
      scope0,
      profile: cacheGet(keyProfile)?.data || null,
      likes: cacheGet(keyLikes)?.data || null,
      posts: cacheGet(keyPosts(scope0))?.data || null,
    }
  })

  const [posts, setPosts] = useState(init.posts?.posts ?? [])
  const [loading, setLoading] = useState(!init.posts)
  const [reachedEnd, setReachedEnd] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [moreError, setMoreError] = useState(false)
  const [myAvatar, setMyAvatar] = useState(init.profile?.avatar ?? null)
  const [myRegion, setMyRegion] = useState(init.profile?.region ?? null)
  const [isAdmin, setIsAdmin] = useState(init.profile?.isAdmin ?? false)
  const [regionLoaded, setRegionLoaded] = useState(!!init.profile)
  const [scope, setScope] = useState(init.scope0) // 'mine' = my campus, 'all' = shared with all campuses
  // Which campus tab the posts in state belong to, and the tab on screen right
  // now — so a slow response for the old tab can't overwrite the new one.
  const postsScopeRef = useRef(init.scope0)
  const scopeRef = useRef(init.scope0)
  scopeRef.current = scope
  // Category filter ('all' or a category id). Always opens on All, never remembered.
  const [kindFilter, setKindFilter] = useState('all')
  const [filterOpen, setFilterOpen] = useState(false)
  const kindRef = useRef('all')
  kindRef.current = kindFilter
  const [shareAll, setShareAll] = useState(false)

  const [composerOpen, setComposerOpen] = useState(false)
  const [composerStep, setComposerStep] = useState('choose')
  const [lostFound, setLostFound] = useState('') // 'Lost' or 'Found', for Lost & Found posts
  // How much of the screen the keyboard covers, so the sheet can sit above it.
  const [keyboard, setKeyboard] = useState(0)
  useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return
    const onResize = () => setKeyboard(Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)))
    vv.addEventListener('resize', onResize)
    vv.addEventListener('scroll', onResize)
    return () => { vv.removeEventListener('resize', onResize); vv.removeEventListener('scroll', onResize) }
  }, [])
  const [newContent, setNewContent] = useState('')
  const [posting, setPosting] = useState(false)
  const [imageFile, setImageFile] = useState(null)
  const [imagePreview, setImagePreview] = useState(null)
  const [uploading, setUploading] = useState(false)
  const [imageError, setImageError] = useState(null)
  const [showCaptionField, setShowCaptionField] = useState(false)
  const [composerStarter, setComposerStarter] = useState(null)
  // Shared-link handling: the post id from the link, a post fetched just for
  // the link (when it isn't in the normal list), the post to flash, and a notice.
  const [linkTargetId, setLinkTargetId] = useState(() => parsePostHash())
  const [linkedPost, setLinkedPost] = useState(null)
  const [highlightId, setHighlightId] = useState(null)
  const [linkNotice, setLinkNotice] = useState(null)
  const fetchedLinkRef = useRef(null)

  const [likedIds, setLikedIds] = useState(() => new Set(init.likes || []))
  const [likeCounts, setLikeCounts] = useState(init.posts?.likeCounts ?? {})
  const [commentCounts, setCommentCounts] = useState(init.posts?.commentCounts ?? {})
  const [likePulse, setLikePulse] = useState({})

  const [loadedImageIds, setLoadedImageIds] = useState(new Set())

  const [burstId, setBurstId] = useState(null)
  const [openComments, setOpenComments] = useState(null)
  const [commentsByPost, setCommentsByPost] = useState({})
  const [newComment, setNewComment] = useState('')
  const [commentLoading, setCommentLoading] = useState(false)
  // Which posts currently have their FULL comment list expanded — comments
  // default to showing just the first two (latest, since queries are
  // newest-first), with a "Read more" toggle.
  const [expandedComments, setExpandedComments] = useState(new Set())

  const [openMenuId, setOpenMenuId] = useState(null)
  const fileInputRef = useRef(null)
  // The + button hides while scrolling down the feed and returns on scrolling up.
  const [fabHidden, setFabHidden] = useState(false)
  useEffect(() => {
    let last = 0
    const onScroll = (e) => {
      const el = e.target === document ? document.scrollingElement : e.target
      if (!el.querySelector?.('[id^="feedpost-"]')) return
      const top = Math.max(0, el.scrollTop)
      if (Math.abs(top - last) < 8) return
      setFabHidden(top > last && top > 40)
      last = top
    }
    document.addEventListener('scroll', onScroll, true)
    return () => document.removeEventListener('scroll', onScroll, true)
  }, [])
  const [savingImageId, setSavingImageId] = useState(null)

  const [viewingPost, setViewingPost] = useState(null)
  const [closeRequestId, setCloseRequestId] = useState(null)
  const tapTimer = useRef(null)

  const [viewingProfileId, setViewingProfileId] = useState(null)

  const [deletePostId, setDeletePostId] = useState(null)
  const [sharingPost, setSharingPost] = useState(null)

  const [reportPostId, setReportPostId] = useState(null)
  const [reportedNotice, setReportedNotice] = useState(false)

  // Phone back button closes the top-most open layer, one at a time.
  // Declared oldest-to-newest; the hook closes the most recently opened first.
  useBackClose(!!openMenuId, () => setOpenMenuId(null), 'feed-menu')
  useBackClose(composerOpen, () => setComposerOpen(false), 'feed-composer')
  // Tell App while the full-screen composer is open, so it hides the profile
  // and bell buttons and the tab bar instead of letting them show through.
  useEffect(() => {
    onOverlayChange?.(composerOpen)
    return () => onOverlayChange?.(false)
  }, [composerOpen])
  // The category dropdown closes on Back too.
  useBackClose(filterOpen, () => setFilterOpen(false), 'feed-filter')
  // An open comment section closes on Back too (it sits under the viewer/popups, so they close first).
  useBackClose(openComments !== null, () => setOpenComments(null), 'feed-comments')
  useBackClose(!!viewingPost, () => { setViewingPost(null); setOpenMenuId(null) }, 'feed-post-viewer')
  useBackClose(!!deletePostId, () => setDeletePostId(null), 'feed-delete-post')
  useBackClose(!!closeRequestId, () => setCloseRequestId(null), 'feed-close-request')
  useBackClose(!!sharingPost, () => setSharingPost(null), 'feed-share')
  useBackClose(!!reportPostId, () => setReportPostId(null), 'feed-report')
  useBackClose(reportedNotice, () => setReportedNotice(false), 'feed-reported')

  // ── Dynamic header height ──────────────────────────────────────────
  // Measures the fixed title block's REAL rendered height via
  // ResizeObserver, instead of a hardcoded constant — so the content
  // below it (the filter row) is always padded correctly, regardless of
  // web-font load timing shifting the header's true height slightly.
  const headerRef = useRef(null)
  const [headerHeight, setHeaderHeight] = useState(HEADER_HEIGHT_FALLBACK)

  useEffect(() => {
    const el = headerRef.current
    if (!el) return
    const update = () => setHeaderHeight(el.offsetHeight)
    update()
    const ro = new ResizeObserver(update)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  useEffect(() => {
    fetchMyAvatar() // one tiny row; always refreshed so a new profile photo shows straight away
    if (isStale(cacheGet(keyLikes))) fetchMyLikes()
  }, [])

  // Posts: show what we already have instantly, and only go to the network
  // when there's nothing cached or it's older than 30 seconds (then quietly,
  // without the loading skeleton). Runs on arrival and when the campus tab changes.
  useEffect(() => {
    if (!regionLoaded) return
    // A category view is always fetched fresh from the server (the cache only holds the unfiltered feed).
    if (kindFilter !== 'all') { fetchPosts(true); return }
    const entry = cacheGet(keyPosts(scope))
    if (entry) {
      postsScopeRef.current = scope
      setPosts(entry.data.posts)
      setLikeCounts(entry.data.likeCounts)
      setCommentCounts(entry.data.commentCounts)
      setLoading(false)
      // Refresh as many as were loaded, so older pages aren't thrown away.
      if (isStale(entry)) fetchPosts(false, entry.data.posts.length)
    } else {
      fetchPosts(true)
    }
  }, [scope, regionLoaded, kindFilter])

  // Keep the cache in step with local changes (likes, new comments, deletes),
  // so leaving and returning never shows older data than you just saw.
  useEffect(() => {
    if (kindRef.current !== 'all') return // never put a filtered list into the unfiltered cache
    cacheUpdate(keyPosts(postsScopeRef.current), { posts, likeCounts, commentCounts })
  }, [posts, likeCounts, commentCounts])
  useEffect(() => { cacheUpdate(keyLikes, Array.from(likedIds)) }, [likedIds])

  // ── Shared links: open the exact post ──────────────────────────────
  // 1) A link opened while the app is already running.
  useEffect(() => {
    function onHash() {
      const id = parsePostHash()
      if (id) { fetchedLinkRef.current = null; setLinkTargetId(id) }
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  // 1b) The founder tapped View on a report: same as opening a shared link.
  useEffect(() => {
    if (!openPostId) return
    fetchedLinkRef.current = null
    setLinkedPost(null)
    setLinkTargetId(openPostId)
    onOpenPostHandled?.()
  }, [openPostId])

  // 2) The post isn't in the loaded list (older than the first 30, another
  //    campus's shared post, ...): fetch just that one post, once.
  useEffect(() => {
    if (!linkTargetId || !regionLoaded || loading) return
    if (posts.some(p => p.id === linkTargetId)) return
    if (linkedPost?.id === linkTargetId) return
    if (fetchedLinkRef.current === linkTargetId) return
    fetchedLinkRef.current = linkTargetId
    fetchLinkedPost(linkTargetId)
  }, [linkTargetId, regionLoaded, loading, posts])

  // 3) The post is on screen: scroll to it and flash it. Runs once per link.
  useEffect(() => {
    if (!linkTargetId || loading) return
    const target = posts.find(p => p.id === linkTargetId) || (linkedPost?.id === linkTargetId ? linkedPost : null)
    if (!target) return
    if (kindFilter !== 'all' && target.post_kind !== kindFilter) { setKindFilter('all'); return }
    const el = document.getElementById(`feedpost-${linkTargetId}`)
    if (!el) return
    el.scrollIntoView({ block: 'center', behavior: 'smooth' })
    setHighlightId(linkTargetId)
    finishLink()
  }, [linkTargetId, linkedPost, posts, loading, kindFilter])

  // Let the flash fade after a moment.
  useEffect(() => {
    if (!highlightId) return
    const t = setTimeout(() => setHighlightId(null), 2800)
    return () => clearTimeout(t)
  }, [highlightId])

  useEffect(() => {
    if (!linkNotice) return
    const t = setTimeout(() => setLinkNotice(null), 4500)
    return () => clearTimeout(t)
  }, [linkNotice])

  async function fetchMyAvatar() {
    const { data } = await supabase
      .from('profiles')
      .select('avatar_url, region, is_admin')
      .eq('id', session.user.id)
      .maybeSingle()
    if (data) {
      setMyAvatar(data.avatar_url)
      setMyRegion(data.region || null)
      setIsAdmin(!!data.is_admin)
      cacheSet(keyProfile, { avatar: data.avatar_url, region: data.region || null, isAdmin: !!data.is_admin })
    }
    setRegionLoaded(true)
  }

  async function fetchMyLikes() {
    const { data } = await supabase
      .from('post_likes')
      .select('post_id')
      .eq('user_id', session.user.id)
    if (data) {
      setLikedIds(new Set(data.map(r => r.post_id)))
      cacheSet(keyLikes, data.map(r => r.post_id))
    }
  }

  // The filters for the tab and category on screen, newest first.
  function feedQuery(kind) {
    let query = supabase
      .from('feed_posts')
      .select(feedSelect())
      .order('created_at', { ascending: false })

    if (scope === 'all') {
      // Everything visible: my own campus plus whatever other campuses shared.
      if (myRegion) query = query.or(`shared_all.eq.true,region.eq."${myRegion}"`)
      else query = query.eq('shared_all', true)
    } else if (myRegion) query = query.eq('region', myRegion)
    // Posts disappear after 7 days (admin posts never expire).
    query = query.or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`)
    // Posts hidden after being reported are out of view until reviewed.
    if (hiddenColumnOk) query = query.eq('hidden', false)
    // Category filter, done on the server so every category searches all posts, not just the latest 30.
    if (kind !== 'all') query = query.eq('post_kind', kind)
    return query
  }

  useReconnect(() => {
    if (!regionLoaded) return
    fetchMyAvatar()
    fetchMyLikes()
    fetchPosts(false, posts.length)
  })

  async function fetchPosts(showLoading = true, loaded = 0) {
    const fetchScope = scope
    const fetchKind = kindFilter
    const limit = Math.max(FEED_PAGE, loaded)
    if (showLoading) setLoading(true)
    const query = feedQuery(fetchKind).limit(limit)
    if (!showLoading) setRefreshing(true)
    const { data, error } = await query
    setRefreshing(false)
    if (error && kindColumnOk && isKindColumnError(error)) { kindColumnOk = false; return fetchPosts(showLoading, loaded) }
    if (error && hiddenColumnOk && isHiddenColumnError(error)) { hiddenColumnOk = false; return fetchPosts(showLoading, loaded) }

    if (error) console.error('Error fetching posts:', error.message)

    if (data) {
      const nextLikeCounts = {}
      const nextCommentCounts = {}
      data.forEach(p => {
        nextLikeCounts[p.id] = p.likes?.[0]?.count ?? 0
        nextCommentCounts[p.id] = p.comments?.[0]?.count ?? 0
      })
      if (fetchKind === 'all') cacheSet(keyPosts(fetchScope), { posts: data, likeCounts: nextLikeCounts, commentCounts: nextCommentCounts })
      // Only touch the screen if the person is still on the tab and category this was for.
      if (fetchScope === scopeRef.current && fetchKind === kindRef.current) {
        postsScopeRef.current = fetchScope
        setReachedEnd(data.length < limit)
        setMoreError(false)
        setPosts(data)
        setLikeCounts(nextLikeCounts)
        setCommentCounts(nextCommentCounts)
      }
    }
    if (showLoading && fetchScope === scopeRef.current && fetchKind === kindRef.current) setLoading(false)
  }

  // The next page: posts older than the last one on screen.
  async function loadMore() {
    if (loadingMore || posts.length === 0) return
    const fetchScope = scope
    const fetchKind = kindFilter
    setLoadingMore(true)
    setMoreError(false)
    const { data, error } = await feedQuery(fetchKind)
      .lt('created_at', posts[posts.length - 1].created_at)
      .limit(FEED_PAGE)
    setLoadingMore(false)
    if (fetchScope !== scopeRef.current || fetchKind !== kindRef.current) return
    if (error) {
      console.error('Error loading more posts:', error.message)
      setMoreError(true)
      return
    }
    setReachedEnd(data.length < FEED_PAGE)
    setPosts(prev => [...prev, ...data.filter(p => !prev.some(x => x.id === p.id))])
    setLikeCounts(prev => ({ ...prev, ...Object.fromEntries(data.map(p => [p.id, p.likes?.[0]?.count ?? 0])) }))
    setCommentCounts(prev => ({ ...prev, ...Object.fromEntries(data.map(p => [p.id, p.comments?.[0]?.count ?? 0])) }))
  }

  // Done with the link: forget it and remove #post-… from the address, so
  // switching tabs and coming back doesn't jump to the post again.
  function finishLink() {
    setLinkTargetId(null)
    try {
      if (/^#post-/.test(window.location.hash)) {
        window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search)
      }
    } catch {}
  }

  async function fetchLinkedPost(id) {
    const { data, error } = await supabase
      .from('feed_posts')
      .select(feedSelect())
      .eq('id', id)
      .or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`)
      .maybeSingle()
    if (error && kindColumnOk && isKindColumnError(error)) { kindColumnOk = false; return fetchLinkedPost(id) }
    if (error && hiddenColumnOk && isHiddenColumnError(error)) { hiddenColumnOk = false; return fetchLinkedPost(id) }

    // Same rule as the feed: other campuses' posts are only visible when shared,
    // and hidden posts are not available. Admins (reviewing reports) can open any post.
    const visible = data && (isAdmin || ((data.shared_all || !myRegion || data.region === myRegion) && !data.hidden))
    if (error || !visible) {
      finishLink()
      setLinkNotice("This post isn't available. It may have expired or been deleted.")
      return
    }
    setLikeCounts(prev => ({ ...prev, [data.id]: data.likes?.[0]?.count ?? 0 }))
    setCommentCounts(prev => ({ ...prev, [data.id]: data.comments?.[0]?.count ?? 0 }))
    setLinkedPost(data)
    if (data.hidden) setLinkNotice('This post is hidden from viewers until you review it.')
  }

  function startFromStarter(starter) {
    setComposerStarter(starter.id)
    setComposerStep('text')
  }

  function openComposer() {
    setComposerOpen(true)
    setComposerStep('choose')
  }

  function closeComposer() {
    setComposerOpen(false)
  }

  function resetComposerFields() {
    setComposerStep('choose')
    setNewContent('')
    setImageFile(null)
    setImagePreview(null)
    setImageError(null)
    setShowCaptionField(false)
    setShareAll(false)
    setLostFound('')
    setComposerStarter(null)
  }

  async function handleImageSelect(e) {
    const file = e.target.files[0]
    if (!file) return
    setImageError(null)

    const quota = await checkStorageQuota(session.user.id)
    if (!quota.ok) {
      setImageError(`You've used your ${quota.usedMB}MB photo allowance. Delete an old post with a photo to free up space.`)
      e.target.value = ''
      return
    }

    setUploading(true)
    try {
      const compressed = await compressImage(file)
      setImageFile(compressed)
      setImagePreview(URL.createObjectURL(compressed))
    } catch (err) {
      console.error('Compression error:', err)
      notify('Could not process that image. Try a different one.')
    }
    setUploading(false)
  }

  async function handlePost() {
    if (!newContent.trim() && !imageFile) return
    setPosting(true)

    let imageUrl = null
    if (imageFile) {
      const fileName = `${session.user.id}/${Date.now()}.webp`
      const { error: uploadErr } = await supabase.storage.from('post-images').upload(fileName, imageFile, { contentType: 'image/webp' })
      if (uploadErr) {
        notify(`Photo upload failed: ${uploadErr.message}`)
        setPosting(false)
        return
      }
      const { data: urlData } = supabase.storage.from('post-images').getPublicUrl(fileName)
      imageUrl = urlData.publicUrl
    }

    const payload = {
      author_id: session.user.id,
      // Lost or Found is kept at the start of the text, so no new database column is needed.
      content: composerStarter === 'lost' && lostFound ? `${lostFound}: ${newContent.trim()}` : newContent,
      post_type: 'other', // School / Other was removed; the column is kept but no longer used
      image_url: imageUrl,
      shared_all: canShareAll && shareAll,
    }
    if (composerStarter && kindColumnOk) payload.post_kind = composerStarter
    let { data: inserted, error } = await supabase.from('feed_posts').insert(payload).select('shared_all').single()
    if (error && payload.post_kind && isKindColumnError(error)) {
      // Column not added yet: post without the label rather than failing.
      kindColumnOk = false
      delete payload.post_kind
      ;({ data: inserted, error } = await supabase.from('feed_posts').insert(payload).select('shared_all').single())
    }

    if (!error) {
      closeComposer()
      fetchPosts()
      // Asked for all campuses but the database kept it on this campus: say so.
      if (payload.shared_all && inserted && !inserted.shared_all) {
        setLinkNotice("Posted to your campus only. Sharing with all campuses isn't switched on for students yet.")
      }
    }
    if (error) {
      console.error('Error posting:', error.message)
      notify(`Couldn't post: ${error.message}`)
    }
    setPosting(false)
  }

  async function toggleLike(postId) {
    const alreadyLiked = likedIds.has(postId)

    setLikedIds(prev => {
      const next = new Set(prev)
      alreadyLiked ? next.delete(postId) : next.add(postId)
      return next
    })
    setLikeCounts(prev => ({
      ...prev,
      [postId]: Math.max(0, (prev[postId] || 0) + (alreadyLiked ? -1 : 1)),
    }))
    if (!alreadyLiked) {
      setLikePulse(prev => ({ ...prev, [postId]: (prev[postId] || 0) + 1 }))
    }

    if (alreadyLiked) {
      const { error } = await supabase
        .from('post_likes')
        .delete()
        .eq('post_id', postId)
        .eq('user_id', session.user.id)
      if (error) {
        console.error('Unlike failed:', error.message)
        setLikedIds(prev => new Set(prev).add(postId))
        setLikeCounts(prev => ({ ...prev, [postId]: (prev[postId] || 0) + 1 }))
      }
    } else {
      const { error } = await supabase
        .from('post_likes')
        .insert({ post_id: postId, user_id: session.user.id })
      if (error) {
        console.error('Like failed:', error.message)
        setLikedIds(prev => {
          const next = new Set(prev)
          next.delete(postId)
          return next
        })
        setLikeCounts(prev => ({ ...prev, [postId]: Math.max(0, (prev[postId] || 0) - 1) }))
      }
    }
  }

  function handleDoubleTap(postId) {
    if (!likedIds.has(postId)) toggleLike(postId)
    setBurstId(postId)
    setTimeout(() => setBurstId(current => (current === postId ? null : current)), 700)
  }

  function handleImageTap(post) {
    if (tapTimer.current) {
      clearTimeout(tapTimer.current)
      tapTimer.current = null
      handleDoubleTap(post.id)
    } else {
      tapTimer.current = setTimeout(() => {
        tapTimer.current = null
        setViewingPost(post)
      }, 240)
    }
  }

  function closeImageViewer() {
    setViewingPost(null)
    setOpenMenuId(null)
  }

  async function toggleComments(postId) {
    if (openComments === postId) {
      setOpenComments(null)
      return
    }
    setOpenComments(postId)
    if (!commentsByPost[postId]) {
      const { data } = await supabase
        .from('feed_comments')
        .select('id, content, created_at, author_id, profiles(full_name, is_admin, admin_title)')
        .eq('post_id', postId)
        .order('created_at', { ascending: false })
      setCommentsByPost(prev => ({ ...prev, [postId]: data || [] }))
    }
  }

  function toggleExpandComments(postId) {
    setExpandedComments(prev => {
      const next = new Set(prev)
      next.has(postId) ? next.delete(postId) : next.add(postId)
      return next
    })
  }

  async function submitComment(postId) {
    if (!newComment.trim()) return
    setCommentLoading(true)
    const { error } = await supabase.from('feed_comments').insert({ post_id: postId, author_id: session.user.id, content: newComment })
    if (!error) {
      const { data } = await supabase
        .from('feed_comments')
        .select('id, content, created_at, author_id, profiles(full_name, is_admin, admin_title)')
        .eq('post_id', postId)
        .order('created_at', { ascending: false })
      setCommentsByPost(prev => ({ ...prev, [postId]: data || [] }))
      setCommentCounts(prev => ({ ...prev, [postId]: (prev[postId] || 0) + 1 }))
      setNewComment('')
    }
    setCommentLoading(false)
  }

  function performDeletePost() {
    const postId = deletePostId
    setDeletePostId(null)
    deletePost(postId)
  }

  // "Found help": closing a request deletes the post.
  function performCloseRequest() {
    const postId = closeRequestId
    setCloseRequestId(null)
    deletePost(postId)
  }

  async function deletePost(postId) {
    if (!postId) return

    const targetPost = posts.find(p => p.id === postId) || (viewingPost?.id === postId ? viewingPost : null) || (linkedPost?.id === postId ? linkedPost : null)
    const imageUrl = targetPost?.image_url || null

    // .select('id') lets us see whether a row was really deleted: a blocked
    // delete returns no error but also no rows.
    const { data: deleted, error } = await supabase.from('feed_posts').delete().eq('id', postId).select('id')
    if (!error && deleted && deleted.length > 0) {
      setPosts(prev => prev.filter(p => p.id !== postId))
      if (linkedPost?.id === postId) setLinkedPost(null)
      setOpenMenuId(null)
      if (viewingPost?.id === postId) setViewingPost(null)

      // Deleting the row doesn't touch Storage — that's a separate system —
      // so the image file has to be removed explicitly or it sits in the
      // bucket forever as dead weight against the 1GB quota.
      const path = extractStoragePath(imageUrl, 'post-images')
      if (path) {
        supabase.storage.from('post-images').remove([path]).then(({ error: removeErr }) => {
          if (removeErr) console.error('Error removing post image from storage:', removeErr.message)
        })
      }
    } else {
      if (error) console.error('Error deleting post:', error.message)
      setLinkNotice("Couldn't delete that post. You may not have permission.")
    }
  }

  async function handleSaveImage(post) {
    setOpenMenuId(null)
    if (!post.image_url) {
      notify("This post doesn't have an image to save.")
      return
    }

    // Fetch the picture and hand it to the browser as a download, so it saves
    // to the phone without leaving PolyNet.
    setSavingImageId(post.id)
    try {
      const response = await fetch(post.image_url, { mode: 'cors' })
      if (!response.ok) throw new Error('Fetch failed')
      const blob = await response.blob()
      const ext = { 'image/webp': 'webp', 'image/png': 'png', 'image/gif': 'gif' }[blob.type] || 'jpg'
      const blobUrl = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = blobUrl
      link.download = `polynet-post-${post.id}.${ext}`
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
      // Phone browsers may still be reading the file just after the tap.
      setTimeout(() => URL.revokeObjectURL(blobUrl), 60000)
      notify('Image saved. Check your Downloads.')
    } catch (err) {
      console.error('Error downloading image:', err)
      notify("Couldn't save the image. Please try again.")
    }
    setSavingImageId(null)
  }

  function requestReportPost(postId) {
    setOpenMenuId(null)
    setReportPostId(postId)
  }

  async function submitReport(reason) {
    const postId = reportPostId
    setReportPostId(null)
    if (!postId) return
    const post = posts.find(p => p.id === postId) || (viewingPost?.id === postId ? viewingPost : null)
    // Same row shape PolyMart uses for listings, so the founder's Reports
    // screen reads posts and listings from one table.
    const { error } = await supabase.from('reports').insert({
      target_type: 'post',
      target_id: postId,
      reporter_id: session.user.id,
      reason,
      context_preview: (post?.content || '').slice(0, 140) || null,
      context_author_id: post?.author_id || null,
      // Full copy of what was reported, so a moderator can still see it
      // even if the author deletes the post afterwards.
      content_snapshot: post ? { text: post.content || '', image_url: post.image_url || null } : null,
    })
    if (error) console.error('Error submitting report:', error.message)
    setReportedNotice(true)
  }

  function openSharePost(post) {
    setOpenMenuId(null)
    const url = `${window.location.origin}${window.location.pathname}#post-${post.id}`
    setSharingPost({ ...post, shareUrl: url })
  }

  function goToAuthor(authorId) {
    setViewingProfileId(authorId)
  }

  function handleMessageUser({ id, name, avatar }) {
    onStartChat?.({
      listingId: null,
      listingTitle: null,
      sellerId: id,
      sellerName: name,
      sellerAvatar: avatar,
    })
  }

  // "I can help": opens a chat with the author, message already typed.
  function handleOfferHelp(post) {
    onStartChat?.({
      listingId: null,
      listingTitle: null,
      sellerId: post.author_id,
      sellerName: getDisplayName(post.profiles),
      sellerAvatar: post.profiles?.avatar_url || null,
      draft: 'Hi, I saw your help request. I can help.',
    })
  }

  const canShareAll = true

  // A post opened from a shared link that isn't in the normal list is shown at the top.
  const displayPosts = linkedPost && !posts.some(p => p.id === linkedPost.id) && (kindFilter === 'all' || linkedPost.post_kind === kindFilter)
    ? [linkedPost, ...posts]
    : posts
  const filteredPosts = displayPosts

  const activeStarter = POST_STARTERS.find(st => st.id === composerStarter) || null
  const composerChoice = POST_CHOICES.find(ch => ch.id === (composerStarter || 'general')) || POST_CHOICES[POST_CHOICES.length - 1]
  const activeFilterOpt = FILTER_OPTIONS.find(o => o.id === kindFilter) || FILTER_OPTIONS[0]
  const canPost = (!!newContent.trim() || !!imageFile) && !uploading && (composerStarter !== 'lost' || !!lostFound)

  const headerBg = isDark ? '#000000' : '#FFFFFF'
  const headerSubtitleColor = isDark ? 'rgba(255,255,255,0.55)' : 'var(--text-muted)'
  const filterInactiveBorder = isDark ? 'rgba(255,255,255,0.18)' : 'var(--app-border-soft)'
  const filterInactiveText = isDark ? 'rgba(255,255,255,0.55)' : 'var(--text-muted)'
  const postDivider = isDark ? '#000000' : 'var(--app-border)'

  return (
    <div style={{ position: 'relative', height: '100%', display: 'flex', flexDirection: 'column', overflow: 'hidden', background: 'var(--page-bg)', fontFamily: '-apple-system, BlinkMacSystemFont, sans-serif' }}>

      {/* TITLE — genuinely position:fixed. Ref'd + observed for its real
          rendered height, which the content below matches exactly. */}
      <div
        ref={headerRef}
        style={{
          padding: '18px 20px 14px',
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
            letterSpacing: '-0.4px', lineHeight: 1.35,
            background: 'linear-gradient(120deg, #7C3AED 0%, #A855F7 45%, #C084FC 100%)',
            WebkitBackgroundClip: 'text',
            backgroundClip: 'text',
            WebkitTextFillColor: 'transparent',
            color: 'transparent',
            display: 'inline-block',
          }}>
            PolyNet
          </h1>
          <RotatingTagline color={headerSubtitleColor} />
        </div>
        {refreshing && (
          <div role="status" style={{ position: 'absolute', right: 20, bottom: 4, fontSize: 11, fontWeight: 600, color: '#A855F7' }}>
            Updating…
          </div>
        )}
      </div>

      {/* Content sits under the fixed title via a simple paddingTop match
          — no pull-to-refresh, no touch handling, no transform here
          anymore. This is plain, ordinary scrolling content. */}
      <div className="app-scroll" style={{ flex: 1, minHeight: 0, overflowY: 'auto', touchAction: 'pan-y', overscrollBehaviorY: 'contain' }}>

        <div style={{ paddingTop: '4px', background: headerBg }}><PushPrompt session={session} /></div>

        {/* CATEGORY FILTER (left) and CAMPUS SWITCH (right) */}
        <div style={{
          position: 'relative', zIndex: filterOpen ? 100 : 1,
          padding: '0 20px 12px', background: headerBg,
          display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px',
        }}>
          <div style={{ position: 'relative' }}>
            <div
              onClick={() => setFilterOpen(o => !o)}
              role="button"
              aria-haspopup="listbox"
              aria-expanded={filterOpen}
              style={{
                display: 'inline-flex', alignItems: 'center', gap: '7px',
                padding: '4px 10px 4px 5px', borderRadius: '999px', cursor: 'pointer',
                background: `${activeFilterOpt.color}1A`, border: `1.5px solid ${activeFilterOpt.color}55`,
                transition: 'background 0.2s, border-color 0.2s',
              }}
            >
              <span style={{ width: '22px', height: '22px', borderRadius: '50%', background: activeFilterOpt.gradient, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <ComposerIcon name={activeFilterOpt.id} size={12} color="#fff" />
              </span>
              <span style={{ fontSize: '12px', fontWeight: 800, color: activeFilterOpt.color }}>{activeFilterOpt.title}</span>
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke={activeFilterOpt.color} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"
                style={{ transform: filterOpen ? 'rotate(180deg)' : 'rotate(0deg)', transition: 'transform 0.2s ease' }}>
                <path d="m6 9 6 6 6-6" />
              </svg>
            </div>

            {filterOpen && (
              <div onClick={() => setFilterOpen(false)} style={{ position: 'fixed', inset: 0, zIndex: 1 }} />
            )}
            <AnimatePresence>
              {filterOpen && (
                <motion.div
                  key="filter-panel"
                  role="listbox"
                  initial={{ opacity: 0, y: -8, scale: 0.97 }}
                  animate={{ opacity: 1, y: 0, scale: 1, transition: { duration: 0.2, ease: [0.32, 0.72, 0, 1] } }}
                  exit={{ opacity: 0, y: -6, scale: 0.98, transition: { duration: 0.14 } }}
                  style={{
                    position: 'absolute', top: 'calc(100% + 8px)', left: 0, zIndex: 2,
                    minWidth: '210px', maxHeight: 'min(60vh, 340px)', overflowY: 'auto',
                    padding: '6px', borderRadius: '18px', transformOrigin: 'top left',
                    background: 'var(--card-bg)', border: '1px solid var(--app-border-soft)',
                    boxShadow: '0 12px 32px rgba(0,0,0,0.22)',
                  }}
                >
                  {FILTER_OPTIONS.map(opt => {
                    const selected = kindFilter === opt.id
                    return (
                      <div
                        key={opt.id}
                        role="option"
                        aria-selected={selected}
                        onClick={() => { setKindFilter(opt.id); setFilterOpen(false) }}
                        style={{
                          display: 'flex', alignItems: 'center', gap: '10px',
                          padding: '9px 10px', borderRadius: '12px', cursor: 'pointer',
                          background: selected ? `${opt.color}14` : 'transparent',
                        }}
                      >
                        <span style={{
                          width: '30px', height: '30px', borderRadius: '10px', flexShrink: 0,
                          background: opt.gradient, display: 'flex', alignItems: 'center', justifyContent: 'center',
                          boxShadow: `0 4px 10px ${opt.color}40`,
                        }}>
                          <ComposerIcon name={opt.id} size={16} color="#fff" />
                        </span>
                        <span style={{ flex: 1, textAlign: 'left', fontSize: '13.5px', fontWeight: 800, whiteSpace: 'nowrap', color: selected ? opt.color : 'var(--text-strong)' }}>
                          {opt.title}
                        </span>
                        {selected && (
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={opt.color} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <path d="M20 6 9 17l-5-5" />
                          </svg>
                        )}
                      </div>
                    )
                  })}
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          <CampusSwitch value={scope} onChange={setScope} myLabel={myRegion || 'My campus'} isDark={isDark} />
        </div>

        {loading ? <FeedSkeleton /> : (
        <div style={{ display: 'flex', flexDirection: 'column', paddingBottom: '90px' }}>
          {filteredPosts.length === 0 && (
            <div style={{ textAlign: 'center', padding: '70px 30px' }}>
              <p style={{ color: 'var(--text-muted)', fontSize: '14px' }}>{kindFilter === 'all' ? 'It’s quiet here. Be the first to post.' : `No ${activeFilterOpt.title} posts yet. Start one.`}</p>
            </div>
          )}
          {filteredPosts.map(post => {
            const name = getDisplayName(post.profiles)
            const isAuthorAdmin = !!post.profiles?.is_admin
            const dept = post.profiles?.department || ''
            const isLiked = likedIds.has(post.id)
            const comments = commentsByPost[post.id] || []
            const isExpanded = expandedComments.has(post.id)
            const visibleComments = isExpanded ? comments : comments.slice(0, COMMENT_PREVIEW_COUNT)
            const hasMoreComments = comments.length > COMMENT_PREVIEW_COUNT
            const isOwnPost = post.author_id === session.user.id
            const isViewingThis = viewingPost?.id === post.id
            const hasImage = !!post.image_url
            const isImageLoaded = loadedImageIds.has(post.id)
            const menuOpenForThisPost = openMenuId === post.id && !isViewingThis

            return (
              <motion.div
                key={post.id}
                id={`feedpost-${post.id}`}
                layout="position"
                initial={false}
                animate={{
                  backgroundColor: highlightId === post.id ? 'rgba(168,85,247,0.16)' : post.post_kind === 'help' ? 'rgba(225,29,72,0.08)' : 'rgba(168,85,247,0)',
                  boxShadow: highlightId === post.id ? 'inset 3px 0 0 0 rgba(168,85,247,0.95)' : post.post_kind === 'help' ? 'inset 3px 0 0 0 rgba(225,29,72,0.9)' : 'inset 3px 0 0 0 rgba(168,85,247,0)',
                }}
                transition={{ duration: 0.5 }}
                style={{ borderBottom: `8px solid ${postDivider}` }}
              >
                {/* Header row — no separator line here; a thin divider
                    now sits at the very bottom of the whole post instead. */}
                <div style={{
                  display: 'flex', gap: '10px', alignItems: 'flex-start',
                  padding: '12px 16px 10px', position: 'relative',
                }}>
                  <Avatar url={post.profiles?.avatar_url} name={name} size={40} onClick={() => goToAuthor(post.author_id)} />

                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexWrap: 'nowrap' }}>
                      <span
                        onClick={() => goToAuthor(post.author_id)}
                        title={name}
                        style={{
                          fontWeight: 700, fontSize: '13px', color: 'var(--text-strong)', cursor: 'pointer',
                          whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                          minWidth: 0, maxWidth: '75%',
                        }}
                      >
                        {name}
                      </span>
                      {isAuthorAdmin && <VerifiedBadge size={12} />}
                    </div>
                    {(dept || (post.region && post.region !== myRegion)) && (
                      <div
                        title={dept}
                        style={{
                          fontSize: '11px', color: 'var(--text-muted)', marginTop: '0px',
                          whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                          textAlign: 'left',
                        }}
                      >
                        {[post.region && post.region !== myRegion ? post.region : null, dept].filter(Boolean).join(' · ')}
                      </div>
                    )}
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>{timeAgo(post.created_at)}</div>
                    <div style={{ position: 'relative' }}>
                      <div
                        onClick={() => setOpenMenuId(openMenuId === post.id ? null : post.id)}
                        style={{ cursor: 'pointer', padding: '4px', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                      >
                        <Icon name="ellipsis-vertical" size={18} />
                      </div>
                      {menuOpenForThisPost && (
                        <>
                          <div
                            onClick={() => setOpenMenuId(null)}
                            style={{ position: 'fixed', inset: 0, zIndex: 99 }}
                          />
                          <div style={{
                            position: 'absolute', top: '100%', right: 0, zIndex: 100,
                            background: 'var(--card-bg)', borderRadius: '12px', border: '1px solid var(--app-border)',
                            boxShadow: '0 4px 16px rgba(0,0,0,0.12)', minWidth: '160px', overflow: 'hidden'
                          }}>
                            {(isOwnPost || isFounder) && (
                              <div
                                onClick={() => { setOpenMenuId(null); setDeletePostId(post.id) }}
                                style={{ padding: '12px 16px', fontSize: '13px', color: 'var(--danger)', cursor: 'pointer', display: 'flex', gap: '10px', alignItems: 'center', borderBottom: '1px solid var(--app-border-soft)' }}
                              >
                                <Icon name="trash-2" size={14} />
                                {isOwnPost ? 'Delete' : 'Delete (admin)'}
                              </div>
                            )}
                            {post.image_url && (
                              <div
                                onClick={() => handleSaveImage(post)}
                                style={{ padding: '12px 16px', fontSize: '13px', color: 'var(--text-strong)', cursor: 'pointer', display: 'flex', gap: '10px', alignItems: 'center', borderBottom: '1px solid var(--app-border-soft)' }}
                              >
                                <Icon name="download" size={14} />
                                {savingImageId === post.id ? 'Saving...' : 'Save Image'}
                              </div>
                            )}
                            {/* Report — always available, own posts included. */}
                            <div
                              onClick={() => requestReportPost(post.id)}
                              style={{ padding: '12px 16px', fontSize: '13px', color: 'var(--danger)', cursor: 'pointer', display: 'flex', gap: '10px', alignItems: 'center', borderBottom: '1px solid var(--app-border-soft)' }}
                            >
                              <Icon name="flag" size={14} />
                              Report
                            </div>
                            <div
                              onClick={() => openSharePost(post)}
                              style={{ padding: '12px 16px', fontSize: '13px', color: 'var(--text-strong)', cursor: 'pointer', display: 'flex', gap: '10px', alignItems: 'center' }}
                            >
                              <Icon name="share-2" size={14} />
                              Share
                            </div>
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {post.hidden && (
                  <div style={{ margin: '0 16px 6px', display: 'flex' }}>
                    <span style={{
                      padding: '3px 10px', borderRadius: '999px', fontSize: '10.5px', fontWeight: 800,
                      background: 'rgba(239,68,68,0.12)', color: '#EF4444',
                    }}>
                      Hidden from viewers · pending review
                    </span>
                  </div>
                )}

                {POST_KINDS[post.post_kind] && (
                  <div style={{ margin: '0 16px 6px', display: 'flex' }}>
                    <KindPill kind={post.post_kind} compact label={lostFoundOf(post)?.[1]} />
                  </div>
                )}

                {post.image_url && (
                  <div style={{
                    position: 'relative',
                    width: '100%',
                    height: '340px',
                    background: 'var(--app-border-soft)',
                    overflow: 'hidden',
                  }}>
                    <motion.img
                      layoutId={`post-image-${post.id}`}
                      onClick={() => handleImageTap(post)}
                      src={post.image_url}
                      alt="post"
                      loading="lazy"
                      onLoad={() => setLoadedImageIds(prev => new Set(prev).add(post.id))}
                      style={{
                        width: '100%', height: '100%', objectFit: 'cover', display: 'block',
                        cursor: 'pointer',
                        opacity: isViewingThis ? 0 : (isImageLoaded ? 1 : 0),
                        transition: 'opacity 0.25s ease',
                      }}
                    />
                    {burstId === post.id && (
                      <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none' }}>
                        <div style={{ filter: 'drop-shadow(0 2px 10px rgba(0,0,0,0.35))', animation: 'heartPop 0.6s ease' }}>
                          <Icon name="heart" size={72} strokeWidth={0} color={LIKE_RED} fill={LIKE_RED} />
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {post.content && (
                  hasImage ? (
                    <div style={{ margin: '8px 16px 10px', color: 'var(--text-body)', lineHeight: 1.6, fontSize: '14px', textAlign: 'left' }}>
                      <span>{lostFoundOf(post) ? post.content.slice(lostFoundOf(post)[0].length) : post.content}</span>
                    </div>
                  ) : (
                    <div style={{ margin: '8px 16px 10px', color: 'var(--text-strong)', lineHeight: 1.5, fontSize: post.content.length > 100 ? '14.5px' : '16px', fontWeight: post.content.length > 100 ? 400 : 800, textAlign: 'left' }}>
                      <span>{lostFoundOf(post) ? post.content.slice(lostFoundOf(post)[0].length) : post.content}</span>
                    </div>
                  )
                )}

                <div style={{ display: 'flex', gap: '28px', padding: post.image_url ? '10px 16px 0' : '2px 16px 0' }}>
                  <LikeButton
                    isLiked={isLiked}
                    count={likeCounts[post.id] || 0}
                    pulseKey={likePulse[post.id] || 0}
                    onClick={() => toggleLike(post.id)}
                  />
                  <CommentButton
                    isOpen={openComments === post.id}
                    count={commentCounts[post.id] || 0}
                    onClick={() => toggleComments(post.id)}
                  />
                  {post.post_kind === 'help' && (
                    <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center' }}>
                      <button
                        onClick={() => (isOwnPost ? setCloseRequestId(post.id) : handleOfferHelp(post))}
                        style={{ padding: '8px 14px', borderRadius: '999px', border: 'none', background: 'var(--app-accent)', color: '#fff', fontSize: '12px', fontWeight: 800, cursor: 'pointer' }}
                      >
                        {isOwnPost ? 'Found help' : 'I can help'}
                      </button>
                    </div>
                  )}
                </div>

                <AnimatePresence initial={false}>
                  {openComments === post.id && (
                    <motion.div
                      key="comments"
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ type: 'spring', stiffness: 300, damping: 24, mass: 0.7 }}
                      style={{ overflow: 'hidden' }}
                    >
                      <div style={{ padding: '10px 16px 14px' }}>
                        {visibleComments.map(c => {
                          const commentName = getDisplayName(c.profiles)
                          const isCommentAuthorAdmin = !!c.profiles?.is_admin
                          return (
                            <div key={c.id} style={{ display: 'flex', gap: '8px', marginTop: '10px' }}>
                              <Avatar name={commentName} size={26} onClick={() => goToAuthor(c.author_id)} />
                              <div style={{ background: 'var(--input-bg)', borderRadius: '12px', padding: '8px 10px', flex: 1, textAlign: 'left' }}>
                                <div style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-strong)', display: 'flex', alignItems: 'center', gap: '4px', textAlign: 'left' }}>
                                  {commentName}
                                  {isCommentAuthorAdmin && <VerifiedBadge size={11} />}
                                </div>
                                <div style={{ fontSize: '13px', color: 'var(--text-body)', marginTop: '2px', textAlign: 'left' }}>{c.content}</div>
                              </div>
                            </div>
                          )
                        })}
                        {comments.length === 0 && <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '10px' }}>No comments yet</p>}
                        {hasMoreComments && (
                          <div
                            onClick={() => toggleExpandComments(post.id)}
                            style={{ marginTop: '10px', fontSize: '12px', fontWeight: 800, color: 'var(--app-accent)', cursor: 'pointer' }}
                          >
                            {isExpanded ? 'Show less' : `View more comments (${comments.length - COMMENT_PREVIEW_COUNT})`}
                          </div>
                        )}
                        <div style={{ display: 'flex', gap: '8px', marginTop: '10px' }}>
                          <input value={newComment} onChange={e => setNewComment(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') submitComment(post.id) }} placeholder="Write a comment..." autoFocus style={{ flex: 1, padding: '10px 12px', borderRadius: '12px', border: '1px solid var(--app-border-soft)', background: 'var(--input-bg)', color: 'var(--text-strong)', outline: 'none', fontSize: '13px' }} />
                          <button onClick={() => submitComment(post.id)} disabled={commentLoading || !newComment.trim()} style={{ padding: '10px 14px', borderRadius: '12px', border: 'none', background: newComment.trim() ? 'var(--app-accent)' : 'var(--app-border-soft)', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>
                            <Icon name="send" size={14} />
                          </button>
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* Divider — marks the very bottom of the whole post. */}
                <div style={{ borderBottom: '1px solid var(--app-border-soft)', margin: '10px 16px 0' }} />
              </motion.div>
            )
          })}
          {posts.length > 0 && (posts.length < FEED_PAGE || reachedEnd) && (
            <p style={{ textAlign: 'center', fontSize: '12px', color: 'var(--text-muted)', margin: '18px 16px 90px' }}>You’re all caught up</p>
          )}
          {posts.length >= FEED_PAGE && !reachedEnd && (
            <button
              type="button" onClick={loadMore} disabled={loadingMore}
              style={{ alignSelf: 'center', marginTop: '16px', padding: '10px 22px', borderRadius: '999px', border: '1px solid var(--app-border)', background: 'var(--card-bg)', color: 'var(--app-accent)', fontSize: '13px', fontWeight: 700, cursor: 'pointer' }}
            >
              {loadingMore ? 'Loading…' : moreError ? 'Couldn’t load. Try again' : 'Load more'}
            </button>
          )}
        </div>
        )}
      </div>

      <AnimatePresence>
        {linkNotice && (
          <motion.div
            key="link-notice"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
            style={{
              position: 'absolute', left: '16px', right: '86px', bottom: '32px', zIndex: 95,
              background: 'var(--card-bg)', color: 'var(--text-strong)',
              border: '1px solid var(--app-border-soft)', borderRadius: '14px',
              padding: '12px 14px', fontSize: '12.5px', fontWeight: 600, lineHeight: 1.45,
              boxShadow: '0 6px 20px rgba(0,0,0,0.18)',
            }}
          >
            {linkNotice}
          </motion.div>
        )}
      </AnimatePresence>

      <div
        onClick={openComposer}
        style={{
          // Pinned to the screen area (above the tab bar), on its own layer,
          // so it stays rock-steady while the list scrolls.
          position: 'absolute',
          right: '16px',
          bottom: '28px',
          transform: fabHidden ? 'translateY(110px)' : 'translateZ(0)', willChange: 'transform',
          transition: 'transform 0.22s ease',
          width: '54px', height: '54px', borderRadius: '50%',
          background: 'linear-gradient(135deg, #7C3AED 0%, #A855F7 55%, #EC4899 100%)', color: '#fff',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          boxShadow: '0 6px 20px rgba(124,58,237,0.45)',
          cursor: 'pointer', zIndex: 90,
        }}
      >
        <Icon name="plus" size={26} />
      </div>

      <AnimatePresence onExitComplete={resetComposerFields}>
        {composerOpen && (
          <>
            <motion.div
              key="composer-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.28 }}
              onClick={closeComposer}
              style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)', zIndex: 150 }}
            />

            <motion.div
              className="app-col"
              key="composer-panel"
              // A bottom sheet, both to choose and to write. Quick
              // start, long soft landing; leaves a little faster.
              initial={{ y: '100%' }}
              animate={{ y: 0, transition: { duration: 0.46, ease: [0.32, 0.72, 0, 1] } }}
              exit={{ y: '100%', transition: { duration: 0.32, ease: [0.4, 0, 0.6, 1] } }}
              style={{
                position: 'fixed', left: 0, right: 0, bottom: keyboard, zIndex: 160, width: '100%',
                maxHeight: keyboard ? `calc(100dvh - ${keyboard}px - 12px)` : '92dvh', borderRadius: '26px 26px 0 0',
                background: 'var(--card-bg)',
                display: 'flex', flexDirection: 'column', overflow: 'hidden', willChange: 'transform',
              }}
            >
              {composerStep === 'choose' ? (
                <div style={{ flexShrink: 0, padding: '10px 20px 12px' }}>
                  <div style={{ width: '40px', height: '4px', borderRadius: '2px', background: 'var(--app-border-soft)', margin: '0 auto 16px' }} />
                  <h2 style={{ margin: 0, textAlign: 'left', fontSize: '20px', fontWeight: 800, color: 'var(--text-strong)' }}>What do you want to post?</h2>
                </div>
              ) : (
                <div style={{ flexShrink: 0, padding: '10px 16px 0' }}>
                  <div style={{ width: '40px', height: '4px', borderRadius: '2px', background: 'var(--app-border-soft)', margin: '0 auto 14px' }} />
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px', textAlign: 'left' }}>
                    {/* The icon goes back to the list of post types. */}
                    <button type="button" onClick={() => setComposerStep('choose')} aria-label="Back to post types" style={{ width: '44px', height: '44px', padding: 0, borderRadius: '14px', border: 'none', flexShrink: 0, cursor: 'pointer', background: `${composerChoice.color}26`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      <ComposerIcon name={composerChoice.id} size={23} color={composerChoice.color} />
                    </button>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: '18px', fontWeight: 800, color: 'var(--text-strong)' }}>{composerStarter === 'help' ? 'Ask for Help' : composerChoice.title}</div>
                      <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                        {composerStarter === 'help' ? `Everyone ${shareAll ? 'on all campuses' : 'on your campus'} gets notified` : composerStarter === 'lost' ? 'A photo helps the owner spot it' : composerChoice.desc}
                      </div>
                    </div>
                    <button type="button" onClick={closeComposer} aria-label="Close" style={{ width: '30px', height: '30px', padding: 0, borderRadius: '50%', border: 'none', flexShrink: 0, cursor: 'pointer', background: 'var(--app-border-soft)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      <Icon name="x" size={14} color="var(--text-muted)" />
                    </button>
                  </div>
                </div>
              )}

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleImageSelect}
                  style={{ display: 'none' }}
                />

                <div style={{ overflowY: 'auto', flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', overscrollBehavior: 'contain' }}>
                  {composerStep === 'choose' && (
                    <div style={{ padding: '0 16px calc(12px + env(safe-area-inset-bottom, 0px))' }}>
                      {POST_CHOICES.map((c, i) => {
                        const help = c.id === 'help'
                        return (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => c.id === 'general' ? startFromStarter({ id: null }) : startFromStarter(c)}
                            style={{
                              display: 'flex', alignItems: 'center', gap: '14px', width: '100%', textAlign: 'left',
                              fontFamily: 'inherit', cursor: 'pointer',
                              padding: help ? '14px' : '10px 14px', marginBottom: help ? '6px' : 0,
                              background: help ? `${c.color}17` : 'transparent',
                              border: help ? `1px solid ${c.color}60` : 'none',
                              borderBottom: help ? `1px solid ${c.color}60` : i < POST_CHOICES.length - 1 ? '1px solid var(--app-border-soft)' : 'none',
                              borderRadius: help ? '18px' : 0,
                            }}
                          >
                            <span style={{ width: '46px', height: '46px', borderRadius: '14px', flexShrink: 0, background: `${c.color}1F`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                              <ComposerIcon name={c.id} size={23} color={c.color} />
                            </span>
                            <span style={{ flex: 1 }}>
                              <span style={{ display: 'block', fontWeight: 700, fontSize: '15px', color: 'var(--text-strong)' }}>{c.title === 'Help' ? 'Ask for Help' : c.title}</span>
                              <span style={{ display: 'block', fontSize: '12.5px', color: 'var(--text-muted)', marginTop: '2px' }}>{c.desc}</span>
                            </span>
                            <span aria-hidden="true" style={{ fontSize: '22px', color: help ? c.color : 'var(--text-muted)' }}>›</span>
                          </button>
                        )
                      })}
                    </div>
                  )}

                  {composerStep === 'text' && (
                    <div style={{ padding: '14px 16px calc(16px + env(safe-area-inset-bottom, 0px))' }}>
                      {composerStarter === 'lost' && (
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginBottom: '10px' }}>
                          {[['Lost', 'I lost it'], ['Found', 'I found it']].map(([value, label]) => (
                            <button key={value} type="button" aria-pressed={lostFound === value} onClick={() => setLostFound(value)}
                              style={{ padding: '10px', borderRadius: '12px', fontFamily: 'inherit', fontWeight: 800, fontSize: '13px', cursor: 'pointer', border: lostFound === value ? '1.5px solid #D97706' : '1.5px solid var(--app-border-soft)', background: lostFound === value ? '#D97706' : 'transparent', color: lostFound === value ? '#fff' : 'var(--text-muted)' }}>
                              {label}
                            </button>
                          ))}
                        </div>
                      )}

                      <textarea
                        value={newContent}
                        onChange={e => setNewContent(e.target.value)}
                        placeholder={composerStarter === 'lost' ? 'What was lost or found, and where?' : activeStarter ? activeStarter.placeholder : 'What do you want to share?'}
                        rows={composerStarter === 'lost' ? 3 : 4}
                        autoFocus
                        style={{ width: '100%', display: 'block', padding: '14px', borderRadius: '18px', border: '1.5px solid #A855F7', boxShadow: '0 0 0 4px rgba(168,85,247,0.14)', background: 'transparent', color: 'var(--text-strong)', resize: 'none', boxSizing: 'border-box', outline: 'none', fontFamily: 'inherit', fontSize: '16px', lineHeight: 1.5 }}
                      />

                      {imagePreview ? (
                        <div style={{ position: 'relative', marginTop: '12px' }}>
                          <img src={imagePreview} alt="preview" style={{ width: '100%', height: '150px', objectFit: 'cover', borderRadius: '18px', display: 'block' }} />
                          <button type="button" onClick={() => { setImageFile(null); setImagePreview(null) }} aria-label="Remove photo" style={{ position: 'absolute', top: '10px', right: '10px', width: '28px', height: '28px', padding: 0, borderRadius: '50%', border: 'none', background: 'rgba(0,0,0,0.6)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
                            <Icon name="x" size={14} color="#fff" />
                          </button>
                        </div>
                      ) : (
                        <button type="button" onClick={() => fileInputRef.current?.click()} style={{ width: '100%', height: '64px', marginTop: '12px', borderRadius: '16px', border: '1.5px dashed #A855F7', background: 'var(--app-accent-soft)', color: 'var(--app-accent)', fontFamily: 'inherit', fontWeight: 800, fontSize: '14px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '10px' }}>
                          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="4" /><circle cx="8.5" cy="8.5" r="1.5" /><path d="m21 15-5-5L5 21" /></svg>
                          {uploading ? 'Processing...' : 'Add a picture'}
                        </button>
                      )}
                      {imageError && (
                        <p style={{ fontSize: '12.5px', color: '#EF4444', margin: '10px 2px 0', lineHeight: 1.5 }}>{imageError}</p>
                      )}

                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginTop: '12px' }}>
                        {canShareAll && (
                          <button type="button" role="switch" aria-checked={shareAll} onClick={() => setShareAll(v => !v)} style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: 0, border: 'none', background: 'none', cursor: 'pointer', fontFamily: 'inherit', fontWeight: 700, fontSize: '12.5px', color: 'var(--text-strong)' }}>
                            All campuses
                            <span style={{ width: '40px', height: '23px', borderRadius: '12px', position: 'relative', background: shareAll ? BRAND_PURPLE : 'var(--app-border-soft)', transition: 'background 0.2s' }}>
                              <span style={{ position: 'absolute', top: '2px', left: shareAll ? '19px' : '2px', width: '19px', height: '19px', borderRadius: '50%', background: '#fff', transition: 'left 0.2s' }} />
                            </span>
                          </button>
                        )}
                        <button onClick={handlePost} disabled={posting || !canPost} style={{ marginLeft: 'auto', padding: '11px 26px', borderRadius: '999px', border: 'none', fontFamily: 'inherit', fontWeight: 800, fontSize: '14.5px', cursor: canPost ? 'pointer' : 'default', background: canPost ? 'linear-gradient(135deg, #7C3AED, #A855F7 55%, #EC4899)' : 'var(--app-border-soft)', color: canPost ? '#fff' : 'var(--text-muted)', boxShadow: canPost ? '0 8px 20px rgba(124,58,237,0.45)' : 'none' }}>
                          {posting ? 'Posting...' : 'Post'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {viewingPost && (
          <motion.div
            initial={{ opacity: 1 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            style={{
              position: 'fixed', inset: 0, zIndex: 300,
              background: 'rgba(10,10,14,0.97)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}
            onClick={closeImageViewer}
          >
            <motion.img
              layoutId={`post-image-${viewingPost.id}`}
              transition={{ type: 'spring', stiffness: 260, damping: 28 }}
              src={viewingPost.image_url}
              alt="post"
              onClick={(e) => e.stopPropagation()}
              onDoubleClick={() => handleDoubleTap(viewingPost.id)}
              style={{
                width: '100%', maxHeight: '100vh', objectFit: 'contain',
              }}
            />

            {burstId === viewingPost.id && (
              <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none' }}>
                <div style={{ filter: 'drop-shadow(0 2px 10px rgba(0,0,0,0.35))', animation: 'heartPop 0.6s ease' }}>
                  <Icon name="heart" size={90} strokeWidth={0} color={LIKE_RED} fill={LIKE_RED} />
                </div>
              </div>
            )}

            <motion.div
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.18 }}
              onClick={(e) => e.stopPropagation()}
              style={{
                position: 'absolute', top: 0, left: 0, right: 0,
                display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                padding: '16px 16px 40px',
                background: 'linear-gradient(to bottom, rgba(0,0,0,0.55), transparent)',
              }}
            >
              <div
                onClick={closeImageViewer}
                style={{
                  width: '38px', height: '38px', borderRadius: '50%',
                  background: 'rgba(255,255,255,0.15)', backdropFilter: 'blur(6px)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  color: '#fff', cursor: 'pointer',
                }}
              >
                <Icon name="arrowLeft" size={19} color="#fff" />
              </div>

              <div style={{ position: 'relative' }}>
                <div
                  onClick={() => setOpenMenuId(openMenuId === viewingPost.id ? null : viewingPost.id)}
                  style={{
                    width: '38px', height: '38px', borderRadius: '50%',
                    background: 'rgba(255,255,255,0.15)', backdropFilter: 'blur(6px)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    color: '#fff', cursor: 'pointer',
                  }}
                >
                  <Icon name="ellipsis-vertical" size={19} color="#fff" />
                </div>

                <AnimatePresence>
                  {openMenuId === viewingPost.id && (
                    <>
                      <motion.div
                        key="viewer-menu-backdrop"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.1 }}
                        onClick={(e) => { e.stopPropagation(); setOpenMenuId(null) }}
                        style={{ position: 'fixed', inset: 0, zIndex: 305 }}
                      />
                      <motion.div
                        initial={{ opacity: 0, scale: 0.9, y: -6 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.9, y: -6 }}
                        transition={{ type: 'spring', stiffness: 400, damping: 28 }}
                        style={{
                          position: 'absolute', top: 'calc(100% + 8px)', right: 0, zIndex: 310,
                          background: 'var(--card-bg)', borderRadius: '12px', border: '1px solid var(--app-border)',
                          boxShadow: '0 8px 28px rgba(0,0,0,0.35)', minWidth: '160px', overflow: 'hidden',
                          transformOrigin: 'top right',
                        }}
                      >
                        {(viewingPost.author_id === session.user.id || isFounder) && (
                          <div
                            onClick={() => { setOpenMenuId(null); setDeletePostId(viewingPost.id) }}
                            style={{ padding: '12px 16px', fontSize: '13px', color: 'var(--danger)', cursor: 'pointer', display: 'flex', gap: '10px', alignItems: 'center', borderBottom: '1px solid var(--app-border-soft)' }}
                          >
                            <Icon name="trash-2" size={14} />
                            {viewingPost.author_id === session.user.id ? 'Delete' : 'Delete (admin)'}
                          </div>
                        )}
                        {viewingPost.image_url && (
                          <div
                            onClick={() => handleSaveImage(viewingPost)}
                            style={{ padding: '12px 16px', fontSize: '13px', color: 'var(--text-strong)', cursor: 'pointer', display: 'flex', gap: '10px', alignItems: 'center', borderBottom: '1px solid var(--app-border-soft)' }}
                          >
                            <Icon name="download" size={14} />
                            {savingImageId === viewingPost.id ? 'Saving...' : 'Save Image'}
                          </div>
                        )}
                        {/* Report — always available, own posts included. */}
                        <div
                          onClick={() => requestReportPost(viewingPost.id)}
                          style={{ padding: '12px 16px', fontSize: '13px', color: 'var(--danger)', cursor: 'pointer', display: 'flex', gap: '10px', alignItems: 'center', borderBottom: '1px solid var(--app-border-soft)' }}
                        >
                          <Icon name="flag" size={14} />
                          Report
                        </div>
                        <div
                          onClick={() => openSharePost(viewingPost)}
                          style={{ padding: '12px 16px', fontSize: '13px', color: 'var(--text-strong)', cursor: 'pointer', display: 'flex', gap: '10px', alignItems: 'center' }}
                        >
                          <Icon name="share-2" size={14} />
                          Share
                        </div>
                      </motion.div>
                    </>
                  )}
                </AnimatePresence>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {viewingProfileId && (
        // Wrapper only exists to set touchAction: 'none' — PublicProfileCard
        // renders its own fixed-position card/backdrop as a *descendant* of
        // this div, and touch-action restrictions apply down the DOM tree,
        // so a finger dragging anywhere over the card (including its own
        // backdrop) no longer scrolls the feed behind it. If PublicProfileCard
        // ever grows its own internally-scrolling region (e.g. a long bio or
        // skills list), that region would need its own explicit
        // touchAction override inside PublicProfileCard.jsx itself, since a
        // 'none' set here can't be re-opened by a descendant.
        <div style={{ touchAction: 'none' }}>
          <PublicProfileCard
            userId={viewingProfileId}
            session={session}
            onClose={() => setViewingProfileId(null)}
            onMessage={handleMessageUser}
          />
        </div>
      )}

      <AnimatePresence>
        {deletePostId && (
          <ConfirmSheet
            title="Delete this post?"
            body="This will remove it permanently for everyone on PolyNet. This can't be undone."
            confirmLabel="Delete Post"
            danger
            onConfirm={performDeletePost}
            onCancel={() => setDeletePostId(null)}
          />
        )}
        {closeRequestId && (
          <ConfirmSheet
            title="Close this request?"
            body="Your help post will be deleted for everyone. This can't be undone."
            confirmLabel="Close Request"
            onConfirm={performCloseRequest}
            onCancel={() => setCloseRequestId(null)}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {sharingPost && (
          <ShareSheet url={sharingPost.shareUrl} onClose={() => setSharingPost(null)} />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {reportPostId && (
          <ReportReasonsSheet
            onSelect={submitReport}
            onClose={() => setReportPostId(null)}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {reportedNotice && (
          <InfoSheet
            title="Reported"
            body="Thank you for helping keep our community safe."
            onClose={() => setReportedNotice(false)}
          />
        )}
      </AnimatePresence>

      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Baloo+2:wght@700;800&display=swap');
        @keyframes fadeIn {
          from { opacity: 0; }
          to { opacity: 1; }
        }
        @keyframes dotPulse {
          0%, 100% { opacity: 0.2; transform: scale(0.8); }
          50% { opacity: 1; transform: scale(1.2); }
        }
      `}</style>
    </div>
  )
}

export default Feed
