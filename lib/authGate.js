// lib/authGate.js — _app central auth gate ka listener lifecycle.
//
// Panel audit F1 (HIGH): pehle _app ka effect router.pathname par
// nirbhar tha aur cleanup har route change par unsubscribe() kar
// deta tha, jabki sdkStartedRef dobara listener lagne nahi deta tha.
// Nateeja: pehle navigation ke baad authState freeze — guest deep
// link -> login -> dashboard par gate ab bhi 'guest' maanta tha aur
// login redirect loop ka asal risk tha.
//
// Is helper ka contract:
// - Listener zindagi bhar mein EK baar lagta hai (start idempotent).
// - Route change par stop NAHI hota; sirf asal unmount par stop().
// - SDK load hote waqt navigation ho jaaye toh bhi listener lagta
//   hai (koi per-effect 'cancelled' flag use nahi maarta).
// - Public page par SDK tab tak load nahi hota jab tak pehli baar
//   protected/login route na aaye (needsAuthSdk).
// - Logout (user -> null) par pichle user ki local copies saaf
//   hoti hain; account switch par bhi.

export function needsAuthSdk(pathname, protectedTitles) {
  return Boolean(protectedTitles && protectedTitles[pathname])
    || pathname === '/login';
}

// deps: {
//   loadSdk: () => Promise<{ auth, isFirebaseInitialized, apiPost }>,
//   onAuthState: ('checking'|'authed'|'guest'|'demo') => void,
//   setCurrentUid, clearClientSessionData,
//   syncSession: (apiPost) => Promise<any>,  // per-uid ek baar
//   onError?: (err) => void,
// }
export function createAuthGateListener(deps) {
  let started = false;
  let stopped = false;
  let unsubscribe = null;
  let lastUid = null;
  let syncedUid = null;

  const handleUser = (user, apiPost) => {
    if (stopped) return;
    if (!user) {
      // Asal logout / dusri tab se sign-out: pichle user ki local
      // copies yahin saaf karo (pehle sirf uid null hota tha).
      const hadUser = Boolean(lastUid);
      lastUid = null;
      syncedUid = null;
      deps.setCurrentUid(null);
      deps.onAuthState('guest');
      if (hadUser) deps.clearClientSessionData();
      return;
    }
    if (lastUid && lastUid !== user.uid) {
      deps.clearClientSessionData();
    }
    lastUid = user.uid;
    deps.setCurrentUid(user.uid);
    deps.onAuthState('authed');
    if (syncedUid === user.uid) return;
    syncedUid = user.uid;
    Promise.resolve()
      .then(() => deps.syncSession(apiPost))
      .catch((err) => {
        if (syncedUid === user.uid) syncedUid = null;
        if (deps.onError) deps.onError(err);
      });
  };

  return {
    // Idempotent: kitni bhi baar route change par bulao, SDK load
    // aur listener sirf pehli baar hota hai.
    start() {
      if (started || stopped) return;
      started = true;
      Promise.resolve()
        .then(() => deps.loadSdk())
        .then(({ auth, isFirebaseInitialized, apiPost }) => {
          if (stopped) return;
          if (!isFirebaseInitialized || !auth) {
            deps.onAuthState('demo');
            return;
          }
          unsubscribe = auth.onAuthStateChanged((user) => handleUser(user, apiPost));
        })
        .catch((err) => {
          if (deps.onError) deps.onError(err);
          if (!stopped) deps.onAuthState('demo');
        });
    },
    // Sirf asal unmount par. Route change par kabhi nahi.
    stop() {
      stopped = true;
      if (unsubscribe) unsubscribe();
      unsubscribe = null;
    },
    isStarted() {
      return started;
    },
  };
}
