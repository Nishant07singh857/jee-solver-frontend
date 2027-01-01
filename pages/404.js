import Head from 'next/head';
import Link from 'next/link';
export default function NotFound() {
  return (
    <main style={{ minHeight: '100vh', background: 'var(--app-bg-image), var(--app-bg)', color: 'var(--app-ink)', fontFamily: "'Inter', sans-serif", display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
      <Head><title>Page not found | JEE Solver</title><meta name="robots" content="noindex" /></Head>
      <div style={{ maxWidth: 520, textAlign: 'center' }}>
        <p style={{ fontSize: '3rem', fontWeight: 800, margin: 0 }}>404</p>
        <h1 style={{ fontSize: '1.6rem', margin: '8px 0 12px' }}>This page does not exist</h1>
        <p style={{ color: 'var(--app-text)', lineHeight: 1.7 }}>The link may be old or mistyped. Start from the home page, or jump to a popular section below. Some sections ask you to sign in first.</p>
        <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap', marginTop: 24 }}>
          <Link href="/" style={{ padding: '12px 24px', minHeight: 48, borderRadius: 12, background: 'linear-gradient(135deg,var(--app-blue),var(--app-blue))', color: '#fff', fontWeight: 700, textDecoration: 'none', display: 'inline-flex', alignItems: 'center' }}>Go to home page</Link>
          <Link href="/dashboard" style={{ padding: '12px 24px', minHeight: 48, borderRadius: 12, background: 'var(--app-card)', border: '1px solid var(--app-border)', color: 'var(--app-ink)', fontWeight: 600, textDecoration: 'none', display: 'inline-flex', alignItems: 'center' }}>Dashboard (sign-in needed)</Link>
        </div>
        <nav aria-label="Popular pages" style={{ marginTop: 28, display: 'flex', gap: 16, justifyContent: 'center', flexWrap: 'wrap' }}>
          {[['/practice', 'Practice'], ['/formulas', 'Formulas'], ['/mock-test', 'Mock test'], ['/revision', 'Revision']].map(([href, label]) => (
            <Link key={href} href={href} style={{ color: 'var(--app-blue-text)', fontWeight: 600, minHeight: 44, display: 'inline-flex', alignItems: 'center' }}>{label}</Link>
          ))}
        </nav>
      </div>
    </main>
  );
}
