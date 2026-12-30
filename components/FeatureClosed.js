// components/FeatureClosed.js — band hue AI-generation feature ka
// imaandaar page. Purane link 404 par nahi girte: student ko saaf
// pata chalta hai feature kyun band hai aur asal raasta kya hai.
// AI ab sirf JARVIS (voice mentor) aur photo scanning ke liye hai;
// practice ke sawal reviewed question bank (database) se aate hain.
import Head from 'next/head';
import Link from 'next/link';
import PageHeader from './PageHeader';

export default function FeatureClosed({ title, heading, message, links }) {
  return (
    <main style={{ minHeight: '100vh', background: 'var(--app-bg-image), var(--app-bg)', color: 'var(--app-ink)', fontFamily: "'Inter', sans-serif" }}>
      <Head>
        <title>{title} | JEE Solver</title>
        <meta name="robots" content="noindex" />
      </Head>
      <div className="page-container" style={{ paddingTop: 24, paddingBottom: 48 }}>
        <PageHeader title={heading} subtitle={message} />
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginTop: 8 }}>
          {links.map((link, i) => (
            <Link
              key={link.href}
              href={link.href}
              style={{
                minHeight: 48, padding: '12px 22px', borderRadius: 999,
                display: 'inline-flex', alignItems: 'center', fontWeight: 700,
                textDecoration: 'none',
                background: i === 0 ? 'var(--app-blue)' : 'var(--app-card)',
                color: i === 0 ? '#fff' : 'var(--app-ink)',
                border: '1px solid var(--app-border)',
              }}
            >
              {link.label}
            </Link>
          ))}
        </div>
      </div>
    </main>
  );
}
