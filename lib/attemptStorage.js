// lib/attemptStorage.js — mock/assessment attempt ka local resume.
//
// Server attempt authoritative rehta hai (scoring/expiry server ki),
// ye sirf client ki mehnat bachata hai. Quality sweep F4: saved
// attempt ab UID-bound hai — shared device par doosra user login
// kare toh pichle user ka attempt/jawab kabhi restore nahi hota
// (mismatch par copy saaf ho jaati hai). Shape bhi validate hota
// hai: answers/status ke galat type par copy phenk di jaati hai.
// Logout par lib/sessionCleanup.js ye keys saaf karta hai.
//
// Storage injected hai taaki pure logic test ho sake.

function isPlainObject(v) {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

export function saveAttempt(storage, key, attempt, ownerUid) {
  if (!storage || !attempt || !attempt.attemptId) return false;
  try {
    storage.setItem(
      key,
      JSON.stringify({
        ...attempt,
        ownerUid: ownerUid || attempt.ownerUid || null,
        savedAt: Date.now(),
      })
    );
    return true;
  } catch {
    return false; // quota/private mode: resume na mile, test chale
  }
}

// Saved attempt laao; expire ho gaya ho, shape galat ho, ya owner
// current user se match na kare toh saaf karke null do.
// ownerUid diya jaaye toh binding sakht hai; na diya jaaye toh
// purani (pre-binding) copy bhi chalti hai taaki upgrade par kisi
// ka chalta attempt na ude — nayi saves hamesha bound hoti hain.
export function loadAttempt(storage, key, nowMs = Date.now(), ownerUid) {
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
    isPlainObject(data) &&
    typeof data.attemptId === 'string' &&
    data.attemptId.length > 0 &&
    Array.isArray(data.questions) &&
    data.questions.length > 0 &&
    data.questions.every((q) => isPlainObject(q) && (q.id || q.question)) &&
    (data.answers === undefined || isPlainObject(data.answers)) &&
    (data.status === undefined || isPlainObject(data.status)) &&
    (data.timeSpent === undefined || isPlainObject(data.timeSpent));
  if (!valid) {
    clearAttempt(storage, key);
    return null;
  }
  if (ownerUid && data.ownerUid && data.ownerUid !== ownerUid) {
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
export const QUIZ_PROGRESS_KEY = 'jeeSolver.quizProgress.v1';
export const CURRENT_QUIZ_KEY = 'currentQuiz';
export const MOCK_RESULT_KEY = 'jeeSolver.mockResult.v1';
