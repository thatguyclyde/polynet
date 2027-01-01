import CrashScreen from './CrashScreen'
import { useReconnect } from './useReconnect'
import { useState, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { supabase } from './supabase'
import Icon from './Icon'
import { useBackClose } from './UseBackClose'
import CampusSwitch from './CampusSwitch'
import { cacheGet, cacheSet, isStale } from './screenCache'
import PublicProfileCard from './PublicProfileCard'
import { useTheme } from './ThemeContext'
import { getDisplayName } from './DisplayName'

const FUZZY_MIN_LENGTH = 4 // typo-tolerance only for words this long; shorter words must match exactly or by their start
const MAX_CHIPS = 3

// Filter chips above the Browse grid. Categories are derived from each
// skill's icon key, so skills people type themselves are filed automatically.
const CATEGORIES = ['All', 'Beauty', 'Tech', 'Creative', 'Food', 'Trades', 'Study', 'Services']
const CATEGORY_BY_ICON = {
  Beauty:   ['hand', 'nails', 'hair', 'comb', 'scissors', 'sparkle', 'eye', 'needle', 'shirt'],
  Tech:     ['phone', 'laptop', 'code', 'python', 'cpp', 'terminal', 'webpage', 'react', 'braces', 'database', 'chart'],
  Creative: ['palette', 'camera', 'film', 'music', 'party', 'share', 'pencil', 'brush', 'mic', 'layout'],
  Food:     ['chef', 'cake'],
  Trades:   ['flame', 'bolt', 'wrench', 'hammer', 'car', 'gear'],
  Study:    ['book', 'doc', 'pen', 'globe'],
  Services: ['dumbbell', 'bike', 'therapy'],
}
function categoryFor(icon) {
  return Object.keys(CATEGORY_BY_ICON).find(c => CATEGORY_BY_ICON[c].includes(icon)) || 'Other'
}

// The app's violet running into its pink. One gradient for every card.
const TILE_GRADIENT = 'linear-gradient(150deg, #7C3AED 0%, #A21CAF 55%, #EC4899 100%)'


// ── Popular skills ─────────────────────────────────────────────────────
// Practical hustles young people actually trade. These always show in the
// Browse grid (so it's never empty on day one); skills your users have
// really listed are merged in and float up by how many people offer them.
// `icon` is a key into SKILL_ICONS below; `alias` words help match what
// people type when they add their own skill (e.g. "plaiting" -> Braiding).
const PAGE_SIZE = 30

const POPULAR_SKILLS = [
  { name: 'Massaging',                icon: 'hand',     alias: ['massage', 'masseuse', 'masseur', 'spa', 'body rub'] },
  { name: 'Baking & Food Sales',      icon: 'cake',     alias: ['cooking', 'bake', 'baker', 'baking', 'cake', 'cupcake', 'pastry', 'scones', 'catering', 'cater', 'cook', 'chef', 'meals', 'food'] },
  { name: 'Braiding & Hair Styling',  icon: 'hair',     alias: ['braiding', 'hair styling', 'barbering', 'braid', 'plait', 'cornrow', 'weave', 'locs', 'dreadlock', 'hair', 'hairdress', 'salon', 'stylist', 'relax', 'barber', 'haircut', 'fade', 'shave'] },
  { name: 'Makeup',                   icon: 'sparkle',  alias: ['makeup artist', 'lashes & brows', 'makeup', 'make-up', 'mua', 'beauty', 'lash', 'brow', 'eyelash'] },
  { name: 'Nails',                    icon: 'nails',    alias: ['nail tech', 'nail', 'manicure', 'pedicure', 'acrylic'] },
  { name: 'Graphic Design',           icon: 'palette',  alias: ['graphic', 'logo', 'poster', 'flyer', 'branding', 'canva', 'photoshop'] },
  { name: 'Video Editing',            icon: 'film',     alias: ['video', 'editing', 'reels', 'premiere', 'capcut'] },
  { name: 'Photography',              icon: 'camera',   alias: ['photo', 'photographer', 'photoshoot'] },
  { name: 'Social Media Management', icon: 'share',    alias: ['social media', 'content creation', 'social', 'instagram', 'tiktok', 'content', 'marketing', 'community manag'] },
  { name: 'Website Development',      icon: 'code',     alias: ['web development', 'web', 'website', 'coding', 'developer', 'programming', 'app dev'] },
  { name: 'Phone Repair',             icon: 'phone',    alias: ['phone', 'screen repair', 'smartphone', 'cellphone'] },
  { name: 'Laptop Repair & Setup',    icon: 'laptop',   alias: ['laptop', 'computer', 'pc repair', 'windows install', 'software install'] },
  { name: 'Tailoring & Alterations',  icon: 'needle',   alias: ['tailoring', 'tailor', 'sewing', 'sew', 'seamstress', 'alterations', 'fashion'] },
  { name: 'Thrifting & Reselling',    icon: 'shirt',    alias: ['thrift & reselling', 'thrift', 'resell', 'reseller', 'clothes', 'sneakers'] },
  { name: 'CV & Application Writing', icon: 'pen',      alias: ['cv', 'resume', 'application', 'cover letter', 'writing', 'writer', 'essay', 'copywriting'] },
  { name: 'Deliveries',               icon: 'bike',     alias: ['delivery & errands', 'delivery', 'deliveries', 'errand', 'courier', 'runner'] },
  { name: 'Typing, Printing & Binding', icon: 'doc',    alias: ['assignment typing', 'typing', 'typist', 'assignment', 'print', 'printing', 'binding', 'bind', 'lamination', 'photocopy', 'proofread'] },
  { name: 'Car Wash & Detailing',     icon: 'car',      alias: ['car wash', 'carwash', 'detailing', 'valet'] },
  { name: 'DJ & MC Services',         icon: 'music',    alias: ['dj & music', 'mc & hosting', 'dj', 'mc', 'music', 'producer', 'beats', 'sound', 'host'] },
  { name: 'Event Decor',              icon: 'party',    alias: ['event planning', 'event', 'decor', 'decoration', 'planner', 'wedding', 'balloon'] },
]

// Tiny inline line-icons (24x24 grid, stroke only) so this screen has no
// dependency on which names Icon.jsx happens to support.
const SKILL_ICONS = {
  nails:    <><rect x="7" y="11" width="10" height="10" rx="2.5" /><path d="M9.5 11V8h5v3M11 8V3h2v5" /></>,
  hair:     <><path d="M9 3c0 3 6 3 6 6s-6 3-6 6 3 3 3 3" /><path d="M15 3c0 3-6 3-6 6s6 3 6 6-3 3-3 3" /><path d="M12 18v3M10 21l2-2 2 2" /></>,
  comb:     <><rect x="3" y="8" width="18" height="6" rx="1.5" /><path d="M6 14v4M9 14v4M12 14v4M15 14v4M18 14v4" /></>,
  scissors: <><circle cx="6" cy="6" r="2.5" /><circle cx="6" cy="18" r="2.5" /><path d="M8 7.5 20 18M8 16.5 20 6" /></>,
  sparkle:  <><path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z" /><path d="M19 16l.7 1.8L21.5 18.5l-1.8.7L19 21l-.7-1.8-1.8-.7 1.8-.7z" /></>,
  eye:      <><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></>,
  phone:    <><rect x="7" y="2.5" width="10" height="19" rx="2.5" /><path d="M11 18.5h2" /></>,
  laptop:   <><rect x="4" y="5" width="16" height="11" rx="1.5" /><path d="M2 20h20" /></>,
  palette:  <><path d="M12 3a9 9 0 1 0 0 18c1.5 0 2-1 1.5-2-.6-1.2.2-2.5 1.6-2.5H17a4 4 0 0 0 4-4C21 6.5 17 3 12 3z" /><circle cx="7.5" cy="11" r="1" /><circle cx="10" cy="7.5" r="1" /><circle cx="14.5" cy="7.5" r="1" /></>,
  camera:   <><path d="M4 8h3l1.5-2.5h7L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z" /><circle cx="12" cy="13" r="3.5" /></>,
  film:     <><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4" /></>,
  code:     <><path d="M8 7l-5 5 5 5" /><path d="M16 7l5 5-5 5" /><path d="M13.5 5l-3 14" /></>,
  book:     <><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21.5z" /><path d="M4 5.5v16" /><path d="M9 8h7" /></>,
  doc:      <><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5M9 13h6M9 17h6" /></>,
  chef:     <><path d="M7 14a4 4 0 0 1-.5-7.9A5 5 0 0 1 16.5 6 4 4 0 0 1 17 14z" /><path d="M7 14v6h10v-6M7 17h10" /></>,
  cake:     <><path d="M4 20h16v-6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2z" /><path d="M4 16c2 1.5 3.5 1.5 5 0s3-1.5 5 0 3.5 1.5 6 0" /><path d="M12 12V8M12 5.5v.5" /></>,
  needle:   <><path d="M20 4 8 16l-4 4" /><ellipse cx="17" cy="7" rx="1" ry="2.6" transform="rotate(45 17 7)" /><path d="M18 6c3-2 1-5-2-3s-9 3-10 7 5 3 5 6-3 4-6 3" /></>,
  shirt:    <><path d="M8 3L3 6l2.5 4L8 9v12h8V9l2.5 1L21 6l-5-3a4 4 0 0 1-8 0z" /></>,
  flame:    <><path d="M12 22c4 0 7-2.8 7-7 0-3-1.8-5-3.5-7-.5 1.5-1.5 2.5-2.5 3 .3-3-1-6-3-8-.5 3-3 5-4 7.5C4.5 12.5 5 22 12 22z" /></>,
  bolt:     <><path d="M13 2L4 14h7l-1 8 9-12h-7z" /></>,
  wrench:   <><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" /></>,
  hammer:   <><path d="M14 4l6 6-3 3-6-6z" /><path d="M12.5 8.5L4 17a2 2 0 0 0 3 3l8.5-8.5" /></>,
  car:      <><path d="M5 17H3v-5l2-5h14l2 5v5h-2" /><path d="M3 12h18M9.5 17h5" /><circle cx="7.5" cy="17" r="2" /><circle cx="16.5" cy="17" r="2" /></>,
  gear:     <><circle cx="12" cy="12" r="3" /><circle cx="12" cy="12" r="6.5" /><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M18.7 5.3l-2.1 2.1M7.4 16.6l-2.1 2.1" /></>,
  music:    <><path d="M9 18V6l11-2v12" /><circle cx="6.5" cy="18" r="2.5" /><circle cx="17.5" cy="16" r="2.5" /></>,
  party:    <><path d="M3 21l5-14 9 9z" /><path d="M14 4v2M19 7h2M18 12l2-1M10 3l1 1.5" /></>,
  share:    <><circle cx="6" cy="12" r="2.5" /><circle cx="18" cy="6" r="2.5" /><circle cx="18" cy="18" r="2.5" /><path d="M8.2 10.8l7.6-3.6M8.2 13.2l7.6 3.6" /></>,
  pen:      <><path d="M20.5 3.5C12 3.5 7 8 7 15l-3.5 5.5L9 17c7 0 11.5-5 11.5-13.5z" /><path d="M8 16l8-8" /></>,
  dumbbell: <><path d="M6.5 6.5v11M17.5 6.5v11M3.5 9v6M20.5 9v6M6.5 12h11" /></>,
  bike:     <><circle cx="6" cy="16" r="3.5" /><circle cx="18" cy="16" r="3.5" /><path d="M6 16l4-8h5l3 8M10 8H8M13 12h5" /></>,
  python:   <><g transform="translate(12 12) scale(1.15) translate(-12 -12)"><path d="M7 9V6a3 3 0 0 1 3-3h3a3 3 0 0 1 3 3v3.5a2 2 0 0 1-2 2H9.5A2.5 2.5 0 0 0 7 14v1" /><path d="M17 15v3a3 3 0 0 1-3 3h-3a3 3 0 0 1-3-3v-3.5a2 2 0 0 1 2-2h4.5A2.5 2.5 0 0 0 17 10V9" /><circle cx="10.5" cy="6" r=".6" /><circle cx="13.5" cy="18" r=".6" /></g></>,
  cpp:      <><path d="M13 8.7a6 6 0 1 0 0 6.6" /><path d="M17 10.7v2.6M15.7 12h2.6M21 10.7v2.6M19.7 12h2.6" /></>,
  terminal: <><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M7 10l3 2-3 2M12 15h5" /></>,
  webpage:  <><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M3 9h18" /><path d="M10 12.5l-2 2 2 2M14 12.5l2 2-2 2" /></>,
  react:    <><circle cx="12" cy="12" r="1.5" /><ellipse cx="12" cy="12" rx="10" ry="4" /><ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(60 12 12)" /><ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(120 12 12)" /></>,
  braces:   <><path d="M9 4c-2 0-3 1-3 3v2c0 1.5-1 2.5-2 3 1 .5 2 1.5 2 3v2c0 2 1 3 3 3" /><path d="M15 4c2 0 3 1 3 3v2c0 1.5 1 2.5 2 3-1 .5-2 1.5-2 3v2c0 2-1 3-3 3" /></>,
  database: <><ellipse cx="12" cy="6" rx="8" ry="3" /><path d="M4 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6" /><path d="M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6" /></>,
  pencil:   <><path d="M16 3l5 5L8 21H3v-5z" /><path d="M13 6l5 5" /></>,
  brush:    <><path d="M18.5 3.5a2.1 2.1 0 0 1 3 3L12 16l-3-3z" /><path d="M9 13c-2.5 0-4 1.5-4 4 0 1.5-1 2.5-2 3 3 1 7 .5 8-2 .5-1 .5-3-2-5z" /></>,
  therapy:  <><path d="M21 12a8 8 0 0 1-11.5 7.2L4 20l1-4.5A8 8 0 1 1 21 12z" /><path d="M12 15.5s-3.5-2-3.5-4.5a2 2 0 0 1 3.5-1.3 2 2 0 0 1 3.5 1.3c0 2.5-3.5 4.5-3.5 4.5z" /></>,
  chart:    <><path d="M3 3v18h18" /><path d="M7 16v-4M12 16V8M17 16v-7" /></>,
  globe:    <><circle cx="12" cy="12" r="9" /><path d="M3 12h18" /><path d="M12 3c2.5 2.5 3.5 5.5 3.5 9s-1 6.5-3.5 9c-2.5-2.5-3.5-5.5-3.5-9S9.5 5.5 12 3z" /></>,
  mic:      <><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3M9 21h6" /></>,
  hand:     <><path d="M8 13V6.5a1.5 1.5 0 0 1 3 0V11" /><path d="M11 11V4.5a1.5 1.5 0 0 1 3 0V11" /><path d="M14 11V6.5a1.5 1.5 0 0 1 3 0V14c0 4-2.5 7-6 7-2.5 0-4-1.2-5.5-3.5L3 13.5a1.5 1.5 0 0 1 2.5-1.5L8 14.5" /></>,
  layout:   <><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M3 9h18M9 9v11M12.5 13h5M12.5 16.5h3" /></>,
  star:     <><path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z" /></>,
}

function SkillGlyph({ icon, size = 34, stroke }) {
  return (
    <svg
      viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="#fff"
      strokeWidth={stroke || "1.7"} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"
      style={{ position: 'relative', filter: 'drop-shadow(0 2px 6px rgba(0,0,0,0.2))' }}
    >
      {SKILL_ICONS[icon] || SKILL_ICONS.star}
    </svg>
  )
}

// Keyword rules for skills people type themselves (anything not in the
// catalog above). Checked in order, first match wins, so keep specific
// rules (e.g. JavaScript) above broader ones (e.g. Java).
const ICON_RULES = [
  [/\bui\b|\bux\b|ui\/ux|user interface|product design|figma|prototyp/, 'layout'],
  [/weld|soldering metal/, 'flame'],
  [/electrician|electrical|wiring|solar|socket/, 'bolt'],
  [/plumb|mechanic(?!al draw)|motor repair|auto repair/, 'wrench'],
  [/carpent|woodwork|joinery|furniture|brick|block ?laying|masonry|construction|tiling|plaster/, 'hammer'],
  [/fabricat|fitting|turning|machining/, 'gear'],
  [/python|\bpy\b|django|flask|pandas/, 'python'],
  [/c\+\+|\bcpp\b|^c$|arduino|embedded/, 'cpp'],
  [/react|next\.?js|redux|vue|angular|svelte/, 'react'],
  [/javascript|\bjs\b|typescript|\bts\b|node|jquery|json/, 'braces'],
  [/html|css|sass|tailwind|bootstrap|front-?end/, 'webpage'],
  [/sql|database|mongo|supabase|firebase/, 'database'],
  [/\bjava\b|c#|csharp|php|bash|shell|linux|\bgo\b|golang|rust|kotlin|swift|programm|software|coding|backend|back-end/, 'terminal'],
  [/draw|sketch|illustrat|cartoon|anime|pencil/, 'pencil'],
  [/paint|\bart\b|artist|portrait|mural|calligraph|craft/, 'brush'],
  [/therap|counsel|psycholog|mental|wellness|mindful|life coach|mentor/, 'therapy'],
  [/excel|spreadsheet|data|account|bookkeep|statistic|financ|analytic/, 'chart'],
  [/language|translat|english|french|shona|ndebele|spanish|chinese|portuguese/, 'globe'],
  [/\bsing|vocal|podcast|voice|\brap(per)?\b|radio/, 'mic'],
]

// Pick the icon for any skill name: exact catalog match first, then the
// keyword rules above, then a loose match on the catalog's alias words, then
// a generic star.
function iconForSkill(name) {
  const lower = name.toLowerCase()
  const exact = POPULAR_SKILLS.find(p => p.name.toLowerCase() === lower)
  if (exact) return exact.icon
  const rule = ICON_RULES.find(([re]) => re.test(lower))
  if (rule) return rule[1]
  const loose = POPULAR_SKILLS.find(p => p.alias.some(a => lower.includes(a)))
  return loose ? loose.icon : 'star'
}

// Stable gradient per skill name, so a skill always keeps the same colour.
// Edit distance (insert / delete / swap-letters / replace), so "graphc" is 1
// away from "graphic" and "plaiting" is 1 away from "plaiting"/"plating".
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
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1)
      }
    }
  }
  return d[al][bl]
}

