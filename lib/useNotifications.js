// lib/useNotifications.js — Guide Layer 20 data hooks.
// Server hi sach hai: list sirf apni (token uid), preferences
// defaults bhi server se. Background calls hain, isliye auth fail
// par login redirect nahi -- component saaf error dikhata hai.
import { useCallback, useEffect, useState } from 'react';
import { apiGet, apiPost, apiPut } from './apiAuth';
import { API_BASE_URL } from './config';

const NO_REDIRECT = { redirectOnAuthRequired: false };

export function useNotifications({ redirectOnAuthRequired = false } = {}) {
  const [state, setState] = useState({
    items: [],
    unreadCount: 0,
    status: 'loading', // loading|error|ready
  });

  const refresh = useCallback(async () => {
    try {
      const resp = await apiGet(
        `${API_BASE_URL}/users/notifications?limit=20`,
        {},
        { redirectOnAuthRequired }
      );
      setState({
        items: resp.data.notifications || [],
        unreadCount: resp.data.unreadCount || 0,
        status: 'ready',
      });
      return resp.data;
    } catch (err) {
      setState((prev) => ({ ...prev, status: 'error' }));
      return null;
    }
  }, [redirectOnAuthRequired]);

  useEffect(() => {
    // Mount par server se list laana hi effect ka kaam hai; setState
    // sirf await ke baad hota hai, synchronously kabhi nahi.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    refresh();
  }, [refresh]);

  const markRead = useCallback(async (item) => {
    if (item.read) return;
    // Optimistic: badge turant ghate; server fail ho toh refresh
    // par asal state wapas aa jaayegi.
    setState((prev) => ({
      ...prev,
      items: prev.items.map(
        (n) => (n.id === item.id ? { ...n, read: true } : n)
      ),
      unreadCount: Math.max(0, prev.unreadCount - 1),
    }));
    try {
      await apiPost(
        `${API_BASE_URL}/users/notifications/${item.id}/read`,
        {},
        {},
        NO_REDIRECT
      );
    } catch (err) {
      refresh();
    }
  }, [refresh]);

  const setStatus = useCallback((status) => {
    setState((prev) => ({ ...prev, status }));
  }, []);

  return { ...state, refresh, markRead, setStatus };
}

export function useNotificationPreferences() {
  const [state, setState] = useState({ prefs: null, loadError: '' });

  const refresh = useCallback(async () => {
    try {
      const resp = await apiGet(
        `${API_BASE_URL}/users/notification-preferences`,
        {},
        NO_REDIRECT
      );
      setState({ prefs: resp.data.preferences, loadError: '' });
      return resp.data;
    } catch (err) {
      setState((prev) => ({
        ...prev,
        loadError: err.code === 'AUTH_REQUIRED'
          ? err.message
          : 'Could not load notification preferences.',
      }));
      return null;
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const setPrefs = useCallback((prefs) => {
    setState((prev) => ({ ...prev, prefs }));
  }, []);

  const setLoadError = useCallback((loadError) => {
    setState((prev) => ({ ...prev, loadError }));
  }, []);

  const save = useCallback(async (next) => {
    const resp = await apiPut(
      `${API_BASE_URL}/users/notification-preferences`,
      next,
      {},
      NO_REDIRECT
    );
    setState({ prefs: resp.data.preferences, loadError: '' });
    return resp.data.preferences;
  }, []);

  return { ...state, setPrefs, setLoadError, refresh, save };
}
