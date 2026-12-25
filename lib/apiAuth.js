// lib/apiAuth.js — har backend call ke saath fresh Firebase ID token.
//
// Design:
// - Token har call par Firebase Auth ke current user se `getIdToken()`
//   se liya jaata hai; hum token kahin cache/store nahi karte.
// - Login na ho (ya demo-mode) toh backend call hoti hi nahi:
//   AuthRequiredError + (default) /login?next=<current page> redirect.
// - Backend se 401 aaye toh pehle ek baar force-refresh token ke
//   saath retry hota hai (token beech mein expire/rotate ho sakta
//   hai); phir bhi 401 ho toh session-expired error + redirect.
// - Har call ka default timeout hai (30s; photo/LLM calls caller
//   zyada de sakta hai) taaki hung request UI ko hamesha latka na de.
// - Token sirf apne API origin (lib/config API_BASE_URL) ko jaata
//   hai — kisi aur URL par Authorization attach nahi hota (F6).
// - Multipart/FormData par Content-Type yahan nahi lagta.
// - axios + Firebase SDK lazy dynamic import hain (bundle).

import { isFirebaseConfigured } from './firebaseConfig.js';
import { API_BASE_URL, isApiConfigured, apiConfigError } from './config.js';
import { safeInternalPath } from './navigation.js';

let firebasePromise = null;
function loadFirebase() {
  if (!firebasePromise) {
    firebasePromise = Promise.all([
      import('./firebaseAuth'),
      import('firebase/auth'),
    ]).then(([fb, authMod]) => ({
      auth: fb.auth,
      isFirebaseInitialized: fb.isFirebaseInitialized,
      onAuthStateChanged: authMod.onAuthStateChanged,
    }));
  }
  return firebasePromise;
}

let axiosPromise = null;
function loadAxios() {
  if (!axiosPromise) {
    axiosPromise = import('axios').then((m) => m.default);
  }
  return axiosPromise;
}

const LOGIN_PATH = '/login';
const AUTH_REQUIRED_MESSAGE = 'Please log in to continue.';
const SESSION_EXPIRED_MESSAGE =
  'Your session has expired. Please log in again.';
export const DEFAULT_API_TIMEOUT_MS = 30000;

class AuthRequiredError extends Error {
  constructor(message = AUTH_REQUIRED_MESSAGE) {
    super(message);
    this.name = 'AuthRequiredError';
    this.code = 'AUTH_REQUIRED';
    this.status = 401;
  }
}

function redirectToLogin() {
  if (typeof window === 'undefined') return;
  if (window.location.pathname !== LOGIN_PATH) {
    const next = safeInternalPath(
      `${window.location.pathname}${window.location.search}`
    );
    const target =
      next && next !== '/dashboard'
        ? `${LOGIN_PATH}?next=${encodeURIComponent(next)}`
        : LOGIN_PATH;
    // Hard redirect jaan-boojh kar: session expire par poora state saaf ho.
    window.location.href = target;
  }
}

// Token sirf apne API origin ko. Relative URL (same-origin) bhi theek
// hai; bahari origin par call yahin ruk jaati hai.
export function isAllowedApiUrl(url, base = API_BASE_URL) {
  try {
    const target = new URL(url, 'http://placeholder.invalid');
    if (!/^https?:\/\//i.test(String(url))) return true; // relative
    const api = new URL(base);
    return target.origin === api.origin;
  } catch {
    return false;
  }
}

async function waitForCurrentUser() {
  if (!isFirebaseConfigured) return null;
  const { auth, isFirebaseInitialized, onAuthStateChanged } = await loadFirebase();
  if (!isFirebaseInitialized || !auth) return null;
  if (auth.currentUser) return auth.currentUser;

  return new Promise((resolve) => {
    let settled = false;
    let unsubscribe = () => {};
    const finish = (user) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      unsubscribe();
      resolve(user || null);
    };
    const timer = setTimeout(() => finish(auth.currentUser), 5000);
    unsubscribe = onAuthStateChanged(
      auth,
      (user) => finish(user),
      () => finish(null)
    );
  });
}

export async function getIdToken({
  redirectOnAuthRequired = true,
  forceRefresh = false,
} = {}) {
  const user = await waitForCurrentUser();
  if (!user || typeof user.getIdToken !== 'function') {
    if (redirectOnAuthRequired) redirectToLogin();
    throw new AuthRequiredError(AUTH_REQUIRED_MESSAGE);
  }
  let token;
  try {
    token = await user.getIdToken(forceRefresh);
  } catch {
    if (redirectOnAuthRequired) redirectToLogin();
    throw new AuthRequiredError(SESSION_EXPIRED_MESSAGE);
  }
  if (!token || token === 'demo-token') {
    if (redirectOnAuthRequired) redirectToLogin();
    throw new AuthRequiredError(AUTH_REQUIRED_MESSAGE);
  }
  return token;
}

