import CrashScreen from './CrashScreen'
import EditListingSheet from './EditListingSheet'
import { useReconnect } from './useReconnect'
import { createPortal } from 'react-dom'
import { useState, useEffect, useLayoutEffect, useRef } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { supabase } from './supabase'
import { compressImage } from './image'
import VerifiedBadge from './VerifiedBadge'
import { notify } from './notify'
import Icon from './Icon'
import { useBackClose } from './UseBackClose'
import CampusSwitch from './CampusSwitch'
import { cacheGet, cacheSet, cacheUpdate, isStale } from './screenCache'
import { useTheme } from './ThemeContext'
import { getDisplayName } from './DisplayName'
import PublicProfileCard from './PublicProfileCard'
import { normalizeWhatsAppNumber, whatsappLink } from './whatsapp'

const FILTER_ACTIVE_BG = 'linear-gradient(135deg, #7C3AED, #A855F7)'
const FILTER_ACTIVE_TEXT = '#FFFFFF'
const FILTER_PURPLE_EDGE = '#7C3AED'
const MAX_LISTING_IMAGES = 3
const PRESS_MOVE_CANCEL_PX = 10 // finger movement beyond this cancels the pending long-press

const REPORT_REASONS = [
  'Prohibited or illegal item',
  'Counterfeit or fake goods',
  'Misleading listing (price, condition, or photos)',
  'Suspected scam or fraud',
  'Stolen item',
  'Unsafe or dangerous item',
  'Harassment from buyer/seller',
  'Explicit or inappropriate images',
  'Spam or duplicate listing',
  'Something else',
]

const MART_PAGE = 20

