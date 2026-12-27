import React, { useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { isOnline, subscribeOnlineStatus } from '../lib/onlineStatus';

// L3: global offline banner — net jaaye toh har page par saaf dikhe
// ki server wali cheezein nahi chalengi, aur offline quiz ka rasta
// bhi mile. Online wapas aate hi banner khud hat jaata hai.
const getServerSnapshot = () => true;

export default function OfflineBanner() {
  const online = useSyncExternalStore(subscribeOnlineStatus, isOnline, getServerSnapshot);
  const [dismissed, setDismissed] = useState(false);
  // Band kiya hua banner online wapas aane par reset — agli
  // baar offline ho toh phir dikhega (C6).
  if (online && dismissed) setDismissed(false); // render-phase reset

  if (online || dismissed) return null;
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
      You are offline. Server features will not work until your connection returns.
      Still available:{' '}
      <Link href="/offline-quiz" className="tap-target" style={{ color: 'var(--app-alert)', textDecoration: 'underline' }}>
        offline questions
      </Link>{' '}
      and{' '}
      <Link href="/formulas" className="tap-target" style={{ color: 'var(--app-alert)', textDecoration: 'underline' }}>
        the formula library
      </Link>
      .
      <button
        type="button"
        onClick={() => setDismissed(true)}
        aria-label="Dismiss offline notice"
        style={{
          marginLeft: 12, minHeight: 44, minWidth: 44, padding: '8px 14px',
          background: 'transparent', border: '1px solid rgba(254,202,202,0.6)',
          borderRadius: 8, color: '#fee2e2', fontWeight: 600, cursor: 'pointer',
        }}
      >
        Dismiss
      </button>
    </div>
  );
}
