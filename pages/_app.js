// pages/_app.js
// Runtime audit H-2/M-3 fix:
// - Firebase/axios yahan static import NAHI hain. Pehle _app chunk
//   akela 677KB raw / 206KB gz tha aur landing/404/formulas jaise
//   public pages bhi Firestore kheench rahe the. Ab banner pure
//   env-config (lib/firebaseConfig) se banta hai aur SDK sirf
//   effect mein lazy dynamic import hota hai.
// - landing.css yahan nahi hai; woh sirf landing page ka CSS module
//   hai (styles/landing.module.css). Base reset/body globals mein.
// - Protected routes ka central auth gate yahin hai: auth check
//   complete hone tak protected component mount hi nahi hota, isliye
//   guest ko protected UI flash nahi hota aur page effects/API
//   calls redirect se pehle fire nahi hote (M-3). Firebase
//   configured na ho (demo/unavailable) toh gate khula rehta hai taaki
//   pages apni imaandaar unavailable state dikha sakein.
import '../styles/globals.css'; // Tailwind utilities + base (P2 wiring)
import { useEffect, useRef, useState } from 'react';
import Head from 'next/head';
import {
  isFirebaseConfigured,
  isDemoMode,
  firebaseConfigError,
} from '../lib/firebaseConfig';
import { initErrorTracking } from '../lib/errorTracking';
import { API_BASE_URL } from '../lib/config';
import ErrorBoundary from '../components/ErrorBoundary';
import OfflineBanner from '../components/OfflineBanner';
import { useRouter } from 'next/router';
import { setCurrentUid, clearClientSessionData } from '../lib/sessionCleanup';

// Login-maangne wale routes aur unke title (gate shell mein title
// isliye hai taaki SSR/loading state mein bhi tab ka naam khaali na
// ho — audit L-1).
const PROTECTED_TITLES = {
  '/assessment': 'Diagnostic Assessment | JEE Solver',
  '/battle': 'Battle Arena | JEE Solver',
  '/dashboard': 'Dashboard | JEE Solver',
  '/examiner': 'AI Examiner | JEE Solver',
  '/leaderboard': 'Leaderboard | JEE Solver',
  '/mock-results': 'Mock Test Results | JEE Solver',
  '/mock-test': 'JEE Mock Test | JEE Solver',
  '/ncert-mock': 'NCERT Mock Test | JEE Solver',
  '/photo-ai': 'Photo AI Hub | JEE Solver AI',
  '/practice': 'Start Practice | JEE Solver',
  '/profile': 'My Profile | JEE Solver',
  '/progress': 'Performance Analytics | JEE Solver',
  '/questions': 'AI Questions | JEE Solver',
  '/quiz': 'AI Quiz | JEE Solver',
  '/results': 'Quiz Results | JEE Solver',
  '/revision': 'Smart Revision Hub | JEE Solver',
  '/revision-shorts': 'Revision Shorts | JEE Solver',
  '/solve': 'Photo Doubt Solver | JEE Solver',
  '/store': 'Rewards Store | JEE Solver AI',
};

