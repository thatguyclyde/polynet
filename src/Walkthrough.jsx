import { useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import Icon from './Icon'
import { useBackClose } from './UseBackClose'

const BRAND_PURPLE = '#7C3AED'

// Each step keeps its own accent on top of the brand purple that anchors
// every screen: amber for discovery, green for the marketplace, red for the
// feed, cyan for conversation. Copy is plain and specific: it says what the
// screen does, without slogans.
const STEPS = [
  {
    key: 'skills',
    eyebrow: 'Skill Search',
    title: 'Find the right person for the job',
    desc: 'Search by skill, like tutoring, design or repairs, and message the student who can help.',
    accent: '#F59E0B',
  },
  {
    key: 'polymart',
    eyebrow: 'PolyMart',
    title: 'Buy and sell on campus',
    desc: 'Post items and services, or browse what other students are offering. Payment and handover are arranged directly between you.',
    accent: '#10B981',
  },
  {
    key: 'feed',
    eyebrow: 'Feed',
    title: "See what's happening on campus",
    desc: 'Catch shoutouts, events and updates from across campus, and join in with likes and comments.',
    accent: '#ED4956',
  },
  {
    key: 'chats',
    eyebrow: 'Chats',
    title: 'Message students directly',
    desc: 'Ask a seller a question or reach out to someone with the skill you need. Every conversation stays in one place.',
    accent: '#06B6D4',
  },
]

// Each step shows a small preview of the real screen it describes, built
// from the same tokens the app uses, so people recognise it when they get
// there. The accent only tints details; the card itself stays neutral.
function cardShell(accent) {
  return {
    width: '100%', maxWidth: '290px', boxSizing: 'border-box', textAlign: 'left',
    background: 'var(--card-bg)', border: '1px solid var(--app-border)',
    borderRadius: '20px', padding: '14px',
    boxShadow: `0 14px 34px ${accent}22`,
  }
}

function Avatar({ initials, accent }) {
  return (
    <div style={{
      width: '34px', height: '34px', borderRadius: '50%', flexShrink: 0,
      background: `${accent}1F`, color: accent,
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      fontSize: '12px', fontWeight: 800,
    }}>
      {initials}
    </div>
  )
}

function SkillRow({ initials, name, dept, skill, accent, dim }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', opacity: dim ? 0.5 : 1 }}>
      <Avatar initials={initials} accent={accent} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-strong)' }}>{name}</div>
        <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '1px' }}>{dept}</div>
      </div>
      <span style={{
        padding: '4px 9px', borderRadius: '999px', background: `${accent}1A`,
        color: accent, fontSize: '10.5px', fontWeight: 700, whiteSpace: 'nowrap',
      }}>
        {skill}
      </span>
    </div>
  )
}

function ListingCard({ price, title, time, accent }) {
  return (
    <div style={{
      flex: 1, minWidth: 0, background: 'var(--card-bg)', border: '1px solid var(--app-border)',
      borderRadius: '16px', overflow: 'hidden', boxShadow: `0 10px 24px ${accent}1F`,
    }}>
      <div style={{
        height: '66px', display: 'flex', alignItems: 'center', justifyContent: 'center',
        background: `linear-gradient(135deg, ${accent}2E, var(--app-accent-soft))`,
      }}>
        <Icon name="store" size={22} color={accent} />
      </div>
      <div style={{ padding: '9px 10px 11px', textAlign: 'left' }}>
        <div style={{ fontSize: '13px', fontWeight: 800, color: accent }}>{price}</div>
        <div style={{ fontSize: '11.5px', fontWeight: 600, color: 'var(--text-strong)', marginTop: '2px' }}>{title}</div>
        <div style={{ fontSize: '10.5px', color: 'var(--text-muted)', marginTop: '3px' }}>{time}</div>
      </div>
    </div>
  )
}

function Bubble({ children, sent, accent }) {
  return (
    <div style={{
      alignSelf: sent ? 'flex-end' : 'flex-start', maxWidth: '82%',
      padding: '9px 12px', fontSize: '12.5px', lineHeight: 1.45,
      borderRadius: sent ? '16px 16px 4px 16px' : '16px 16px 16px 4px',
      background: sent ? `linear-gradient(135deg, ${BRAND_PURPLE}, ${accent})` : 'var(--page-bg)',
      color: sent ? '#fff' : 'var(--text-strong)',
      border: sent ? 'none' : '1px solid var(--app-border-soft)',
    }}>
      {children}
    </div>
  )
}

