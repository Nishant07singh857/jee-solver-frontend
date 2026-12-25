// lib/useCoins.js — dashboard wala hi coin balance, har page ke liye.
//
// Dashboard (pages/dashboard.js) balance aise laata hai: POST
// /users/update-streak ke jawab ka newBalance, warna Firestore
// users/{uid}.jeeCoins. Store catalog API par nirbhar tha, isliye
// purane backend par catalog 404 hote hi store 0 coins dikhata tha
// jabki dashboard 10. Ye hook wahi dashboard wala rasta hai:
//   - dono sanket saath maango, newBalance jeet-ta hai (lib/coins)
//   - ek bhi na mile toh coins=null + status='error' (nakli 0 nahi)
//   - refresh() sirf user doc dobara padhta hai (purchase ke baad
//     balance wahi badla hota hai; streak dobara chalana nahi hai)
import { useCallback, useEffect, useRef, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { auth, db, isFirebaseInitialized } from './firebase';
import { authFetch } from './apiAuth';
import { API_BASE_URL } from './config';
import { coinsFromUserDoc, resolveCoinBalance } from './coins';

export function useCoins({ enabled = true } = {}) {
  // status: loading | ready | error ; coins null = abhi pata nahi
  const [state, setState] = useState({ coins: null, status: 'loading' });
  const generationRef = useRef(0);
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      generationRef.current += 1;
    };
  }, []);

  const readUserDoc = useCallback(async (uid) => {
    if (!db) return null;
    const snap = await getDoc(doc(db, 'users', uid));
    return snap.exists() ? snap.data() : null;
  }, []);

  const load = useCallback(async () => {
    const generation = ++generationRef.current;
    const currentUser = auth?.currentUser;
    if (!isFirebaseInitialized || !auth || !db || !currentUser) {
      if (mountedRef.current && generation === generationRef.current) {
        setState({ coins: null, status: 'error' });
      }
      return null;
    }
    setState((prev) => ({ coins: prev.coins, status: 'loading' }));
    // Dashboard ki tarah dono sanket; ek fail ho toh dusra kaam kare.
    const [streakResult, docResult] = await Promise.allSettled([
      authFetch(
        `${API_BASE_URL}/users/update-streak?uid=${currentUser.uid}`,
        { method: 'POST' }
      ).then(async (res) => (res.ok ? res.json() : null)),
      readUserDoc(currentUser.uid),
    ]);
    if (!mountedRef.current || generation !== generationRef.current) return null;
    const serverCoins = streakResult.status === 'fulfilled'
      ? streakResult.value?.newBalance
      : null;
    const userDoc = docResult.status === 'fulfilled' ? docResult.value : null;
    const coins = resolveCoinBalance(serverCoins, userDoc);
    setState(coins === null
      ? { coins: null, status: 'error' }
      : { coins, status: 'ready' });
    return coins;
  }, [readUserDoc]);

  // Purchase ke baad: sirf doc dobara padho (server ne wahi kata hai).
  const refresh = useCallback(async () => {
    const generation = ++generationRef.current;
    const currentUser = auth?.currentUser;
    if (!db || !currentUser) return null;
    try {
      const userDoc = await readUserDoc(currentUser.uid);
      const coins = coinsFromUserDoc(userDoc);
      if (!mountedRef.current || generation !== generationRef.current) return null;
      if (coins !== null) setState({ coins, status: 'ready' });
      return coins;
    } catch {
      // Purana balance hi dikhta rahe; nakli number nahi banega.
      return null;
    }
  }, [readUserDoc]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial server fetch
    if (enabled) load();
  }, [enabled, load]);

  return { ...state, refresh, reload: load };
}