function MyApp({ Component, pageProps }) {
  const router = useRouter();
  const syncedUidRef = useRef(null);
  // checking | authed | guest | demo(unconfigured/init-fail)
  const [authState, setAuthState] = useState(
    isFirebaseConfigured ? 'checking' : 'demo'
  );

  useEffect(() => { initErrorTracking(); }, []);

  // Auth listener + session sync, SDK lazy load ke saath.
  // P2 QA: login ke baad ek baar POST /users/session/sync — ye
  // stranded legacy stats.jeeCoins ko top-level balance mein merge
  // karta hai (exactly once, server-side). Per-uid ek hi baar;
  // failure non-blocking hai. Demo/unconfigured mein call hoti hi
  // nahi — nakli demo token backend ko kabhi nahi jaata.
  const sdkStartedRef = useRef(false);
  useEffect(() => {
    if (!isFirebaseConfigured) return undefined;
    // Public pages (landing/404/formulas/wellness/offline) par
    // Firebase SDK load hi nahi hota; gate/session-sync sirf
    // protected aur login routes par chahiye. Client-side
    // navigation se protected page par aane par effect dobara
    // chalega (pathname dependency).
    const needsSdk = Boolean(PROTECTED_TITLES[router.pathname]) || router.pathname === '/login';
    if (!needsSdk || sdkStartedRef.current) return undefined;
    sdkStartedRef.current = true;
    let cancelled = false;
    let unsubscribe = null;
    Promise.all([import('../lib/firebaseAuth'), import('../lib/apiAuth')])
      .then(([{ auth, isFirebaseInitialized }, { apiPost }]) => {
        if (cancelled) return;
        if (!isFirebaseInitialized || !auth) {
          setAuthState('demo');
          return;
        }
        unsubscribe = auth.onAuthStateChanged((user) => {
          if (cancelled) return;
          if (!user) {
            syncedUidRef.current = null;
            setCurrentUid(null);
            setAuthState('guest');
            return;
          }
          // Account switch: pichle user ki local copies/cache saaf.
          if (syncedUidRef.current && syncedUidRef.current !== user.uid) {
            clearClientSessionData();
          }
          setCurrentUid(user.uid);
          setAuthState('authed');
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
      })
      .catch((err) => {
        console.error('Firebase failed to load:', err);
        if (!cancelled) setAuthState('demo');
      });
    return () => {
      cancelled = true;
      if (unsubscribe) unsubscribe();
    };
  }, [router.pathname]);

  const protectedTitle = PROTECTED_TITLES[router.pathname];
  const isProtected = Boolean(protectedTitle);

  // Guest protected route par hai toh login par bhejo, wapas aane ke
  // liye next ke saath (login safeInternalPath se honor karta hai).
  const { asPath, pathname: currentPathname, replace: replaceRoute } = router;
  useEffect(() => {
    if (!isProtected || authState !== 'guest') return;
    const next = encodeURIComponent(asPath || currentPathname);
    replaceRoute(`/login?next=${next}`);
  }, [isProtected, authState, asPath, currentPathname, replaceRoute]);

  const gateClosed =
    isProtected && (authState === 'checking' || authState === 'guest');

  return (
    <>
      <Head>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <link rel="manifest" href="/manifest.json" />
        <meta name="theme-color" content="#0f172a" />
        <link rel="apple-touch-icon" href="/icons/apple-touch-icon.png" />
        <link rel="icon" href="/favicon.ico" sizes="any" />
        <meta name="description" content="JEE Solver — practice Physics, Chemistry and Maths with server-scored mocks, photo doubt solving and honest progress tracking." />
        {gateClosed && <title>{protectedTitle}</title>}
      </Head>
      <a href="#main-content" className="skip-link">Skip to main content</a>
      {!isFirebaseConfigured && (
        <div role="status" style={{ background: '#78350f', color: '#fef3c7', textAlign: 'center', padding: '10px 16px', fontFamily: "'Inter', sans-serif", fontSize: '0.9rem', fontWeight: 600 }}>
          {isDemoMode
            ? 'Demo mode: this is a local demo without a real account. Account features and server data are unavailable, and nothing you do here is saved to an account.'
            : `Sign-in is unavailable: ${firebaseConfigError || 'Firebase is not configured on this deployment.'} Account features and server data are unavailable.`}
        </div>
      )}
      <OfflineBanner />
      {/* key=pathname: crash ke baad dusre page par jaane se boundary
          reset ho jaati hai, warna error screen har route par atki rehti.
          tabIndex=-1: skip-link ka focus asal mein yahan move ho (L-4). */}
      <ErrorBoundary key={router.pathname}>
        <div id="main-content" tabIndex={-1}>
          {gateClosed ? (
            <main
              role="status"
              style={{
                minHeight: '100vh', background: '#0f172a', color: '#cbd5e1',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontFamily: "'Inter', sans-serif", padding: 24, textAlign: 'center',
              }}
            >
              <p>{authState === 'guest' ? 'Taking you to sign in…' : 'Checking your sign-in…'}</p>
            </main>
          ) : (
            <Component {...pageProps} />
          )}
        </div>
      </ErrorBoundary>
    </>
  );
}

export default MyApp;
