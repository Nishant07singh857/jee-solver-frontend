// lib/errorTracking.js — env-gated error tracking.
//
// Bina NEXT_PUBLIC_SENTRY_DSN ke kuch nahi hota: SDK chunk load hi
// nahi hota. DSN ho toh @sentry/browser lazily import hota hai.
// PII band hai (quality sweep F8): sendDefaultPii false, aur
// beforeSend/beforeBreadcrumb request headers/query/body, user,
// breadcrumbs ke data, extra/contexts/tags aur exception messages
// mein se token/email/uid jaise pattern scrub kar dete hain.
// Scrub fail ho toh event bheja hi nahi jaata.

const DSN = process.env.NEXT_PUBLIC_SENTRY_DSN;
let sentryPromise = null;
let initStarted = false;

export function isErrorTrackingEnabled() {
  return Boolean(DSN && String(DSN).trim());
}

const SENSITIVE_KEY = /authorization|cookie|token|password|secret|api[-_]?key|uid|user[-_]?id|email/i;
const TOKEN_LIKE = /Bearer\s+[A-Za-z0-9._-]+/g;
const EMAIL_LIKE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const JWT_LIKE = /eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g;

export function scrubText(value) {
  if (typeof value !== 'string') return value;
  return value
    .replace(TOKEN_LIKE, 'Bearer [redacted]')
    .replace(JWT_LIKE, '[redacted]')
    .replace(EMAIL_LIKE, '[redacted-email]');
}

function scrubValue(value, depth = 0) {
  if (depth > 4) return '[truncated]';
  if (typeof value === 'string') return scrubText(value);
  if (Array.isArray(value)) return value.slice(0, 20).map((v) => scrubValue(v, depth + 1));
  if (value && typeof value === 'object') {
    const out = {};
    Object.entries(value).slice(0, 50).forEach(([key, v]) => {
      out[key] = SENSITIVE_KEY.test(key) ? '[redacted]' : scrubValue(v, depth + 1);
    });
    return out;
  }
  return value;
}

export function scrubBreadcrumb(breadcrumb) {
  try {
    if (!breadcrumb || typeof breadcrumb !== 'object') return null;
    const clean = { ...breadcrumb };
    if (clean.message) clean.message = scrubText(String(clean.message));
    if (clean.data) clean.data = scrubValue(clean.data);
    // URL wale breadcrumbs mein query string token le ja sakti hai.
    if (clean.data && typeof clean.data.url === 'string') {
      clean.data.url = clean.data.url.split('?')[0];
    }
    return clean;
  } catch {
    return null;
  }
}

export function scrubEvent(event) {
  try {
    if (!event || typeof event !== 'object') return null;
    const clean = { ...event };
    delete clean.user;
    if (clean.request) {
      clean.request = { ...clean.request };
      delete clean.request.headers;
      delete clean.request.query_string;
      delete clean.request.data;
      delete clean.request.cookies;
      if (typeof clean.request.url === 'string') {
        clean.request.url = clean.request.url.split('?')[0];
      }
    }
    if (Array.isArray(clean.breadcrumbs)) {
      clean.breadcrumbs = clean.breadcrumbs
        .map(scrubBreadcrumb)
        .filter(Boolean)
        .slice(-20);
    }
    if (clean.extra) clean.extra = scrubValue(clean.extra);
    if (clean.contexts) clean.contexts = scrubValue(clean.contexts);
    if (clean.tags) clean.tags = scrubValue(clean.tags);
    if (clean.message) clean.message = scrubText(String(clean.message));
    if (clean.exception?.values) {
      clean.exception = {
        ...clean.exception,
        values: clean.exception.values.map((v) => ({
          ...v,
          value: v?.value ? scrubText(String(v.value)) : v?.value,
        })),
      };
    }
    return clean;
  } catch {
    return null;
  }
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
            release: process.env.NEXT_PUBLIC_SENTRY_RELEASE || undefined,
            environment:
              process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT ||
              process.env.NODE_ENV ||
              'production',
            beforeSend: scrubEvent,
            beforeBreadcrumb: scrubBreadcrumb,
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
  loadSentry();
}

export function captureError(error, context) {
  if (!isErrorTrackingEnabled()) return;
  loadSentry().then((Sentry) => {
    if (Sentry) {
      // componentStack jaan-boojh kar nahi bhejte (F8): woh user ke
      // page structure ka naksha hai, debug ke liye error hi kaafi hai.
      const { componentStack, ...safeContext } = context || {};
      void componentStack;
      Sentry.captureException(
        error,
        Object.keys(safeContext).length ? { extra: scrubValue(safeContext) } : undefined
      );
    }
  });
}
