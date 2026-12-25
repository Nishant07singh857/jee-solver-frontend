// pages/wellness.js
import dynamic from 'next/dynamic';
const CosmicFocus = dynamic(() => import('../components/cosmicfocus'), { ssr: false, loading: () => (
    <div role="status" aria-label="Loading wellness" style={{ padding: 48, fontFamily: "'Inter', sans-serif" }}>
      <p style={{ color: '#cbd5e1', textAlign: 'center' }}>Loading wellness…</p>
      <div aria-hidden="true" className="skeleton" style={{ height: 220, maxWidth: 560, margin: '20px auto', borderRadius: 20, background: 'rgba(255,255,255,0.08)' }} />
    </div>
  ) });
import Head from 'next/head';

export default function WellnessPage() {
  return (
    <>
      <Head>
        <title>Wellness | JEE Solver</title>
      </Head>
      <main>
        <h1 className="sr-only">Wellness</h1>
        <CosmicFocus />
      </main>
    </>
  );
}