import { Component } from 'react'

// Shown instead of a blank page if part of the app crashes.
class CrashScreen extends Component {
  state = { crashed: false }

  static getDerivedStateFromError() {
    return { crashed: true }
  }

  componentDidCatch(error, info) {
    console.error('PolyNet crashed:', error, info.componentStack)
  }

  render() {
    if (!this.state.crashed) return this.props.children
    return (
      <div role="alert" style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '32px', textAlign: 'center', background: '#0B0714', color: '#fff', fontFamily: '-apple-system, BlinkMacSystemFont, sans-serif' }}>
        <h1 style={{ margin: '0 0 10px', fontSize: '30px', color: '#C084FC', fontFamily: "'Baloo 2', sans-serif" }}>PolyNet</h1>
        <p style={{ margin: '0 0 20px', fontSize: '15px' }}>Something went wrong. Reload to carry on.</p>
        <button type="button" onClick={() => window.location.reload()} style={{ padding: '12px 26px', borderRadius: '999px', border: 'none', background: '#7C3AED', color: '#fff', fontWeight: 700, fontSize: '14px', cursor: 'pointer' }}>
          Reload
        </button>
      </div>
    )
  }
}

export default CrashScreen
