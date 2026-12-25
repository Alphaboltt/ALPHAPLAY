import React from 'react'

// Last line of defence: a render/effect throw anywhere below must never
// leave a black empty page. Show a plain recovery screen with reload.
export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props)
    this.state = { error: null }
  }

  static getDerivedStateFromError(error) {
    return { error }
  }

  componentDidCatch(error, info) {
    console.error('ALPHAPLAY crashed:', error, info?.componentStack)
  }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <div style={{
        minHeight: '100svh', display: 'grid', placeItems: 'center',
        background: '#0A0A0F', color: '#fff', fontFamily: 'system-ui, sans-serif',
        padding: '24px', textAlign: 'center',
      }}>
        <div>
          <div style={{ fontWeight: 800, letterSpacing: '0.08em', marginBottom: 12 }}>
            ALPHA<span style={{ color: '#A855F7' }}>PLAY</span>
          </div>
          <p style={{ opacity: 0.8, marginBottom: 20 }}>Something went wrong loading this page.</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            style={{
              background: '#7C3AED', color: '#fff', border: 0, borderRadius: 999,
              padding: '12px 28px', fontWeight: 700, cursor: 'pointer',
            }}
          >
            Reload
          </button>
        </div>
      </div>
    )
  }
}
