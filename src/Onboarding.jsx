import CrashScreen from './CrashScreen'
import { skillMatches, uniqueSkills, MAX_SKILLS } from './skillNames'
import { useState, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { supabase } from './supabase'
import { compressImage } from './image'
import Icon from './Icon'
import { useBackClose } from './UseBackClose'
import { normalizeWhatsAppNumber } from './whatsapp'

const DEPARTMENTS = [
  'Accountancy',
  'Administration',
  'Applied Biological Technology',
  'Applied Chemical Technology',
  'Architectural Technology',
  'Art and Design',
  'Auto Electrics',
  'Automotive Engineering',
  'Bakery Studies',
  'Baking Technology and Management',
  'Banking and Finance',
  'Beauty Therapy',
  'Brick and Block Laying',
  'Broadcast Journalism',
  'Carpentry and Joinery',
  'Cartography',
  'Chemical Engineering',
  'Chemical Technology',
  'Civil Engineering',
  'Computer Systems',
  'Construction Technology',
  'Culinary Arts',
  'Design for Print',
  'Diesel Plant Fitting',
  'Draughting and Design Technology',
  'Electric Communication Systems',
  'Electrical Power',
  'Fabrication Engineering',
  'Fine Art',
  'Food Science',
  'Further Education',
  'Hairdressing',
  'Health Information Management',
  'Health Service Management',
  'Horticulture',
  'Human Resources Management',
  'Industrial Clothing Design and Construction',
  'Information Technology',
  'Instrumentation & Control Systems',
  'Library and Information Science',
  'Machine Shop',
  'Marketing Management',
  'Mass Communication',
  'Mechanical Engineering',
  'Metallurgical Assaying',
  'Microwave & Satellite Systems',
  'Mobile & Satellite Systems',
  'Motor Cycle',
  'Motor Mechanics',
  'Motor Vehicle Body Repairs',
  'Office Management',
  'Painting & Decoration',
  'Payroll Management',
  'Pensions and Investment Management',
  'Pharmaceutical Technology',
  'Plant Engineering',
  'Plastics & Rubber Technology',
  'Plastics Technology',
  'Plumbing & Drain Laying',
  'Precision',
  'Print Journalism',
  'Printing and Photography',
  'Production Engineering',
  'Professional Cookery',
  'Purchasing and Supply Management',
  'Quantity Surveying',
  'Records and Information Management',
  'Refrigeration and Air Conditioning',
  'Science Technology/Lab Technology',
  'Surveying and Geomatics',
  'Tourism and Hospitality',
  'Transport Management',
  'Trainer\'s Certificate',
  'Urban and Regional Planning',
  'Valuation and Estate Management',
  'Vehicle Body Building',
  'Water Engineering',
]

// Everyday skills students actually trade. Names match the Skills tab catalog
// (SkillSearch.jsx) so people who pick them land on the right tile. The first
// rows are the most common, since only the top of the list is seen at first.
const SUGGESTED_SKILLS = [
  // Beauty & hair
  'Braiding', 'Nail Tech', 'Hair Styling', 'Barbering', 'Makeup Artist', 'Lashes & Brows',
  // Fashion
  'Tailoring', 'Thrift & Reselling', 'Crocheting', 'Beadwork',
  // Food
  'Baking', 'Catering', 'Cooking', 'Juice & Snacks',
  // Repairs & trades
  'Phone Repair', 'Laptop Repair', 'Welding', 'Electrical Work', 'Plumbing', 'Carpentry',
  'Bricklaying', 'Painting & Decorating', 'Mechanic', 'Car Wash & Detailing',
  // Creative & events
  'Graphic Design', 'Photography', 'Video Editing', 'DJ & Music', 'Singing', 'Dancing',
  'Poetry', 'Event Planning', 'MC & Hosting', 'Decor',
  // Sport & fitness
  'Football', 'Football Coaching', 'Netball', 'Fitness Coaching',
  // Study & office
  'Tutoring', 'Assignment Typing', 'Writing', 'Translation', 'Microsoft Excel', 'Bookkeeping',
  // Online & tech
  'Social Media', 'Content Creation', 'Web Development', 'Python', 'UI/UX Design',
  // Other
  'Delivery & Errands', 'Gardening', 'Public Speaking',
]

const WHATSAPP_GREEN = '#25D366'

// TODO: replace with your real PolyNet contact/support email address.

// Campuses students can pick from. A student only sees posts and listings from
// their own campus, so there is deliberately no "Other". Edit this list if a
// campus is added.
const REGIONS = ['Bulawayo', 'Gweru', 'Gwanda', 'Harare', 'Kwekwe', 'Marondera', 'Masvingo', 'Mutare']

const BRAND_GRADIENT = 'linear-gradient(135deg, #7C3AED 0%, #A855F7 55%, #EC4899 100%)'

const s = {
  // Fixed to the screen so the header stays on top and the button stays at
  // the bottom, always visible without scrolling.
  page: {
    position: 'fixed', inset: 0, display: 'flex', flexDirection: 'column',
    background: 'var(--page-bg)', fontFamily: '-apple-system, BlinkMacSystemFont, sans-serif',
  },
  header: {
    position: 'relative', flexShrink: 0, overflow: 'hidden',
    padding: 'calc(env(safe-area-inset-top, 0px) + 16px) 20px 32px',
    background: BRAND_GRADIENT,
  },
  headerRow: { position: 'relative', display: 'flex', alignItems: 'center', gap: '12px' },
  backBtn: {
    width: '34px', height: '34px', borderRadius: '50%', border: 'none', flexShrink: 0, cursor: 'pointer',
    background: 'rgba(255,255,255,0.22)', display: 'flex', alignItems: 'center', justifyContent: 'center',
  },
  progressRow: { display: 'flex', gap: '6px', flex: 1 },
  bar: (active) => ({
    flex: 1, height: '5px', borderRadius: '3px',
    background: active ? '#fff' : 'rgba(255,255,255,0.3)', transition: 'background 0.4s',
  }),
  stepText: { color: 'rgba(255,255,255,0.9)', fontSize: '12px', fontWeight: 700, flexShrink: 0 },
  title: { position: 'relative', color: '#fff', fontSize: '24px', fontWeight: 800, margin: '16px 0 3px' },
  sub: { position: 'relative', color: 'rgba(255,255,255,0.88)', fontSize: '13px', margin: 0 },
  body: {
    position: 'relative', flex: 1, minHeight: 0, marginTop: '-18px', borderRadius: '22px 22px 0 0',
    background: 'var(--page-bg)', padding: '6px 20px 0', overflowY: 'auto',
    display: 'flex', flexDirection: 'column',
  },
  footer: {
    flexShrink: 0, padding: '10px 20px calc(14px + env(safe-area-inset-bottom, 0px))',
    background: 'var(--page-bg)', borderTop: '1px solid var(--app-border)',
  },
  label: {
    display: 'block', color: 'var(--text-muted)', fontSize: '11px', fontWeight: 700, letterSpacing: '1px',
    textTransform: 'uppercase', margin: '16px 0 7px',
  },
  input: {
    width: '100%', padding: '12px 14px', borderRadius: '13px', boxSizing: 'border-box',
    border: '1.5px solid var(--app-border-soft)', background: 'var(--input-bg)', color: 'var(--text-strong)',
    fontSize: '16px', outline: 'none',
  },
  regionBtn: (on) => ({
    height: '36px', borderRadius: '11px', fontSize: '12.5px', fontWeight: 700, cursor: 'pointer', padding: 0,
    border: on ? '1.5px solid transparent' : '1.5px solid var(--app-border-soft)',
    background: on ? BRAND_GRADIENT : 'var(--input-bg)',
    color: on ? '#fff' : 'var(--text-body)',
    boxShadow: on ? '0 4px 10px rgba(124,58,237,0.3)' : 'none', transition: 'all 0.15s',
  }),
  yBtn: (on) => ({
    flex: 1, height: '42px', borderRadius: '12px', fontSize: '16px', fontWeight: 800, cursor: 'pointer',
    border: on ? '1.5px solid transparent' : '1.5px solid var(--app-border-soft)',
    background: on ? BRAND_GRADIENT : 'var(--input-bg)',
    color: on ? '#fff' : 'var(--text-muted)',
    boxShadow: on ? '0 4px 10px rgba(124,58,237,0.3)' : 'none', transition: 'all 0.15s',
  }),
  nextBtn: {
    width: '100%', padding: '15px', borderRadius: '15px', border: 'none', cursor: 'pointer',
    background: BRAND_GRADIENT, color: '#fff', fontWeight: 700, fontSize: '16px',
    boxShadow: '0 8px 20px rgba(124,58,237,0.35)',
    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px',
  },
  error: { color: 'var(--danger)', fontSize: '12.5px', fontWeight: 600, margin: '0 0 8px', textAlign: 'center' },
  skillPill: {
    display: 'inline-flex', alignItems: 'center', gap: '6px', background: 'var(--app-accent-soft)',
    border: '1px solid var(--app-border-soft)', borderRadius: '20px', padding: '5px 12px', margin: '3px',
  },
  skillChip: {
    display: 'inline-block', background: 'var(--input-bg)', border: '1.5px solid var(--app-border-soft)',
    borderRadius: '20px', padding: '7px 14px', color: 'var(--text-muted)', fontSize: '13px',
    cursor: 'pointer', margin: '3px',
  },
  customChip: {
    padding: '11px 14px', background: 'var(--input-bg)', border: '1.5px dashed var(--app-accent)',
    borderRadius: '12px', color: 'var(--app-accent)', fontSize: '13px', fontWeight: 600, cursor: 'pointer',
    marginTop: '10px',
  },
}

// Header band shared by both steps: progress, step number, title.
function Header({ step, title, sub, onBack }) {
  return (
    <div style={s.header}>
      <div style={{ position: 'absolute', right: '-34px', top: '-50px', width: '150px', height: '150px', borderRadius: '50%', background: 'rgba(255,255,255,0.13)' }} />
      <div style={{ position: 'absolute', right: '70px', bottom: '-60px', width: '110px', height: '110px', borderRadius: '50%', background: 'rgba(255,255,255,0.09)' }} />
      <div style={s.headerRow}>
        {onBack && (
          <button onClick={onBack} aria-label="Back" style={s.backBtn}>
            <Icon name="arrowLeft" size={18} color="#fff" />
          </button>
        )}
        <div style={s.progressRow}>
          <div style={s.bar(step >= 1)} />
          <div style={s.bar(step >= 2)} />
          <div style={s.bar(step >= 3)} />
        </div>
        <span style={s.stepText}>{step} of 3</span>
      </div>
      <h2 style={s.title}>{title}</h2>
      <p style={s.sub}>{sub}</p>
    </div>
  )
}

// Small circular photo picker with a clear "Add photo" caption.
function AvatarPicker({ preview, onSelect }) {
  return (
    <label style={{ cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '5px', flexShrink: 0 }}>
      <div style={{ position: 'relative' }}>
        <div style={{
          width: '68px', height: '68px', borderRadius: '50%', overflow: 'hidden',
          background: 'var(--app-accent-soft)', display: 'flex', alignItems: 'center', justifyContent: 'center',
          border: '2px solid var(--app-border-soft)',
        }}>
          {preview ? (
            <img loading="lazy" decoding="async" src={preview} alt="avatar" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
          ) : (
            <Icon name="user" size={28} color="var(--app-accent)" />
          )}
        </div>
        <div style={{
          position: 'absolute', right: '-2px', bottom: '-2px', width: '24px', height: '24px', borderRadius: '50%',
          background: BRAND_GRADIENT, color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center',
          border: '2px solid var(--page-bg)',
        }}>
          <Icon name="camera" size={12} />
        </div>
      </div>
      <span style={{ fontSize: '11px', fontWeight: 700, color: 'var(--app-accent)' }}>
        {preview ? 'Change' : 'Add photo'}
      </span>
      <input type="file" accept="image/*" onChange={onSelect} style={{ display: 'none' }} />
    </label>
  )
}

function StepProfile({ session, onNext, onBack }) {
  const [fullName, setFullName] = useState('')
  const [region, setRegion] = useState('')
  const [department, setDepartment] = useState('')
  const [deptSearch, setDeptSearch] = useState('')
  const [showDept, setShowDept] = useState(false)
  const [year, setYear] = useState(null)
  const [avatarFile, setAvatarFile] = useState(null)
  const [avatarPreview, setAvatarPreview] = useState(null)
  const [uploading, setUploading] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  // Phone back button closes the department picker first.
  useBackClose(showDept, () => { setShowDept(false); setDeptSearch('') }, 'onboarding-dept')

  const filtered = DEPARTMENTS.filter(d =>
    d.toLowerCase().includes(deptSearch.toLowerCase())
  )

  async function handleAvatarSelect(e) {
    const file = e.target.files[0]
    if (!file) return
    setError('')
    setUploading(true)
    try {
      const compressed = await compressImage(file)
      setAvatarFile(compressed)
      setAvatarPreview(URL.createObjectURL(compressed))
    } catch {
      setError('Could not process that image. Try a different one.')
    }
    setUploading(false)
  }

  async function handleNext() {
    if (!fullName.trim()) return setError('Please enter your full name')
    if (!region) return setError('Please choose your campus city')
    if (!department) return setError('Please select your department')
    if (!year) return setError('Please select your year of study')
    setLoading(true)
    setError('')

    let avatarUrl = null
    if (avatarFile) {
      // Fixed path per user (not timestamped) so re-uploading overwrites the
      // same object instead of leaving old files behind as dead storage.
      const fileName = `${session.user.id}/avatar.webp`
      const { error: uploadErr } = await supabase.storage.from('avatars').upload(fileName, avatarFile, { contentType: 'image/webp', upsert: true })
      if (uploadErr) {
        setError(`Avatar upload failed: ${uploadErr.message}`)
        setLoading(false)
        return
      }
      const { data: urlData } = supabase.storage.from('avatars').getPublicUrl(fileName)
      avatarUrl = `${urlData.publicUrl}?v=${Date.now()}`
    }

    const updatePayload = { full_name: fullName, region, department, year_of_study: year }
    if (avatarUrl) updatePayload.avatar_url = avatarUrl

    const { error: err } = await supabase
      .from('profiles')
      .update(updatePayload)
      .eq('id', session.user.id)
    if (err) { setError(err.message); setLoading(false) }
    else onNext()
  }

  return (
    <div style={s.page}>
      <Header step={1} title="Tell us about yourself" sub="Takes less than a minute" onBack={onBack} />

      <div style={s.body}>
        {/* Photo + name side by side to save space */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px', marginTop: '10px' }}>
          <AvatarPicker preview={avatarPreview} onSelect={handleAvatarSelect} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <label style={{ ...s.label, margin: '0 0 7px' }}>Full name</label>
            <input
              value={fullName}
              onChange={e => setFullName(e.target.value)}
              placeholder="e.g. Clyde Chiruka"
              style={s.input}
            />
          </div>
        </div>
        {uploading && <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '6px 0 0' }}>Processing photo...</p>}

        <label style={s.label}>Your campus city</label>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '7px' }}>
          {REGIONS.map(r => (
            <button key={r} type="button" onClick={() => setRegion(r)} style={s.regionBtn(region === r)}>
              {r}
            </button>
          ))}
        </div>
        <p style={{ margin: '7px 0 0', fontSize: '11.5px', color: 'var(--text-muted)', lineHeight: 1.4 }}>
          You will see posts and listings from this campus only.
        </p>

        <label style={s.label}>Department</label>
        <div
          role="button"
          tabIndex={0}
          onClick={() => setShowDept(true)}
          onKeyDown={e => { if (e.key === 'Enter') setShowDept(true) }}
          style={{ ...s.input, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', cursor: 'pointer' }}
        >
          <span style={{
            overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
            color: department ? 'var(--text-strong)' : 'var(--text-muted)',
          }}>
            {department || 'Select your department'}
          </span>
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="var(--text-muted)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink: 0 }}>
            <path d="M6 9l6 6 6-6" />
          </svg>
        </div>

        <label style={s.label}>Year of study</label>
        <div style={{ display: 'flex', gap: '7px', paddingBottom: '14px' }}>
          {[1, 2, 3, 4, 5].map(y => (
            <button key={y} type="button" onClick={() => setYear(y)} style={s.yBtn(year === y)}>
              {y}
            </button>
          ))}
        </div>
      </div>

      <div style={s.footer}>
        {error && <p style={s.error}>{error}</p>}
        <button onClick={handleNext} disabled={loading || uploading} style={s.nextBtn}>
          {loading ? 'Saving...' : uploading ? 'Processing...' : (
            <>
              Next
              <Icon name="chevronRight" size={17} color="#fff" />
            </>
          )}
        </button>
      </div>

      {/* Department picker — a bottom sheet with search, so the long list
          never pushes the form around. */}
      <AnimatePresence>
        {showDept && (
          <>
            <motion.div
              key="dept-backdrop"
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              onClick={() => { setShowDept(false); setDeptSearch('') }}
              style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 100 }}
            />
            <motion.div
              key="dept-sheet"
              initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }}
              transition={{ type: 'spring', stiffness: 340, damping: 32 }}
              style={{
                position: 'fixed', left: 0, right: 0, bottom: 0, margin: '0 auto', zIndex: 101,
                width: '100%', maxWidth: '480px', height: '75%', display: 'flex', flexDirection: 'column',
                background: 'var(--card-bg)', borderRadius: '24px 24px 0 0', overflow: 'hidden',
                boxShadow: '0 -12px 40px rgba(0,0,0,0.3)',
              }}
            >
              <div style={{ width: '40px', height: '4px', borderRadius: '2px', background: 'var(--app-border-soft)', margin: '10px auto 0', flexShrink: 0 }} />
              <div style={{ padding: '14px 20px 10px', flexShrink: 0 }}>
                <div style={{ fontSize: '17px', fontWeight: 800, color: 'var(--text-strong)', marginBottom: '10px' }}>Your department</div>
                <input
                  value={deptSearch}
                  onChange={e => setDeptSearch(e.target.value)}
                  placeholder="Search..."
                  style={s.input}
                />
              </div>
              <div style={{ flex: 1, overflowY: 'auto', padding: '0 8px 16px' }}>
                {filtered.length === 0 && (
                  <p style={{ textAlign: 'center', color: 'var(--text-muted)', fontSize: '13px', padding: '24px 0' }}>No match. Try another word.</p>
                )}
                {filtered.map(d => (
                  <div
                    key={d}
                    onClick={() => { setDepartment(d); setDeptSearch(''); setShowDept(false) }}
                    style={{
                      display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px',
                      padding: '13px 14px', borderRadius: '12px', cursor: 'pointer', fontSize: '14px',
                      color: department === d ? 'var(--app-accent)' : 'var(--text-strong)',
                      fontWeight: department === d ? 700 : 500,
                      background: department === d ? 'var(--app-accent-soft)' : 'transparent',
                    }}
                  >
                    <span>{d}</span>
                    {department === d && (
                      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M5 12l5 5 9-10" />
                      </svg>
                    )}
                  </div>
                ))}
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  )
}

