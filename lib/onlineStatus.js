// lib/onlineStatus.js — navigator.onLine + online/offline events (L3).
// SSR par hamesha online maano (banner sirf browser mein dikhta hai).

export function isOnline(nav = typeof navigator !== 'undefined' ? navigator : null) {
  return !nav || nav.onLine !== false;
}

export function subscribeOnlineStatus(onChange, target = typeof window !== 'undefined' ? window : null) {
  if (!target || typeof target.addEventListener !== 'function') return () => {};
  const handleOnline = () => onChange(true);
  const handleOffline = () => onChange(false);
  target.addEventListener('online', handleOnline);
  target.addEventListener('offline', handleOffline);
  return () => {
    target.removeEventListener('online', handleOnline);
    target.removeEventListener('offline', handleOffline);
  };
}
