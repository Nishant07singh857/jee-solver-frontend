// lib/useUnlocks.js — P2: store unlock state server se.
// GET /users/store/catalog hi sach hai: price, status
// (available/coming_soon), unlocked, selectedAvatar, balance —
// frontend kuch hardcode nahi karta. Jo item unlock nahi hai,
// uski feature UI mein band (locked) dikhti hai; asal enforcement
// server par hai (avatar 403, mock/start advanced gate, mentor
// premium context), ye hook sirf UI ko sach dikhata hai.
import { useCallback, useEffect, useState } from 'react';
import { apiGet } from './apiAuth';
import { API_BASE_URL } from './config';

export function useUnlocks({ redirectOnAuthRequired = true, enabled = true } = {}) {
  const [state, setState] = useState({
    loading: true,
    error: '',
    jeeCoins: 0,
    unlockedItems: [],
    selectedAvatar: null,
    items: [],
  });

  const refresh = useCallback(async () => {
    try {
      const res = await apiGet(
        `${API_BASE_URL}/users/store/catalog`,
        {},
        { redirectOnAuthRequired }
      );
      setState({
        loading: false,
        error: '',
        jeeCoins: res.data.jeeCoins ?? 0,
        unlockedItems: res.data.unlocked_items || [],
        selectedAvatar: res.data.selectedAvatar || null,
        items: res.data.items || [],
      });
      return res.data;
    } catch (err) {
      setState((prev) => ({
        ...prev,
        loading: false,
        error:
          err.code === 'AUTH_REQUIRED'
            ? err.message
            : err.response?.data?.detail || 'Could not load your unlocks. Please try again.',
      }));
      return null;
    }
  }, [redirectOnAuthRequired]);

  useEffect(() => {
    // Guard ready hone se pehle API call nahi (M-3).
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
