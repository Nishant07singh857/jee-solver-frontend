// lib/firebaseAuth.js — Firebase app+auth init, env-only, no fake
// auth (P3). Firestore yahan NAHI hai (runtime audit H-2): _app,
// apiAuth, auth guard aur login ko sirf auth chahiye, isliye public
// aur guard-only pages par Firestore chunk aata hi nahi. Jin pages
// ko db chahiye woh lib/firebase.js lete hain jo isi app par
// Firestore jodta hai (ek hi app instance).
//
// Pehle yahan do khatarnak fallback the:
//   1. Hardcoded Firebase config — env set na ho toh app chup-chaap
//      ek fixed project se jud jaata tha (galat project par deploy
//      hone ka risk, aur config rotate karna mushkil).
//   2. "Demo mode" mock auth — Firebase init fail ho toh nakli
//      signIn jo hamesha success deta tha aur nakli token banata
//      tha. User ko lagta tha login ho gaya, asal mein kuch nahi hua
//      tha. (apiAuth demo token ko backend tak jaane se rokta tha,
//      lekin UI ka jhooth phir bhi bacha tha.)
//
// Ab ka contract (UI pages isi par imaandaar state dikhayein):
//   - Config sirf NEXT_PUBLIC_FIREBASE_* env se aata hai. Koi
//     hardcoded fallback nahi.
//   - Config missing/invalid ho, ya init fail ho, toh:
//       isFirebaseInitialized === false
//       auth === null, db === null, app === null
//       firebaseConfigError === "<human-readable wajah>"
//     Pages ko auth/db use karne se pehle isFirebaseInitialized
//     check karke "Service unavailable / configuration missing"
//     jaisi saaf state dikhani hai — nakli login kabhi nahi.
//   - Demo mode sirf tab, jab NEXT_PUBLIC_FIREBASE_DEMO_MODE="true"
//     explicitly set ho AUR production build na ho. Demo user ka
//     getIdToken hamesha throw karta hai, isliye demo auth backend
//     tak kisi haal mein nahi pahunch sakta; isFirebaseInitialized
//     demo mein bhi false rehta hai taaki apiAuth backend call
//     roke. isDemoMode se UI "Demo mode" banner dikha sakta hai.
import { initializeApp } from 'firebase/app';
import { getAuth, setPersistence, browserLocalPersistence } from 'firebase/auth';
import {
  firebaseConfig,
  firebaseMissingKeys,
  firebaseConfigError as configError,
  demoModeRequested,
} from './firebaseConfig';

// Config/env ka pure hissa lib/firebaseConfig.js mein hai (SDK-free,
// taaki _app bina Firebase bundle kheenche banner dikha sake).
const missingKeys = firebaseMissingKeys;
const demoRequested = demoModeRequested;
const isProduction = process.env.NODE_ENV === 'production';

let app = null;
let auth = null;
let isFirebaseInitialized = false;
let isDemoMode = false;
let firebaseConfigError = null;

if (missingKeys.length > 0) {
  firebaseConfigError = configError;
} else {
  try {
    app = initializeApp(firebaseConfig);
    auth = getAuth(app);
    setPersistence(auth, browserLocalPersistence).catch((error) => {
      console.error('Firebase persistence error:', error);
    });
    isFirebaseInitialized = true;
  } catch (error) {
    console.error('Firebase initialization failed:', error.message);
    app = null;
    auth = null;
    isFirebaseInitialized = false;
    firebaseConfigError =
      'Firebase failed to initialize. Login is unavailable.';
  }
}

// Demo mode: sirf explicit opt-in par, production mein kabhi nahi,
// aur sirf jab asal Firebase available na ho. Ye asal auth ka
// badlaav nahi hai — UI ko isDemoMode dekh kar saaf batana hai ki
// ye demo hai, aur backend calls apiAuth pehle hi rok deta hai
// (isFirebaseInitialized false hai, demo token throw karta hai).
if (!isFirebaseInitialized && demoRequested && !isProduction) {
  isDemoMode = true;
  firebaseConfigError = null;
  const demoUser = {
    uid: 'demo-user',
    email: 'demo@example.invalid',
    displayName: 'Demo User',
    emailVerified: false,
    // Nakli token kabhi nahi: backend tak demo auth pahunch hi
    // nahi sakta, galti se bhi nahi.
    getIdToken: async () => {
      throw new Error('Demo mode has no backend authentication token.');
    },
  };
  const demoListeners = new Set();
  auth = {
    currentUser: null,
    onAuthStateChanged: (callback) => {
      demoListeners.add(callback);
      const timer = setTimeout(() => callback(auth.currentUser), 0);
      return () => { clearTimeout(timer); demoListeners.delete(callback); };
    },
    signInWithEmailAndPassword: async () => {
      auth.currentUser = demoUser;
      demoListeners.forEach((cb) => cb(demoUser));
      return { user: demoUser };
    },
    createUserWithEmailAndPassword: async () => {
      auth.currentUser = demoUser;
      demoListeners.forEach((cb) => cb(demoUser));
      return { user: demoUser };
    },
    signOut: async () => {
      auth.currentUser = null;
      demoListeners.forEach((cb) => cb(null));
    },
    sendEmailVerification: async () => {},
    sendPasswordResetEmail: async () => {},
  };
} else if (demoRequested && isProduction) {
  // Production mein demo flag set hona operator ki galti hai;
  // chup-chaap ignore karne ke bajaye console mein saaf bolo.
  console.error(
    'NEXT_PUBLIC_FIREBASE_DEMO_MODE is ignored in production builds.'
  );
}

export { app, auth, isFirebaseInitialized, isDemoMode, firebaseConfigError };
export default app;
