import React, { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/router';
import { Bell } from 'lucide-react';
import { useNotifications } from '../lib/useNotifications';
import { toast } from '../lib/toast';

// Guide Layer 20: in-app notification bell (dashboard header).
// List apni hi aati hai (server token uid se filter karta hai),
// nayi pehle. Item click -> read mark + uske internal link par jao.
// Background call hai, isliye auth fail par login redirect nahi --
// dropdown mein saaf error dikhta hai, dashboard state nahi udta.
const NotificationBell = () => {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const {
    items, unreadCount, status, setStatus, refresh, markRead,
    markAllRead, markingAllRead, markAllError,
    nextCursor, loadMore, loadingMore, loadMoreError,
  } = useNotifications();
  const rootRef = useRef(null);
  const bellRef = useRef(null);
  const panelHeadingRef = useRef(null);
  const [retrying, setRetrying] = useState(false);
  // Ek item mark-read fail ka chhota note — isi component ki
  // state. Hook fail par optimistic read ko rollback kar deta
  // hai; woh read -> unread paltaav hi fail ka sanket hai.
  const [markReadError, setMarkReadError] = useState('');
  const pendingMarkRef = useRef(null);
  const sawOptimisticReadRef = useRef(false);
  const itemsRef = useRef(items);
  useEffect(() => { itemsRef.current = items; }, [items]);
  useEffect(() => {
    const pendingId = pendingMarkRef.current;
    if (!pendingId) return;
    const current = items.find((n) => n.id === pendingId);
    if (!current) return;
    if (current.read) {
      sawOptimisticReadRef.current = true;
    } else if (sawOptimisticReadRef.current) {
      pendingMarkRef.current = null;
      sawOptimisticReadRef.current = false;
      setMarkReadError('That notification could not be marked as read. It is still unread — please try again.');
    }
  }, [items]);

  useEffect(() => {
    if (!open) return undefined;
    const onClick = (e) => {
      if (rootRef.current && !rootRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const onKey = (e) => {
      if (e.key === 'Escape') {
        setOpen(false);
        bellRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const toggle = () => {
    if (!open) {
      refresh();
      setOpen(true);
      // Panel khulne par focus andar (heading par), Escape par
      // wapas bell par — neeche key handler mein hai (C1/G13).
      setTimeout(() => panelHeadingRef.current?.focus(), 30);
    } else {
      setOpen(false);
    }
  };

  const markAllAttemptedRef = useRef(false);
  const handleMarkAllRead = () => {
    markAllAttemptedRef.current = true;
    markAllRead();
  };
  // Safalta ka toast tabhi jab asal mein unread 0 ho gaya aur
  // error nahi aaya — fail par jhootha success nahi (G1 imaandaari).
  useEffect(() => {
    if (!markAllAttemptedRef.current || markingAllRead) return;
    markAllAttemptedRef.current = false;
    if (!markAllError && unreadCount === 0) {
      toast('All notifications marked as read.', 'success');
    }
  }, [markingAllRead, markAllError, unreadCount]);

  const handleItemClick = async (item) => {
    if (!item.read) {
      pendingMarkRef.current = item.id;
      sawOptimisticReadRef.current = false;
      setMarkReadError('');
    }
    const result = markRead(item);
    if (item.link && item.link.startsWith('/') && !item.link.startsWith('//')) {
      // Link wala item navigate karta hai; note yahan dikhega hi
      // nahi, isliye intezaar mat karo.
    } else {
      // Panel khula rehta hai: fail ka note yahin dikhna chahiye.
      // Rollback render se pehle ho gaya ho toh timeout par asal
      // state dekh kar faisla karo.
      await result;
      setTimeout(() => {
        if (pendingMarkRef.current !== item.id) return;
        const current = itemsRef.current.find((n) => n.id === item.id);
        pendingMarkRef.current = null;
        sawOptimisticReadRef.current = false;
        if (current && !current.read) {
          setMarkReadError('That notification could not be marked as read. It is still unread — please try again.');
        }
      }, 0);
    }
    if (item.link && item.link.startsWith('/') && !item.link.startsWith('//')) {
      setOpen(false);
      router.push(item.link);
    }
    // Link na ho toh panel khula rehta hai — padhna yahin hota
    // hai, band karke user ko andhere mein nahi chhodte (C1).
  };

  const badge = unreadCount > 99 ? '99+' : String(unreadCount);

  return (
    <div ref={rootRef} style={{ position: 'relative' }}>
      <button
        type="button"
        ref={bellRef}
        aria-label={unreadCount > 0
          ? `Notifications, ${unreadCount} unread`
          : 'Notifications'}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={toggle}
        style={{
          background: 'none', border: 'none', cursor: 'pointer',
          color: 'inherit', position: 'relative', padding: '10px', minWidth: 44, minHeight: 44, justifyContent: 'center',
          display: 'flex', alignItems: 'center',
        }}
      >
        <Bell aria-hidden="true" />
        {unreadCount > 0 && (
          <span style={{
            position: 'absolute', top: '-2px', right: '-4px',
            background: '#dc2626', color: '#fff', /* white 4.83:1 AA */ borderRadius: '999px',
            fontSize: '0.75rem', fontWeight: 800, padding: '1px 5px',
            lineHeight: 1.4,
          }}>
            {badge}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Notifications"
          className="notification-panel"
          style={{
            position: 'absolute', right: 0, top: 'calc(100% + 8px)',
            width: 'min(340px, 90vw)', maxHeight: '70vh', overflowY: 'auto',
            background: 'var(--app-bg)', border: '1px solid var(--app-border)',
            borderRadius: '14px', boxShadow: '0 18px 40px rgba(0,0,0,0.5)',
            zIndex: 60, padding: '10px',
          }}
        >
          <div style={{
            display: 'flex', alignItems: 'center',
            justifyContent: 'space-between', gap: '8px',
            margin: '2px 6px 8px',
          }}>
            <p ref={panelHeadingRef} tabIndex={-1} style={{
              margin: 0, fontWeight: 800, color: 'var(--app-ink)',
              fontSize: '0.95rem',
            }}>
              Notifications
            </p>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={handleMarkAllRead}
                disabled={markingAllRead}
                aria-busy={markingAllRead}
                style={{
                  background: 'none', border: 'none', color: 'var(--app-blue-text)',
                  fontWeight: 700, fontSize: '0.82rem', padding: '0 6px',
                  cursor: markingAllRead ? 'wait' : 'pointer',
                  opacity: 1,
                }}
              >
                {markingAllRead ? 'Marking…' : 'Mark all read'}
              </button>
            )}
          </div>
          {markAllError && (
            <p role="alert" style={{ color: 'var(--app-alert)', margin: '6px', fontSize: '0.85rem' }}>
              {markAllError}
            </p>
          )}
          {status === 'loading' && items.length === 0 && (
            <p role="status" style={{ color: 'var(--app-muted)', margin: '6px' }}>
              Loading notifications…
            </p>
          )}
          {status === 'error' && (
            <div style={{ margin: '6px' }}>
              <p role="alert" style={{ color: 'var(--app-alert)' }}>
                Notifications could not load. Check your connection, then retry.
              </p>
              <button
                type="button"
                disabled={retrying}
                aria-busy={retrying}
                onClick={async () => {
                  if (retrying) return;
                  setRetrying(true);
                  setStatus('loading');
                  try { await refresh(); } finally { setRetrying(false); }
                }}
                style={{
                  background: '#2563eb', color: '#fff', border: 'none',
                  borderRadius: '8px', padding: '6px 14px',
                  fontWeight: 700, cursor: retrying ? 'wait' : 'pointer',
                  opacity: 1,
                }}
              >
                {retrying ? 'Retrying…' : 'Retry'}
              </button>
            </div>
          )}
          {status === 'ready' && items.length === 0 && (
            <div style={{ margin: '6px' }}>
              <p style={{ color: 'var(--app-muted)', margin: '0 0 10px' }}>
                No notifications yet. Battle wins, streak milestones and
                mock results will show up here.
              </p>
              <button
                type="button"
                onClick={() => { setOpen(false); router.push('/practice'); }}
                style={{
                  background: '#2563eb', color: '#fff', border: 'none',
                  borderRadius: '8px', padding: '8px 16px', minHeight: 44,
                  fontWeight: 700, cursor: 'pointer',
                }}
              >
                Start practice
              </button>
            </div>
          )}
          {markReadError && (
            <p role="alert" style={{ color: 'var(--app-alert)', margin: '6px', fontSize: '0.85rem' }}>
              {markReadError}
            </p>
          )}
          {items.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => handleItemClick(item)}
              style={{
                display: 'block', width: '100%', textAlign: 'left',
                background: item.read ? 'transparent' : 'rgba(37, 99, 235,0.14)',
                border: 'none', borderRadius: '10px', padding: '9px 10px',
                cursor: 'pointer', color: 'var(--app-ink)',
              }}
            >
              <span style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
                <strong style={{ fontSize: '0.88rem' }}>{item.title}</strong>
                {!item.read && (
                  <span className="sr-only">(unread)</span>
                )}
                {!item.read && (
                  <span aria-hidden="true" style={{
                    width: '8px', height: '8px', borderRadius: '50%',
                    background: '#2563EB', flexShrink: 0, marginTop: '5px',
                  }} />
                )}
              </span>
              <span style={{ display: 'block', fontSize: '0.82rem', color: 'var(--app-text)', marginTop: '2px' }}>
                {item.body}
              </span>
              {item.createdAtEpoch && (
                <span style={{ display: 'block', fontSize: '0.8rem', color: 'var(--app-muted)', marginTop: '3px' }}>
                  {new Date(item.createdAtEpoch * 1000).toLocaleString('en-IN', {
                    day: 'numeric', month: 'short',
                    hour: 'numeric', minute: '2-digit',
                  })}
                </span>
              )}
            </button>
          ))}
          {loadMoreError && (
            <p role="alert" style={{ color: 'var(--app-alert)', margin: '6px', fontSize: '0.85rem' }}>
              {loadMoreError}
            </p>
          )}
          {nextCursor !== null && status === 'ready' && (
            <button
              type="button"
              onClick={loadMore}
              disabled={loadingMore}
              aria-busy={loadingMore}
              style={{
                display: 'block', width: '100%', minHeight: 44,
                background: 'var(--app-card)', color: 'var(--app-blue-text)',
                border: '1px solid var(--app-border)',
                borderRadius: '10px', padding: '9px 10px', marginTop: '6px',
                fontWeight: 700, cursor: loadingMore ? 'wait' : 'pointer',
                opacity: 1,
              }}
            >
              {loadingMore ? 'Loading older…' : 'Load older notifications'}
            </button>
          )}
          {nextCursor === null && status === 'ready' && items.length > 0 && (
            <p role="status" style={{ color: 'var(--app-muted)', margin: '6px', fontSize: '0.82rem' }}>
              Showing all {items.length} notification{items.length === 1 ? '' : 's'}.
            </p>
          )}
        </div>
      )}
      <style jsx>{`
        @media (max-width: 640px) {
          .notification-panel {
            position: fixed !important;
            left: 16px !important;
            right: 16px !important;
            width: auto !important;
            top: 76px !important;
            max-height: calc(100vh - 92px) !important;
            max-height: calc(100dvh - 92px) !important;
          }
        }
      `}</style>
    </div>
  );
};

export default NotificationBell;