// Header casing duplicates saaf karo: caller ka 'authorization' aur
// hamara 'Authorization' dono na jaayein; hamara token jeet-ta hai.
function mergeHeaders(extraHeaders, token) {
  const out = {};
  const seen = new Set();
  const put = (key, value) => {
    const lower = String(key).toLowerCase();
    if (seen.has(lower)) {
      // Purani casing wala hatao, nayi value rakho.
      Object.keys(out).forEach((k) => {
        if (k.toLowerCase() === lower) delete out[k];
      });
    }
    seen.add(lower);
    out[key] = value;
  };
  if (extraHeaders instanceof Headers) {
    extraHeaders.forEach((value, key) => put(key, value));
  } else if (extraHeaders && typeof extraHeaders === 'object') {
    Object.entries(extraHeaders).forEach(([key, value]) => put(key, value));
  }
  put('Authorization', `Bearer ${token}`);
  return out;
}

async function getAuthHeaders(extraHeaders, options) {
  const token = await getIdToken(options);
  return mergeHeaders(extraHeaders, token);
}

function throwSessionExpired(redirectOnAuthRequired) {
  if (redirectOnAuthRequired) redirectToLogin();
  throw new AuthRequiredError(SESSION_EXPIRED_MESSAGE);
}

class ApiNotConfiguredError extends Error {
  constructor() {
    super(apiConfigError || 'Backend API is not configured on this deployment.');
    this.name = 'ApiNotConfiguredError';
    this.code = 'API_NOT_CONFIGURED';
  }
}

function assertAllowedUrl(url) {
  // Backend configured hi nahi hai (Vercel env missing/invalid):
  // token lene ya network call se pehle saaf error. Relative URL
  // banakar apni hi site ko call karna nakli failure hota.
  if (!isApiConfigured) {
    throw new ApiNotConfiguredError();
  }
  if (!isAllowedApiUrl(url)) {
    throw new Error('Refusing to send an auth token to a non-API origin.');
  }
}

// fetch call sites ke liye. Timeout AbortController se; caller ka
// apna signal ho toh dono mein se jo pehle abort kare wahi jeet-ta hai.
export async function authFetch(url, options = {}, authOptions = {}) {
  const { redirectOnAuthRequired = true } = authOptions;
  assertAllowedUrl(url);
  const timeoutMs = options.timeoutMs ?? DEFAULT_API_TIMEOUT_MS;
  const attempt = async (forceRefresh) => {
    const headers = await getAuthHeaders(options.headers, {
      redirectOnAuthRequired,
      forceRefresh,
    });
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const onCallerAbort = () => controller.abort();
    if (options.signal) {
      if (options.signal.aborted) controller.abort();
      else options.signal.addEventListener('abort', onCallerAbort, { once: true });
    }
    try {
      const { timeoutMs: _ignored, ...rest } = options;
      return await fetch(url, { ...rest, headers, signal: controller.signal });
    } finally {
      clearTimeout(timer);
      if (options.signal) options.signal.removeEventListener('abort', onCallerAbort);
    }
  };
  let response = await attempt(false);
  if (response.status === 401) {
    // Ek baar fresh token se retry; body dobara bhejna padta hai,
    // isliye sirf tab jab body replay ho sake (string/FormData/null).
    const replayable =
      options.body === undefined ||
      options.body === null ||
      typeof options.body === 'string' ||
      (typeof FormData !== 'undefined' && options.body instanceof FormData);
    if (replayable) response = await attempt(true);
    if (response.status === 401) throwSessionExpired(redirectOnAuthRequired);
  }
  return response;
}

async function axiosCall(method, url, data, config, authOptions) {
  const { redirectOnAuthRequired = true } = authOptions;
  assertAllowedUrl(url);
  const axios = await loadAxios();
  const attempt = async (forceRefresh) => {
    const headers = await getAuthHeaders(config.headers, {
      redirectOnAuthRequired,
      forceRefresh,
    });
    const finalConfig = {
      timeout: DEFAULT_API_TIMEOUT_MS,
      ...config,
      headers,
    };
    if (method === 'get') return axios.get(url, finalConfig);
    return axios[method](url, data, finalConfig);
  };
  try {
    return await attempt(false);
  } catch (err) {
    if (err && err.response && err.response.status === 401) {
      try {
        return await attempt(true);
      } catch (retryErr) {
        if (retryErr && retryErr.response && retryErr.response.status === 401) {
          throwSessionExpired(redirectOnAuthRequired);
        }
        throw retryErr;
      }
    }
    throw err;
  }
}

export async function apiGet(url, config = {}, authOptions = {}) {
  return axiosCall('get', url, undefined, config, authOptions);
}

export async function apiPost(url, data, config = {}, authOptions = {}) {
  return axiosCall('post', url, data, config, authOptions);
}

export async function apiPut(url, data, config = {}, authOptions = {}) {
  return axiosCall('put', url, data, config, authOptions);
}