function timeAgo(dateStr) {
  const diff = Math.floor((Date.now() - new Date(dateStr)) / 1000)
  if (diff < 60) return 'just now'
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`
  return `${Math.floor(diff / 86400)}d ago`
}

// Storage stays on a fixed byte budget per user so one heavy uploader can't
// eat the shared 1GB bucket. Checked client-side before every image upload;
// the trigger-maintained `storage_usage` table (see the SQL migration) is
// the source of truth and updates automatically as files are added/removed.
const MAX_STORAGE_BYTES_PER_USER = 20 * 1024 * 1024 // 20MB

// Listings reported by 3 different people are hidden (marketplace_listings.hidden)
// until the founder reviews them. If the column hasn't been added yet, carry on without it.
// The founder can delete any listing, whoever posted it.
const FOUNDER_EMAIL = 'clydechiruka4@gmail.com'

let hiddenColumnOk = true
const isHiddenColumnError = (e) => !!e && /hidden/i.test(e.message || '')

// Same idea for the seller's optional WhatsApp number: if the profiles column
// hasn't been added yet, listings still load, just without the WhatsApp button.
let waColumnOk = true
const isWaColumnError = (e) => !!e && /whatsapp_number/i.test(e.message || '')

const listingFields = () =>
  `id, title, description, price, category, image_url, image_urls, created_at, seller_id, region, shared_all, ${hiddenColumnOk ? 'hidden, ' : ''}profiles(full_name, department, avatar_url, is_admin, admin_title${waColumnOk ? ', whatsapp_number' : ''})`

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

// Pulls the storage path (e.g. "userId/1699_0.webp") back out of a public
// URL so it can be passed to storage.remove(). Returns null if the URL
// doesn't match the expected bucket shape.
function extractStoragePath(publicUrl, bucket) {
  if (!publicUrl) return null
  const marker = `/object/public/${bucket}/`
  const idx = publicUrl.indexOf(marker)
  if (idx === -1) return null
  return publicUrl.slice(idx + marker.length)
}

// Every category now uses a real lucide icon instead of an emoji
const CATEGORIES = [
  { id: 'all',         label: 'All',         icon: 'shoppingBag' },
  { id: 'electronics', label: 'Electronics', icon: 'zap' },
  { id: 'books',       label: 'Books',       icon: 'book' },
  { id: 'clothing',    label: 'Clothing',    icon: 'shirt' },
  { id: 'furniture',   label: 'Furniture',   icon: 'armchair' },
  { id: 'services',    label: 'Services',    icon: 'wrench' },
  { id: 'other',       label: 'Other',       icon: 'package' },
]

// ── Typo-tolerant listing search ───────────────────────────────────────
// Every typed word must match the listing's title, category or description.
// Matches: word starts with it, contains it (4+ letters), or is a close
// misspelling (1 slip for 4–7 letters, 2 for 8+). Words in any order.
function editDistance(a, b) {
  const al = a.length, bl = b.length
  if (!al) return bl
  if (!bl) return al
  const d = Array.from({ length: al + 1 }, (_, i) => [i, ...Array(bl).fill(0)])
  for (let j = 0; j <= bl; j++) d[0][j] = j
  for (let i = 1; i <= al; i++) {
    for (let j = 1; j <= bl; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost)
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1)
    }
  }
  return d[al][bl]
}
function wordsOf(text) {
  return (text || '').toLowerCase().split(/[^a-z0-9+#]+/).filter(Boolean)
}
// 0 = no match; higher = better. fuzzy=false for long free text (description).
function tokenScore(token, words, full, fuzzy) {
  if (words.some(w => w === token)) return 3
  if (words.some(w => w.startsWith(token))) return 2.5
  if (token.length >= 4 && full.includes(token)) return 2
  if (fuzzy && token.length >= 4) {
    const maxSlips = token.length >= 8 ? 2 : 1
    for (const w of words) {
      const d = Math.min(editDistance(token, w), editDistance(token, w.slice(0, token.length)))
      if (d <= maxSlips) return 1.5
    }
  }
  return 0
}
function listingSearchScore(l, tokens) {
  const catLabel = (CATEGORIES.find(c => c.id === l.category)?.label || '')
  const title = (l.title || '').toLowerCase()
  const tWords = wordsOf(title)
  const cWords = wordsOf(catLabel)
  const dLower = (l.description || '').toLowerCase()
  const dWords = wordsOf(dLower)
  let total = 0
  for (const t of tokens) {
    const inTitle = tokenScore(t, tWords, title, true) * 2
    const inCat = tokenScore(t, cWords, catLabel.toLowerCase(), true)
    const inDesc = tokenScore(t, dWords, dLower, false) * 0.5
    const best = Math.max(inTitle, inCat, inDesc)
    if (best === 0) return 0
    total += best
  }
  return total
}

function categoryIcon(id) {
  return CATEGORIES.find(c => c.id === id)?.icon || 'package'
}

// Single source of truth for "what images does this listing have" — prefers
// the new image_urls array, falls back to the old single image_url column
// for listings created before multi-image support existed.
// Small pill naming the campus a listing is from. `onImage` = the dark glass
// version that sits on top of a photo; otherwise the soft purple version.
function RegionTag({ region, onImage = false }) {
  return (
    <span style={{
      display: 'inline-block', padding: onImage ? '3px 9px' : '4px 10px', borderRadius: '999px',
      fontSize: '10.5px', fontWeight: 700, letterSpacing: '0.2px', lineHeight: 1.2, whiteSpace: 'nowrap',
      ...(onImage
        ? { background: 'rgba(15,10,30,0.62)', color: '#fff', backdropFilter: 'blur(6px)', WebkitBackdropFilter: 'blur(6px)' }
        : { background: 'var(--app-accent-soft)', color: 'var(--app-accent)' }),
    }}>
      {region}
    </span>
  )
}

function getListingImages(listing) {
  if (listing?.image_urls && listing.image_urls.length > 0) return listing.image_urls
  if (listing?.image_url) return [listing.image_url]
  return []
}

// Shimmer keyframe shared by both skeleton components below.
import { SkeletonShimmerStyle, shimmerStyle as feedShimmer } from './Skeleton'

const shimmerBg = { ...feedShimmer }

// Mimics one listing card (image + price + title lines) — used both for
// the main grid's initial load and My Listings' sheet.
function ListingCardSkeleton({ height = 140 }) {
  return (
    <div style={{ background: 'var(--card-bg)', borderRadius: '16px', overflow: 'hidden', border: '1px solid var(--app-border)' }}>
      <div style={{ width: '100%', height: `${height}px`, ...shimmerBg }} />
      <div style={{ padding: '10px' }}>
        <div style={{ width: '45%', height: '15px', borderRadius: '6px', marginBottom: '8px', ...shimmerBg }} />
        <div style={{ width: '75%', height: '12px', borderRadius: '6px', ...shimmerBg }} />
      </div>
    </div>
  )
}

// Grid of card placeholders for the listings area only — the real header,
// search bar, and category filters stay visible and interactive the whole
// time; only this section swaps out while listings are loading.
function ListingsGridSkeleton() {
  return (
    <div style={{ padding: '16px 20px', display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: '12px' }}>
      <SkeletonShimmerStyle />
      {[0, 1, 2, 3, 4, 5].map(i => <ListingCardSkeleton key={i} />)}
    </div>
  )
}

// My Listings sheet — smaller 2-column grid, matching the shorter thumbnail
// height used inside that panel.
function MyListingsSkeleton() {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))', gap: '12px' }}>
      <SkeletonShimmerStyle />
      {[0, 1, 2, 3].map(i => <ListingCardSkeleton key={i} height={100} />)}
    </div>
  )
}

// Same bottom-sheet confirmation pattern as Feed.jsx / News.jsx, reused
// here for "mark as sold".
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
            background: danger ? '#EF4444' : FILTER_PURPLE_EDGE, color: '#fff',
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

// Reason picker for reporting a listing — same pattern as Feed.jsx's
// ReportReasonsSheet, with marketplace-specific reasons.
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
        <h3 style={{ margin: '10px 12px 2px', fontSize: '14.5px', fontWeight: 800, color: 'var(--text-strong)' }}>Report listing</h3>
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

// Single-button acknowledgement, same pattern used elsewhere for report
// confirmations.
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
            background: FILTER_PURPLE_EDGE, color: '#f7f5f5f0', fontWeight: 700, fontSize: '14.5px', cursor: 'pointer',
          }}
        >
          Got it
        </button>
      </motion.div>
    </div>
  )
}

// Floats in the middle of the screen, covering most of it — the person's
// own active listings only (name/price, no seller card, no Message
// button, since this is their own stuff). "Sold" marks sold: true, which
// hides it from PolyMart everywhere without deleting the row.
function MyListingsSheet({ session, onClose, onListingRemoved, onOpen }) {
  const [listings, setListings] = useState([])
  const [loading, setLoading] = useState(true)
  const [confirmSoldId, setConfirmSoldId] = useState(null)
  const [removingId, setRemovingId] = useState(null)
  useBackClose(!!confirmSoldId, () => setConfirmSoldId(null), 'mart-confirm-sold')

  useEffect(() => {
    fetchMyListings()
  }, [])

  useReconnect(() => fetchMyListings())

  async function fetchMyListings() {
    setLoading(true)
    const { data, error } = await supabase
      .from('marketplace_listings')
      .select('id, title, price, category, image_url, image_urls, created_at')
      .eq('seller_id', session.user.id)
      .eq('sold', false)
      .order('created_at', { ascending: false })
    if (error) console.error('Error fetching my listings:', error.message)
    setListings(data || [])
    setLoading(false)
  }

  async function confirmMarkSold() {
    const listingId = confirmSoldId
    setConfirmSoldId(null)
    if (!listingId) return
    setRemovingId(listingId)

    const target = listings.find(l => l.id === listingId)
    const imageUrls = getListingImages(target)

    const { error } = await supabase
      .from('marketplace_listings')
      .update({ sold: true, image_url: null, image_urls: null })
      .eq('id', listingId)
    if (error) {
      console.error('Error marking listing sold:', error.message)
      notify('Could not update this listing. Please try again.')
    } else {
      setListings(prev => prev.filter(l => l.id !== listingId))
      onListingRemoved?.(listingId)

      // A sold listing is hidden everywhere for good, so its photos are
      // reclaimed too — otherwise every sale ever made just sits in the
      // bucket forever, invisible but still eating the 1GB budget.
      const paths = imageUrls
        .map(url => extractStoragePath(url, 'marketplace-images'))
        .filter(Boolean)
      if (paths.length > 0) {
        supabase.storage.from('marketplace-images').remove(paths).then(({ error: removeErr }) => {
          if (removeErr) console.error('Error removing listing images from storage:', removeErr.message)
        })
      }
    }
    setRemovingId(null)
  }

  // Drawn over the whole app (like the report sheet) so that scrolling here
  // is never picked up by the tab swipe or the list behind.
  return createPortal(
    <div
      onTouchStart={e => e.stopPropagation()}
      onTouchMove={e => e.stopPropagation()}
      onTouchEnd={e => e.stopPropagation()}
    >
      <motion.div
        key="my-listings-backdrop"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.2 }}
        onClick={onClose}
        style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 250, touchAction: 'none' }}
      />
      <div style={{
        position: 'fixed', inset: 0, zIndex: 260,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        padding: '30px 20px', pointerEvents: 'none',
      }}>
        <motion.div
          key="my-listings-panel"
          onClick={e => e.stopPropagation()}
          initial={{ opacity: 0, scale: 0.94, y: 16 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.94, y: 16 }}
          transition={{ type: 'spring', stiffness: 260, damping: 26 }}
          style={{
            width: '100%', maxWidth: '400px', maxHeight: '100%',
            fontFamily: '-apple-system, BlinkMacSystemFont, sans-serif',
            background: 'var(--card-bg)', borderRadius: '24px',
            boxShadow: '0 20px 60px rgba(0,0,0,0.35)',
            display: 'flex', flexDirection: 'column', overflow: 'hidden',
            pointerEvents: 'auto',
          }}
        >
          <div style={{ padding: '18px 20px', borderBottom: '1px solid var(--app-border)', display: 'flex', alignItems: 'center', gap: '12px', flexShrink: 0 }}>
            <h2 style={{ margin: 0, fontSize: '16px', fontWeight: 800, color: 'var(--text-strong)', flex: 1 }}>My Listings</h2>
            <div onClick={onClose} style={{ cursor: 'pointer', color: 'var(--text-muted)' }}>
              <Icon name="x" size={20} />
            </div>
          </div>

          <div style={{ overflowY: 'auto', flex: 1, minHeight: 0, padding: '16px 16px 20px', touchAction: 'pan-y', overscrollBehavior: 'contain' }}>
           {loading ? (
              <MyListingsSkeleton />
            ) : listings.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '50px 20px' }}>
                <Icon name="shoppingBag" size={32} color="var(--text-muted)" style={{ opacity: 0.35, marginBottom: '10px' }} />
                <p style={{ color: 'var(--text-muted)', fontSize: '13.5px' }}>Your stall is ready. Add your first item and let students find it.</p>
              </div>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))', gap: '12px' }}>
                {listings.map(l => {
                  const thumb = getListingImages(l)[0]
                  return (
                    <div key={l.id}>
                      <div onClick={() => onOpen(l.id)} role="button" aria-label={`Open ${l.title}`} style={{
                        background: 'var(--page-bg)', borderRadius: '16px', overflow: 'hidden',
                        border: '1px solid var(--app-border)',
                      }}>
                        {thumb ? (
                          <img loading="lazy" decoding="async" src={thumb} alt={l.title} style={{ width: '100%', height: '100px', objectFit: 'cover', display: 'block' }} />
                        ) : (
                          <div style={{ width: '100%', height: '100px', background: 'var(--app-accent-soft)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                            <Icon name={categoryIcon(l.category)} size={24} color="var(--app-accent)" />
                          </div>
                        )}
                        <div style={{ padding: '9px', textAlign: 'left' }}>
                          <div style={{ fontSize: '14px', fontWeight: 800, color: 'var(--app-accent)' }}>
                            ${Number(l.price).toFixed(2)}
                          </div>
                          <div style={{
                            fontSize: '12px', fontWeight: 600, color: 'var(--text-strong)', marginTop: '2px',
                            overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                          }}>
                            {l.title}
                          </div>
                        </div>
                      </div>
                      <button
                        onClick={() => setConfirmSoldId(l.id)}
                        disabled={removingId === l.id}
                        style={{
                          width: '100%', marginTop: '6px', padding: '8px', borderRadius: '10px',
                          border: 'none', background: 'var(--danger)', color: '#fff',
                          fontWeight: 700, fontSize: '12px', cursor: 'pointer',
                        }}
                      >
                        {removingId === l.id ? 'Marking...' : 'Sold'}
                      </button>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </motion.div>
      </div>

      <AnimatePresence>
        {confirmSoldId && (
          <ConfirmSheet
            title="Mark as sold?"
            body="This removes the listing from PolyMart for everyone. It won't be visible anymore."
            confirmLabel="Mark as Sold"
            danger
            onConfirm={confirmMarkSold}
            onCancel={() => setConfirmSoldId(null)}
          />
        )}
      </AnimatePresence>
    </div>,
    document.body
  )
}

// Swipeable photos for the listing page and the fullscreen viewer. Uses the
// phone's own scroll snapping, so it follows the finger, and a swipe never
// counts as a tap. Touches stop here so they can't also change tabs.
function PhotoSwiper({ images, index, onIndexChange, alt, scrollerRef, imageStyle, onImageClick }) {
  // Keeps this swiper on the same photo as the other one.
  useLayoutEffect(() => {
    const el = scrollerRef.current
    if (!el || !el.clientWidth) return
    if (Math.round(el.scrollLeft / el.clientWidth) !== index) el.scrollLeft = index * el.clientWidth
  }, [index])

  const stop = (e) => e.stopPropagation()

  return (
    <div
      ref={scrollerRef}
      onScroll={(e) => {
        const { scrollLeft, clientWidth } = e.currentTarget
        if (!clientWidth) return
        const next = Math.round(scrollLeft / clientWidth)
        if (next !== index && next >= 0 && next < images.length) onIndexChange(next)
      }}
      onPointerDown={stop}
      onTouchStart={stop}
      onTouchMove={stop}
      onTouchEnd={stop}
      style={{
        display: 'flex', width: '100%', height: '100%', overflowX: 'auto', overflowY: 'hidden',
        scrollSnapType: 'x mandatory', overscrollBehaviorX: 'contain', scrollbarWidth: 'none',
        touchAction: 'pan-x pan-y',
      }}
    >
      {images.map((src, i) => (
        <div
          key={src}
          style={{
            flex: '0 0 100%', height: '100%', scrollSnapAlign: 'start', scrollSnapStop: 'always',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}
        >
          <img
            src={src}
            alt={images.length > 1 ? `${alt}, photo ${i + 1} of ${images.length}` : alt}
            decoding="async"
            draggable={false}
            loading={Math.abs(i - index) <= 1 ? 'eager' : 'lazy'}
            onClick={onImageClick}
            style={imageStyle}
            onError={(e) => { e.target.style.display = 'none' }}
          />
        </div>
      ))}
    </div>
  )
}

function slideTo(ref, i) {
  const el = ref.current
  if (el) el.scrollTo({ left: i * el.clientWidth, behavior: 'smooth' })
}

function PolyMart({ session, onMessageSeller, onListingOpenChange, openListingId, onOpenListingHandled }) {
  const { isDark } = useTheme()
  // Last-seen listings survive switching tabs (see screenCache.js): coming
  // back shows them instantly and only refreshes if they're over 30s old.
  const uid = session.user.id
  const keyRegion = `${uid}:mart:region`
  const keyScope = `${uid}:mart:scope`
  const keyCat = `${uid}:mart:cat`
  const keyListings = (s) => `${uid}:mart:listings:${s}`
  const [init] = useState(() => {
    const scope0 = 'mine' // always open on the person's own campus
    return {
      scope0,
      cat: cacheGet(keyCat)?.data || 'all',
      region: cacheGet(keyRegion)?.data || null, // { region } once known
      listings: cacheGet(keyListings(scope0))?.data || null,
    }
  })
  const [listings, setListings] = useState(init.listings ?? [])
  const [loading, setLoading] = useState(!init.listings)
  const [activeCat, setActiveCat] = useState(init.cat)
  const [showCatMenu, setShowCatMenu] = useState(false)
  const [search, setSearch] = useState('')
  // Listings load one page at a time to save data.
  const [hasMore, setHasMore] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  // Every listing on this campus tab, fetched only once someone searches.
  const [searchPool, setSearchPool] = useState(null)
  const viewRef = useRef('')
  const [showComposer, setShowComposer] = useState(false)
  const [selectedListing, setSelectedListing] = useState(null)
  const [showMyListings, setShowMyListings] = useState(false)
  const [openingChat, setOpeningChat] = useState(false)
  const isFounder = session.user.email === FOUNDER_EMAIL
  const [confirmDeleteListing, setConfirmDeleteListing] = useState(false)
  const [editingListing, setEditingListing] = useState(false)
  useBackClose(editingListing, () => setEditingListing(false), 'mart-edit-listing')
  const [deleteFailedNotice, setDeleteFailedNotice] = useState(false)
  useBackClose(confirmDeleteListing, () => setConfirmDeleteListing(false), 'mart-confirm-delete-listing')
  useBackClose(deleteFailedNotice, () => setDeleteFailedNotice(false), 'mart-delete-failed')

  const [title, setTitle] = useState('')
  const [price, setPrice] = useState('')
  const [description, setDescription] = useState('')
  const [category, setCategory] = useState('other')
  const [imageFiles, setImageFiles] = useState([]) // up to MAX_LISTING_IMAGES compressed blobs
  const [imagePreviews, setImagePreviews] = useState([]) // matching object URLs
  const [posting, setPosting] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')
  const [myRegion, setMyRegion] = useState(init.region?.region ?? null)
  const [regionLoaded, setRegionLoaded] = useState(!!init.region)
  const [scope, setScope] = useState(init.scope0) // 'mine' = my campus, 'all' = services offered to all campuses
  // Which campus tab the listings in state belong to, and the tab on screen
  // now — so a slow response for the old tab can't overwrite the new one.
  const listingsScopeRef = useRef(init.scope0)
  const scopeRef = useRef(init.scope0)
  scopeRef.current = scope
  const [shareAll, setShareAll] = useState(false)

  // Detail-view image carousel + fullscreen viewer
  const [imageIndex, setImageIndex] = useState(0)
  const [viewingImage, setViewingImage] = useState(false)
  const heroSwiper = useRef(null)
  const viewerSwiper = useRef(null)
  const [viewingProfileId, setViewingProfileId] = useState(null)

  // Long-press-to-report, now movement-aware: a finger that's actively
  // scrolling (moved beyond PRESS_MOVE_CANCEL_PX before the hold timer
  // fires) cancels the pending report trigger entirely — only a genuinely
  // steady press-and-hold opens the report sheet.
  const [reportTarget, setReportTarget] = useState(null)
  const [reportedNotice, setReportedNotice] = useState(false)

  // Phone back button closes the top-most open layer, one at a time.
  // This is also what closes an open listing (App.jsx no longer handles that).
  useBackClose(showComposer, () => setShowComposer(false), 'mart-composer')
  useBackClose(showMyListings, () => setShowMyListings(false), 'mart-my-listings')
  useBackClose(!!selectedListing, () => { setSelectedListing(null); setOpeningChat(false) }, 'mart-listing')
  useBackClose(viewingImage, () => setViewingImage(false), 'mart-listing-image')
  useBackClose(!!reportTarget, () => setReportTarget(null), 'mart-report')
  useBackClose(reportedNotice, () => setReportedNotice(false), 'mart-reported')
  const pressTimer = useRef(null)
  const pressStartPos = useRef({ x: 0, y: 0 })
  const longPressTriggered = useRef(false)

  useEffect(() => {
    supabase.from('profiles').select('region').eq('id', session.user.id).maybeSingle()
      .then(({ data }) => {
        setMyRegion(data?.region || null)
        cacheSet(keyRegion, { region: data?.region || null })
        setRegionLoaded(true)
      })
  }, [])

  // Listings: show what we already have instantly, and only go to the network
  // when there's nothing cached or it's older than 30 seconds (then quietly,
  // without the loading skeleton). Runs on arrival and when the campus tab changes.
  useEffect(() => {
    if (!regionLoaded) return
    const view = `${scope}:${activeCat}`
    viewRef.current = view
    const entry = cacheGet(keyListings(view))
    if (entry) {
      listingsScopeRef.current = view
      setListings(entry.data)
      setHasMore(entry.data.length >= MART_PAGE)
      setLoading(false)
      if (isStale(entry)) fetchListings(false, entry.data.length)
    } else {
      fetchListings(true)
    }
  }, [scope, activeCat, regionLoaded])

  // Search has to look through everything, not only the pages on screen.
  const searching = search.trim().length > 0
  // The database does the searching, so only matches are downloaded. If the
  // search function isn't installed yet, fall back to sorting on the phone.
  const searchKey = searching ? JSON.stringify([search.trim().toLowerCase(), scope, activeCat]) : ''
  const [searchInfo, setSearchInfo] = useState({ key: '', server: true, more: false })
  const searchKeyRef = useRef(searchKey)
  searchKeyRef.current = searchKey

  const searchPage = offset => supabase.rpc('search_listings', {
    p_query: search.trim(), p_region: myRegion || null, p_mine: scope !== 'all',
    p_category: activeCat, p_limit: MART_PAGE, p_offset: offset,
  }).select(listingFields())

  async function runSearch(key) {
    const res = await searchPage(0)
    if (searchKeyRef.current !== key) return
    if (!res.error) {
      setSearchPool(res.data)
      setSearchInfo({ key, server: true, more: res.data.length === MART_PAGE })
      return
    }
    console.error('Search error:', res.error.message)
    const { data } = await listingsQuery()
    if (searchKeyRef.current !== key) return
    setSearchPool(data || [])
    setSearchInfo({ key, server: false, more: false })
  }

  useEffect(() => {
    if (!searchKey || !regionLoaded) { setSearchPool(null); return }
    // Wait for a pause in typing before asking.
    const timer = setTimeout(() => runSearch(searchKey), 350)
    return () => clearTimeout(timer)
  }, [searchKey, regionLoaded])

  async function loadMoreResults() {
    if (loadingMore) return
    const key = searchKey
    setLoadingMore(true)
    const { data, error } = await searchPage(searchPool.length)
    setLoadingMore(false)
    if (error || searchKeyRef.current !== key) return
    setSearchPool(prev => [...prev, ...data])
    setSearchInfo({ key, server: true, more: data.length === MART_PAGE })
  }
  const searchPending = searching && searchInfo.key !== searchKey

  // Keep the cache in step with local changes (a listing marked sold or
  // removed), so leaving and returning never shows older data than you just saw.
  useEffect(() => { cacheUpdate(keyListings(listingsScopeRef.current), listings) }, [listings])
  useEffect(() => { cacheSet(keyScope, scope) }, [scope])
  useEffect(() => { cacheSet(keyCat, activeCat) }, [activeCat])

  // Let the parent (App.jsx) know when a listing's detail view is open, so
  // it can hide the top-right profile avatar while it's showing.
  useEffect(() => {
    // Also reported while the full-screen composer is open, so App hides the
    // profile/bell buttons and tab bar instead of letting them show through.
    onListingOpenChange?.(!!selectedListing || showComposer)
    return () => onListingOpenChange?.(false)
  }, [selectedListing, showComposer])

  // The founder tapped View on a report: fetch that one listing (it may be
  // from another campus, or already sold) and open its detail view.
  const [unavailableNotice, setUnavailableNotice] = useState(false)
  useBackClose(unavailableNotice, () => setUnavailableNotice(false), 'mart-unavailable')
  useEffect(() => {
    if (!openListingId) return
    let cancelled = false
    ;(async () => {
      // Opens any listing, hidden or not, so it can be reviewed. If an
      // optional column is missing, drop it and try again.
      const load = () => supabase
        .from('marketplace_listings')
        .select(listingFields())
        .eq('id', openListingId)
        .maybeSingle()
      let { data, error } = await load()
      if (error && hiddenColumnOk && isHiddenColumnError(error)) {
        hiddenColumnOk = false
        ;({ data, error } = await load())
      }
      if (error && waColumnOk && isWaColumnError(error)) {
        waColumnOk = false
        ;({ data, error } = await load())
      }
      if (cancelled) return
      onOpenListingHandled?.()
      if (error || !data) {
        if (error) console.error('Error opening reported listing:', error.message)
        setUnavailableNotice(true)
        return
      }
      setSelectedListing(data)
    })()
    return () => { cancelled = true }
  }, [openListingId])

  // Reset the carousel/viewer whenever a different listing is opened.
  useEffect(() => {
    setImageIndex(0)
    setViewingImage(false)
  }, [selectedListing?.id])

  // Unsold, visible listings for the campus tab on screen, newest first.
  function listingsQuery() {
    let query = supabase
      .from('marketplace_listings')
      .select(listingFields())
      .eq('sold', false)
      .order('created_at', { ascending: false })
    // Listings hidden after being reported are out of view until reviewed.
    if (hiddenColumnOk) query = query.eq('hidden', false)
    if (scope === 'all') {
      // Everything visible: my own campus plus whatever other campuses shared.
      if (myRegion) query = query.or(`shared_all.eq.true,region.eq."${myRegion}"`)
      else query = query.eq('shared_all', true)
    } else if (myRegion) query = query.eq('region', myRegion)
    return query
  }

  // A page from the current category, starting after `before` if given.
  function pageQuery(limit, before) {
    let query = listingsQuery().limit(limit)
    if (activeCat !== 'all') query = query.eq('category', activeCat)
    if (before) query = query.lt('created_at', before)
    return query
  }

  useReconnect(() => { if (regionLoaded) fetchListings(false, listings.length) })

  async function fetchListings(showLoading = true, loaded = 0) {
    const view = `${scope}:${activeCat}`
    viewRef.current = view
    const limit = Math.max(MART_PAGE, loaded)
    if (showLoading) setLoading(true)
    const { data, error } = await pageQuery(limit)
    if (error && hiddenColumnOk && isHiddenColumnError(error)) { hiddenColumnOk = false; return fetchListings(showLoading, loaded) }
    if (error && waColumnOk && isWaColumnError(error)) { waColumnOk = false; return fetchListings(showLoading, loaded) }
    if (error) console.error('Fetch error:', error.message)
    if (data) cacheSet(keyListings(view), data)
    // Only touch the screen if the person is still on the view this was for.
    if (viewRef.current !== view) return
    if (data) {
      listingsScopeRef.current = view
      setListings(data)
      setHasMore(data.length >= limit)
    }
    setLoading(false)
  }

  async function loadMore() {
    if (loadingMore || listings.length === 0) return
    const view = `${scope}:${activeCat}`
    setLoadingMore(true)
    const { data, error } = await pageQuery(MART_PAGE, listings[listings.length - 1].created_at)
    setLoadingMore(false)
    if (error) console.error('Load more error:', error.message)
    if (!data || viewRef.current !== view) return
    setListings(prev => [...prev, ...data])
    setHasMore(data.length >= MART_PAGE)
  }

  async function handleImageSelect(e) {
    const files = Array.from(e.target.files || [])
    if (files.length === 0) return
    setErrorMsg('')

    const remainingSlots = MAX_LISTING_IMAGES - imageFiles.length
    const toProcess = files.slice(0, remainingSlots)
    if (toProcess.length === 0) {
      e.target.value = ''
      return
    }

    const quota = await checkStorageQuota(session.user.id)
    if (!quota.ok) {
      setErrorMsg(`You've used your ${quota.usedMB}MB photo allowance. Mark an old listing as sold or remove a photo elsewhere to free up space.`)
      e.target.value = ''
      return
    }

    setUploading(true)
    try {
      const compressedList = await Promise.all(toProcess.map(f => compressImage(f)))
      const previews = compressedList.map(b => URL.createObjectURL(b))
      setImageFiles(prev => [...prev, ...compressedList])
      setImagePreviews(prev => [...prev, ...previews])
    } catch (err) {
      setErrorMsg('Could not process one of those images. Try different ones.')
      console.error('Compression error:', err)
    }
    setUploading(false)
    e.target.value = '' // allow re-selecting the same file(s) later
  }

  function removeImageAt(idx) {
    setImageFiles(prev => prev.filter((_, i) => i !== idx))
    setImagePreviews(prev => prev.filter((_, i) => i !== idx))
  }

  async function handlePost() {
    if (!title.trim() || !price) return
    setPosting(true)
    setErrorMsg('')

    const uploadedUrls = []
    for (let i = 0; i < imageFiles.length; i++) {
      const fileName = `${session.user.id}/${Date.now()}_${i}.webp`
      const { error: uploadErr } = await supabase.storage
        .from('marketplace-images')
        .upload(fileName, imageFiles[i], { contentType: 'image/webp' })

      if (uploadErr) {
        setErrorMsg(`Image upload failed: ${uploadErr.message}`)
        setPosting(false)
        return
      }

      const { data: urlData } = supabase.storage
        .from('marketplace-images')
        .getPublicUrl(fileName)
      uploadedUrls.push(urlData.publicUrl)
    }

    const { error } = await supabase.from('marketplace_listings').insert({
      seller_id: session.user.id,
      title,
      description,
      price: parseFloat(price),
      category,
      image_url: uploadedUrls[0] || null,
      image_urls: uploadedUrls.length > 0 ? uploadedUrls : null,
      sold: false,
      // Any listing (item or service) can be offered to every campus.
      shared_all: shareAll,
    })

    if (error) {
      setErrorMsg(`Failed to list item: ${error.message}`)
    } else {
      closeComposer()
      fetchListings()
    }
    setPosting(false)
  }

  function openComposer() {
    setErrorMsg('')
    setShowComposer(true)
  }

  function closeComposer() {
    setShowComposer(false)
  }

  function resetComposerFields() {
    setTitle('')
    setPrice('')
    setDescription('')
    setCategory('other')
    setShareAll(false)
    setImageFiles([])
    setImagePreviews([])
    setErrorMsg('')
  }

  // Founder only: permanently deletes the open listing and its photos.
  async function saveListing(changes) {
    const { data, error } = await supabase.from('marketplace_listings')
      .update(changes).eq('id', selectedListing.id).select(listingFields()).single()
    if (error) { console.error('Error editing listing:', error.message); return false }
    setSelectedListing(data)
    const swap = list => list && list.map(x => x.id === data.id ? data : x)
    setListings(swap)
    setSearchPool(swap)
    setEditingListing(false)
    return true
  }

  // Tapping a card in My Listings opens it, where it can be edited or deleted.
  async function openOwnListing(id) {
    const { data, error } = await supabase.from('marketplace_listings').select(listingFields()).eq('id', id).single()
    if (error) { notify('Could not open this listing. Please try again.'); return }
    setSelectedListing(data)
  }

  async function performDeleteListing() {
    const l = selectedListing
    setConfirmDeleteListing(false)
    if (!l) return
    const imageUrls = getListingImages(l)
    const { data: deleted, error } = await supabase.from('marketplace_listings').delete().eq('id', l.id).select('id')
    if (error || !deleted || deleted.length === 0) {
      if (error) console.error('Error deleting listing:', error.message)
      setDeleteFailedNotice(true)
      return
    }
    const paths = imageUrls.map(url => extractStoragePath(url, 'marketplace-images')).filter(Boolean)
    if (paths.length > 0) {
      supabase.storage.from('marketplace-images').remove(paths).then(({ error: removeErr }) => {
        if (removeErr) console.error('Error removing listing images from storage:', removeErr.message)
      })
    }
    handleListingSold(l.id) // takes it out of the list and closes the detail view
  }

  function handleListingSold(listingId) {
    setListings(prev => prev.filter(l => l.id !== listingId))
    setSearchPool(prev => prev && prev.filter(l => l.id !== listingId))
    if (selectedListing?.id === listingId) setSelectedListing(null)
  }

  // Brief, visible "Opening chat..." feedback on the button itself before
  // handing off to App.jsx's page switch — without this delay, the page
  // change happens so fast the label change never actually gets painted.
  // Chats' own loading dots take over right after this, which is expected.
  function handleMessageSeller() {
    if (openingChat || !onMessageSeller) return
    setOpeningChat(true)
    setTimeout(() => {
      onMessageSeller({
        listingId: selectedListing.id,
        sellerId: selectedListing.seller_id,
        listingTitle: selectedListing.title,
        sellerName: getDisplayName(selectedListing.profiles),
        listingImage: getListingImages(selectedListing)[0] || null,
        sellerAvatar: selectedListing.profiles?.avatar_url || null,
      })
    }, 300)
  }

  // Opened via tapping the seller's avatar on the detail page.
  function handleMessageFromProfile({ id, name, avatar }) {
    setViewingProfileId(null)
    onMessageSeller?.({
      listingId: null,
      sellerId: id,
      listingTitle: null,
      sellerName: name,
      listingImage: null,
      sellerAvatar: avatar,
    })
  }

  // ── Long-press-to-report on grid cards ─────────────────────────────
  function getPoint(e) {
    if (e.touches && e.touches[0]) return { x: e.touches[0].clientX, y: e.touches[0].clientY }
    return { x: e.clientX, y: e.clientY }
  }

  function handlePressStart(listing, e) {
    longPressTriggered.current = false
    pressStartPos.current = getPoint(e)
    pressTimer.current = setTimeout(() => {
      longPressTriggered.current = true
      if (navigator.vibrate) navigator.vibrate(10)
      setReportTarget(listing)
    }, 480)
  }

  // Cancels the pending report trigger the moment the finger drifts beyond
  // a small threshold — this is what stops a scroll gesture from
  // accidentally opening the report sheet.
  function handlePressMove(e) {
    if (!pressTimer.current) return
    const p = getPoint(e)
    const dx = Math.abs(p.x - pressStartPos.current.x)
    const dy = Math.abs(p.y - pressStartPos.current.y)
    if (dx > PRESS_MOVE_CANCEL_PX || dy > PRESS_MOVE_CANCEL_PX) {
      clearTimeout(pressTimer.current)
      pressTimer.current = null
    }
  }

  function handlePressEnd() {
    clearTimeout(pressTimer.current)
    pressTimer.current = null
  }

  // Remember how far the list was scrolled when a listing opens, and put it
  // back exactly there when the listing closes (the list is rebuilt on close,
  // so it would otherwise start at the top).
  const listScrollRef = useRef(null)
  const savedListScroll = useRef(0)

  useLayoutEffect(() => {
    if (selectedListing) return
    const y = savedListScroll.current
    if (!y) return
    const apply = () => { if (listScrollRef.current) listScrollRef.current.scrollTop = y }
    apply()
    const r1 = requestAnimationFrame(apply)
    const r2 = setTimeout(apply, 120)
    return () => { cancelAnimationFrame(r1); clearTimeout(r2) }
  }, [selectedListing])

  function handleCardClick(listing) {
    if (longPressTriggered.current) {
      longPressTriggered.current = false
      return
    }
    savedListScroll.current = listScrollRef.current?.scrollTop || 0
    setSelectedListing(listing)
  }

  async function submitReport(reason) {
    const listing = reportTarget
    setReportTarget(null)
    if (!listing) return
    const { error } = await supabase.from('reports').insert({
      target_type: 'listing',
      target_id: listing.id,
      reporter_id: session.user.id,
      reason,
      context_preview: (listing.title || '').slice(0, 140) || null,
      context_author_id: listing.seller_id,
      // Full copy of what was reported, so a moderator can still see it
      // even if the seller edits or deletes the listing afterwards.
      content_snapshot: {
        title: listing.title || '',
        description: listing.description || '',
        price: listing.price ?? null,
        category: listing.category || null,
        images: getListingImages(listing),
      },
    })
    if (error) console.error('Error submitting report:', error.message)
    setReportedNotice(true)
  }

  const activeCatObj = CATEGORIES.find(c => c.id === activeCat) || CATEGORIES[0]

  const searchTokens = wordsOf(search)
  const serverResults = searching && searchInfo.server
  let filtered = (searching ? searchPool || [] : listings).filter(l => activeCat === 'all' || l.category === activeCat)
  if (searchTokens.length > 0 && !serverResults) {
    // Best matches first; ties keep the original (newest-first) order.
    filtered = filtered
      .map((l, i) => ({ l, i, score: listingSearchScore(l, searchTokens) }))
      .filter(x => x.score > 0)
      .sort((a, b) => b.score - a.score || a.i - b.i)
      .map(x => x.l)
  }

  const headerBg = isDark ? '#000000' : '#FFFFFF'
  const headerSubtitleColor = isDark ? 'rgba(255,255,255,0.55)' : 'var(--text-muted)'
  const filterInactiveBorder = isDark ? 'rgba(255,255,255,0.18)' : 'var(--app-border-soft)'
  const filterInactiveText = isDark ? 'rgba(255,255,255,0.55)' : 'var(--text-muted)'
  // Slightly darker than pure page background in light mode, so listing
  // cards visibly stand out against it. Left untouched in dark mode, where
  // the existing page/card contrast already works fine.
  const listingsAreaBg = isDark ? 'var(--page-bg)' : '#F5F4FA'

  if (selectedListing) {
    const l = selectedListing
    const images = getListingImages(l)
    const hasMultiple = images.length > 1

    // Optional WhatsApp shortcut: only when the seller saved a valid number,
    // and never on your own listing.
    const sellerWhatsApp = normalizeWhatsAppNumber(l.profiles?.whatsapp_number)
    const whatsappHref = sellerWhatsApp && l.seller_id !== session.user.id
      ? whatsappLink(sellerWhatsApp, `Hi, I'm interested in your "${l.title}" on PolyMart.`)
      : null

    return (
      <div className="app-scroll col-detail" style={{ height: '100%', overflowY: 'auto', touchAction: 'pan-y', background: 'var(--page-bg)', fontFamily: '-apple-system, BlinkMacSystemFont, sans-serif' }}>
        {/* Title on the left, "Back" as a plain text control on the right —
            no arrow icon. */}
        <div style={{
          padding: '16px 20px', background: 'var(--card-bg)', borderBottom: '1px solid var(--app-border)',
          display: 'flex', alignItems: 'center', gap: '12px', position: 'sticky', top: 0, zIndex: 10,
        }}>
          <button
            type="button" aria-label="Back"
            onClick={() => { setSelectedListing(null); setOpeningChat(false) }}
            style={{ background: 'none', border: 'none', padding: 4, cursor: 'pointer', color: 'var(--text-strong)', display: 'flex' }}
          >
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M19 12H5M11 18l-6-6 6-6" /></svg>
          </button>
          <span style={{ fontWeight: 700, fontSize: '15px', color: 'var(--text-strong)', flex: 1 }}>Listing details</span>
        </div>

        {l.hidden && (
          <div style={{
            padding: '9px 20px', background: 'rgba(239,68,68,0.12)', color: '#EF4444',
            fontSize: '12.5px', fontWeight: 700, textAlign: 'center',
          }}>
            Hidden from viewers until you review it
          </div>
        )}

        {/* Shared layoutId with the grid thumbnail below — this is what
            drives the zoom-in transition from card to full detail view.
            Tapping the image itself maximizes it; the arrows (when there's
            more than one photo) stop propagation so they navigate instead
            of triggering the maximize. */}
        <motion.div
          layoutId={`listing-visual-${l.id}`}
          transition={{ type: 'spring', stiffness: 260, damping: 28 }}
          onClick={() => images.length > 0 && setViewingImage(true)}
          style={{ width: '100%', aspectRatio: '4 / 3', maxHeight: '60vh', position: 'relative', overflow: 'hidden', background: 'var(--app-accent-soft)', cursor: images.length > 0 ? 'pointer' : 'default' }}
        >
          {images.length > 0 ? (
            <PhotoSwiper
              images={images} index={imageIndex} onIndexChange={setImageIndex} alt={l.title}
              scrollerRef={heroSwiper}
              imageStyle={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block' }}
            />
          ) : (
            <div style={{ width: '100%', height: '100%', background: 'var(--app-accent-soft)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Icon name={categoryIcon(l.category)} size={44} color="var(--app-accent)" />
            </div>
          )}

          {hasMultiple && imageIndex > 0 && (
            <div
              onClick={(e) => { e.stopPropagation(); slideTo(heroSwiper, imageIndex - 1) }}
              style={{
                position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)',
                width: '34px', height: '34px', borderRadius: '50%', background: 'rgba(0,0,0,0.45)',
                display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer',
              }}
            >
              <Icon name="chevronLeft" size={18} color="#fff" />
            </div>
          )}
          {hasMultiple && imageIndex < images.length - 1 && (
            <div
              onClick={(e) => { e.stopPropagation(); slideTo(heroSwiper, imageIndex + 1) }}
              style={{
                position: 'absolute', right: '10px', top: '50%', transform: 'translateY(-50%)',
                width: '34px', height: '34px', borderRadius: '50%', background: 'rgba(0,0,0,0.45)',
                display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer',
              }}
            >
              <Icon name="chevronRight" size={18} color="#fff" />
            </div>
          )}
          {hasMultiple && (
            <div style={{ position: 'absolute', bottom: '8px', left: '50%', transform: 'translateX(-50%)', display: 'flex', gap: '4px' }}>
              {images.map((_, i) => (
                <div key={i} style={{
                  width: '6px', height: '6px', borderRadius: '50%',
                  background: i === imageIndex ? '#fff' : 'rgba(255,255,255,0.45)',
                }} />
              ))}
            </div>
          )}
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.1, duration: 0.25 }}
          style={{ padding: '20px' }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', marginBottom: '6px' }}>
            <div style={{ fontSize: '24px', fontWeight: 900, color: 'var(--app-accent)' }}>
              ${Number(l.price).toFixed(2)}
            </div>
            {l.region && <RegionTag region={l.region} />}
          </div>
          <h2 style={{ margin: '0 0 12px', fontSize: '18px', fontWeight: 800, color: 'var(--text-strong)', textAlign: 'left', wordBreak: 'break-word', overflowWrap: 'break-word' }}>{l.title}</h2>

          {/* Seller row — avatar now opens the public profile card */}
          <div style={{ display: 'flex', gap: '10px', alignItems: 'center', marginBottom: '18px', textAlign: 'left' }}>
            <div
              onClick={() => setViewingProfileId(l.seller_id)}
              style={{
                width: '36px', height: '36px', borderRadius: '10px', overflow: 'hidden',
                background: 'var(--app-accent-soft)', color: 'var(--app-accent)', fontWeight: 700, fontSize: '13px',
                display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, cursor: 'pointer',
              }}
            >
              {l.profiles?.avatar_url ? (
                <img loading="lazy" decoding="async" src={l.profiles.avatar_url} alt={getDisplayName(l.profiles)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
              ) : (
                getDisplayName(l.profiles, 'S').split(' ').map(n => n[0]).slice(0, 2).join('')
              )}
            </div>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-strong)', display: 'flex', alignItems: 'center', gap: '4px', flexWrap: 'wrap', wordBreak: 'break-word' }}>
                {getDisplayName(l.profiles)}
                {l.profiles?.is_admin && <VerifiedBadge size={12} />}
              </div>
              <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', wordBreak: 'break-word' }}>{l.profiles?.department} · {timeAgo(l.created_at)}</div>
            </div>
          </div>

          {/* Description — left-aligned, wraps safely for long words/URLs */}
          {l.description && (
            <div style={{ marginBottom: '20px', textAlign: 'left' }}>
              <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', letterSpacing: '0.5px', marginBottom: '6px' }}>
                DESCRIPTION
              </div>
              <p style={{ margin: 0, fontSize: '14px', color: 'var(--text-body)', lineHeight: 1.6, wordBreak: 'break-word', overflowWrap: 'break-word' }}>{l.description}</p>
            </div>
          )}

          <button
            onClick={handleMessageSeller}
            disabled={openingChat}
            style={{
              width: '100%', padding: '15px', borderRadius: '14px', border: 'none',
              background: '#7c3aed', color: '#fff', fontWeight: 700, fontSize: '15px',
              cursor: openingChat ? 'default' : 'pointer', boxShadow: 'var(--shadow-accent)',
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px',
              opacity: openingChat ? 0.75 : 1,
            }}
          >
            <Icon name="comment" size={17} color="#fff" />
            {openingChat ? 'Opening chat...' : 'Message Seller'}
          </button>

          {/* WhatsApp option — only shown when the seller chose to add a number */}
          {whatsappHref && (
            <a
              href={whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              style={{
                width: '100%', marginTop: '10px', padding: '14px', borderRadius: '14px', boxSizing: 'border-box',
                border: 'none', background: '#0b7a3b', color: '#fff',
                fontWeight: 700, fontSize: '15px', textDecoration: 'none',
                display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px',
              }}
            >
              <Icon name="whatsapp" size={17} color="#fff" />
              Chat on WhatsApp
            </a>
          )}

          {l.seller_id === session.user.id && (
            <button
              onClick={() => setEditingListing(true)}
              style={{
                width: '100%', marginTop: '10px', padding: '13px', borderRadius: '14px',
                border: '1.5px solid var(--app-accent)', background: 'transparent', color: 'var(--app-accent)',
                fontWeight: 700, fontSize: '14px', cursor: 'pointer',
              }}
            >
              Edit listing
            </button>
          )}

          {(isFounder || l.seller_id === session.user.id) && (
            <button
              onClick={() => setConfirmDeleteListing(true)}
              style={{
                width: '100%', marginTop: '10px', padding: '13px', borderRadius: '14px',
                border: '1.5px solid #EF4444', background: 'transparent', color: '#EF4444',
                fontWeight: 700, fontSize: '14px', cursor: 'pointer',
              }}
            >
              {l.seller_id === session.user.id ? 'Delete listing' : 'Delete listing (admin)'}
            </button>
          )}
        </motion.div>

        {/* Fullscreen maximized image viewer */}
        <AnimatePresence>
          {viewingImage && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setViewingImage(false)}
              style={{
                position: 'fixed', inset: 0, zIndex: 300,
                background: 'rgba(10,10,14,0.97)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
              }}
            >
              <PhotoSwiper
                images={images} index={imageIndex} onIndexChange={setImageIndex} alt={l.title}
                scrollerRef={viewerSwiper}
                imageStyle={{ width: '100%', maxHeight: '100%', objectFit: 'contain' }}
                onImageClick={(e) => e.stopPropagation()}
              />

              {hasMultiple && imageIndex > 0 && (
                <div
                  onClick={(e) => { e.stopPropagation(); slideTo(viewerSwiper, imageIndex - 1) }}
                  style={{
                    position: 'absolute', left: '14px', top: '50%', transform: 'translateY(-50%)',
                    width: '40px', height: '40px', borderRadius: '50%',
                    background: 'rgba(255,255,255,0.15)', backdropFilter: 'blur(6px)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer',
                  }}
                >
                  <Icon name="chevronLeft" size={20} color="#fff" />
                </div>
              )}
              {hasMultiple && imageIndex < images.length - 1 && (
                <div
                  onClick={(e) => { e.stopPropagation(); slideTo(viewerSwiper, imageIndex + 1) }}
                  style={{
                    position: 'absolute', right: '14px', top: '50%', transform: 'translateY(-50%)',
                    width: '40px', height: '40px', borderRadius: '50%',
                    background: 'rgba(255,255,255,0.15)', backdropFilter: 'blur(6px)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer',
                  }}
                >
                  <Icon name="chevronRight" size={20} color="#fff" />
                </div>
              )}

              <div
                onClick={() => setViewingImage(false)}
                style={{
                  position: 'absolute', top: '16px', right: '16px',
                  width: '38px', height: '38px', borderRadius: '50%',
                  background: 'rgba(255,255,255,0.15)', backdropFilter: 'blur(6px)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer',
                }}
              >
                <Icon name="x" size={19} color="#fff" />
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {viewingProfileId && (
          <PublicProfileCard
            userId={viewingProfileId}
            session={session}
            onClose={() => setViewingProfileId(null)}
            onMessage={handleMessageFromProfile}
          />
        )}

        {editingListing && (
          <EditListingSheet
            listing={l}
            categories={CATEGORIES.filter(c => c.id !== 'all')}
            onSave={saveListing}
            onClose={() => setEditingListing(false)}
          />
        )}

        <AnimatePresence>
          {confirmDeleteListing && (
            <ConfirmSheet
              title="Delete this listing?"
              body="This permanently deletes the listing and its photos for everyone. This can't be undone."
              confirmLabel="Delete Listing"
              danger
              onConfirm={performDeleteListing}
              onCancel={() => setConfirmDeleteListing(false)}
            />
          )}
        </AnimatePresence>

        {createPortal(
      <AnimatePresence>
          {deleteFailedNotice && (
            <InfoSheet
              title="Couldn't delete"
              body="That listing couldn't be deleted. You may not have permission yet."
              onClose={() => setDeleteFailedNotice(false)}
            />
          )}
        </AnimatePresence>,
      document.body
      )}
      </div>
    )
  }

  return (
    <div style={{ position: 'relative', height: '100%', display: 'flex', flexDirection: 'column', overflow: 'hidden', background: 'var(--page-bg)', fontFamily: '-apple-system, BlinkMacSystemFont, sans-serif' }}>
      <div style={{
        padding: '18px 20px 14px',
        background: headerBg,
        position: 'relative', flexShrink: 0, zIndex: 120,
        textAlign: 'left',
      }}>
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
            PolyMart
        </h1>
        <p style={{ margin: '2px 0 0', fontSize: '11px', color: headerSubtitleColor, fontWeight: 600 }}>
            Buy & sell on campus
        </p>
      </div>
      
      {/* Floating Action Button */}
      <div
        onClick={openComposer}
        style={{
          // Pinned to the screen area (above the tab bar), on its own layer,
          // so it stays rock-steady while the list scrolls.
          position: 'absolute',
          right: '16px',
          bottom: '28px',
          transform: 'translateZ(0)', willChange: 'transform',
                fontFamily: '-apple-system, BlinkMacSystemFont, sans-serif',
          width: '54px', height: '54px', borderRadius: '50%',
          background: 'linear-gradient(135deg, #7C3AED 0%, #A855F7 55%, #EC4899 100%)', color: '#fff',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          boxShadow: '0 6px 20px rgba(124,58,237,0.45)',
          cursor: 'pointer', zIndex: 90,
        }}
      >
        <Icon name="plus" size={26} />
      </div>

      {/* Composer — bottom sheet with a gradient header. Photos first with a
          plain "Add photos" action, then title and price side by side, then
          description and category, with the List button pinned at the bottom. */}
      <AnimatePresence onExitComplete={resetComposerFields}>
        {showComposer && (
          <>
            <motion.div
              key="polymart-composer-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.28 }}
              onClick={closeComposer}
              style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 150 }}
            />

            <motion.div
              className="app-col"
              data-page="polymart"
              key="polymart-composer-panel"
              // Rises from the bottom like an iOS sheet: quick start, long soft
              // landing. Leaves a little faster than it arrived.
              initial={{ y: '100%' }}
              animate={{ y: 0, transition: { duration: 0.46, ease: [0.32, 0.72, 0, 1] } }}
              exit={{ y: '100%', transition: { duration: 0.32, ease: [0.4, 0, 0.6, 1] } }}
              style={{
                // Full screen: no floating sheet, nothing behind it to shift.
                position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, zIndex: 160,
                width: '100%', height: '100dvh',
                background: isDark ? '#000000' : 'var(--card-bg)',
                display: 'flex', flexDirection: 'column', overflow: 'hidden', willChange: 'transform',
              }}
            >
              <style>{`.pm-field:focus { border-color: var(--app-accent) !important; box-shadow: 0 0 0 3px var(--app-accent-soft); }`}</style>

              {/* Gradient header */}
              <div style={{
                position: 'relative', flexShrink: 0, overflow: 'hidden', padding: 'calc(20px + env(safe-area-inset-top, 0px)) 20px 18px',
                background: 'linear-gradient(135deg, #7C3AED 0%, #A855F7 55%, #EC4899 100%)',
              }}>
                <div style={{ position: 'absolute', right: '-30px', top: '-45px', width: '130px', height: '130px', borderRadius: '50%', background: 'rgba(255,255,255,0.13)' }} />
                <div style={{ position: 'absolute', right: '60px', bottom: '-55px', width: '100px', height: '100px', borderRadius: '50%', background: 'rgba(255,255,255,0.09)' }} />
                <div style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: '12px' }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <h2 style={{ margin: 0, fontSize: '22px', fontWeight: 800, color: '#fff' }}>List an item</h2>
                    <p style={{ margin: '4px 0 0', fontSize: '12.5px', color: 'rgba(255,255,255,0.88)' }}>
                      Add photos and details so buyers know what to expect
                    </p>
                  </div>
                  <div
                    onClick={closeComposer}
                    role="button"
                    aria-label="Close"
                    style={{
                      width: '34px', height: '34px', borderRadius: '50%', flexShrink: 0, cursor: 'pointer',
                      background: 'rgba(255,255,255,0.22)', display: 'flex', alignItems: 'center', justifyContent: 'center',
                    }}
                  >
                    <Icon name="x" size={17} color="#fff" />
                  </div>
                </div>
              </div>

              <div style={{ overflowY: 'auto', flex: 1, minHeight: 0, padding: '0 20px 12px', overscrollBehavior: 'contain' }}>
                {/* Photos */}
                <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', margin: '10px 0 6px' }}>
                  <span style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-strong)' }}>Photos</span>
                  <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-muted)' }}>
                    {imagePreviews.length}/{MAX_LISTING_IMAGES}
                  </span>
                </div>

                {imagePreviews.length === 0 ? (
                  <label
                    style={{
                      height: '76px', boxSizing: 'border-box', display: 'flex', flexDirection: 'column',
                      alignItems: 'center', justifyContent: 'center', gap: '4px', textAlign: 'center',
                      borderRadius: '16px', border: '1.5px dashed var(--app-accent)',
                      background: 'var(--app-accent-soft)', cursor: uploading ? 'default' : 'pointer',
                    }}
                  >
                    <div style={{
                      width: '32px', height: '32px', borderRadius: '50%',
                      background: 'linear-gradient(135deg, #7C3AED, #EC4899)',
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      boxShadow: '0 5px 12px rgba(124,58,237,0.4)',
                    }}>
                      <Icon name="camera" size={21} color="#fff" />
                    </div>
                    <div style={{ fontSize: '15.5px', fontWeight: 800, color: 'var(--app-accent)' }}>
                      {uploading ? 'Processing...' : 'Add photos'}
                    </div>
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      disabled={uploading}
                      onChange={handleImageSelect}
                      style={{ display: 'none' }}
                    />
                  </label>
                ) : (
                  <div style={{ display: 'flex', gap: '12px', padding: '8px 8px 2px 0', overflowX: 'auto' }}>
                    {imagePreviews.map((src, i) => (
                      <div key={`photo-${i}`} style={{ position: 'relative', width: '78px', height: '78px', flexShrink: 0 }}>
                        <img loading="lazy" decoding="async"
                          src={src}
                          alt={`Photo ${i + 1}`}
                          style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: '14px', display: 'block' }}
                        />
                        {i === 0 && (
                          <span style={{
                            position: 'absolute', left: '5px', bottom: '5px', padding: '1px 7px', borderRadius: '999px',
                            background: 'rgba(0,0,0,0.65)', color: '#fff', fontSize: '9.5px', fontWeight: 700,
                          }}>
                            Cover
                          </span>
                        )}
                        <div
                          onClick={() => removeImageAt(i)}
                          role="button"
                          aria-label={`Remove photo ${i + 1}`}
                          style={{
                            position: 'absolute', top: '-7px', right: '-7px', width: '22px', height: '22px',
                            borderRadius: '50%', background: '#EF4444', cursor: 'pointer', border: '2px solid var(--card-bg)',
                            boxSizing: 'border-box', display: 'flex', alignItems: 'center', justifyContent: 'center',
                          }}
                        >
                          <Icon name="x" size={11} color="#fff" />
                        </div>
                      </div>
                    ))}
                    {imagePreviews.length < MAX_LISTING_IMAGES && (
                      <label
                        aria-label="Add more photos"
                        style={{
                          width: '78px', height: '78px', flexShrink: 0, borderRadius: '14px', boxSizing: 'border-box',
                          border: '1.5px dashed var(--app-accent)', background: 'var(--app-accent-soft)',
                          display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '3px',
                          cursor: uploading ? 'default' : 'pointer',
                        }}
                      >
                        <Icon name="camera" size={18} color="var(--app-accent)" />
                        <span style={{ fontSize: '11px', fontWeight: 700, color: 'var(--app-accent)' }}>
                          {uploading ? '...' : 'Add more'}
                        </span>
                        <input
                          type="file"
                          accept="image/*"
                          multiple
                          disabled={uploading}
                          onChange={handleImageSelect}
                          style={{ display: 'none' }}
                        />
                      </label>
                    )}
                  </div>
                )}

                {/* Details */}
                <div style={{ display: 'flex', gap: '10px' }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <label style={composerLabel}>Title</label>
                    <input
                      className="pm-field"
                      value={title}
                      onChange={e => setTitle(e.target.value)}
                      placeholder="e.g. HP laptop"
                      style={composerInput}
                    />
                  </div>
                  <div style={{ width: '118px', flexShrink: 0 }}>
                    <label style={composerLabel}>Price</label>
                    <div style={{ position: 'relative' }}>
                      <span style={{
                        position: 'absolute', left: '14px', top: '50%', transform: 'translateY(-50%)',
                        fontSize: '16px', fontWeight: 700, color: 'var(--text-muted)', pointerEvents: 'none',
                      }}>
                        $
                      </span>
                      <input
                        className="pm-field"
                        value={price}
                        onChange={e => setPrice(e.target.value.replace(/[^0-9.]/g, ''))}
                        placeholder="0.00"
                        inputMode="decimal"
                        style={{ ...composerInput, paddingLeft: '28px' }}
                      />
                    </div>
                  </div>
                </div>

                <label style={composerLabel}>
                  Description <span style={{ fontWeight: 500, color: 'var(--text-muted)' }}>(optional)</span>
                </label>
                <textarea
                  className="pm-field"
                  value={description}
                  onChange={e => setDescription(e.target.value)}
                  placeholder="Condition, size, pickup location..."
                  rows={2}
                  style={{ ...composerInput, resize: 'none', fontFamily: 'inherit', lineHeight: 1.4 }}
                />

                {/* Category grid — fixed-height cells with the icon stacked
                    above the label, so every cell stays identical
                    regardless of label length. */}
                <label style={composerLabel}>Category</label>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px' }}>
                  {CATEGORIES.filter(c => c.id !== 'all').map(cat => {
                    const isSelected = category === cat.id
                    return (
                      <div
                        key={cat.id}
                        onClick={() => setCategory(cat.id)}
                        style={{
                          display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '2px',
                          height: '44px', borderRadius: '12px', fontSize: '11px', fontWeight: 600,
                          cursor: 'pointer', textAlign: 'center', boxSizing: 'border-box', padding: '0 4px',
                          background: isSelected ? 'linear-gradient(135deg, #7C3AED, #A855F7)' : 'var(--app-accent-soft)',
                          boxShadow: isSelected ? '0 4px 10px rgba(124,58,237,0.3)' : 'none',
                          color: isSelected ? '#fff' : 'var(--app-accent)',
                          border: isSelected ? '1.5px solid transparent' : '1.5px solid transparent',
                          transition: 'background 0.15s, box-shadow 0.15s',
                        }}
                      >
                        <Icon name={cat.icon} size={18} color={isSelected ? '#fff' : 'var(--app-accent)'} />
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '100%' }}>
                          {cat.label}
                        </span>
                      </div>
                    )
                  })}
                </div>

                {(
                  <div
                    onClick={() => setShareAll(v => !v)}
                    role="switch" aria-checked={shareAll} tabIndex={0}
                    onKeyDown={e => { if (e.key === 'Enter') setShareAll(v => !v) }}
                    style={{
                      display: 'flex', alignItems: 'center', gap: '12px', marginTop: '8px', padding: '7px 14px',
                      borderRadius: '14px', cursor: 'pointer',
                      border: shareAll ? '1.5px solid var(--app-accent)' : '1.5px solid var(--app-border-soft)',
                      background: shareAll ? 'var(--app-accent-soft)' : 'transparent',
                    }}
                  >
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-strong)' }}>Offer to all campuses</div>
                      <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '2px' }}>Students from every campus can find this listing</div>
                    </div>
                    <div style={{ width: '42px', height: '24px', borderRadius: '12px', flexShrink: 0, position: 'relative', background: shareAll ? '#7C3AED' : 'var(--app-border-soft)', transition: 'background 0.2s' }}>
                      <div style={{ position: 'absolute', top: '3px', left: shareAll ? '21px' : '3px', width: '18px', height: '18px', borderRadius: '50%', background: '#fff', transition: 'left 0.2s' }} />
                    </div>
                  </div>
                )}

                {errorMsg && (
                  <p style={{ color: 'var(--danger)', fontSize: '12.5px', margin: '14px 0 0', fontWeight: 600, wordBreak: 'break-word' }}>
                    {errorMsg}
                  </p>
                )}
              </div>

              {/* Pinned footer — the List button never scrolls out of reach */}
              <div style={{
                padding: '10px 20px calc(12px + env(safe-area-inset-bottom, 0px))',
                borderTop: '1px solid var(--app-border)', flexShrink: 0,
              }}>
                {(!title.trim() || !price) && !posting && !uploading && (
                  <p style={{ margin: '0 0 8px', textAlign: 'center', fontSize: '12px', color: 'var(--text-muted)' }}>
                    Add a title and price to list your item
                  </p>
                )}
                <button
                  onClick={handlePost}
                  disabled={posting || uploading || !title.trim() || !price}
                  style={{
                    width: '100%', padding: '13px', borderRadius: '14px', border: 'none',
                    background: (title.trim() && price) ? 'linear-gradient(135deg, #7C3AED, #A855F7)' : 'var(--app-border-soft)',
                    boxShadow: (title.trim() && price) ? '0 8px 20px rgba(124,58,237,0.35)' : 'none',
                    color: (title.trim() && price) ? '#fff' : 'var(--text-muted)',
                    fontWeight: 700, fontSize: '15px',
                    cursor: (title.trim() && price) ? 'pointer' : 'default',
                  }}
                >
                  {uploading ? 'Processing photos...' : posting ? 'Listing...' : 'List item'}
                </button>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* My Listings — floats in the middle of the screen */}
      <AnimatePresence>
        {showMyListings && (
          <MyListingsSheet
            onOpen={id => { setShowMyListings(false); openOwnListing(id) }}
            session={session}
            onClose={() => setShowMyListings(false)}
            onListingRemoved={handleListingSold}
          />
        )}
      </AnimatePresence>

      {/* Listings area — slightly darker background in light mode so cards
          stand out clearly from the page behind them. paddingTop accounts
          for the now-fixed header above it. Header/search/filters above
          this point always render for real — only the section below swaps
          between skeleton cards and actual listings. */}
      <div ref={listScrollRef} className="app-scroll" style={{ flex: 1, minHeight: 0, overflowY: 'auto', touchAction: 'pan-y', overscrollBehaviorY: 'contain', background: listingsAreaBg }}>

        <div style={{ padding: '12px 20px 4px' }}>
          {/* Search bar (65%) + My Listings button (remaining 35%) — the
              button's label is allowed to wrap onto two lines rather than
              overflow on narrower screens. */}
          <div style={{ display: 'flex', gap: '8px', marginBottom: '12px' }}>
            <input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search items..."
              style={{
                flex: '0 0 65%', width: '65%', padding: '11px 14px', borderRadius: '12px',
                border: '1.5px solid var(--app-border)', background: 'var(--input-bg)',
                fontSize: '13.5px', outline: 'none', boxSizing: 'border-box', color: 'var(--text-strong)',
              }}
            />
            <button
              onClick={() => setShowMyListings(true)}
              style={{
                flex: 1, minWidth: 0, padding: '0 6px', borderRadius: '12px', border: 'none',
                background: FILTER_PURPLE_EDGE, fontWeight: 700, fontSize: '11px',
                cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '4px',
                whiteSpace: 'normal', textAlign: 'center', lineHeight: 1.15, boxShadow: 'var(--shadow-accent)',
              }}
            >
              <Icon name="shoppingBag" size={12} color="#fff" style={{ flexShrink: 0 }} />
              <span style={{ overflowWrap: 'break-word', color: '#fff' }}>My Listings</span>
            </button>
          </div>

          {/* Row 2: one category button (with an arrow) that opens a scrolling
              list of every category, and the campus switch right next to it.
              Both sit on the left; the right side stays empty so My Listings
              above keeps its own space. Pointer events are stopped on the
              menu so opening or scrolling it is never mistaken for the page's
              swipe-to-change-tab gesture. */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
            <div style={{ position: 'relative', flexShrink: 0 }}>
              <button
                type="button"
                aria-haspopup="listbox"
                aria-expanded={showCatMenu}
                onClick={() => setShowCatMenu(v => !v)}
                style={{
                  display: 'flex', alignItems: 'center', gap: '6px',
                  padding: '7px 10px 7px 12px', borderRadius: '16px', fontSize: '12px', fontWeight: 700,
                  whiteSpace: 'nowrap', cursor: 'pointer',
                  border: `1.5px solid ${FILTER_PURPLE_EDGE}`,
                  background: FILTER_ACTIVE_BG, color: FILTER_ACTIVE_TEXT,
                }}
              >
                <Icon name={activeCatObj.icon} size={12} color={FILTER_ACTIVE_TEXT} />
                {activeCatObj.label}
                <svg
                  viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.6"
                  strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"
                  style={{ transform: showCatMenu ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s' }}
                >
                  <path d="M6 9l6 6 6-6" />
                </svg>
              </button>

              <AnimatePresence>
                {showCatMenu && (
                  <>
                    <motion.div
                      key="cat-menu-backdrop"
                      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                      transition={{ duration: 0.15 }}
                      onClick={() => setShowCatMenu(false)}
                      style={{ position: 'fixed', inset: 0, zIndex: 40 }}
                    />
                    <motion.div
                      key="cat-menu"
                      role="listbox"
                      initial={{ opacity: 0, y: -6, scale: 0.98 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -6, scale: 0.98 }}
                      transition={{ duration: 0.15 }}
                      onPointerDown={(e) => e.stopPropagation()}
                      onPointerMove={(e) => e.stopPropagation()}
                      onPointerUp={(e) => e.stopPropagation()}
                      style={{
                        position: 'absolute', top: 'calc(100% + 8px)', left: 0, zIndex: 41, minWidth: '200px',
                        maxHeight: '280px', overflowY: 'auto', padding: '6px', borderRadius: '16px',
                        background: isDark ? '#141414' : '#FFFFFF',
                        border: isDark ? '1px solid rgba(255,255,255,0.12)' : '1px solid var(--app-border)',
                        boxShadow: '0 12px 32px rgba(0,0,0,0.22)', touchAction: 'pan-y',
                      }}
                    >
                      {CATEGORIES.map(cat => {
                        const isActive = activeCat === cat.id
                        return (
                          <div
                            key={cat.id}
                            role="option"
                            aria-selected={isActive}
                            onClick={() => { setActiveCat(cat.id); setShowCatMenu(false) }}
                            style={{
                              display: 'flex', alignItems: 'center', gap: '10px', padding: '10px 12px',
                              borderRadius: '11px', cursor: 'pointer', fontSize: '13px',
                              fontWeight: isActive ? 700 : 500,
                              background: isActive ? FILTER_ACTIVE_BG : 'transparent',
                              color: isActive ? FILTER_ACTIVE_TEXT : (isDark ? 'rgba(255,255,255,0.8)' : 'var(--text-strong)'),
                            }}
                          >
                            <Icon name={cat.icon} size={14} color={isActive ? FILTER_ACTIVE_TEXT : filterInactiveText} />
                            <span style={{ flex: 1 }}>{cat.label}</span>
                            {isActive && (
                              <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                <path d="M5 12l5 5 9-10" />
                              </svg>
                            )}
                          </div>
                        )
                      })}
                    </motion.div>
                  </>
                )}
              </AnimatePresence>
            </div>

            <CampusSwitch value={scope} onChange={setScope} myLabel={myRegion || 'My campus'} isDark={isDark} />
          </div>
        </div>

        {loading ? (
          <ListingsGridSkeleton />
        ) : (
          <>
            {searchPending && filtered.length === 0 && (
              <p style={{ textAlign: 'center', color: 'var(--text-muted)', fontSize: '13px', padding: '40px 0' }}>Searching…</p>
            )}
            {!searchPending && filtered.length === 0 && (
              <div style={{ textAlign: 'center', padding: '80px 30px' }}>
                <Icon name="shoppingBag" size={40} color="var(--text-muted)" style={{ opacity: 0.35, marginBottom: '12px' }} />
                <p style={{ color: 'var(--text-muted)', fontSize: '14px' }}>{searching ? `No results for “${search.trim()}”. Try a different word.` : 'It’s quiet here for now. Got something to sell? Be the first to list it.'}</p>
              </div>
            )}

            <div style={{
              padding: '16px 20px', display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: '12px',
            }}>
              {filtered.map(l => {
                const thumb = getListingImages(l)[0]
                return (
                  <div
                    key={l.id}
                    onClick={() => handleCardClick(l)}
                    onMouseDown={(e) => handlePressStart(l, e)}
                    onMouseMove={handlePressMove}
                    onMouseUp={handlePressEnd}
                    onMouseLeave={handlePressEnd}
                    onTouchStart={(e) => handlePressStart(l, e)}
                    onTouchMove={handlePressMove}
                    onTouchEnd={handlePressEnd}
                    style={{
                      position: 'relative',
                      background: 'var(--card-bg)', borderRadius: '16px', overflow: 'hidden',
                      border: '1px solid var(--app-border)', cursor: 'pointer',
                      boxShadow: 'var(--shadow-card)',
                      textAlign: 'left', userSelect: 'none', WebkitUserSelect: 'none',
                    }}
                  >
                    {/* Shared layoutId with the detail page's hero image — this
                        drives the zoom-in transition on tap. */}
                    <motion.div layoutId={`listing-visual-${l.id}`} style={{ position: 'relative', width: '100%', height: '140px', overflow: 'hidden' }}>
                      {thumb ? (
                        <img loading="lazy" decoding="async"
                          src={thumb}
                          alt={l.title}
                          style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                          onError={(e) => {
                            e.target.style.display = 'none'
                            e.target.parentElement.querySelector('.fallback-icon')?.style.setProperty('display', 'flex')
                          }}
                        />
                      ) : null}
                      <div className="fallback-icon" style={{
                        width: '100%', height: '100%', background: 'var(--app-accent-soft)',
                        display: thumb ? 'none' : 'flex',
                        alignItems: 'center', justifyContent: 'center',
                        position: 'absolute', inset: 0,
                      }}>
                        <Icon name={categoryIcon(l.category)} size={28} color="var(--app-accent)" />
                      </div>
                    </motion.div>
                    {/* Photo count: only on listings with more than one picture */}
                    {getListingImages(l).length > 1 && (
                      <div style={{
                        position: 'absolute', top: '8px', right: '8px', pointerEvents: 'none',
                        display: 'flex', alignItems: 'center', gap: '4px',
                        padding: '3px 8px', borderRadius: '999px', background: 'rgba(15,10,30,0.62)',
                        color: '#fff', fontSize: '10.5px', fontWeight: 700, lineHeight: 1.2,
                        backdropFilter: 'blur(6px)', WebkitBackdropFilter: 'blur(6px)',
                      }}>
                        <svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <rect x="3" y="6" width="14" height="14" rx="2.5" /><path d="M7 3h12a2 2 0 0 1 2 2v12" />
                        </svg>
                        {getListingImages(l).length}
                      </div>
                    )}
                    {/* Region tag: only on listings from other campuses */}
                    {l.region && l.region !== myRegion && (
                      <div style={{ position: 'absolute', top: '8px', left: '8px', pointerEvents: 'none' }}>
                        <RegionTag region={l.region} onImage />
                      </div>
                    )}
                    <div style={{ padding: '7px 10px 8px' }}>
                      <div style={{
                        fontSize: '12.5px', fontWeight: 600, color: 'var(--text-strong)', lineHeight: 1.25,
                        overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', minHeight: '2.5em',
                      }}>
                        {l.title}
                      </div>
                      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: '6px', marginTop: '2px' }}>
                        <span style={{ fontSize: '13.5px', fontWeight: 800, color: 'var(--app-accent)', lineHeight: 1.2 }}>
                          ${Number(l.price).toFixed(2)}
                        </span>
                        <span style={{ fontSize: '10px', color: 'var(--text-muted)', flexShrink: 0, lineHeight: 1.2 }}>
                          {timeAgo(l.created_at)}
                        </span>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
            {searching && !searchPending && searchInfo.more && (
              <div style={{ textAlign: 'center', padding: '0 20px 20px' }}>
                <button onClick={loadMoreResults} disabled={loadingMore} style={{ padding: '10px 22px', borderRadius: 12, border: '1px solid var(--app-border-soft)', background: 'transparent', color: 'var(--app-accent)', fontWeight: 700, fontSize: 13 }}>
                  {loadingMore ? 'Loading…' : 'Show more'}
                </button>
              </div>
            )}
            {hasMore && !searching && (
              <div style={{ textAlign: 'center', padding: '0 20px 20px' }}>
                <button onClick={loadMore} disabled={loadingMore} style={{ padding: '10px 22px', borderRadius: 12, border: '1px solid var(--app-border-soft)', background: 'transparent', color: 'var(--app-accent)', fontWeight: 700, fontSize: 13 }}>
                  {loadingMore ? 'Loading…' : 'Load more'}
                </button>
              </div>
            )}
          </>
        )}

        <div style={{ height: '20px' }} />
      </div>

      <AnimatePresence>
        {reportTarget && (
          <ReportReasonsSheet
            onSelect={submitReport}
            onClose={() => setReportTarget(null)}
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

      <AnimatePresence>
        {unavailableNotice && (
          <InfoSheet
            title="Listing unavailable"
            body="This listing isn't available. It may have been deleted."
            onClose={() => setUnavailableNotice(false)}
          />
        )}
      </AnimatePresence>

      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Baloo+2:wght@700;800&display=swap');
      `}</style>
    </div>
  )
}

const composerInput = {
  width: '100%', padding: '9px 14px', borderRadius: '12px',
  border: '1.5px solid var(--app-border-soft)', background: 'var(--input-bg)',
  fontSize: '16px', color: 'var(--text-strong)', outline: 'none',
  boxSizing: 'border-box', display: 'block',
}

const composerLabel = {
  display: 'block', margin: '8px 0 4px', fontSize: '12.5px', fontWeight: 700, color: 'var(--text-strong)',
}

export default function PolyMartWithCrashScreen(props) {
  return <CrashScreen><PolyMart {...props} /></CrashScreen>
}
