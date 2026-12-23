// lib/errorTracking.js — env-gated error tracking (P3 final).
//
// Bina NEXT_PUBLIC_SENTRY_DSN ke kuch nahi hota: SDK chunk load hi
// nahi hota, koi network call nahi. DSN ho toh @sentry/browser
// lazily import hota hai (halka browser SDK; @sentry/nextjs ka
// webpack/config compose jaan-boojh kar nahi liya). PII band hai:
// sendDefaultPii false, aur beforeSend Authorization/Cookie headers
// aur query string hata deta hai taaki token/uid kabhi na jaaye.

const DSN = process.env.NEXT_PUBLIC_SENTRY_DSN;
let sentryPromise = null;
let initStarted = false;

export function isErrorTrackingEnabled() {
  return Boolean(DSN && String(DSN).trim());
}

function scrub(event) {
  try {
    if (event.request) {
      if (event.request.headers) {
        delete event.request.headers.Authorization;
        delete event.request.headers.authorization;
        delete event.request.headers.Cookie;
        delete event.request.headers.cookie;
      }
      delete event.request.query_string;
      delete event.request.data;
      delete event.request.cookies;
    }
    delete event.user;
  } catch {
    // Scrub fail ho toh event bhej hi mat — token leak se behtar hai.
    return null;
  }
  return event;
}

function loadSentry() {
  if (!isErrorTrackingEnabled() || typeof window === 'undefined') {
    return Promise.resolve(null);
  }
  if (!sentryPromise) {
    sentryPromise = import('@sentry/browser')
      .then((Sentry) => {
        if (!initStarted) {
          initStarted = true;
          Sentry.init({
            dsn: DSN,
            sendDefaultPii: false,
            tracesSampleRate: 0,
            beforeSend: scrub,
          });
        }
        return Sentry;
      })
      .catch((err) => {
        console.error('Error tracking failed to load:', err);
        return null;
      });
  }
  return sentryPromise;
}

export function initErrorTracking() {
  // Fire-and-forget; bina DSN ye turant no-op hai.
  loadSentry();
}

export function captureError(error, context) {
  if (!isErrorTrackingEnabled()) return;
  loadSentry().then((Sentry) => {
    if (Sentry) Sentry.captureException(error, context ? { extra: context } : undefined);
  });
}