function StepSkills({ session, onNext, onBack }) {
  const [mySkills, setMySkills] = useState([])
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  // Skills other students have already added are suggested too.
  const [studentSkills, setStudentSkills] = useState([])
  useEffect(() => {
    supabase.rpc('skill_names', { p_region: null })
      .then(({ data }) => { if (data) setStudentSkills(data.map(r => r.name)) })
  }, [])
  const known = uniqueSkills([...SUGGESTED_SKILLS, ...studentSkills])
  const filtered = known.filter(sk => skillMatches(sk, search) && !mySkills.includes(sk))

  function addSkill(name) {
    if (!mySkills.includes(name) && mySkills.length < MAX_SKILLS) {
      setMySkills(prev => [...prev, name])
      setSearch('')
    }
  }

  async function handleNext() {
    setError('')
    if (mySkills.length === 0) return onNext()

    setLoading(true)
    const { error: saveErr } = await supabase.from('skills').insert(
      mySkills.map(skill => ({ user_id: session.user.id, skill_name: skill }))
    )
    setLoading(false)
    if (saveErr) return setError("Your skills didn't save. Check your internet and try again.")
    onNext()
  }

  return (
    <div style={s.page}>
      <Header step={2} title="What are you good at?" sub="Pick anything you can do" onBack={onBack} />

      {/* Only the suggestion list scrolls here; header and button stay put */}
      <div style={{ ...s.body, overflowY: 'hidden', paddingTop: '10px' }}>
        {mySkills.length > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', marginBottom: '8px', maxHeight: '96px', overflowY: 'auto', flexShrink: 0 }}>
            {mySkills.map(skill => (
              <div key={skill} style={s.skillPill}>
                <span style={{ color: 'var(--app-accent)', fontSize: '13px', fontWeight: 600 }}>{skill}</span>
                <span
                  onClick={() => setMySkills(mySkills.filter(x => x !== skill))}
                  role="button"
                  aria-label={`Remove ${skill}`}
                  style={{ color: 'var(--danger)', cursor: 'pointer', fontWeight: 'bold', fontSize: '16px', lineHeight: 1 }}
                >
                  ×
                </span>
              </div>
            ))}
          </div>
        )}

        <input
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Search or type a skill..."
          style={{ ...s.input, flexShrink: 0 }}
        />

        {search.trim().length < 2 && (
          <p style={{ margin: '7px 2px 0', fontSize: '11.5px', color: 'var(--text-muted)', flexShrink: 0 }}>
            Don't see it? Type it and tap Add.
          </p>
        )}

        {mySkills.length < MAX_SKILLS && search.trim().length > 1 && !known.find(sk => sk.toLowerCase() === search.trim().toLowerCase()) && (
          <div style={{ ...s.customChip, flexShrink: 0 }} onClick={() => addSkill(search.trim())}>
            + Add "{search.trim()}"
          </div>
        )}

        <div style={{ display: 'flex', flexWrap: 'wrap', alignContent: 'flex-start', marginTop: '10px', flex: 1, minHeight: 0, overflowY: 'auto', paddingBottom: '10px' }}>
          {filtered.slice(0, 60).map(skill => (
            <div key={skill} style={{ ...s.skillChip, opacity: mySkills.length >= MAX_SKILLS ? 0.4 : 1 }} onClick={() => addSkill(skill)}>
              + {skill}
            </div>
          ))}
        </div>
      </div>

      <div style={s.footer}>
        {error && <p style={s.error}>{error}</p>}

        <p style={{ margin: '0 0 8px', textAlign: 'center', fontSize: '12px', color: 'var(--text-muted)' }}>
          {mySkills.length === 0 ? 'So people can find you' : mySkills.length >= MAX_SKILLS ? `${MAX_SKILLS} of ${MAX_SKILLS} added, that's the limit` : `${mySkills.length} of ${MAX_SKILLS} skills added`}
        </p>

        <button onClick={handleNext} disabled={loading} style={s.nextBtn}>
          {loading ? 'Saving...' : (
            <>
              {mySkills.length === 0 ? 'Skip for now' : 'Next'}
              <Icon name="chevronRight" size={17} color="#fff" />
            </>
          )}
        </button>
      </div>
    </div>
  )
}

