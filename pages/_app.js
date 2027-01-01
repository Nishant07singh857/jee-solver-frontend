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
import { PUBLIC_ROUTES } from '../lib/seoRoutes';
// Upar wali Dashboard/Practice/Progress navigation patti user ke
// kehne par hata di gayi hai; feature tak pahunch dashboard ke
// sidebar/feature cards se hai, bell dashboard top bar mein hai.

// Login-maangne wale routes aur unke title (gate shell mein title
// isliye hai taaki SSR/loading state mein bhi tab ka naam khaali na
// ho — audit L-1).
const PROTECTED_TITLES = {
  '/admin': 'Admin Panel | JEE Solver',
  '/assessment': 'Diagnostic Assessment | JEE Solver',
  '/battle': 'Battle Arena | JEE Solver',
  '/dashboard': 'Dashboard | JEE Solver',
  '/examiner': 'AI Examiner (closed) | JEE Solver',
  '/leaderboard': 'Leaderboard | JEE Solver',
  '/mock-results': 'Mock Test Results | JEE Solver',
  '/mock-test': 'JEE Mock Test | JEE Solver',
  '/ncert-mock': 'NCERT Mock Test (closed) | JEE Solver',
  '/photo-ai': 'Photo AI Hub | JEE Solver',
  '/practice': 'Start Practice | JEE Solver',
  '/profile': 'My Profile | JEE Solver',
  '/progress': 'Performance Analytics | JEE Solver',
  '/questions': 'AI Questions | JEE Solver',
  '/quiz': 'AI Quiz | JEE Solver',
  '/results': 'Quiz Results | JEE Solver',
  '/revision': 'Smart Revision Hub | JEE Solver',
  '/revision-shorts': 'Revision Shorts (closed) | JEE Solver',
  '/solve': 'Photo Doubt Solver | JEE Solver',
  '/store': 'Rewards Store | JEE Solver',
};

function MyApp({ Component, pageProps }) {
  const router = useRouter();
  // checking | authed | guest | demo(unconfigured/init-fail)
  const [authState, setAuthState] = useState(
    isFirebaseConfigured ? 'checking' : 'demo'
  );
  // Sign-in check latak jaye (net atak gaya) toh page hamesha
  // "Checking…" par na atke: 15s baad saaf message + reload.
  const [gateSlow, setGateSlow] = useState(false);
  useEffect(() => {
    if (authState !== 'checking') return undefined;
    const t = setTimeout(() => setGateSlow(true), 15000);
    return () => clearTimeout(t);
  }, [authState]);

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
  const isPublicRoute = PUBLIC_ROUTES.some((r) => r.path === router.pathname);
  const siteOrigin = (process.env.NEXT_PUBLIC_SITE_URL || 'https://jee-solver-frontend.vercel.app').replace(/\/$/, '');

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
            globals ke --color-bg (var(--app-bg)) se match hai, taaki
            browser chrome aur page ke beech patti na dikhe. */}
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
        <link rel="manifest" href="/manifest.json" />
        <meta name="theme-color" media="(prefers-color-scheme: light)" content="#F6F8FC" />
        <meta name="theme-color" media="(prefers-color-scheme: dark)" content="#0A1220" />
        <link rel="apple-touch-icon" href="/icon.svg" />
        <link rel="icon" href="/icon.svg" type="image/svg+xml" sizes="any" />
        <meta name="description" content="JEE Solver — practice Physics, Chemistry and Maths with server-scored mocks, photo doubt solving and honest progress tracking." />
        {/* SEO/share: public page par canonical + Open Graph +
            Twitter card, taaki WhatsApp/X par link preview bane.
            Protected aur login page noindex — woh search mein
            nahi aane chahiye. Origin env se, warna asal deploy. */}
        {isPublicRoute && (
          <>
            <link rel="canonical" href={`${siteOrigin}${router.pathname === '/' ? '/' : router.pathname}`} />
            <meta property="og:type" content="website" />
            <meta property="og:site_name" content="JEE Solver" />
            <meta property="og:title" content="JEE Solver — JEE Mains practice, mocks and photo doubt solving" />
            <meta property="og:description" content="Practice Physics, Chemistry and Maths with 1284 checked JEE Mains questions, server-scored mocks, photo doubt solving and honest progress tracking." />
            <meta property="og:url" content={`${siteOrigin}${router.pathname === '/' ? '/' : router.pathname}`} />
            <meta property="og:image" content={`${siteOrigin}/hero-illustration.jpeg`} />
            <meta name="twitter:card" content="summary_large_image" />
            <meta name="twitter:title" content="JEE Solver — JEE Mains practice, mocks and photo doubt solving" />
            <meta name="twitter:description" content="Practice Physics, Chemistry and Maths with 1284 checked JEE Mains questions, server-scored mocks, photo doubt solving and honest progress tracking." />
            <meta name="twitter:image" content={`${siteOrigin}/hero-illustration.jpeg`} />
          </>
        )}
        {(isProtected || router.pathname === '/login') && (
          <meta name="robots" content="noindex, nofollow" />
        )}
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
              {authState === 'guest' ? (
                <p>Taking you to sign in…</p>
              ) : gateSlow && authState === 'checking' ? (
                <div role="alert">
                  <p>Sign-in check is taking too long. Your connection may be slow or the sign-in service may be unreachable.</p>
                  <button
                    type="button"
                    onClick={() => window.location.reload()}
                    style={{ marginTop: 16, minHeight: 44, padding: '10px 22px', borderRadius: 12, border: 'none', background: 'var(--app-blue, #2563EB)', color: '#fff', fontWeight: 700, cursor: 'pointer' }}
                  >
                    Reload and try again
                  </button>
                </div>
              ) : (
                <p>Checking your sign-in…</p>
              )}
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
