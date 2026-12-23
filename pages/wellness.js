// pages/wellness.js
import dynamic from 'next/dynamic';
const CosmicFocus = dynamic(() => import('../components/cosmicfocus'), { ssr: false, loading: () => <p role="status" style={{ color: '#cbd5e1', textAlign: 'center', padding: 48, fontFamily: "'Inter', sans-serif" }}>Loading Cosmic Focus…</p> });
import Head from 'next/head';

export default function WellnessPage() {
  return (
    <>
      <Head>
        <title>Cosmic Focus - Wellness</title>
      </Head>
      <CosmicFocus />
    </>
  );
}