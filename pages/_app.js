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
import { API_BASE_URL, isApiConfigured, apiConfigError } from '../lib/config';
import ErrorBoundary from '../components/ErrorBoundary';
import OfflineBanner from '../components/OfflineBanner';
import Toast from '../components/Toast';
import { useRouter } from 'next/router';
import { setCurrentUid, clearClientSessionData } from '../lib/sessionCleanup';
import { createAuthGateListener, needsAuthSdk } from '../lib/authGate';
import dynamic from 'next/dynamic';

// Persistent nav + bell (M-13) sirf authed protected pages par;
// dynamic hai taaki public pages ke bundle mein bell na aaye.
const AppNav = dynamic(() => import('../components/AppNav'), { ssr: false });
// Dashboard ka apna nav+bell hai; exam-focus pages par nav dhyaan
// bhatkayega aur timer/buttons se takra sakta hai.
const NO_APP_NAV = new Set([
  '/dashboard', '/quiz', '/mock-test', '/battle', '/assessment',
]);

// Login-maangne wale routes aur unke title (gate shell mein title
// isliye hai taaki SSR/loading state mein bhi tab ka naam khaali na
// ho — audit L-1).
const PROTECTED_TITLES = {
  '/admin': 'Admin Panel | JEE Solver',
  '/assessment': 'Diagnostic Assessment | JEE Solver',
  '/battle': 'Battle Arena | JEE Solver',
  '/dashboard': 'Dashboard | JEE Solver',
  '/examiner': 'AI Examiner | JEE Solver',
  '/leaderboard': 'Leaderboard | JEE Solver',
  '/mock-results': 'Mock Test Results | JEE Solver',
  '/mock-test': 'JEE Mock Test | JEE Solver',
  '/ncert-mock': 'NCERT Mock Test | JEE Solver',
  '/photo-ai': 'Photo AI Hub | JEE Solver',
  '/practice': 'Start Practice | JEE Solver',
  '/profile': 'My Profile | JEE Solver',
  '/progress': 'Performance Analytics | JEE Solver',
  '/questions': 'AI Questions | JEE Solver',
  '/quiz': 'AI Quiz | JEE Solver',
  '/results': 'Quiz Results | JEE Solver',
  '/revision': 'Smart Revision Hub | JEE Solver',
  '/revision-shorts': 'Revision Shorts | JEE Solver',
  '/solve': 'Photo Doubt Solver | JEE Solver',
  '/store': 'Rewards Store | JEE Solver',
};

function MyApp({ Component, pageProps }) {
  const router = useRouter();
  // checking | authed | guest | demo(unconfigured/init-fail)
  const [authState, setAuthState] = useState(
    isFirebaseConfigured ? 'checking' : 'demo'
  );

  useEffect(() => { initErrorTracking(); }, []);

  // Auth listener + session sync, SDK lazy load ke saath.
  // Panel audit F1 fix: listener lib/authGate ka hai — ek baar
  // lagta hai aur route change par kabhi band nahi hota (pehle
  // cleanup har navigation par unsubscribe kar deta tha aur
  // authState freeze ho jaata tha, login loop ka risk). Sirf
  // asal unmount par stop hota hai.
  // P2 QA: login ke baad per-uid ek baar POST /users/session/sync
  // — stranded legacy stats.jeeCoins merge (exactly once,
  // server-side). Demo/unconfigured mein call hoti hi nahi —
  // nakli demo token backend ko kabhi nahi jaata.
  const gateRef = useRef(null);
  if (gateRef.current == null) {
    gateRef.current = createAuthGateListener({
      loadSdk: () => Promise.all([
        import('../lib/firebaseAuth'),
        import('../lib/apiAuth'),
      ]).then(([{ auth, isFirebaseInitialized }, { apiPost }]) => ({
        auth, isFirebaseInitialized, apiPost,
      })),
      onAuthState: setAuthState,
      setCurrentUid,
      clearClientSessionData,
      syncSession: (apiPost) => apiPost(
        `${API_BASE_URL}/users/session/sync`,
        {},
        {},
        { redirectOnAuthRequired: false }
      ),
      onError: (err) => console.error('Auth gate / session sync failed:', err),
    });
  }
  useEffect(() => {
    if (!isFirebaseConfigured) return;
    // Public pages (landing/404/formulas/wellness/offline) par
    // Firebase SDK load hi nahi hota; gate/session-sync sirf
    // protected aur login routes par chahiye. start() idempotent
    // hai — navigation par dobara bulane se listener nahi marta.
    if (needsAuthSdk(router.pathname, PROTECTED_TITLES)) {
      gateRef.current.start();
    }
  }, [router.pathname]);
  useEffect(() => () => gateRef.current.stop(), []);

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
        {/* viewport-fit=cover: notch wale phone par safe-area
            padding (bottom nav/toast) kaam kare. theme-color
            globals ke --color-bg (#080B10) se match hai, taaki
            browser chrome aur page ke beech patti na dikhe. */}
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
        <link rel="manifest" href="/manifest.json" />
        <meta name="theme-color" content="#080B10" />
        <link rel="apple-touch-icon" href="/icons/apple-touch-icon.png" />
        <link rel="icon" href="/favicon.ico" sizes="any" />
        <meta name="description" content="JEE Solver — practice Physics, Chemistry and Maths with server-scored mocks, photo doubt solving and honest progress tracking." />
        {gateClosed && <title>{protectedTitle}</title>}
      </Head>
      <a href="#main-content" className="skip-link">Skip to main content</a>
      {!isFirebaseConfigured && (
        <div role="status" style={{ background: 'var(--amber-900)', color: '#fef3c7', textAlign: 'center', padding: '12px 16px', fontFamily: 'var(--font-sans)', fontSize: 'var(--text-sm)', fontWeight: 600 }}>
          {isDemoMode
            ? 'Demo mode: this is a local demo without a real account. Account features and server data are unavailable, and nothing you do here is saved to an account.'
            : `Sign-in is unavailable: ${firebaseConfigError || 'Firebase is not configured on this deployment.'} Account features and server data are unavailable.`}
        </div>
      )}
      {!isApiConfigured && (
        <div role="status" style={{ background: 'var(--amber-900)', color: '#fef3c7', textAlign: 'center', padding: '12px 16px', fontFamily: 'var(--font-sans)', fontSize: 'var(--text-sm)', fontWeight: 600 }}>
          {`Server features are unavailable: ${apiConfigError || 'the backend API is not configured on this deployment.'}`}
        </div>
      )}
      <OfflineBanner />
      {/* Toast region ek baar yahan — lib/toast.js se kahin se
          bhi toast() bulaya ja sakta hai. */}
      <Toast />
      {/* key=pathname: crash ke baad dusre page par jaane se boundary
          reset ho jaati hai, warna error screen har route par atki rehti.
          tabIndex=-1: skip-link ka focus asal mein yahan move ho (L-4). */}
      <ErrorBoundary key={router.pathname}>
        <div id="main-content" tabIndex={-1}>
          {gateClosed ? (
            <main
              role="status"
              style={{
                minHeight: '100vh', background: 'var(--color-bg)', color: 'var(--color-text)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontFamily: 'var(--font-sans)', padding: 24, textAlign: 'center',
              }}
            >
              <p>{authState === 'guest' ? 'Taking you to sign in…' : 'Checking your sign-in…'}</p>
            </main>
          ) : (
            <>
              {isProtected && authState === 'authed'
                && !NO_APP_NAV.has(router.pathname) && <AppNav />}
              <Component {...pageProps} />
            </>
          )}
        </div>
      </ErrorBoundary>
    </>
  );
}

export default MyApp;
