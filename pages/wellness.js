// pages/wellness.js — Wellness (Cosmic Focus).
// Sound/voice browser APIs par hai, isliye ssr:false.
import dynamic from 'next/dynamic';
import Head from 'next/head';

const CosmicFocus = dynamic(() => import('../components/cosmicfocus'), {
  ssr: false,
  loading: () => (
    <div
      role="status"
      aria-label="Loading wellness"
      style={{
        minHeight: '100vh',
        background: 'var(--app-bg, #F6F8FC)',
        padding: '48px 16px',
        fontFamily: "'Inter', system-ui, sans-serif",
        boxSizing: 'border-box',
      }}
    >
      <p style={{ color: 'var(--app-ink)', textAlign: 'center', fontWeight: 700 }}>Loading wellness…</p>
      <div
        aria-hidden="true"
        style={{
          height: 220,
          maxWidth: 560,
          margin: '20px auto',
          borderRadius: 20,
          background: 'var(--app-card, #FFFFFF)',
          border: '1px solid #DFE7F3',
        }}
      />
    </div>
  ),
});

export default function WellnessPage() {
  return (
    <>
      <Head>
        <title>Wellness | JEE Solver</title>
        <meta
          name="description"
          content="Focus timer, guided breathing, generated focus tone and ambient sound — a short calm break between study sessions."
        />
      </Head>
      {/* Page ka ek hi main landmark yahi hai; CosmicFocus
          ke andar doosra main nahi hai (audit round 2). */}
      <main>
        <CosmicFocus />
      </main>
    </>
  );
}