// Optional WhatsApp number, on its own screen so it isn't missed.
function StepPhone({ session, onNext }) {
  const [whatsapp, setWhatsapp] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function handleNext() {
    setError('')
    if (!whatsapp.trim()) return onNext()
    const digits = normalizeWhatsAppNumber(whatsapp)
    if (!digits) return setError("That number doesn't look right. Example: 071 188 1821")

    setLoading(true)
    const { error: saveErr } = await supabase
      .from('profiles')
      .update({ whatsapp_number: digits })
      .eq('id', session.user.id)
    setLoading(false)
    if (saveErr) return setError("Your number didn't save. Try again, or clear the box to skip.")
    onNext()
  }

  return (
    <div style={s.page}>
      <Header step={3} title="Your WhatsApp number" sub="So buyers can reach you" />

      <div style={{ ...s.body, paddingTop: '18px' }}>
        <div style={{ position: 'relative' }}>
          <span style={{ position: 'absolute', left: '13px', top: '50%', transform: 'translateY(-50%)', display: 'flex', pointerEvents: 'none' }}>
            <Icon name="whatsapp" size={17} color={WHATSAPP_GREEN} />
          </span>
        <input
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          aria-label="WhatsApp number"
          value={whatsapp}
          onChange={e => { setWhatsapp(e.target.value.replace(/[^0-9+ ]/g, '')); setError('') }}
          placeholder="e.g. 071 188 1821"
          style={{ ...s.input, paddingLeft: '39px' }}
        />
        </div>
        <p style={{ margin: '8px 2px', fontSize: '12px', color: 'var(--text-muted)', lineHeight: 1.4 }}>
          Shown to buyers on your PolyMart listings. You can change or remove it later in Edit Profile.
        </p>
      </div>

      <div style={s.footer}>
        {error && <p style={s.error}>{error}</p>}
        <button onClick={handleNext} disabled={loading} style={s.nextBtn}>
          {loading ? 'Saving...' : (
            <>
              {whatsapp.trim() ? 'Finish' : 'Skip for now'}
              <Icon name="chevronRight" size={17} color="#fff" />
            </>
          )}
        </button>
      </div>
    </div>
  )
}

function Onboarding({ session, onComplete }) {
  const [flow, setFlow] = useState('profile') // profile | skills | phone

  // Phone back button on the skills step goes back to the profile step.
  useBackClose(flow === 'skills', () => setFlow('profile'), 'onboarding-skills')

  const content = flow === 'profile'
    ? <StepProfile session={session} onNext={() => setFlow('skills')} />
    : flow === 'skills'
      ? <StepSkills session={session} onNext={() => setFlow('phone')} onBack={() => setFlow('profile')} />
      : <StepPhone session={session} onNext={() => onComplete()} />

  return (
    <AnimatePresence mode="wait">
      <motion.div
        key={flow}
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -10 }}
        transition={{ duration: 0.22, ease: 'easeOut' }}
      >
        {content}
      </motion.div>
    </AnimatePresence>
  )
}

export default function OnboardingWithCrashScreen(props) {
  return <CrashScreen><Onboarding {...props} /></CrashScreen>
}
