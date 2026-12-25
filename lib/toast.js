// lib/toast.js — shared toast/snackbar ka ek hi darwaza.
//
// Istemal (kisi bhi page/component se):
//   import { toast } from '../lib/toast';
//   toast('Bookmark save ho gaya');                 // success
//   toast('Save nahi hua, dobara try karo', 'error');
//   toast('Bookmark hata diya', 'info', {
//     actionLabel: 'Undo',
//     onAction: () => restoreBookmark(),
//   });
//
// Ye sirf CustomEvent 'jee-toast' dispatch karta hai; asal UI
// components/Toast.js hai jo pages/_app.js mein ek baar mount
// hota hai (aria-live polite, auto-dismiss). Isliye toast() ko
// kahin se bhi bulaya ja sakta hai bina React context ke.
// SSR par (window nahi) ye chup-chaap no-op hai aur false
// return karta hai.

export const TOAST_EVENT = 'jee-toast';

const TOAST_TYPES = ['success', 'error', 'warning', 'info'];

let counter = 0;

export function toast(message, type = 'success', options = {}) {
  if (typeof window === 'undefined' || typeof window.dispatchEvent !== 'function') {
    return false;
  }
  const safeType = TOAST_TYPES.includes(type) ? type : 'info';
  const text = String(message ?? '').trim();
  if (!text) return false;

  counter += 1;
  const detail = {
    id: `toast-${Date.now()}-${counter}`,
    message: text,
    type: safeType,
    // Error padhne mein samay lagta hai, isliye zyada der.
    duration:
      typeof options.duration === 'number' && options.duration > 0
        ? options.duration
        : safeType === 'error'
          ? 6000
          : 4000,
    actionLabel:
      typeof options.actionLabel === 'string' && options.actionLabel.trim()
        ? options.actionLabel.trim()
        : null,
    onAction: typeof options.onAction === 'function' ? options.onAction : null,
  };

  const EventCtor =
    typeof window.CustomEvent === 'function'
      ? window.CustomEvent
      : typeof CustomEvent === 'function'
        ? CustomEvent
        : null;
  if (!EventCtor) return false;

  window.dispatchEvent(new EventCtor(TOAST_EVENT, { detail }));
  return true;
}

export default toast;
