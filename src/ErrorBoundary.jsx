import { Component } from 'react'

// Without this, one crash or a screen that fails to download leaves a blank page.
export default class ErrorBoundary extends Component {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch(error, info) {
    console.error('App crashed:', error, info?.componentStack)
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div role="alert" style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 16, padding: 24, textAlign: 'center', background: 'var(--page-bg)', color: 'var(--text-strong)' }}>
        <p>Something went wrong. Check your connection and reload.</p>
        <button onClick={() => window.location.reload()} style={{ padding: '12px 28px', borderRadius: 14, border: 'none', background: 'var(--app-accent)', color: '#fff', fontWeight: 700 }}>
          Reload
        </button>
      </div>
    )
  }
}
