import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, AlertTriangle, XCircle, Info, X } from 'lucide-react';
import { TOAST_EVENT } from '../lib/toast';

// components/Toast.js — lib/toast.js ke 'jee-toast' event ka
// listener. pages/_app.js mein ek baar mount hota hai.
//
// - aria-live="polite" region hamesha DOM mein rehta hai, taaki
//   screen reader naya toast announce kare.
// - Type sirf rang se nahi: icon + shabd ("Success:"/"Error:")
//   dono hain, isliye rang na dikhe toh bhi matlab saaf hai.
// - Auto-dismiss (error 6s, baaki 4s), hover/focus par rukta
//   hai taaki Undo dabane ka samay mile. Ek saath zyada se
//   zyada 3 toast, purana pehle hata hai.
const TYPE_META = {
  success: { icon: CheckCircle2, label: 'Success' },
  error: { icon: XCircle, label: 'Error' },
  warning: { icon: AlertTriangle, label: 'Warning' },
  info: { icon: Info, label: 'Info' },
};

const MAX_TOASTS = 3;

export default function Toast() {
  const [toasts, setToasts] = useState([]);
  const timersRef = useRef(new Map());

  const clearTimer = useCallback((id) => {
    const timer = timersRef.current.get(id);
    if (timer) {
      clearTimeout(timer);
      timersRef.current.delete(id);
    }
  }, []);

  const dismiss = useCallback(
    (id) => {
      clearTimer(id);
      setToasts((prev) => prev.filter((item) => item.id !== id));
    },
    [clearTimer]
  );

  const startTimer = useCallback(
    (item) => {
      clearTimer(item.id);
      const timer = setTimeout(() => dismiss(item.id), item.duration);
      timersRef.current.set(item.id, timer);
    },
    [clearTimer, dismiss]
  );

  useEffect(() => {
    const onToast = (event) => {
      const detail = event && event.detail;
      if (!detail || !detail.message) return;
      const item = {
        id: detail.id || `toast-${Date.now()}`,
        message: String(detail.message),
        type: TYPE_META[detail.type] ? detail.type : 'info',
        duration:
          typeof detail.duration === 'number' && detail.duration > 0
            ? detail.duration
            : 4000,
        actionLabel: detail.actionLabel || null,
        onAction: typeof detail.onAction === 'function' ? detail.onAction : null,
      };
      setToasts((prev) => {
        const next = [...prev, item];
        // Zyada ho jayein toh sabse purane hatao (timer samet).
        while (next.length > MAX_TOASTS) {
          const removed = next.shift();
          clearTimer(removed.id);
        }
        return next;
      });
      startTimer(item);
    };

    window.addEventListener(TOAST_EVENT, onToast);
    const timers = timersRef.current;
    return () => {
      window.removeEventListener(TOAST_EVENT, onToast);
      timers.forEach((timer) => clearTimeout(timer));
      timers.clear();
    };
  }, [clearTimer, startTimer]);

  return (
    <div className="toast-region" aria-live="polite" aria-atomic="false">
      {toasts.map((item) => {
        const meta = TYPE_META[item.type];
        const Icon = meta.icon;
        return (
          <div
            key={item.id}
            className={`toast toast-${item.type}`}
            role="status"
            onMouseEnter={() => clearTimer(item.id)}
            onMouseLeave={() => startTimer(item)}
            onFocus={() => clearTimer(item.id)}
            onBlur={() => startTimer(item)}
          >
            <span className="toast-icon" aria-hidden="true">
              <Icon size={20} />
            </span>
            <span className="toast-message">
              <span className="sr-only">{meta.label}: </span>
              {item.message}
            </span>
            {item.actionLabel && item.onAction && (
              <button
                type="button"
                className="toast-action"
                onClick={() => {
                  item.onAction();
                  dismiss(item.id);
                }}
              >
                {item.actionLabel}
              </button>
            )}
            <button
              type="button"
              className="toast-close"
              aria-label="Dismiss notification"
              onClick={() => dismiss(item.id)}
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
