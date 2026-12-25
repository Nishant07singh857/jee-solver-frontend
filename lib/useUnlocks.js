// lib/useUnlocks.js — store unlock state server se.
// GET /users/store/catalog hi sach hai. Quality sweep F11:
// ek saath kai components (dashboard VoiceMentor + profile + store)
// catalog maangein toh ek hi in-flight request share hoti hai
// (private data hai, isliye result cache nahi hota — sirf dedupe);
// overlapping refresh/unmount race generation guard se band hai.
import { useCallback, useEffect, useRef, useState } from 'react';
import { apiGet } from './apiAuth';
import { API_BASE_URL } from './config';
import { apiErrorMessage } from './backendError';

let catalogInFlight = null;
function fetchCatalog(redirectOnAuthRequired) {
  if (!catalogInFlight) {
    catalogInFlight = apiGet(
      `${API_BASE_URL}/users/store/catalog`,
      {},
      { redirectOnAuthRequired }
    ).finally(() => {
      catalogInFlight = null;
    });
  }
  return catalogInFlight;
}

export function useUnlocks({ redirectOnAuthRequired = true, enabled = true } = {}) {
  const [state, setState] = useState({
    loading: true,
    error: '',
    // Balance ka sach lib/useCoins hai; catalog wala sirf jaankari
    // ke liye hai aur load se pehle null rehta hai (nakli 0 nahi).
    jeeCoins: null,
    unlockedItems: [],
    selectedAvatar: null,
    items: [],
  });
  const generationRef = useRef(0);
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      generationRef.current += 1;
    };
  }, []);

  const refresh = useCallback(async () => {
    const generation = ++generationRef.current;
    try {
      const res = await fetchCatalog(redirectOnAuthRequired);
      if (!mountedRef.current || generation !== generationRef.current) return null;
      setState({
        loading: false,
        error: '',
        jeeCoins: typeof res.data.jeeCoins === 'number' ? res.data.jeeCoins : null,
        unlockedItems: res.data.unlocked_items || [],
        selectedAvatar: res.data.selectedAvatar || null,
        items: res.data.items || [],
      });
      return res.data;
    } catch (err) {
      if (mountedRef.current && generation === generationRef.current) {
        setState((prev) => ({
          ...prev,
          loading: false,
          error: apiErrorMessage(err, 'Could not load your unlocks. Please try again.'),
        }));
      }
      return null;
    }
  }, [redirectOnAuthRequired]);

  useEffect(() => {
    if (enabled) refresh();
  }, [refresh, enabled]);

  const itemState = useCallback(
    (itemId) => state.items.find((item) => item.item_id === itemId) || null,
    [state.items]
  );

  const isUnlocked = useCallback(
    (itemId) => state.unlockedItems.includes(itemId),
    [state.unlockedItems]
  );

  return { ...state, refresh, itemState, isUnlocked };
}
