import { useEffect, useState } from 'react';
import { useRouter } from 'next/router';
import { auth, isFirebaseInitialized } from './firebase';

// P3: shared auth guard. Pehle 26 pages mein sirf ~6 par apna
// onAuthStateChanged redirect tha; baaki login-maangne wale pages
// (practice/quiz/mock/store/photo-ai/...) bina login khul jaate
// the aur API call par achanak redirect hota tha.
// - Asal Firebase hai aur user nahi -> /login?next=<page>
// - Demo-mode (Firebase init nahi): redirect loop nahi; state
//   'demo' milta hai aur _app imaandaar demo banner dikhata hai.
//   Backend calls phir bhi apiAuth rokta hai (demo token nahi jaata).
export function useAuthGuard() {
  const router = useRouter();
  const [authState, setAuthState] = useState(
    isFirebaseInitialized && auth ? 'checking' : 'demo'
  );
  useEffect(() => {
    if (!isFirebaseInitialized || !auth) return undefined;
    const unsub = auth.onAuthStateChanged((user) => {
      if (user) { setAuthState('authed'); return; }
      setAuthState('guest');
      const next = encodeURIComponent(router.asPath || '/dashboard');
      router.replace(`/login?next=${next}`);
    });
    return () => unsub();
    // router identity badalti rehti hai; guard ek baar lage.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return authState; // checking | authed | guest | demo
}
