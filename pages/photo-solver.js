// P2: ye page photo-ai hub ke 'ncert' tab ka duplicate tha — dono
// /rag/photo-solve bulate the aur wahi result fields dikhate the.
// Ab canonical page /photo-ai hai; purana link yahan se seedha
// NCERT tab par redirect hota hai taaki link na toote.
import { useEffect } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { useRouter } from 'next/router';

export default function PhotoSolverRedirect() {
  const router = useRouter();

  useEffect(() => {
    router.replace('/photo-ai?tab=ncert');
  }, [router]);

  return (
    <div style={{ minHeight: '100vh', background: '#0f172a', color: '#f1f5f9', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: "'Inter', sans-serif", padding: '24px', textAlign: 'center' }}>
      <Head>
        <title>Photo Solver | JEE Solver AI</title>
      </Head>
      <p>
        Photo Solver ab Photo AI Hub mein hai.{' '}
        <Link href="/photo-ai?tab=ncert" style={{ color: '#fbbf24' }}>
          NCERT Photo Solver kholo →
        </Link>
      </p>
    </div>
  );
}
