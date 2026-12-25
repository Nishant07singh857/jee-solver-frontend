import React from 'react';
import Link from 'next/link';
import { captureError } from '../lib/errorTracking';

// P3: global error boundary — ek page ka render crash poori app
// safed screen par na le jaaye. Retry (state reset) + dashboard
// ka rasta hamesha dikhe.
export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null, retries: 0, reference: null };
  }
  static getDerivedStateFromError(error) { return { error }; }
  componentDidCatch(error, info) {
    console.error('UI error:', error, info);
    // C7: support ke liye chhota reference code (koi personal
    // jaankari nahi, sirf samay se bana nishaan).
    this.setState({ reference: `ERR-${Date.now().toString(36).toUpperCase()}` });
    // Env-gated: bina NEXT_PUBLIC_SENTRY_DSN ke no-op hai.
    captureError(error, { componentStack: info?.componentStack });
  }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <main style={{ minHeight: '100vh', background: '#0f172a', color: '#f1f5f9', fontFamily: "'Inter', sans-serif", display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
        <div style={{ maxWidth: 520, textAlign: 'center' }} role="alert">
          <h1 style={{ fontSize: '1.8rem', margin: '0 0 12px' }}>Something went wrong</h1>
          <p style={{ color: '#cbd5e1', lineHeight: 1.7 }}>
            This screen hit an unexpected error. Your saved progress is not affected.
            {this.state.retries > 0
              ? ' Trying again did not fix it, so the dashboard is the safer next step.'
              : ' Try again, or go back to the dashboard.'}
          </p>
          {this.state.reference && (
            <p style={{ color: '#94a3b8', fontSize: '0.85rem' }}>Reference: {this.state.reference}</p>
          )}
          <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap', marginTop: 24 }}>
            {/* C7: dusri baar fail ho toh dashboard primary. */}
            <button type="button" onClick={() => this.setState((s) => ({ error: null, retries: s.retries + 1 }))} style={this.state.retries > 0
              ? { padding: '12px 24px', minHeight: 44, borderRadius: 12, background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.2)', color: '#e2e8f0', fontWeight: 600, cursor: 'pointer' }
              : { padding: '12px 24px', minHeight: 44, borderRadius: 12, border: 'none', background: 'linear-gradient(135deg,#4f46e5,#7c3aed)', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>Try again</button>
            <Link href="/dashboard" style={this.state.retries > 0
              ? { padding: '12px 24px', minHeight: 44, borderRadius: 12, background: 'linear-gradient(135deg,#4f46e5,#7c3aed)', color: '#fff', fontWeight: 700, textDecoration: 'none', display: 'inline-flex', alignItems: 'center' }
              : { padding: '12px 24px', minHeight: 44, borderRadius: 12, background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.2)', color: '#e2e8f0', fontWeight: 600, textDecoration: 'none', display: 'inline-flex', alignItems: 'center' }}>Go to dashboard</Link>
          </div>
        </div>
      </main>
    );
  }
}