function StepVisual({ stepKey, accent }) {
  if (stepKey === 'skills') {
    return (
      <div style={{ ...cardShell(accent), display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <div style={{
          display: 'flex', alignItems: 'center', gap: '8px', padding: '9px 12px', borderRadius: '12px',
          background: 'var(--page-bg)', border: '1px solid var(--app-border-soft)',
        }}>
          <Icon name="search" size={14} color="var(--text-muted)" />
          <span style={{ fontSize: '12.5px', fontWeight: 600, color: 'var(--text-strong)' }}>Graphic design</span>
        </div>
        <SkillRow initials="TM" name="Tendai M." dept="Printing and Photography" skill="Graphic Design" accent={accent} />
        <SkillRow initials="RC" name="Rudo C." dept="Art and Design" skill="Graphic Design" accent={accent} dim />
      </div>
    )
  }

  if (stepKey === 'polymart') {
    return (
      <div style={{ display: 'flex', gap: '10px', width: '100%', maxWidth: '290px' }}>
        <ListingCard price="$25.00" title="Scientific calculator" time="2d ago" accent={accent} />
        <ListingCard price="$8.00" title="Maths textbook" time="5d ago" accent={accent} />
      </div>
    )
  }

  if (stepKey === 'feed') {
    return (
      <div style={cardShell(accent)}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <Avatar initials="RC" accent={accent} />
          <div>
            <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-strong)' }}>Rudo C.</div>
            <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '1px' }}>Fine Art · 2h ago</div>
          </div>
        </div>
        <p style={{ margin: '12px 0 0', fontSize: '12.5px', lineHeight: 1.5, color: 'var(--text-strong)' }}>
          Open mic night at the student centre this Friday. Come through!
        </p>
        <div style={{
          display: 'flex', alignItems: 'center', gap: '16px', marginTop: '12px', paddingTop: '10px',
          borderTop: '1px solid var(--app-border)',
        }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '12px', fontWeight: 700, color: 'var(--text-strong)' }}>
            <Icon name="heart" size={15} color={accent} fill={accent} />24
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '12px', fontWeight: 700, color: 'var(--text-muted)' }}>
            <Icon name="comment" size={15} color="var(--text-muted)" fill="none" />6
          </span>
        </div>
      </div>
    )
  }

  // chats
  return (
    <div style={{ ...cardShell(accent), display: 'flex', flexDirection: 'column', gap: '8px' }}>
      <Bubble accent={accent}>Hi, is the calculator still available?</Bubble>
      <Bubble sent accent={accent}>Yes it is. Can we meet at the library?</Bubble>
      <Bubble accent={accent}>Great, see you at 2.</Bubble>
    </div>
  )
}

