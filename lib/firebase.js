// lib/firebase.js — Firestore wala Firebase entry.
// App+auth lib/firebaseAuth.js se aata hai (ek hi instance); yahan
// sirf Firestore judta hai. Sirf woh pages ye import karein jinhein
// asal mein db chahiye — baaki sab firebaseAuth/config se kaam
// chalaye taaki Firestore chunk unke bundle mein na aaye (H-2).
import { getFirestore } from 'firebase/firestore';
import {
  app,
  auth,
  isFirebaseInitialized,
  isDemoMode,
  firebaseConfigError,
} from './firebaseAuth';

let db = null;
if (app && isFirebaseInitialized) {
  try {
    db = getFirestore(app);
  } catch (error) {
    console.error('Firestore initialization failed:', error.message);
    db = null;
  }
}

export { auth, db, isFirebaseInitialized, isDemoMode, firebaseConfigError };
export default app;
