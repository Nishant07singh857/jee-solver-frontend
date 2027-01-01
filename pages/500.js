import { useState } from 'react';
import Head from 'next/head';
import Link from 'next/link';
export default function ServerError() {
  const [reference] = useState(
    () => `ERR-${new Date().toISOString().slice(0, 10)}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`
  );
  return (
    <main style={{ minHeight: '100vh', background: 'var(--app-bg-image), var(--app-bg)', color: 'var(--app-ink)', fontFamily: "'Inter', sans-serif", display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
      <Head><title>Something went wrong | JEE Solver</title><meta name="robots" content="noindex" /></Head>
      <div style={{ maxWidth: 520, textAlign: 'center' }} role="alert">
        <p style={{ fontSize: '3rem', fontWeight: 800, margin: 0 }}>500</p>
        <h1 style={{ fontSize: '1.6rem', margin: '8px 0 12px' }}>Something went wrong on our side</h1>
        <p style={{ color: 'var(--app-text)', lineHeight: 1.7 }}>This is our fault, not yours. Try again in a moment — your saved progress is not affected. If it keeps happening, share the reference below with support.</p>
        {reference && (
          <p style={{ color: 'var(--app-muted)', fontSize: '0.9rem' }}>
            Error reference: <code suppressHydrationWarning style={{ color: 'var(--app-ink)' }}>{reference}</code>
          </p>
        )}
        <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap', marginTop: 24 }}>
          <button type="button" onClick={() => window.location.reload()} style={{ padding: '12px 24px', minHeight: 44, borderRadius: 12, border: 'none', background: 'linear-gradient(135deg,var(--app-blue),var(--app-blue))', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>Try again</button>
          <Link href="/dashboard" style={{ padding: '12px 24px', minHeight: 44, borderRadius: 12, background: 'var(--app-card)', border: '1px solid var(--app-border)', color: 'var(--app-ink)', fontWeight: 600, textDecoration: 'none', display: 'inline-flex', alignItems: 'center' }}>Go to dashboard</Link>
        </div>
      </div>
    </main>
  );
}
