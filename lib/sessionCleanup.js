// lib/sessionCleanup.js — shared-device safety (quality sweep F4/F5).
//
// _app ka auth listener current UID yahan rakhta hai taaki storage
// likhne wale pages (mock/assessment/quiz) attempt ko owner se bind
// kar sakein bina Firebase SDK import kiye. Logout / account switch
// par clearClientSessionData() saari user-bound local/session copies
// aur in-memory cache saaf karta hai, aur service-worker caches bhi
// khaali karta hai taaki pichle user ke authenticated shells/answers
// agle user ko na dikhein.
import { invalidateCache } from './clientCache.js';
import {
  MOCK_ATTEMPT_KEY,
  ASSESSMENT_ATTEMPT_KEY,
  QUIZ_PROGRESS_KEY,
  CURRENT_QUIZ_KEY,
} from './attemptStorage.js';
import { BOOKMARK_DETAILS_KEY } from './bookmarks.js';

let currentUid = null;

export function setCurrentUid(uid) {
  currentUid = uid || null;
}

export function getCurrentUid() {
  return currentUid;
}

const LOCAL_KEYS = [MOCK_ATTEMPT_KEY, ASSESSMENT_ATTEMPT_KEY, QUIZ_PROGRESS_KEY, BOOKMARK_DETAILS_KEY];
const SESSION_KEYS = [CURRENT_QUIZ_KEY, 'mockResults'];

export async function clearClientSessionData() {
  invalidateCache();
  try {
    LOCAL_KEYS.forEach((key) => window.localStorage.removeItem(key));
  } catch {
    // private mode: kuch saaf karne ko hai hi nahi
  }
  try {
    SESSION_KEYS.forEach((key) => window.sessionStorage.removeItem(key));
  } catch {
    // ignore
  }
  try {
    if (typeof caches !== 'undefined') {
      const names = await caches.keys();
      await Promise.all(names.map((name) => caches.delete(name)));
    }
  } catch {
    // SW cache saaf na ho toh bhi logout rukna nahi chahiye
  }
}