function Walkthrough({ onFinish }) {
  const [step, setStep] = useState(0)
  const [direction, setDirection] = useState(1)
  const isLast = step === STEPS.length - 1
  const current = STEPS[step]

  // Phone back button goes to the previous step. The key changes with every
  // step so the layer is re-armed each time, letting back walk all the way
  // to the first step.
  useBackClose(step > 0, () => goBack(), `walkthrough-${step}`)

  function next() {
    if (isLast) {
      onFinish()
      return
    }
    setDirection(1)
    setStep(s => s + 1)
  }

  function goBack() {
    if (step === 0) return
    setDirection(-1)
    setStep(s => s - 1)
  }

  const slideVariants = {
    enter: (dir) => ({ opacity: 0, x: dir > 0 ? 36 : -36 }),
    center: { opacity: 1, x: 0 },
    exit: (dir) => ({ opacity: 0, x: dir > 0 ? -36 : 36 }),
  }

  return (
    <div style={{
      minHeight: '100vh', background: 'var(--page-bg)', fontFamily: '-apple-system, BlinkMacSystemFont, sans-serif',
      display: 'flex', flexDirection: 'column', position: 'relative', overflow: 'hidden',
    }}>
      {/* Soft color wash behind everything, crossfading to match the
          current step's accent. */}
      <AnimatePresence>
        <motion.div
          key={current.key}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.6 }}
          style={{
            position: 'fixed', inset: 0, zIndex: 0, pointerEvents: 'none',
            background: `radial-gradient(circle at 50% 25%, ${current.accent}1F, transparent 65%)`,
          }}
        />
      </AnimatePresence>

      <button
        type="button"
        onClick={onFinish}
        style={{
          position: 'fixed', top: 'calc(20px + env(safe-area-inset-top, 0px))', right: '20px', zIndex: 20,
          background: 'none', border: 'none', padding: '4px 2px',
          color: 'var(--text-muted)', fontWeight: 700, fontSize: '13px', cursor: 'pointer',
        }}
      >
        Skip
      </button>

      <div style={{ padding: 'calc(56px + env(safe-area-inset-top, 0px)) 24px 0', position: 'relative', zIndex: 1 }}>
        <div style={{ display: 'flex', gap: '8px', marginBottom: '8px' }}>
          {STEPS.map((s, i) => (
            <div
              key={i}
              onClick={() => { setDirection(i > step ? 1 : -1); setStep(i) }}
              style={{
                flex: 1, height: '5px', borderRadius: '3px', cursor: 'pointer',
                background: i === step ? s.accent : i < step ? BRAND_PURPLE : 'var(--app-border-soft)',
                transition: 'background 0.3s',
              }}
            />
          ))}
        </div>
      </div>

      <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', padding: '0 24px', position: 'relative', zIndex: 1 }}>
        <AnimatePresence mode="wait" custom={direction}>
          <motion.div
            key={step}
            custom={direction}
            variants={slideVariants}
            initial="enter"
            animate="center"
            exit="exit"
            transition={{ type: 'spring', stiffness: 300, damping: 30 }}
            style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', width: '100%' }}
          >
            {/* Fixed-height stage so the text below never jumps between steps */}
            <div style={{
              minHeight: '190px', width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center',
              marginBottom: '30px',
            }}>
              <StepVisual stepKey={current.key} accent={current.accent} />
            </div>

            <div style={{
              display: 'inline-block', marginBottom: '12px', padding: '5px 13px',
              borderRadius: '999px', background: `${current.accent}1A`,
              color: current.accent, fontSize: '11px', fontWeight: 800, letterSpacing: '0.5px', textTransform: 'uppercase',
            }}>
              {current.eyebrow}
            </div>

            <h2 style={{ margin: '0 0 10px', fontSize: '22px', fontWeight: 800, color: 'var(--text-strong)', maxWidth: '320px', lineHeight: 1.25, letterSpacing: '-0.2px' }}>
              {current.title}
            </h2>
            <p style={{ margin: 0, fontSize: '14px', color: 'var(--text-muted)', lineHeight: 1.6, maxWidth: '320px' }}>
              {current.desc}
            </p>
          </motion.div>
        </AnimatePresence>
      </div>

      <div style={{
        padding: '0 24px calc(28px + env(safe-area-inset-bottom, 0px))',
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        position: 'relative', zIndex: 1,
      }}>
        {step > 0 ? (
          <motion.div
            whileTap={{ scale: 0.92 }}
            onClick={goBack}
            style={{
              width: '46px', height: '46px', borderRadius: '50%',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              background: 'var(--card-bg)', border: '1px solid var(--app-border)',
              cursor: 'pointer',
            }}
          >
            <Icon name="chevronLeft" size={19} color="var(--text-strong)" />
          </motion.div>
        ) : (
          <div style={{ width: '46px', height: '46px' }} />
        )}

        <motion.div
          whileTap={{ scale: 0.95 }}
          onClick={next}
          style={{
            display: 'flex', alignItems: 'center', gap: '6px',
            padding: '15px 26px', borderRadius: '999px',
            background: `linear-gradient(135deg, ${BRAND_PURPLE}, ${current.accent})`,
            color: '#fff', fontWeight: 800, fontSize: '15px',
            cursor: 'pointer', boxShadow: `0 10px 26px ${current.accent}4D`,
          }}
        >
          {isLast ? 'Get started' : 'Next'}
          <Icon name={isLast ? 'check' : 'chevronRight'} size={16} color="#fff" strokeWidth={3} />
        </motion.div>
      </div>
    </div>
  )
}

export default Walkthrough
