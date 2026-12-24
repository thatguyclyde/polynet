import { Component } from 'react'
import { reportError } from './reportError'

// Without this, one crash or a screen that fails to download leaves a blank page.
export default class ErrorBoundary extends Component {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch(error, info) {
    console.error('App crashed:', error, info?.componentStack)
    reportError(error, 'screen crash')
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div role="alert" style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 16, padding: 24, textAlign: 'center', background: 'var(--page-bg)', color: 'var(--text-strong)' }}>
        <img src="/icons/icon-192.png" alt="PolyNet" width="80" height="80" style={{ borderRadius: 20 }} />
        <p>That didn’t go as planned. Check your connection and try again.</p>
        <button onClick={() => window.location.reload()} style={{ padding: '12px 28px', borderRadius: 14, border: 'none', background: 'var(--app-accent)', color: '#fff', fontWeight: 700 }}>
          Try again
        </button>
      </div>
    )
  }
}
