import React, { StrictMode, Suspense, lazy } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { MotionConfig } from 'framer-motion'
import ErrorBoundary from './ErrorBoundary.jsx'
import { ThemeProvider } from './ThemeContext.jsx'
import ConnectionBanner from './ConnectionBanner.jsx'
import { reportError } from './reportError'
import { enableExitGuard } from './UseBackClose'

const App = lazy(() => import('./App.jsx'))

window.addEventListener('error', (e) => reportError(e.error || e.message, 'error'))
window.addEventListener('unhandledrejection', (e) => reportError(e.reason, 'promise'))

enableExitGuard() // installed app: "press back again to exit"

// Keep the first logo on screen while the app code loads, so it never blinks out.
const preSplash = document.getElementById('pre-splash')?.outerHTML
const loading = preSplash
  ? <div dangerouslySetInnerHTML={{ __html: preSplash }} />
  : <div style={{ minHeight: '100vh', background: 'var(--page-bg)' }} />

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ThemeProvider>
      <MotionConfig reducedMotion="user">
        <ConnectionBanner />
        <ErrorBoundary>
          <Suspense fallback={loading}>
            <App />
          </Suspense>
        </ErrorBoundary>
      </MotionConfig>
    </ThemeProvider>
  </StrictMode>
)

// Registers sw.js so the app meets Chrome/Android's installability
// requirement for a real standalone launch (its own window, no address
// bar) instead of a home-screen shortcut that just reopens a browser tab.
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js')
  })
}
