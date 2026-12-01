import { useEffect, useState } from 'react'
import { useTheme } from './ThemeContext'

const DISPLAY_DURATION = 2100 // ms — 0.4s shorter than before

function SplashScreen({ onDone }) {
  const { isDark } = useTheme()
  const [fontReady, setFontReady] = useState(false)
  const [logoFailed, setLogoFailed] = useState(false)

  useEffect(() => {
    const timer = setTimeout(() => onDone(), DISPLAY_DURATION)
    return () => clearTimeout(timer)
  }, [])

  // Hold the tagline back until its font has loaded, so it appears once at
  // the right size instead of showing in a fallback font and then resizing.
  // If the font is slow, give up after 1s and show it anyway.
  useEffect(() => {
    let cancelled = false
    const show = () => { if (!cancelled) setFontReady(true) }
    const timeout = setTimeout(show, 1000)
    if (document.fonts && document.fonts.load) {
      document.fonts
        .load("italic 700 15px 'Cormorant Garamond'")
        .then(show, show)
    } else {
      show()
    }
    return () => { cancelled = true; clearTimeout(timeout) }
  }, [])

  return (
    <div style={{
      minHeight: '100vh',
      background: 'var(--page-bg)',
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      position: 'relative',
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
          src="/icons/logo.png"
          alt="PolyNet"
          onError={() => setLogoFailed(true)}
          style={{
            width: '64px',
            height: 'auto',
            display: 'block',
            animation: 'logoManifest 0.85s cubic-bezier(0.22, 1, 0.36, 1) both',
          }}
        />
      )}

      <div style={{
        position: 'absolute',
        bottom: '52px',
        fontFamily: "'Cormorant Garamond', Georgia, serif",
        fontWeight: 700,
        fontStyle: 'italic',
        fontSize: '15px',
        letterSpacing: '1.5px',
        color: isDark ? 'rgba(255,255,255,0.55)' : '#1A1A2E',
        opacity: fontReady ? undefined : 0,
        animation: fontReady ? 'splashFadeIn 0.7s ease 0.1s both' : 'none',
      }}>
        By students, For students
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