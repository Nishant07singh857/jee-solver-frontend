// lib/apiAuth.js — P0: har backend call ke saath fresh Firebase ID token.
//
// Design:
// - Token har call par Firebase Auth ke current user se `getIdToken()` se
//   liya jaata hai. Hum token kahin cache/store nahi karte; SDK khud
//   expired token refresh kar deta hai.
// - Login na ho (ya demo-mode fallback chal raha ho) toh backend call
//   hoti hi nahi: AuthRequiredError throw hota hai aur (default) user
//   /login par bheja jaata hai. Demo-mode ka nakli token kabhi backend
//   ko nahi bheja jaata.
// - Backend se 401 aaye toh bhi wahi: session-expired message ke saath
//   AuthRequiredError + /login redirect. Chup-chaap fail nahi hota.
// - `redirectOnAuthRequired: false` sirf background/optional calls ke
//   liye hai (jaise quiz explanation prefetch) ya jahan page khud saaf
//   message dikhata hai (quiz chat/explanation) — wahan redirect quiz
//   state uda deta. Call phir bhi bina token ke nahi jaati.
// - Multipart/FormData par Content-Type yahan zabardasti nahi lagta;
//   browser/axios khud sahi boundary ke saath lagata hai. Sirf
//   Authorization header jodta hai ye helper.

// Runtime audit H-2: axios + Firebase SDK yahan static import the,
// isliye apiAuth chhoone wala har page (aur _app ke zariye har page)
// ~206KB gz extra kheenchta tha. Ab dono lazy dynamic import hain —
// pehli asal API call par load hote hain, first-load bundle mein
// nahi. Saare exports pehle se async the, isliye call sites nahi
// badle.
import { isFirebaseConfigured } from './firebaseConfig';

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

export const LOGIN_PATH = '/login';
export const AUTH_REQUIRED_MESSAGE = 'Please log in to continue.';
export const SESSION_EXPIRED_MESSAGE =
  'Your session has expired. Please log in again.';

export class AuthRequiredError extends Error {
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
    // Hard redirect jaan-boojh kar: session expire par poora state saaf ho.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.href = LOGIN_PATH;
  }
}

// auth.currentUser page load ke turant baad null ho sakta hai jab tak
// Firebase session restore na kar le. Isliye currentUser na mile toh
// pehle onAuthStateChanged event ka intezaar karo, warna logged-in
// user galti se login page par bhej diya jayega.
async function waitForCurrentUser() {
  // Config hi na ho toh SDK load karne ka matlab nahi (demo/unavailable).
  if (!isFirebaseConfigured) return null;
  const { auth, isFirebaseInitialized, onAuthStateChanged } = await loadFirebase();
  // Demo-mode fallback (lib/firebase.js): asal Firebase user hai hi
  // nahi, isliye koi token nahi milega — nakli demo token backend ko
  // kabhi nahi bhejna.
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

export async function getIdToken({ redirectOnAuthRequired = true } = {}) {
  const user = await waitForCurrentUser();
  if (!user || typeof user.getIdToken !== 'function') {
    if (redirectOnAuthRequired) redirectToLogin();
    throw new AuthRequiredError(AUTH_REQUIRED_MESSAGE);
  }

  let token;
  try {
    token = await user.getIdToken();
  } catch (err) {
    if (redirectOnAuthRequired) redirectToLogin();
    throw new AuthRequiredError(SESSION_EXPIRED_MESSAGE);
  }

  // Belt-and-braces: demo token kisi haal mein backend tak na pahunche.
  if (!token || token === 'demo-token') {
    if (redirectOnAuthRequired) redirectToLogin();
    throw new AuthRequiredError(AUTH_REQUIRED_MESSAGE);
  }
  return token;
}

export async function getAuthHeaders(extraHeaders, options) {
  const token = await getIdToken(options);
  return { ...(extraHeaders || {}), Authorization: `Bearer ${token}` };
}

function throwSessionExpired(redirectOnAuthRequired) {
  if (redirectOnAuthRequired) redirectToLogin();
  throw new AuthRequiredError(SESSION_EXPIRED_MESSAGE);
}

// fetch wale call sites ke liye. options.headers plain object ya
// Headers instance ho sakta hai; FormData body par Content-Type
// yahan set nahi hota.
export async function authFetch(url, options = {}, authOptions = {}) {
  const { redirectOnAuthRequired = true } = authOptions;
  let extraHeaders = {};
  if (options.headers instanceof Headers) {
    options.headers.forEach((value, key) => {
      extraHeaders[key] = value;
    });
  } else if (options.headers) {
    extraHeaders = options.headers;
  }
  const headers = await getAuthHeaders(extraHeaders, {
    redirectOnAuthRequired,
  });
  const response = await fetch(url, { ...options, headers });
  if (response.status === 401) {
    throwSessionExpired(redirectOnAuthRequired);
  }
  return response;
}

// axios wale call sites ke liye. config (timeout, headers aadi) jaisa
// hai waisa aage jaata hai, sirf Authorization header judta hai.
export async function apiGet(url, config = {}, authOptions = {}) {
  const { redirectOnAuthRequired = true } = authOptions;
  try {
    const headers = await getAuthHeaders(config.headers, {
      redirectOnAuthRequired,
    });
    const axios = await loadAxios();
    return await axios.get(url, { ...config, headers });
  } catch (err) {
    if (err && err.response && err.response.status === 401) {
      throwSessionExpired(redirectOnAuthRequired);
    }
    throw err;
  }
}

export async function apiPost(url, data, config = {}, authOptions = {}) {
  const { redirectOnAuthRequired = true } = authOptions;
  try {
    const headers = await getAuthHeaders(config.headers, {
      redirectOnAuthRequired,
    });
    const axios = await loadAxios();
    return await axios.post(url, data, { ...config, headers });
  } catch (err) {
    if (err && err.response && err.response.status === 401) {
      throwSessionExpired(redirectOnAuthRequired);
    }
    throw err;
  }
}

export async function apiPut(url, data, config = {}, authOptions = {}) {
  const { redirectOnAuthRequired = true } = authOptions;
  try {
    const headers = await getAuthHeaders(config.headers, {
      redirectOnAuthRequired,
    });
    const axios = await loadAxios();
    return await axios.put(url, data, { ...config, headers });
  } catch (err) {
    if (err && err.response && err.response.status === 401) {
      throwSessionExpired(redirectOnAuthRequired);
    }
    throw err;
  }
}
