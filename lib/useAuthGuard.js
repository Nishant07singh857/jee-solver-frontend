import { useEffect, useState } from 'react';
import { useRouter } from 'next/router';
import { isFirebaseConfigured } from './firebaseConfig';

// P3: shared auth guard.
// - Asal Firebase hai aur user nahi -> /login?next=<page>
// - Demo-mode (Firebase configured nahi): redirect loop nahi; state
//   'demo' milta hai aur _app imaandaar demo banner dikhata hai.
//   Backend calls phir bhi apiAuth rokta hai (demo token nahi jaata).
//
// Runtime fix M-3/H-2:
// - Firebase SDK yahan static import nahi hai (warna guard wala har
//   page Firestore first-load mein kheenchta tha); effect mein lazy
//   dynamic import hota hai.
// - Return value istemal karna zaroori hai: 'checking'/'guest' par
//   page protected UI na dikhaye aur effects/API calls na chalaye.
//   _app ka central gate ye sab protected routes par pehle se rokta
//   hai; ye hook page-level dusri parat hai.
export function useAuthGuard() {
  const router = useRouter();
  const [authState, setAuthState] = useState(
    isFirebaseConfigured ? 'checking' : 'demo'
  );
  useEffect(() => {
    if (!isFirebaseConfigured) return undefined;
    let cancelled = false;
    let unsubscribe = null;
    import('./firebaseAuth')
      .then(({ auth, isFirebaseInitialized }) => {
        if (cancelled) return;
        if (!isFirebaseInitialized || !auth) {
          setAuthState('demo');
          return;
        }
        unsubscribe = auth.onAuthStateChanged((user) => {
          if (cancelled) return;
          if (user) { setAuthState('authed'); return; }
          setAuthState('guest');
          const next = encodeURIComponent(router.asPath || '/dashboard');
          router.replace(`/login?next=${next}`);
        });
      })
      .catch(() => { if (!cancelled) setAuthState('demo'); });
    return () => {
      cancelled = true;
      if (unsubscribe) unsubscribe();
    };
    // router identity badalti rehti hai; guard ek baar lage.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return authState; // checking | authed | guest | demo
}

// Page effects/API calls sirf tab chalao jab ye true ho.
export function isAuthReady(authState) {
  return authState === 'authed' || authState === 'demo';
}