function wordsOf(text) {
  return text.toLowerCase().split(/[^a-z0-9+#]+/).filter(Boolean)
}

// How well one typed word matches a skill name, 0..1:
//  1    = the word starts a word in the skill ("graph" -> Graphic Design), or
//         (for 4+ letters) appears inside it
//  0.8  = a close misspelling of a word in it (1 slip for 4-7 letters, 2 for 8+)
//  0    = no real match. Scattered shared letters no longer count.
function tokenScore(token, words, fullLower) {
  if (words.some(w => w.startsWith(token))) return 1
  if (token.length >= 4 && fullLower.includes(token)) return 1
  if (token.length >= FUZZY_MIN_LENGTH) {
    const maxSlips = token.length >= 8 ? 2 : 1
    for (const w of words) {
      const d = Math.min(editDistance(token, w), editDistance(token, w.slice(0, token.length)))
      if (d <= maxSlips) return 0.8
    }
  }
  return 0
}

// The catalog tile a typed skill belongs under: only an exact name or alias.
// Anything else gets its own card.
export function tileFor(lower) {
  return POPULAR_SKILLS.find(p =>
    [p.name.toLowerCase(), ...p.alias].some(term => lower === term)
  )
}

function Avatar({ url, name, size = 46 }) {
  const initials = (name || 'S').split(' ').map(n => n[0]).slice(0, 2).join('')
  return (
    <div style={{
      width: size, height: size, borderRadius: '50%', overflow: 'hidden', flexShrink: 0,
      background: 'var(--app-accent-soft)', display: 'flex', alignItems: 'center', justifyContent: 'center',
    }}>
      {url ? (
        <img loading="lazy" decoding="async" src={url} alt={name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
      ) : (
        <span style={{ color: 'var(--app-accent)', fontWeight: 700, fontSize: size * 0.36 }}>{initials}</span>
      )}
    </div>
  )
}

// Up to three circles: people's photos (initials if none), then "+N".
function FaceStack({ faces, count }) {
  if (!faces?.length) return null
  const shown = faces.slice(0, count > 3 ? 2 : 3)
  const circle = {
    width: '25px', height: '25px', borderRadius: '50%', border: '2px solid #4C1D95', overflow: 'hidden',
    display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#2E1065', fontSize: '10px', fontWeight: 800,
  }
  return (
    <div style={{ display: 'flex', marginBottom: '7px' }}>
      {shown.map((p, i) => (
        <div key={i} style={{ ...circle, background: '#EDE9FE', marginLeft: i ? '-6px' : 0, position: 'relative' }}>
          {p.avatar_url
            ? <img loading="lazy" decoding="async" src={p.avatar_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            : (p.full_name || 'S').split(' ').map(n => n[0]).slice(0, 2).join('').toUpperCase()}
        </div>
      ))}
      {count > shown.length && (
        <div style={{ ...circle, background: '#C4B5FD', marginLeft: '-6px', position: 'relative' }}>+{count - shown.length}</div>
      )}
    </div>
  )
}

function SkillSearch({ session, onStartChat, onSkillOpenChange }) {
  const { isDark } = useTheme()
  // Last-loaded skills survive switching tabs (see screenCache.js): coming
  // back shows them instantly and only refreshes if they're over 30s old.
  const keyData = `${session.user.id}:skills:data`
  const keyScope = `${session.user.id}:skills:scope`
  const [init] = useState(() => ({ data: cacheGet(keyData)?.data || null, scope: cacheGet(keyScope)?.data || 'all' }))
  // Every distinct skill name on offer: [{ key, name, users }]
  const [names, setNames] = useState(init.data?.names ?? [])
  const [tileCounts, setTileCounts] = useState(init.data?.tileCounts ?? {})
  const [tileFaces, setTileFaces] = useState(init.data?.tileFaces || {})
  // The people found for the open search, one page at a time.
  const [found, setFound] = useState({ id: '', people: [], hasMore: false, error: false })
  const [loadingMore, setLoadingMore] = useState(false)
  const [searchRetry, setSearchRetry] = useState(0)
  const [loading, setLoading] = useState(!init.data)
  const [query, setQuery] = useState('')
  const [viewingProfileId, setViewingProfileId] = useState(null)
  const [activeCat, setActiveCat] = useState('All')
  const [sortBy, setSortBy] = useState('recs') // 'recs' (Recommended) | 'year-desc' | 'year-asc'
  const [myRegion, setMyRegion] = useState(init.data?.myRegion ?? null)
  const [campusScope, setCampusScope] = useState(init.scope) // 'all' campuses or 'mine'
  const [loadError, setLoadError] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)
  const scrollRef = useRef(null)
  // Where the skills grid was scrolled to when a skill was opened, so going
  // back puts it right there instead of at the top.
  const savedScrollRef = useRef(0)

  // One-time tip the first time this person opens Skills.
  const tipKey = `polynet_skills_tip_seen:${session.user.id}`
  const [showTip, setShowTip] = useState(false)
  useEffect(() => {
    let seen = false
    try { seen = localStorage.getItem(tipKey) === '1' } catch (e) { /* ignore */ }
    if (seen) return
    const t = setTimeout(() => setShowTip(true), 600)
    return () => clearTimeout(t)
  }, [tipKey])
  function dismissTip() {
    setShowTip(false)
    try { localStorage.setItem(tipKey, '1') } catch (e) { /* ignore */ }
  }
  useBackClose(showTip, dismissTip, 'skills-tip')

  // Back from a skill's results (or a typed search) returns to the skills grid.
  useBackClose(query.trim().length > 0, () => setQuery(''), 'skill-results')

  // Same colour logic PolyMart and Feed use, so this tab sits in the family.
  const headerBg = isDark ? '#000000' : '#FFFFFF'
  const headerSubtitleColor = isDark ? 'rgba(255,255,255,0.55)' : 'var(--text-muted)'
  const areaBg = isDark ? 'var(--page-bg)' : '#F5F4FA'

  useEffect(() => { cacheSet(keyScope, campusScope) }, [campusScope])

  // Load on arrival only if nothing is cached or it's over 30s old (then
  // quietly, keeping what's on screen); "retry" always goes to the network.
  // Only skill names and counts are downloaded; people are fetched per search.
  const loadedScope = useRef(init.data ? init.scope : null)
  useEffect(() => {
    const entry = cacheGet(keyData)
    const scopeChanged = loadedScope.current !== null && loadedScope.current !== campusScope
    if (reloadKey === 0 && !scopeChanged && entry && !isStale(entry)) return
    const hadCache = !!entry
    let cancelled = false
    async function load() {
      // On All campuses the names don't depend on the person's region, so
      // both can be asked for at once.
      const meReq = supabase.from('profiles').select('region').eq('id', session.user.id).maybeSingle()
      const allNamesReq = campusScope === 'all' ? supabase.rpc('skill_names', { p_region: null }) : null
      const [meRes, allNamesRes] = await Promise.all([meReq, allNamesReq])
      const region = meRes.data?.region || null
      const scopeRegion = campusScope === 'mine' ? region : null
      const namesRes = allNamesRes || await supabase.rpc('skill_names', { p_region: scopeRegion })
      const list = namesRes.data || []
      const groups = {}
      list.forEach(n => {
        const tile = tileFor(n.key)
        if (tile) (groups[tile.name] ||= []).push(n.key)
      })
      const countsRes = namesRes.error
        ? { data: {} }
        : await supabase.rpc('skill_group_counts', { p_groups: groups, p_region: scopeRegion })
      if (cancelled) return
      const error = namesRes.error || countsRes.error
      // A failed background refresh shouldn't wipe or break what's already showing.
      if (error && hadCache && !scopeChanged) return
      setMyRegion(region)
      if (error) { console.error('Error loading skills:', error.message); setLoadError(true) } else setLoadError(false)
      setNames(list)
      setTileCounts(countsRes.data || {})
      // Faces from another campus would be wrong while the new ones load.
      if (scopeChanged) setTileFaces({})
      setLoading(false)
      loadedScope.current = campusScope
      if (error) return

      // Faces are a bonus: the cards are already on screen, and if this
      // fails they simply stay without them.
      const faceGroups = { ...groups }
      list.forEach(n => { if (!tileFor(n.key)) faceGroups[n.name] = [n.key] })
      const facesRes = await supabase.rpc('skill_group_faces', { p_groups: faceGroups, p_region: scopeRegion })
      if (cancelled) return
      const faces = facesRes.data || (scopeChanged ? {} : entry?.data?.tileFaces || {})
      setTileFaces(faces)
      cacheSet(keyData, { names: list, tileCounts: countsRes.data || {}, tileFaces: faces, myRegion: region })
    }
    load()
    return () => { cancelled = true }
  }, [reloadKey, campusScope])

  // Browse grid: the popular catalog plus anything people have really
  // listed. Real skills are matched to a catalog entry by name or alias, so
  // "plaiting" counts toward Braiding instead of making a duplicate tile.
  // Cards are sorted by how many people offer each skill; ties keep the
  // catalog order listed above.
  const browseSkills = useMemo(() => {
    const tiles = POPULAR_SKILLS.map((p, i) => ({
      name: p.name, icon: p.icon, order: i, count: tileCounts[p.name] || 0,
    }))
    const extras = names
      .filter(n => !tileFor(n.key))
      .map(n => ({ name: n.name, icon: iconForSkill(n.name), order: 1000, count: n.users }))
    return [...tiles, ...extras]
      .sort((a, b) => b.count - a.count || a.order - b.order || a.name.localeCompare(b.name))
  }, [names, tileCounts])

  const trimmed = query.trim()

  // Tell App while a skill's results are showing, so the main tabs stop
  // reacting to sideways swipes and the person can just scroll through people.
  useEffect(() => {
    onSkillOpenChange?.(trimmed.length > 0)
    return () => onSkillOpenChange?.(false)
  }, [trimmed.length > 0])

  // Every time a skill is opened, the people list starts on Recommended again.
  useEffect(() => {
    if (!trimmed) setSortBy('recs')
  }, [trimmed === ''])

  const visibleSkills = useMemo(
    () => activeCat === 'All' ? browseSkills : browseSkills.filter(sk => categoryFor(sk.icon) === activeCat),
    [browseSkills, activeCat]
  )

  // Skills nobody offers yet stay tucked away, unless there is nothing else.
  const [showUnused, setShowUnused] = useState(false)
  const offered = visibleSkills.filter(sk => sk.count > 0)
  const unusedCount = visibleSkills.length - offered.length
  const canHide = offered.length > 0 && unusedCount > 0
  const gridSkills = canHide && !showUnused ? offered : visibleSkills

  // Every way of starting a search (tapping a card, typing) goes through
  // here, so the grid's scroll position is remembered either way.
  function updateQuery(next) {
    if (!query.trim() && next.trim() && scrollRef.current) {
      savedScrollRef.current = scrollRef.current.scrollTop
    }
    setQuery(next)
  }

  function openSkill(name) {
    updateQuery(name)
    // Start the results at the top, so the entrance animation is seen in full.
    scrollRef.current?.scrollTo({ top: 0 })
  }

  // Back to the grid: return to the spot it was left at. Tried a few times
  // because the grid's height settles for a moment as it fades back in.
  useLayoutEffect(() => {
    if (trimmed) return
    const target = savedScrollRef.current
    savedScrollRef.current = 0
    if (!target) return
    const restore = () => { if (scrollRef.current) scrollRef.current.scrollTop = target }
    restore()
    requestAnimationFrame(() => { restore(); requestAnimationFrame(restore) })
    const timers = [80, 220].map(ms => setTimeout(restore, ms))
    return () => timers.forEach(clearTimeout)
  }, [trimmed === ''])

  function retryLoad() {
    setLoadError(false)
    setLoading(true)
    setReloadKey(k => k + 1)
  }

  // Which listed skill names the search means, with a score each. Same
  // spelling-tolerant matching as before, run over names only.
  const matches = useMemo(() => {
    const out = {}
    if (!trimmed) return out
    const lower = trimmed.toLowerCase()
    const tokens = wordsOf(trimmed)
    if (tokens.length === 0) return out
    // If the query points at a catalog skill (a tapped tile, or an alias word
    // like "nails"), people who listed any of that skill's related words match too.
    const related = POPULAR_SKILLS.find(p =>
      p.name.toLowerCase() === lower || (lower.length >= 3 && p.alias.includes(lower))
    )
    const relatedTerms = related ? [related.name.toLowerCase(), ...related.alias] : []
    names.forEach(({ key }) => {
      const words = wordsOf(key)
      // Every typed word has to match something in this skill.
      const scores = tokens.map(t => tokenScore(t, words, key))
      let score = scores.every(v => v > 0) ? Math.min(...scores) : 0
      // Related catalog words: short ones ("dj", "mc", "cv") must be a whole word.
      if (score < 1 && relatedTerms.some(t => t.length <= 3 ? words.includes(t) : key.includes(t))) score = 1
      if (score > 0) out[key] = score
    })
    return out
  }, [trimmed, names])

  const scopeRegion = campusScope === 'mine' ? myRegion : null
  const searchId = trimmed ? JSON.stringify([matches, scopeRegion, sortBy, searchRetry]) : ''
  const latestSearch = useRef(searchId)
  latestSearch.current = searchId

  async function fetchPeople(offset) {
    const { data, error } = await supabase.rpc('search_skill_people', {
      p_matches: matches, p_region: scopeRegion, p_sort: sortBy,
      p_limit: PAGE_SIZE, p_offset: offset,
    })
    if (error) console.error('Error searching skills:', error.message)
    const people = (data || []).map(r => ({
      userId: r.user_id,
      name: getDisplayName(r),
      department: r.department || '',
      year: r.year || null,
      region: r.region || null,
      recs: r.recs || 0,
      avatar: r.avatar_url || null,
      skills: [...r.skills].sort((a, b) => b.score - a.score),
    }))
    return { people, hasMore: people.length === PAGE_SIZE, error: !!error }
  }

  // First page. The short delay avoids a request for every letter typed.
  useEffect(() => {
    if (!searchId) return
    if (Object.keys(matches).length === 0) {
      setFound({ id: searchId, people: [], hasMore: false, error: false })
      return
    }
    const t = setTimeout(async () => {
      const page = await fetchPeople(0)
      if (latestSearch.current === searchId) setFound({ id: searchId, ...page })
    }, 250)
    return () => clearTimeout(t)
  }, [searchId])

  // Back online: reload the cards, and the open results if there are any.
  useReconnect(async () => {
    setReloadKey(k => k + 1)
    if (!searchId || Object.keys(matches).length === 0) return
    const page = await fetchPeople(0)
    if (latestSearch.current === searchId && !page.error) setFound({ id: searchId, ...page })
  })

  // People whose name matches what was typed. Tied to the text and campus it
  // was fetched for, so an older answer is never shown under newer text.
  const nameId = trimmed.length >= 2 ? JSON.stringify([trimmed.toLowerCase(), scopeRegion]) : ''
  const [nameHits, setNameHits] = useState({ id: '', people: [] })
  useEffect(() => {
    if (!nameId) return
    let cancelled = false
    const t = setTimeout(async () => {
      const { data, error } = await supabase.rpc('search_people_by_name', { p_query: trimmed, p_region: scopeRegion })
      if (error) console.error('Error searching names:', error.message)
      if (!cancelled) setNameHits({ id: nameId, people: data || [] })
    }, 250)
    return () => { cancelled = true; clearTimeout(t) }
  }, [nameId])
  const people = nameHits.id === nameId ? nameHits.people : []
  const namesPending = !!nameId && nameHits.id !== nameId

  async function loadMore() {
    if (loadingMore) return
    setLoadingMore(true)
    const page = await fetchPeople(found.people.length)
    if (latestSearch.current === searchId && !page.error) {
      setFound(prev => ({ ...prev, people: [...prev.people, ...page.people], hasMore: page.hasMore }))
    }
    setLoadingMore(false)
  }

  const searching = !!trimmed && found.id !== searchId
  const searchFailed = !searching && found.error
  const results = searching ? [] : found.people

  function handleMessageUser({ id, name, avatar }) {
    // Name the skill being asked about: the card or skill that was opened,
    // otherwise (a typed search) this person's skill that matched it.
    const lower = trimmed.toLowerCase()
    const opened = POPULAR_SKILLS.find(p => p.name.toLowerCase() === lower)
      || names.find(n => n.name.toLowerCase() === lower)
    const matched = found.people.find(p => p.userId === id)?.skills.find(s => s.score > 0)
    const skill = opened?.name || matched?.name
    // Someone found by name alone is a normal message, not a service request.
    const byName = !skill && people.some(p => p.id === id)
    onStartChat?.({
      serviceTitle: skill ? `Service request: ${skill}` : byName ? null : 'Service request',
      listingId: null,
      listingTitle: null,
      sellerId: id,
      sellerName: name,
      sellerAvatar: avatar,
    })
  }

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', overflow: 'hidden', background: 'var(--page-bg)', fontFamily: '-apple-system, BlinkMacSystemFont, sans-serif' }}>
      {/* Fixed title block — same structure as PolyMart's and Feed's. */}
      <div style={{
        padding: '18px 20px 14px', background: headerBg,
        position: 'relative', flexShrink: 0, zIndex: 120, textAlign: 'left',
      }}>
        <h1 style={{
          margin: 0,
          fontFamily: "'Baloo 2', -apple-system, BlinkMacSystemFont, sans-serif",
          fontSize: '26px', fontWeight: 800, letterSpacing: '-0.4px', lineHeight: 1.35,
          background: 'linear-gradient(120deg, #7C3AED 0%, #A855F7 45%, #C084FC 100%)',
          WebkitBackgroundClip: 'text', backgroundClip: 'text',
          WebkitTextFillColor: 'transparent', color: 'transparent', display: 'inline-block',
        }}>
          Skills
        </h1>
        <p style={{ margin: '2px 0 0', fontSize: '11px', color: headerSubtitleColor, fontWeight: 600 }}>
          Find someone who can help
        </p>
      </div>

      <div style={{ padding: '10px 20px 8px', background: areaBg, flexShrink: 0, position: 'relative', zIndex: 110 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
        <div style={{ position: 'relative', flex: 1, minWidth: 0 }}>
          <div style={{ position: 'absolute', left: '13px', top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none', display: 'flex' }}>
            <Icon name="search" size={15} color="var(--text-muted)" />
          </div>
          <input
            value={query}
            onChange={e => updateQuery(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') e.target.blur() }}
            aria-label="Search skills or names"
            autoComplete="off"
            enterKeyHint="search"
            placeholder="Search a skill or name"
            className="skill-search-input"
            style={{
              width: '100%', padding: query ? '11px 38px 11px 36px' : '11px 10px 11px 36px', textOverflow: 'ellipsis', borderRadius: '12px',
              border: '1.5px solid var(--app-border)', background: 'var(--input-bg)',
              fontSize: '13.5px', outline: 'none', boxSizing: 'border-box', color: 'var(--text-strong)',
            }}
          />
          {query && (
            <div
              onClick={() => setQuery('')}
              aria-label="Clear search"
              style={{ position: 'absolute', right: '8px', top: '50%', transform: 'translateY(-50%)', cursor: 'pointer', display: 'flex', padding: '5px' }}
            >
              <Icon name="x" size={16} color="var(--text-muted)" />
            </div>
          )}
        </div>
        {/* Compact campus switch beside the search bar */}
        <CampusSwitch value={campusScope} onChange={setCampusScope} myLabel={myRegion || 'My campus'} isDark={isDark} />
        </div>
      </div>

      <div ref={scrollRef} className="app-scroll" style={{ flex: 1, minHeight: 0, overflowY: 'auto', touchAction: 'pan-y', overscrollBehaviorY: 'contain', background: areaBg, paddingBottom: '20px' }}>
        {loading ? (
          <div style={{ padding: '14px 20px', display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))', gap: '12px' }}>
            {[0, 1, 2, 3, 4, 5].map(i => (
              <div key={i} style={{
                height: '118px', borderRadius: '16px', background: 'var(--card-bg)',
                border: '1px solid var(--app-border)', animation: `skillSkelPulse 1.4s ease-in-out ${i * 0.1}s infinite`,
              }} />
            ))}
          </div>
        ) : loadError ? (
          <div style={{ textAlign: 'center', padding: '70px 30px' }}>
            <p style={{ color: 'var(--text-strong)', fontSize: '15px', fontWeight: 700, margin: 0 }}>Couldn’t load skills</p>
            <p style={{ color: 'var(--text-muted)', fontSize: '12.5px', margin: '6px 0 0' }}>Check your connection and try again.</p>
            <div
              role="button" tabIndex={0} onClick={retryLoad}
              onKeyDown={e => { if (e.key === 'Enter') retryLoad() }}
              style={{
                display: 'inline-block', marginTop: '16px', padding: '10px 22px', borderRadius: '999px',
                background: 'linear-gradient(135deg, #7C3AED, #A855F7)', color: '#fff',
                fontSize: '13px', fontWeight: 700, cursor: 'pointer',
              }}
            >
              Try again
            </div>
          </div>
        ) : !trimmed ? (
            <motion.div
              key="browse"
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.28, ease: [0.32, 0.72, 0, 1] }}
            >
              <div
                className="skill-cats"
                // Sideways drags here only scroll the chips; they never reach
                // the main tabs' swipe handler.
                onPointerDown={e => e.stopPropagation()}
                onTouchStart={e => e.stopPropagation()}
                style={{ display: 'flex', gap: '8px', overflowX: 'auto', padding: '12px 20px 12px', scrollbarWidth: 'none', touchAction: 'pan-x', overscrollBehaviorX: 'contain' }}
              >
                {CATEGORIES.map(c => {
                  const active = c === activeCat
                  return (
                    <div
                      key={c} role="button" tabIndex={0} onClick={() => setActiveCat(c)}
                      onKeyDown={e => { if (e.key === 'Enter') setActiveCat(c) }}
                      style={{
                        flexShrink: 0, padding: '7px 14px', borderRadius: '999px', fontSize: '12px', fontWeight: 700,
                        cursor: 'pointer',
                        border: active ? '1.5px solid transparent' : '1.5px solid var(--app-border)',
                        background: active ? 'linear-gradient(135deg, #7C3AED, #A855F7)' : 'var(--card-bg)',
                        color: active ? '#fff' : 'var(--text-strong)',
                      }}
                    >
                      {c}
                    </div>
                  )
                })}
              </div>
              <div style={{ padding: '0 20px 16px', display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))', gap: '12px' }}>
                {gridSkills.map(sk => (
                  <motion.div
                    key={sk.name}
                    whileTap={{ scale: 0.96, y: 1 }}
                    role="button"
                    tabIndex={0}
                    onClick={() => openSkill(sk.name)}
                    onKeyDown={e => { if (e.key === 'Enter') openSkill(sk.name) }}
                    style={{
                      position: 'relative', background: TILE_GRADIENT, borderRadius: '20px', overflow: 'hidden',
                      cursor: 'pointer', boxShadow: '0 6px 18px rgba(124,58,237,0.18)',
                      height: '150px',
                    }}
                  >
                    {/* The skill's icon, large and faint, bleeding off the corner */}
                    <div aria-hidden="true" style={{ position: 'absolute', right: '-40px', top: '-20px', opacity: 0.3, transform: 'rotate(14deg)' }}>
                      <SkillGlyph icon={sk.icon} size={162} stroke={1.3} />
                    </div>
                    <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg, rgba(0,0,0,0) 42%, rgba(0,0,0,0.45) 68%, rgba(0,0,0,0.65) 100%)' }} />
                    <div style={{ position: 'absolute', left: '13px', right: '13px', bottom: '12px', color: '#fff' }}>
                      {sk.count > 0 && <FaceStack faces={tileFaces[sk.name]} count={sk.count} />}
                      {/* Up to two lines, so longer names are never cut off */}
                      <div style={{ fontSize: '15px', fontWeight: 800, lineHeight: 1.15, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                        {sk.name}
                      </div>
                      <div style={{ fontSize: '11px', opacity: 0.78, marginTop: '4px' }}>
                        {sk.count === 0 ? 'Be the first' : sk.count === 1 ? '1 student' : `${sk.count} students`}
                      </div>
                    </div>
                  </motion.div>
                ))}
              </div>
              {canHide && (
                <button
                  onClick={() => setShowUnused(v => !v)}
                  aria-expanded={showUnused}
                  style={{
                    display: 'block', width: 'calc(100% - 40px)', margin: '0 20px 14px', padding: '11px',
                    borderRadius: '14px', border: '1px solid var(--app-border)', background: 'transparent',
                    color: 'var(--app-accent)', fontSize: '13px', fontWeight: 800, cursor: 'pointer',
                  }}
                >
                  {showUnused ? 'Fewer skills' : `More skills (${unusedCount})`}
                </button>
              )}
              <p style={{ margin: '0 20px 8px', textAlign: 'center', fontSize: '11.5px', color: 'var(--text-muted)', lineHeight: 1.5 }}>
                Got a skill of your own? Add it to your profile so people can find you.
              </p>
            </motion.div>
        ) : searching || searchFailed ? (
          <div style={{ textAlign: 'center', padding: '70px 30px' }}>
            <p style={{ color: 'var(--text-muted)', fontSize: '14px', margin: 0 }}>
              {searching ? 'Searching…' : 'Couldn’t search. Check your connection.'}
            </p>
            {searchFailed && (
              <p onClick={() => setSearchRetry(k => k + 1)} style={{ color: 'var(--app-accent)', fontSize: '13px', fontWeight: 700, cursor: 'pointer' }}>
                Try again
              </p>
            )}
          </div>
        ) : results.length === 0 && people.length === 0 && !namesPending ? (
          <motion.div
            key="empty"
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.32, ease: [0.32, 0.72, 0, 1] }}
            style={{ textAlign: 'center', padding: '70px 30px' }}
          >
            <Icon name="search" size={40} color="var(--text-muted)" style={{ opacity: 0.35, marginBottom: '12px' }} />
            <p style={{ color: 'var(--text-muted)', fontSize: '14px', margin: 0 }}>We couldn’t find that one yet. Try another word.</p>
            <p
              onClick={() => setQuery('')}
              style={{ color: 'var(--app-accent)', fontSize: '12.5px', fontWeight: 700, margin: '10px 0 0', cursor: 'pointer' }}
            >
              Browse all skills
            </p>
            <p style={{ color: 'var(--text-muted)', fontSize: '11.5px', margin: '22px 0 0', lineHeight: 1.5 }}>
              Got this skill? Add it to your profile so people can find you.
            </p>
          </motion.div>
        ) : (
          <motion.div
            key="results"
            initial={{ opacity: 0, y: 18, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.32, ease: [0.32, 0.72, 0, 1] }}
          >
            {/* One slim row: a round back button on the left, sort on the right */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 20px 12px' }}>
              <div
                role="button" tabIndex={0} aria-label="Back to all skills"
                onClick={() => setQuery('')}
                onKeyDown={e => { if (e.key === 'Enter') setQuery('') }}
                style={{
                  width: '36px', height: '36px', borderRadius: '50%', cursor: 'pointer', flexShrink: 0,
                  background: 'var(--card-bg)', border: '1px solid var(--app-border)', color: 'var(--text-strong)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                }}
              >
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M15 5l-7 7 7 7" />
                </svg>
              </div>
              {/* Nothing to sort when only a name matched */}
              {results.length > 0 && (
                <div
                  role="button" tabIndex={0}
                  aria-label="Change sort order"
                  onClick={() => setSortBy(v => v === 'recs' ? 'year-desc' : v === 'year-desc' ? 'year-asc' : 'recs')}
                  onKeyDown={e => { if (e.key === 'Enter') setSortBy(v => v === 'recs' ? 'year-desc' : v === 'year-desc' ? 'year-asc' : 'recs') }}
                  style={{
                    display: 'inline-flex', alignItems: 'center', gap: '6px',
                    padding: '8px 13px', borderRadius: '999px', cursor: 'pointer', flexShrink: 0,
                    background: sortBy === 'recs' ? 'var(--card-bg)' : 'var(--app-accent-soft)',
                    border: sortBy === 'recs' ? '1px solid var(--app-border)' : '1px solid transparent',
                    color: sortBy === 'recs' ? 'var(--text-strong)' : 'var(--app-accent)',
                    fontSize: '12px', fontWeight: 700,
                  }}
                >
                  <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M7 4v16M7 20l-3-3M7 20l3-3M17 20V4M17 4l-3 3M17 4l3 3" />
                  </svg>
                  {sortBy === 'recs' ? 'Recommended' : sortBy === 'year-desc' ? 'Highest year' : 'Lowest year'}
                </div>
              )}
            </div>

            <div style={{ padding: '0 20px 20px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {results.map((r, idx) => (
                <motion.div
                  key={r.userId}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  whileTap={{ scale: 0.985 }}
                  transition={{ duration: 0.2, delay: Math.min(idx * 0.03, 0.24) }}
                  onClick={() => setViewingProfileId(r.userId)}
                  style={{
                    display: 'flex', alignItems: 'center', gap: '14px', padding: '14px',
                    background: 'var(--card-bg)', borderRadius: '18px', cursor: 'pointer',
                    border: '1px solid var(--app-border)', boxShadow: 'var(--shadow-card)',
                  }}
                >
                  <Avatar url={r.avatar} name={r.name} size={54} />

                  <div style={{ flex: 1, minWidth: 0, textAlign: 'left' }}>
                    {/* Name, with the trust badge on its own line below */}
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: '3px' }}>
                      <span style={{
                        maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                        fontWeight: 800, fontSize: '15px', color: 'var(--text-strong)',
                      }}>
                        {r.name}
                      </span>
                      {r.recs > 0 && (
                        <span style={{ flexShrink: 0, display: 'inline-flex', alignItems: 'center', gap: '3px', whiteSpace: 'nowrap', color: '#16A34A', fontSize: '11px', fontWeight: 700 }}>
                          <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <path d="M12 3l8 3v6c0 4.5-3.2 8-8 9-4.8-1-8-4.5-8-9V6z" />
                            <path d="M8.5 12l2.5 2.5 4.5-5" />
                          </svg>
                          {r.recs} recommended
                        </span>
                      )}
                    </div>

                    {/* Year of study and campus; the course has its own line below */}
                    {(r.year || r.department || r.region) && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '5px', minWidth: 0 }}>
                        {r.year && (
                          <span style={{
                            flexShrink: 0, padding: '1px 8px', borderRadius: '6px', fontSize: '10.5px', fontWeight: 800,
                            background: 'var(--page-bg)', border: '1px solid var(--app-border-soft)', color: 'var(--text-strong)',
                          }}>
                            Year {r.year}
                          </span>
                        )}
                        {r.region && (
                          <span style={{
                            flexShrink: 0, display: 'inline-flex', alignItems: 'center', gap: '3px',
                            padding: '1px 8px 1px 6px', borderRadius: '6px', fontSize: '10.5px', fontWeight: 800,
                            background: 'var(--app-accent-soft)', color: 'var(--app-accent)',
                          }}>
                            <svg viewBox="0 0 24 24" width="10" height="10" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z" /><circle cx="12" cy="9.5" r="2.5" /></svg>
                            {r.region}
                          </span>
                        )}
                      </div>
                    )}

                    {r.department && (
                      <div style={{ marginTop: '5px', fontSize: '12px', color: 'var(--text-muted)' }}>{r.department}</div>
                    )}

                    {/* Skills, matched one highlighted */}
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px', marginTop: '10px' }}>
                      {r.skills.slice(0, MAX_CHIPS).map(sk => (
                        <span key={sk.name} style={{
                          padding: '3px 10px', borderRadius: '999px',
                          background: sk.score >= 1 ? 'var(--app-accent-soft)' : 'transparent',
                          border: sk.score >= 1 ? '1px solid transparent' : '1px solid var(--app-border)',
                          color: sk.score >= 1 ? 'var(--app-accent)' : 'var(--text-muted)',
                          fontSize: '11px', fontWeight: 700,
                        }}>
                          {sk.name}
                        </span>
                      ))}
                      {r.skills.length > MAX_CHIPS && (
                        <span style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', alignSelf: 'center' }}>
                          +{r.skills.length - MAX_CHIPS}
                        </span>
                      )}
                    </div>
                  </div>

                  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="var(--text-muted)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink: 0, opacity: 0.55 }}>
                    <path d="M9 5l7 7-7 7" />
                  </svg>
                </motion.div>
              ))}
              {found.hasMore && (
                <div
                  role="button" tabIndex={0} onClick={loadMore}
                  onKeyDown={e => { if (e.key === 'Enter') loadMore() }}
                  style={{ padding: '12px', textAlign: 'center', borderRadius: '14px', cursor: 'pointer', border: '1px solid var(--app-border)', background: 'var(--card-bg)', color: 'var(--app-accent)', fontSize: '13px', fontWeight: 700 }}
                >
                  {loadingMore ? 'Loading…' : 'Show more'}
                </div>
              )}
              {people.length > 0 && (
                <>
                  <div style={{ fontSize: '12px', fontWeight: 800, color: 'var(--text-muted)', textAlign: 'left' }}>People</div>
                  {people.map(p => (
                    <button
                      key={p.id}
                      onClick={() => setViewingProfileId(p.id)}
                      style={{
                        display: 'flex', alignItems: 'center', gap: '12px', width: '100%', padding: '10px 12px',
                        borderRadius: '16px', border: '1px solid var(--app-border)', background: 'var(--card-bg)',
                        textAlign: 'left', cursor: 'pointer', fontFamily: 'inherit',
                      }}
                    >
                      <Avatar url={p.avatar_url} name={getDisplayName(p)} size={40} />
                      <span style={{ flex: 1, minWidth: 0 }}>
                        <span style={{ display: 'block', fontSize: '14px', fontWeight: 800, color: 'var(--text-strong)' }}>{getDisplayName(p)}</span>
                        {p.region && <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{p.region}</span>}
                      </span>
                    </button>
                  ))}
                </>
              )}
            </div>
          </motion.div>
        )}
      </div>

      {viewingProfileId && (
        // Same wrapper Feed uses: touchAction 'none' stops a finger dragging
        // over the card (or its backdrop) from scrolling the page behind it.
        <div style={{ touchAction: 'none' }}>
          <PublicProfileCard
            userId={viewingProfileId}
            session={session}
            onClose={() => setViewingProfileId(null)}
            onMessage={handleMessageUser}
            allowRecommend
          />
        </div>
      )}

      <AnimatePresence>
        {showTip && (
          <motion.div
            key="skills-tip"
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            transition={{ duration: 0.25 }}
            onClick={dismissTip}
            style={{
              position: 'fixed', inset: 0, zIndex: 400, background: 'rgba(0,0,0,0.55)',
              display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '24px', touchAction: 'none',
            }}
          >
            <motion.div
              initial={{ opacity: 0, y: 24, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 16, scale: 0.97 }}
              transition={{ duration: 0.34, ease: [0.32, 0.72, 0, 1] }}
              onClick={e => e.stopPropagation()}
              role="dialog" aria-label="Add your skills"
              style={{
                width: '100%', maxWidth: '340px', background: 'var(--card-bg)', borderRadius: '24px',
                border: '1px solid var(--app-border)', padding: '26px 22px 20px', textAlign: 'center',
                boxShadow: '0 20px 50px rgba(0,0,0,0.35)',
              }}
            >
              <div style={{
                width: '56px', height: '56px', borderRadius: '50%', margin: '0 auto 14px',
                background: 'linear-gradient(135deg, #7C3AED, #A855F7)', display: 'flex', alignItems: 'center', justifyContent: 'center',
              }}>
                <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M12 5v14M5 12h14" />
                </svg>
              </div>
              <h2 style={{ margin: 0, fontSize: '18px', fontWeight: 800, color: 'var(--text-strong)' }}>Add your own skills</h2>
              <p style={{ margin: '8px 0 0', fontSize: '13.5px', lineHeight: 1.55, color: 'var(--text-muted)' }}>
                Got something people would pay for or ask help with? Add it to your profile and other students can find and message you.
              </p>
              <div
                role="button" tabIndex={0} onClick={dismissTip}
                onKeyDown={e => { if (e.key === 'Enter') dismissTip() }}
                style={{
                  marginTop: '18px', padding: '12px', borderRadius: '14px', cursor: 'pointer',
                  background: 'linear-gradient(135deg, #7C3AED, #A855F7)', color: '#fff', fontSize: '14px', fontWeight: 700,
                }}
              >
                Got it
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Baloo+2:wght@700;800&display=swap');
        .skill-cats::-webkit-scrollbar { display: none; }
        .skill-search-input::placeholder { font-size: 12px; white-space: nowrap; }
        @keyframes skillSkelPulse {
          0%, 100% { opacity: 0.55; }
          50% { opacity: 1; }
        }
      `}</style>
    </div>
  )
}

export default function SkillSearchWithCrashScreen(props) {
  return <CrashScreen><SkillSearch {...props} /></CrashScreen>
}
