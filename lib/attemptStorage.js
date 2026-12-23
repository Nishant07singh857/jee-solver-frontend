// lib/attemptStorage.js — mock/assessment attempt ka local resume.
//
// Flows audit: mock refresh par attempt+jawab+timer gayab ho jaata
// tha; assessment resume mein jawab restore nahi hote the. Server
// attempt authoritative rehta hai (scoring/expiry server ki), ye
// sirf client ki mehnat bachata hai: attemptId, sawal, jawab,
// status aur expiry localStorage mein, taaki refresh ke baad wahi
// attempt wahin se aage badhe. Expiry guzar jaaye toh saved copy
// phenk do — purana attempt submit karne ki koshish bekaar hai,
// server 410 dega aur student confuse hoga.
//
// Storage injected hai taaki pure logic test ho sake.

export function saveAttempt(storage, key, attempt) {
  if (!storage || !attempt || !attempt.attemptId) return false;
  try {
    storage.setItem(key, JSON.stringify({ ...attempt, savedAt: Date.now() }));
    return true;
  } catch {
    return false; // quota/private mode: resume na mile, test chale
  }
}

// Saved attempt laao; expire ho gaya ho ya shape galat ho toh saaf
// karke null do. nowMs test ke liye injectable hai.
export function loadAttempt(storage, key, nowMs = Date.now()) {
  if (!storage) return null;
  let raw = null;
  try {
    raw = storage.getItem(key);
  } catch {
    return null;
  }
  if (!raw) return null;
  let data = null;
  try {
    data = JSON.parse(raw);
  } catch {
    clearAttempt(storage, key);
    return null;
  }
  const valid =
    data &&
    typeof data === 'object' &&
    data.attemptId &&
    Array.isArray(data.questions) &&
    data.questions.length > 0;
  if (!valid) {
    clearAttempt(storage, key);
    return null;
  }
  if (typeof data.expiresAtMs === 'number' && data.expiresAtMs <= nowMs) {
    clearAttempt(storage, key);
    return null;
  }
  return data;
}

export function clearAttempt(storage, key) {
  if (!storage) return;
  try {
    storage.removeItem(key);
  } catch {
    // ignore
  }
}

export const MOCK_ATTEMPT_KEY = 'jeeSolver.mockAttempt.v1';
export const ASSESSMENT_ATTEMPT_KEY = 'jeeSolver.assessmentAttempt.v1';
