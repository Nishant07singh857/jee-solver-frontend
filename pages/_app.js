// pages/_app.js
import '../styles/landing.css';
import '../styles/globals.css'; // Tailwind utilities (P2 wiring)
import { useEffect, useRef } from 'react';
import Head from 'next/head';
import { auth, isFirebaseInitialized, isDemoMode, firebaseConfigError } from '../lib/firebase';
import { initErrorTracking } from '../lib/errorTracking';
import { apiPost } from '../lib/apiAuth';
import { API_BASE_URL } from '../lib/config';
import ErrorBoundary from '../components/ErrorBoundary';
import OfflineBanner from '../components/OfflineBanner';
import { useRouter } from 'next/router';

function MyApp({ Component, pageProps }) {
  const router = useRouter();
  const syncedUidRef = useRef(null);

  // P2 QA: login ke baad ek baar POST /users/session/sync — ye
  // stranded legacy stats.jeeCoins ko top-level balance mein merge
  // karta hai (exactly once, server-side) aur server ki economy
  // state confirm karta hai. Backend ne endpoint banaya tha lekin
  // frontend use kabhi bulata hi nahi tha, isliye purane users ka
  // balance dashboard/leaderboard par tab tak kam dikhta jab tak
  // woh store/mock jaisi koi coin-touching call na karein.
  // _app mein hai taaki har entry point (login, signup, session
  // restore) cover ho; per-uid ek hi baar chalta hai. Failure
  // non-blocking hai: page load nahi rukta, agle login par phir
  // koshish hogi, aur coin-touching calls waise bhi merge karte
  // hain. Demo-mode (Firebase init nahi) mein call hoti hi nahi —
  // nakli demo token backend ko kabhi nahi jaata.
  useEffect(() => { initErrorTracking(); }, []);

  useEffect(() => {
    if (!isFirebaseInitialized || !auth) return undefined;
    const unsubscribe = auth.onAuthStateChanged((user) => {
      if (!user) {
        syncedUidRef.current = null;
        return;
      }
      if (syncedUidRef.current === user.uid) return;
      syncedUidRef.current = user.uid;
      apiPost(
        `${API_BASE_URL}/users/session/sync`,
        {},
        {},
        { redirectOnAuthRequired: false }
      ).catch((err) => {
        syncedUidRef.current = null;
        console.error('Session sync failed:', err);
      });
    });
    return () => unsubscribe();
  }, []);

  return (
    <>
      <Head>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <link rel="manifest" href="/manifest.json" />
        <meta name="theme-color" content="#0f172a" />
        <link rel="apple-touch-icon" href="/icons/apple-touch-icon.png" />
        <link rel="icon" href="/favicon.ico" sizes="any" />
        <meta name="description" content="JEE Solver — practice Physics, Chemistry and Maths with server-scored mocks, photo doubt solving and honest progress tracking." />
      </Head>
      <a href="#main-content" className="skip-link">Skip to main content</a>
      {!isFirebaseInitialized && (
        <div role="status" style={{ background: '#78350f', color: '#fef3c7', textAlign: 'center', padding: '10px 16px', fontFamily: "'Inter', sans-serif", fontSize: '0.9rem', fontWeight: 600 }}>
          {isDemoMode
            ? 'Demo mode: this is a local demo without a real account. Account features and server data are unavailable, and nothing you do here is saved to an account.'
            : `Sign-in is unavailable: ${firebaseConfigError || 'Firebase is not configured on this deployment.'} Account features and server data are unavailable.`}
        </div>
      )}
      <OfflineBanner />
      {/* key=pathname: crash ke baad dusre page par jaane se boundary
          reset ho jaati hai, warna error screen har route par atki rehti. */}
      <ErrorBoundary key={router.pathname}>
        <div id="main-content">
          <Component {...pageProps} />
        </div>
      </ErrorBoundary>
    </>
  );
}

export default MyApp;
