// lib/bookmarks.js — userBookmarks/{uid} ka EK canonical shape.
//
// DB-01 reconcile: backend aur frontend dono ne shape fix kiya tha
// lekin alag chuna tha — backend details object, frontend
// {key: true}. Final canonical BACKEND wala object shape hai
// (cross-device details bhi milte hain), rules owner + <=500 keys
// allow karti hain aur legacy shapes transition mein allowed hain:
//
//   userBookmarks/{uid} = {
//     [questionKey]: { questionId, question, options,
//       correctAnswer, hint, explanation, subject, topic,
//       bookmarkedAtEpoch },
//   }
//   details na hon toh minimal { questionId, bookmarkedAtEpoch }
//   remove = field delete (deleteField), `false` kabhi nahi
//
// Purana data teen shape mein mil sakta hai, reader teeno padhta
// hai taaki purane bookmarks na tootein:
//   object -> canonical details, ya legacy snapshot
//             (bookmarkedAt ISO string wala)
//   true   -> bookmark hai, details is doc mein nahi hain
//   false  -> bookmark nahi hai (legacy remove marker)
//
// Legacy doc (true/false/legacy-object mix) mile toh writer poora
// doc canonical object shape mein EK write mein badal deta hai
// (canonicalBookmarkDoc): legacy object ke details wahi se, `true`
// wale ke details local cache se jahan milein, warna minimal
// object. Canonical doc par single-key merge hi rehta hai taaki
// dusre tab/device ke bookmarks na udein.
//
// Details cache: UID-bound localStorage copy (attemptStorage wala
// pattern, storage injected taaki pure logic test ho). Ab server
// doc mein bhi details jaate hain, cache sirf legacy `true` wale
// bookmarks ko migration par bharne aur offline placeholder ke
// liye hai. Logout par lib/sessionCleanup.js isey saaf karta hai.

export const BOOKMARK_LIMIT = 500;
export const BOOKMARK_DETAILS_KEY = 'jee-bookmark-details-v1';
// Backend ka aggregate doc-size budget (MAX_DOC_BYTES): 500 detail
// objects 1 MiB doc limit se pehle phat sakte hain.
export const BOOKMARK_DOC_BUDGET_BYTES = 900_000;

// Backend record-progress ka questionId pattern; deterministic
// doc-id / map key ke liye "stable" id yahi maana jaata hai.
const STABLE_KEY_RE = /^[A-Za-z0-9_-]{1,200}$/;

export function isStableBookmarkKey(key) {
  return typeof key === 'string' && STABLE_KEY_RE.test(key);
}

