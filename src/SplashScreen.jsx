import { useEffect, useState } from 'react'
import { useTheme } from './ThemeContext'
import SPLASH_LOGO from './splashLogo'

const DISPLAY_DURATION = 2100 // ms — 0.4s shorter than before

function SplashScreen({ onDone }) {
  const { isDark } = useTheme()
  const [fontReady, setFontReady] = useState(false)
  const [logoFailed, setLogoFailed] = useState(false)
  // If the page already showed the logo (index.html's instant splash), do not
  // play the entrance animation again, or the logo would blink and restart.
  const [hadInstantSplash] = useState(() => !!document.getElementById('pre-splash'))

  useEffect(() => {
    const timer = setTimeout(() => onDone(), DISPLAY_DURATION)
    return () => clearTimeout(timer)
  }, [])

  // Hold the name and tagline back until their fonts have loaded, so it appears once at
  // the right size instead of showing in a fallback font and then resizing.
  // If the font is slow, give up after 1s and show it anyway.
  useEffect(() => {
    let cancelled = false
    const show = () => { if (!cancelled) setFontReady(true) }
    const timeout = setTimeout(show, 1000)
    if (document.fonts && document.fonts.load) {
      Promise.all([
        document.fonts.load("italic 700 15px 'Cormorant Garamond'"),
        document.fonts.load("900 25px Roboto"),
      ]).then(show, show)
    } else {
      show()
    }
    return () => { cancelled = true; clearTimeout(timeout) }
  }, [])

  return (
    <div style={{
      // Pinned to the screen that is actually visible. "100vh" is taller than
      // the visible area on phones (it includes the space behind the browser's
      // address bar), which pushed the bottom text off the screen.
      position: 'fixed',
      inset: 0,
      overflow: 'hidden',
      background: 'var(--page-bg)',
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
    }}>
      {/* Logo manifests once, then stays still — no ongoing glow/motion
          after the initial entrance. */}
      {logoFailed ? (
        // If the logo file ever goes missing, show the name instead of a blank screen.
        <div style={{
          fontSize: '38px', fontWeight: 900, color: '#7C3AED', letterSpacing: '-0.5px',
          animation: 'logoManifest 0.85s cubic-bezier(0.22, 1, 0.36, 1) both',
        }}>
          PolyNet
        </div>
      ) : (
        <img
          src={SPLASH_LOGO}
          alt="PolyNet"
          width="64"
          height="77"
          onError={() => setLogoFailed(true)}
          style={{
            width: '64px',
            height: 'auto',
            display: 'block',
            animation: hadInstantSplash ? 'none' : 'logoManifest 0.85s cubic-bezier(0.22, 1, 0.36, 1) both',
          }}
        />
      )}

      {/* Name above the tagline, both at the bottom. If the logo file ever
          fails, the name is shown in the middle instead (see above), so it
          is not repeated here. */}
      <div style={{
        position: 'absolute',
        bottom: 'calc(env(safe-area-inset-bottom, 0px) + 72px)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: '9px',
      }}>
        {!logoFailed && (
          <div style={{
            fontFamily: "'Roboto', -apple-system, BlinkMacSystemFont, sans-serif",
            fontWeight: 900,
            fontSize: '25px',
            letterSpacing: '0.5px',
            // Extra room below so the tail of the "y" is not cut off or
            // touching the tagline.
            lineHeight: 1.35,
            paddingBottom: '2px',
            background: 'linear-gradient(135deg, #7C3AED 0%, #A855F7 55%, #EC4899 100%)',
            WebkitBackgroundClip: 'text',
            backgroundClip: 'text',
            WebkitTextFillColor: 'transparent',
            color: 'transparent',
            opacity: fontReady ? undefined : 0,
            animation: fontReady ? 'splashFadeIn 0.7s ease 0.1s both' : 'none',
          }}>
            PolyNet
          </div>
        )}

        <div style={{
          fontFamily: "'Cormorant Garamond', Georgia, serif",
          fontWeight: 700,
          fontStyle: 'italic',
          fontSize: '15px',
          letterSpacing: '1.5px',
          color: isDark ? 'rgba(255,255,255,0.55)' : '#1A1A2E',
          opacity: fontReady ? undefined : 0,
          animation: fontReady ? 'splashFadeIn 0.7s ease 0.3s both' : 'none',
        }}>
          By students, For students
        </div>
      </div>

      <style>{`
        @keyframes logoManifest {
          0%   { opacity: 0; transform: scale(0.55); }
          100% { opacity: 1; transform: scale(1); }
        }
        @keyframes splashFadeIn {
          0%   { opacity: 0; transform: translateY(6px); }
          100% { opacity: 1; transform: translateY(0); }
        }
      `}</style>
    </div>
  )
}

export default SplashScreen