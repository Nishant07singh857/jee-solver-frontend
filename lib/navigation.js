// lib/navigation.js — login ke baad ka `next` path surakshit rakho.
//
// useAuthGuard guest ko /login?next=<page> bhejta hai; login use
// honor kare toh wapas wahi page mile. Lekin `next` URL se aata hai,
// isliye open-redirect ka rasta ban sakta hai (next=https://evil…,
// next=//evil…). Sirf same-origin absolute path chalega, aur login
// par wapas loop bhi nahi.

export function safeInternalPath(raw, fallback = '/dashboard') {
  if (typeof raw !== 'string') return fallback;
  const value = raw.trim();
  if (!value) return fallback;
  // Backslash kuch browsers mein slash ban jaata hai (/\evil.com).
  if (value.includes('\\')) return fallback;
  // Control chars / whitespace URL parsing ko dhokha de sakte hain.
  if (/[\u0000-\u0020\u007f]/.test(value)) return fallback;
  // Sirf ek leading slash: '//host' protocol-relative hai.
  if (!value.startsWith('/') || value.startsWith('//')) return fallback;
  // Scheme kahin bhi ho toh reject (path mein ':' query se pehle).
  const pathPart = value.split(/[?#]/)[0];
  if (pathPart.includes(':')) return fallback;
  // Login/signup par wapas bhejna loop hai.
  if (pathPart === '/login' || pathPart === '/signup') return fallback;
  return value;
}
