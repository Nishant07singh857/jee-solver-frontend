// lib/backendError.js — backend error ko student-dikhane layak
// string mein badlo. FastAPI 422 par detail ek ARRAY hota hai
// ([{loc, msg, type}, ...]); use seedha string state mein daalne
// se React render crash hota tha ("Objects are not valid as a
// React child"). Har error-render site yahi helper use kare.

function truncate(text) {
  const clean = String(text).trim();
  return clean.length > 300 ? `${clean.slice(0, 300)}…` : clean;
}

// Framework ke generic HTTP phrase ("Not Found", "Internal Server
// Error") student ke liye koi jaankari nahi hai — purana backend
// deploy naye route par bilkul yahi bhejta hai aur admin/store par
// sirf "Not Found" dikhta tha. Aisi detail par caller ka imaandaar
// fallback jeet-ta hai; asal server message (jaise "Not enough
// coins") hamesha dikhta hai.
const GENERIC_HTTP_DETAILS = new Set([
  'not found',
  'internal server error',
  'bad request',
  'unauthorized',
  'forbidden',
  'method not allowed',
  'unprocessable entity',
  'service unavailable',
  'bad gateway',
  'gateway timeout',
]);

export function isGenericHttpDetail(detail) {
  return typeof detail === 'string'
    && GENERIC_HTTP_DETAILS.has(detail.trim().toLowerCase());
}

function detailText(detail) {
  if (typeof detail === 'string' && detail.trim()) {
    return isGenericHttpDetail(detail) ? null : truncate(detail);
  }
  if (Array.isArray(detail) && detail.length > 0) {
    const msgs = detail
      .map((d) => {
        if (typeof d === 'string') return d;
        if (d && typeof d.msg === 'string') return d.msg;
        if (d && typeof d.message === 'string') return d.message;
        return null;
      })
      .filter((m) => m && m.trim());
    if (msgs.length) return truncate(msgs.join(' '));
  }
  if (detail && typeof detail === 'object') {
    if (typeof detail.msg === 'string' && detail.msg.trim()) return truncate(detail.msg);
    if (typeof detail.message === 'string' && detail.message.trim()) return truncate(detail.message);
  }
  return null;
}

// Response body ({detail, code, requestId} envelope) se message.
export function backendErrorMessage(data, fallback) {
  if (data && typeof data === 'object') {
    const fromDetail = detailText(data.detail);
    if (fromDetail) return fromDetail;
    if (typeof data.message === 'string' && data.message.trim()
        && !isGenericHttpDetail(data.message)) {
      return truncate(data.message);
    }
  }
  return fallback;
}

// Koi bhi thrown error (axios / authFetch / local Error) se hamesha
// ek string. Server response ho toh usi ka detail; axios ka generic
// "Request failed with status code 422" kabhi nahi dikhta. Bina
// response wala local Error apna message rakhta hai.
export function apiErrorMessage(err, fallback) {
  if (err && err.code === 'AUTH_REQUIRED'
      && typeof err.message === 'string' && err.message.trim()) {
    return truncate(err.message);
  }
  const data = err && err.response ? err.response.data : null;
  if (data !== null && data !== undefined) {
    return backendErrorMessage(data, fallback);
  }
  if (err && typeof err.message === 'string' && err.message.trim()
      && !/^Request failed with status code \d+$/.test(err.message.trim())) {
    return truncate(err.message);
  }
  return fallback;
}

export async function responseErrorMessage(response, fallback) {
  try {
    const data = await response.clone().json();
    return backendErrorMessage(data, fallback);
  } catch {
    return fallback;
  }
}
