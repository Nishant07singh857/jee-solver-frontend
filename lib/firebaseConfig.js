// lib/firebaseConfig.js — Firebase config ka pure (SDK-free) hissa.
//
// Runtime audit H-2: _app har page par Firebase (app+auth+firestore)
// kheench raha tha sirf isliye ki use banner ke liye
// isFirebaseInitialized/isDemoMode/firebaseConfigError chahiye the.
// Ye teeno env se tay hote hain, SDK se nahi — isliye ye file koi
// firebase import nahi karti. _app aur useAuthGuard sirf ye padhte
// hain; asal SDK lazy dynamic import se aata hai. lib/firebase.js
// bhi yahin se config leta hai taaki ek hi sach rahe.

export const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
  measurementId: process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID,
};

const REQUIRED_KEYS = ['apiKey', 'authDomain', 'projectId', 'appId'];

const PLACEHOLDER = /your-|placeholder|example|xxxx/i;
export const firebaseMissingKeys = REQUIRED_KEYS.filter(
  (key) =>
    !firebaseConfig[key] ||
    !String(firebaseConfig[key]).trim() ||
    PLACEHOLDER.test(String(firebaseConfig[key]))
);

// Config maujood hai ya nahi. Dhyaan: SDK init phir bhi fail ho sakta
// hai (galat values) — woh lib/firebase.js ka isFirebaseInitialized
// batata hai. Banner/gate ke liye config-presence hi sahi signal hai:
// config hi na ho toh SDK load karne ka koi matlab nahi.
export const isFirebaseConfigured = firebaseMissingKeys.length === 0;

export const firebaseConfigError = isFirebaseConfigured
  ? null
  : 'Firebase is not configured (missing NEXT_PUBLIC_FIREBASE_* ' +
    'environment variables). Login is unavailable.';

const isProduction = process.env.NODE_ENV === 'production';

// Demo mode sirf explicit opt-in, production mein kabhi nahi, aur
// sirf jab asal Firebase configured na ho (lib/firebase.js wala hi
// contract).
export const isDemoMode =
  !isFirebaseConfigured &&
  process.env.NEXT_PUBLIC_FIREBASE_DEMO_MODE === 'true' &&
  !isProduction;

export const demoModeRequested =
  process.env.NEXT_PUBLIC_FIREBASE_DEMO_MODE === 'true';