function isPlainObject(v) {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

// Ek value bookmark hai ya nahi — teeno legacy shape ke hisaab se.
export function isBookmarkedValue(value) {
  return value === true || isPlainObject(value);
}

const CANONICAL_FIELDS = new Set([
  'questionId', 'question', 'options', 'correctAnswer', 'hint',
  'explanation', 'subject', 'topic', 'bookmarkedAtEpoch',
]);

function validEpoch(v) {
  return Number.isInteger(v) && v > 0 ? v : null;
}

// Canonical object hai? questionId key se mile, bookmarkedAtEpoch
// int ho, legacy bookmarkedAt / ajnabi field na ho, aur detail
// fields ke type sahi hon (backend null bhi likh sakta hai jab
// sawal ke paas woh field na ho). Minimal object bhi canonical hai.
export function isCanonicalBookmarkValue(value, key) {
  if (!isPlainObject(value)) return false;
  if (typeof value.questionId !== 'string' || !value.questionId) return false;
  if (key !== undefined && value.questionId !== key) return false;
  if (!validEpoch(value.bookmarkedAtEpoch)) return false;
  for (const field of Object.keys(value)) {
    if (!CANONICAL_FIELDS.has(field)) return false;
  }
  for (const field of ['question', 'correctAnswer', 'hint', 'explanation', 'subject', 'topic']) {
    const v = value[field];
    if (v !== undefined && v !== null && typeof v !== 'string') return false;
  }
  if (value.options !== undefined && !Array.isArray(value.options)) return false;
  return true;
}

// Doc mein koi non-canonical (true/false/legacy-object/junk)
// value hai? Aisa doc pehli write par poora migrate hota hai.
export function hasLegacyBookmarkShape(data) {
  if (!isPlainObject(data)) return false;
  return Object.entries(data).some(
    ([key, value]) => !isCanonicalBookmarkValue(value, key)
  );
}

// Sirf flags: {key: true} — quiz UI ka INTERNAL state isi shape
// mein rehta hai, chahe server par koi bhi shape pada ho. Server
// doc mein yeh shape ab nahi jaata.
export function normalizeBookmarkFlags(data) {
  const flags = {};
  if (!isPlainObject(data)) return flags;
  for (const [key, value] of Object.entries(data)) {
    if (isBookmarkedValue(value)) flags[key] = true;
  }
  return flags;
}

const DETAIL_CAPS = {
  question: 5000,
  correctAnswer: 2000,
  hint: 2000,
  explanation: 10000,
  subject: 100,
  topic: 100,
  bookmarkedAt: 64,
};

// Server object ke caps backend _bookmark_value se milte hain
// (hint 500, explanation 2000) taaki doc budget mein rahe; local
// cache lamba explanation rakh sakta hai.
const SERVER_HINT_CAP = 500;
const SERVER_EXPLANATION_CAP = 2000;

// Details snapshot ko bounded, saaf shape mein lao. Galat type /
// khaali question par null (placeholder se behtar jhooth nahi).
// bookmarkedAt (ISO, legacy/cache) aur bookmarkedAtEpoch
// (canonical) ek dusre se bhar jaate hain jahan ek maujood ho.
export function sanitizeBookmarkDetails(details) {
  if (!isPlainObject(details)) return null;
  const question = typeof details.question === 'string'
    ? details.question.slice(0, DETAIL_CAPS.question)
    : '';
  if (!question) return null;
  const text = (v, cap) => (typeof v === 'string' ? v.slice(0, cap) : '');
  let epoch = validEpoch(details.bookmarkedAtEpoch);
  let bookmarkedAt = text(details.bookmarkedAt, DETAIL_CAPS.bookmarkedAt) || null;
  if (!epoch && bookmarkedAt) {
    const parsed = Date.parse(bookmarkedAt);
    if (Number.isFinite(parsed) && parsed > 0) epoch = Math.floor(parsed / 1000);
  }
  if (!bookmarkedAt && epoch) {
    bookmarkedAt = new Date(epoch * 1000).toISOString();
  }
  return {
    question,
    options: Array.isArray(details.options)
      ? details.options.slice(0, 10).map((o) => String(o ?? '').slice(0, 1000))
      : [],
    correctAnswer: text(details.correctAnswer, DETAIL_CAPS.correctAnswer),
    hint: text(details.hint, DETAIL_CAPS.hint),
    explanation: text(details.explanation, DETAIL_CAPS.explanation),
    subject: text(details.subject, DETAIL_CAPS.subject) || 'General',
    topic: text(details.topic, DETAIL_CAPS.topic) || 'Unknown',
    bookmarkedAt,
    bookmarkedAtEpoch: epoch,
  };
}

// Ek bookmark ka canonical server object. Jo details paas hain
// woh likho; details na hon toh minimal {questionId,
// bookmarkedAtEpoch} (backend unknown-id wala roop). Key agar
// khud sawal ka text hai (purana fallback) toh wahi question
// ban jaata hai taaki flashcard cross-device bhi dikhe.
// Purana epoch (legacy bookmarkedAt / canonical object) bacha
// rehta hai; naya bookmark ho toh ab ka epoch.
export function buildBookmarkValue(key, details, nowEpoch) {
  const fallbackEpoch = validEpoch(nowEpoch)
    || Math.floor(Date.now() / 1000);
  const clean = sanitizeBookmarkDetails(details);
  const epoch = clean?.bookmarkedAtEpoch
    || validEpoch(isPlainObject(details) ? details.bookmarkedAtEpoch : null)
    || fallbackEpoch;
  if (!clean) {
    const keyIsQuestionText = typeof key === 'string'
      && !isStableBookmarkKey(key) && key.trim().length > 0;
    if (!keyIsQuestionText) {
      return { questionId: key, bookmarkedAtEpoch: epoch };
    }
    return {
      questionId: key,
      question: key.slice(0, DETAIL_CAPS.question),
      options: [],
      correctAnswer: '',
      hint: '',
      explanation: '',
      subject: 'General',
      topic: 'Unknown',
      bookmarkedAtEpoch: epoch,
    };
  }
  return {
    questionId: key,
    question: clean.question,
    options: clean.options,
    correctAnswer: clean.correctAnswer,
    hint: clean.hint.slice(0, SERVER_HINT_CAP),
    explanation: clean.explanation.slice(0, SERVER_EXPLANATION_CAP),
    subject: clean.subject,
    topic: clean.topic,
    bookmarkedAtEpoch: epoch,
  };
}

// Doc se details snapshots nikalo (canonical/legacy object dono;
// migration se pehle local cache mein bachane ke liye).
export function legacyBookmarkDetails(data) {
  const out = {};
  if (!isPlainObject(data)) return out;
  for (const [key, value] of Object.entries(data)) {
    const details = sanitizeBookmarkDetails(value);
    if (details) out[key] = details;
  }
  return out;
}

// Dual-shape reader: server doc + local details cache -> revision
// flashcards ki list. `false` absent hai; canonical/legacy object
// apne details khud deta hai; `true`/minimal object par cache ke
// details, warna hasDetails=false wala imaandaar placeholder.
// Key agar khud sawal ka text hai (purana fallback) toh wahi
// question ban jaata hai.
export function bookmarksToArray(data, detailsById = {}) {
  if (!isPlainObject(data)) return [];
  const cache = isPlainObject(detailsById) ? detailsById : {};
  const out = [];
  for (const [id, value] of Object.entries(data)) {
    if (!isBookmarkedValue(value)) continue;
    const details = sanitizeBookmarkDetails(value)
      || sanitizeBookmarkDetails(cache[id]);
    if (details) {
      out.push({ id, ...details, hasDetails: true });
    } else {
      const keyIsQuestionText = !isStableBookmarkKey(id) && id.trim().length > 0;
      out.push({
        id,
        question: keyIsQuestionText ? id.slice(0, DETAIL_CAPS.question) : '',
        options: [],
        correctAnswer: '',
        hint: '',
        explanation: '',
        subject: 'General',
        topic: 'Unknown',
        bookmarkedAt: null,
        bookmarkedAtEpoch: validEpoch(
          isPlainObject(value) ? value.bookmarkedAtEpoch : null
        ),
        hasDetails: keyIsQuestionText,
      });
    }
  }
  return out;
}

function estimateDocBytes(doc) {
  try {
    return new TextEncoder().encode(JSON.stringify(doc)).length;
  } catch {
    return Number.POSITIVE_INFINITY;
  }
}

// Doc budget se bada ho toh pehle explanation, phir hint chhota
// karo (backend _fit wala ladder) — question/options/answer
// kabhi nahi kat-te, aur koi bookmark chup-chaap gayab nahi hota.
function fitBookmarkDocToBudget(doc) {
  if (estimateDocBytes(doc) <= BOOKMARK_DOC_BUDGET_BYTES) return doc;
  for (const [field, cap] of [
    ['explanation', 500], ['explanation', 0], ['hint', 0],
  ]) {
    for (const value of Object.values(doc)) {
      if (typeof value[field] === 'string' && value[field].length > cap) {
        value[field] = value[field].slice(0, cap);
      }
    }
    if (estimateDocBytes(doc) <= BOOKMARK_DOC_BUDGET_BYTES) break;
  }
  return doc;
}

// Toggle ke baad ka poora canonical doc banao — legacy doc ki
// ek-write migration yahi hai. Har active bookmark canonical
// object banta hai: object ke details wahi se (epoch bacha kar),
// `true`/minimal ke details detailsById (local cache) se jahan
// milein, warna minimal object; `false`/junk gayab. Naya
// bookmark limit (500 keys) paar kare toh {doc: null,
// overLimit: true} — caller imaandaar note dikhaye. Existing
// bookmark dobara add ho aur naye details na hon toh purane
// details downgrade nahi hote.
export function canonicalBookmarkDoc(data, key, bookmarked, detailsById = {}, nowEpoch) {
  const cache = isPlainObject(detailsById) ? detailsById : {};
  const doc = {};
  if (isPlainObject(data)) {
    for (const [entryKey, value] of Object.entries(data)) {
      if (!isBookmarkedValue(value)) continue;
      const ownDetails = sanitizeBookmarkDetails(value);
      if (ownDetails) {
        doc[entryKey] = buildBookmarkValue(entryKey, ownDetails, nowEpoch);
      } else {
        // `true` ya minimal object: cache se details bharo,
        // minimal object ka asal epoch bacha kar.
        const cached = sanitizeBookmarkDetails(cache[entryKey]);
        const epoch = validEpoch(
          isPlainObject(value) ? value.bookmarkedAtEpoch : null
        );
        doc[entryKey] = buildBookmarkValue(
          entryKey,
          cached
            ? { ...cached, bookmarkedAtEpoch: epoch || cached.bookmarkedAtEpoch }
            : (epoch ? { bookmarkedAtEpoch: epoch } : null),
          nowEpoch
        );
      }
    }
  }
  if (bookmarked) {
    if (!(key in doc) && Object.keys(doc).length >= BOOKMARK_LIMIT) {
      return { doc: null, overLimit: true };
    }
    const freshDetails = sanitizeBookmarkDetails(cache[key]);
    if (freshDetails || !(key in doc)) {
      doc[key] = buildBookmarkValue(key, freshDetails || cache[key], nowEpoch);
    }
  } else {
    delete doc[key];
  }
  return { doc: fitBookmarkDocToBudget(doc), overLimit: false };
}

// Quiz sawal ke liye bookmark key: asal server/bank id ho toh
// wahi; client ka temp_ id har session badal jaata hai, uspar
// bookmark revision mein kabhi milega nahi — wahan sawal ka text
// hi key hai (purana fallback, reader usey question dikhata
// hai). Firestore field-name limit (1500 bytes) se bachne ke
// liye bahut lamba text ho toh temp id hi rehne do.
export function bookmarkKeyForQuestion(question = {}) {
  const id = question?.id;
  if (typeof id === 'string' && id && !id.startsWith('temp_')) return id;
  if (typeof id === 'number' && Number.isFinite(id)) return String(id);
  const text = typeof question?.question === 'string' ? question.question.trim() : '';
  if (text && text.length <= 1000) return text;
  return typeof id === 'string' && id ? id : text;
}

// --- Local details cache (UID-bound, bounded) -------------------

export function loadBookmarkDetails(storage, uid) {
  if (!storage || !uid) return {};
  let raw = null;
  try {
    raw = storage.getItem(BOOKMARK_DETAILS_KEY);
  } catch {
    return {};
  }
  if (!raw) return {};
  let data = null;
  try {
    data = JSON.parse(raw);
  } catch {
    data = null;
  }
  // Shared device: doosre user ki copy kabhi mat dikhao, saaf karo.
  if (!isPlainObject(data) || data.ownerUid !== uid || !isPlainObject(data.details)) {
    try { storage.removeItem(BOOKMARK_DETAILS_KEY); } catch { /* ignore */ }
    return {};
  }
  const out = {};
  for (const [key, value] of Object.entries(data.details)) {
    const details = sanitizeBookmarkDetails(value);
    if (details) out[key] = details;
    if (Object.keys(out).length >= BOOKMARK_LIMIT) break;
  }
  return out;
}

export function saveBookmarkDetails(storage, uid, detailsById) {
  if (!storage || !uid) return false;
  const details = {};
  if (isPlainObject(detailsById)) {
    for (const [key, value] of Object.entries(detailsById)) {
      const clean = sanitizeBookmarkDetails(value);
      if (clean) details[key] = clean;
      if (Object.keys(details).length >= BOOKMARK_LIMIT) break;
    }
  }
  try {
    storage.setItem(
      BOOKMARK_DETAILS_KEY,
      JSON.stringify({ ownerUid: uid, details, savedAt: Date.now() })
    );
    return true;
  } catch {
    return false; // quota/private mode: cache na bane, bookmark chale
  }
}

// Cache mein naye details jodo / removed keys hatao, phir save.
// Returns merged map (caller state ke liye).
export function mergeBookmarkDetails(storage, uid, additions = {}, removedKeys = []) {
  const merged = { ...loadBookmarkDetails(storage, uid) };
  if (isPlainObject(additions)) {
    for (const [key, value] of Object.entries(additions)) {
      const clean = sanitizeBookmarkDetails(value);
      if (clean) merged[key] = clean;
    }
  }
  for (const key of removedKeys || []) delete merged[key];
  saveBookmarkDetails(storage, uid, merged);
  return merged;
}
