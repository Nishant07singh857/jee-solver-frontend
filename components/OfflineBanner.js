import React, { useSyncExternalStore } from 'react';
import Link from 'next/link';
import { isOnline, subscribeOnlineStatus } from '../lib/onlineStatus';

// L3: global offline banner — net jaaye toh har page par saaf dikhe
// ki server wali cheezein nahi chalengi, aur offline quiz ka rasta
// bhi mile. Online wapas aate hi banner khud hat jaata hai.
const getServerSnapshot = () => true;

export default function OfflineBanner() {
  const online = useSyncExternalStore(subscribeOnlineStatus, isOnline, getServerSnapshot);

  if (online) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      style={{
        background: '#7f1d1d', color: '#fee2e2', textAlign: 'center',
        padding: '10px 16px', fontFamily: "'Inter', sans-serif",
        fontSize: '0.9rem', fontWeight: 600, lineHeight: 1.5,
      }}
    >
      You are offline. Server features will not work until your connection returns —{' '}
      <Link href="/offline-quiz" className="tap-target" style={{ color: '#fecaca', textDecoration: 'underline' }}>
        practice with offline questions
      </Link>{' '}
      meanwhile.
    </div>
  );
}
