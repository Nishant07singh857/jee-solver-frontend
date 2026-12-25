// lib/useNotifications.js — notification data hooks.
// Server hi sach hai. Quality sweep F11: overlapping refresh race
// aur unmount ke baad setState band hai (generation + mounted
// guard); mark-read fail ho toh exact purani state wapas aati hai,
// sirf unread count ka andaza nahi.
import { useCallback, useEffect, useRef, useState } from 'react';
import { apiGet, apiPost, apiPut } from './apiAuth';
import { API_BASE_URL } from './config';
import {
  mergeNotificationItems, validNextCursor, notificationsUrl,
} from './notificationPage';

const NO_REDIRECT = { redirectOnAuthRequired: false };

export function useNotifications({ redirectOnAuthRequired = false } = {}) {
  const [state, setState] = useState({
    items: [],
    unreadCount: 0,
    status: 'loading',
    nextCursor: null,
    loadingMore: false,
    loadMoreError: '',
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
      const resp = await apiGet(
        notificationsUrl(API_BASE_URL, null),
        {},
        { redirectOnAuthRequired }
      );
      if (!mountedRef.current || generation !== generationRef.current) return null;
      setState({
        items: resp.data.notifications || [],
        unreadCount: resp.data.unreadCount || 0,
        status: 'ready',
        nextCursor: validNextCursor(resp.data.nextCursor),
        loadingMore: false,
        loadMoreError: '',
      });
      return resp.data;
    } catch {
      if (mountedRef.current && generation === generationRef.current) {
        setState((prev) => ({ ...prev, status: 'error' }));
      }
      return null;
    }
  }, [redirectOnAuthRequired]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial server fetch
    refresh();
  }, [refresh]);

  // Backend cursor se purani notifications (M-13). Fail ho toh jo
  // list dikh rahi hai woh salamat rehti hai, saaf error + retry.
  const loadMore = useCallback(async () => {
    let cursor = null;
    let alreadyLoading = false;
    setState((prev) => {
      cursor = prev.nextCursor;
      alreadyLoading = prev.loadingMore;
      if (cursor === null || prev.loadingMore) return prev;
      return { ...prev, loadingMore: true, loadMoreError: '' };
    });
    if (cursor === null || alreadyLoading) return null;
    const generation = generationRef.current;
    try {
      const resp = await apiGet(
        notificationsUrl(API_BASE_URL, cursor),
        {},
        { redirectOnAuthRequired }
      );
      if (!mountedRef.current || generation !== generationRef.current) return null;
      setState((prev) => ({
        ...prev,
        items: mergeNotificationItems(prev.items, resp.data.notifications || []),
        unreadCount: typeof resp.data.unreadCount === 'number'
          ? resp.data.unreadCount
          : prev.unreadCount,
        nextCursor: validNextCursor(resp.data.nextCursor),
        loadingMore: false,
        loadMoreError: '',
      }));
      return resp.data;
    } catch {
      if (mountedRef.current && generation === generationRef.current) {
        setState((prev) => ({
          ...prev,
          loadingMore: false,
          loadMoreError: 'Older notifications could not load. Your list above is unchanged — try again.',
        }));
      }
      return null;
    }
  }, [redirectOnAuthRequired]);

  const markRead = useCallback(async (item) => {
    if (item.read) return;
    let previous = null;
    setState((prev) => {
      previous = prev;
      return {
        ...prev,
        items: prev.items.map(
          (n) => (n.id === item.id ? { ...n, read: true } : n)
        ),
        unreadCount: Math.max(0, prev.unreadCount - 1),
      };
    });
    try {
      await apiPost(
        `${API_BASE_URL}/users/notifications/${item.id}/read`,
        {},
        {},
        NO_REDIRECT
      );
    } catch {
      // Exact rollback: jo state optimistic change se pehle thi.
      if (mountedRef.current && previous) setState(previous);
      refresh();
    }
  }, [refresh]);

  const [markingAllRead, setMarkingAllRead] = useState(false);
  const [markAllError, setMarkAllError] = useState('');
  const markingAllRef = useRef(false);
  const markAllRead = useCallback(async () => {
    if (markingAllRef.current) return;
    markingAllRef.current = true;
    setMarkingAllRead(true);
    setMarkAllError('');
    let previous = null;
    setState((prev) => {
      previous = prev;
      return {
        ...prev,
        items: prev.items.map((n) => ({ ...n, read: true })),
        unreadCount: 0,
      };
    });
    try {
      await apiPost(
        `${API_BASE_URL}/users/notifications/read-all`,
        {},
        {},
        NO_REDIRECT
      );
    } catch {
      if (mountedRef.current && previous) setState(previous);
      if (mountedRef.current) {
        setMarkAllError('Could not mark all as read. Please try again.');
      }
      refresh();
    } finally {
      markingAllRef.current = false;
      if (mountedRef.current) setMarkingAllRead(false);
    }
  }, [refresh]);

  const setStatus = useCallback((status) => {
    setState((prev) => ({ ...prev, status }));
  }, []);

  return { ...state, refresh, loadMore, markRead, markAllRead, markingAllRead, markAllError, setStatus };
}

export function useNotificationPreferences() {
  const [state, setState] = useState({ prefs: null, loadError: '' });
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
      const resp = await apiGet(
        `${API_BASE_URL}/users/notification-preferences`,
        {},
        NO_REDIRECT
      );
      if (!mountedRef.current || generation !== generationRef.current) return null;
      setState({ prefs: resp.data.preferences, loadError: '' });
      return resp.data;
    } catch (err) {
      if (mountedRef.current && generation === generationRef.current) {
        setState((prev) => ({
          ...prev,
          loadError: err.code === 'AUTH_REQUIRED'
            ? err.message
            : 'Could not load notification preferences.',
        }));
      }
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
    if (mountedRef.current) {
      setState({ prefs: resp.data.preferences, loadError: '' });
    }
    return resp.data.preferences;
  }, []);

  return { ...state, setPrefs, setLoadError, refresh, save };
}
