// lib/adminPanel.js — admin API response ko imaandaar, surakshit
// shape mein badlo.
//
// Backend contract (Bearer token, normal user ko 403):
//   GET  /api/v1/admin/overview
//   GET  /api/v1/admin/questions/review
//   POST /api/v1/admin/questions/{id}/approve
//   POST /api/v1/admin/questions/{id}/reject
//   GET  /api/v1/admin/users
//
// Response ke exact field naam backend ke saath-saath ban rahe
// hain, isliye normalizer aam shapes (array ya {items/questions/
// users}, counts nested ya top-level) sab sambhalta hai — lekin
// kabhi nakli data nahi banata: jo server ne nahi bheja woh UI
// mein dikhta hi nahi.

export function isForbiddenError(err) {
  return Boolean(err && err.response && err.response.status === 403);
}

export function isAuthRequiredError(err) {
  return Boolean(err && (err.code === 'AUTH_REQUIRED'
    || (err.response && err.response.status === 401)));
}

// Access-check fail hone ka imaandaar sandesh. Asal 403 alag phase
// hai ("Admin access nahi hai"); baaki sab — khaas karke purane
// backend deploy ka 404 jiska detail sirf "Not Found" hota hai —
// yahan aata hai: check fail hua hai, access ka faisla nahi hua,
// dobara try karo. Server ka asal (non-generic) message ho toh
// woh saath mein dikhta hai, generic phrase kabhi nahi.
export function adminAccessErrorMessage(err) {
  const detail = err?.response?.data?.detail;
  const generic = typeof detail !== 'string'
    || ['not found', 'internal server error', 'bad gateway',
      'service unavailable', 'gateway timeout', 'method not allowed']
      .includes(detail.trim().toLowerCase());
  const base = 'Admin access check fail ho gaya — server se jawab '
    + 'nahi mila, isliye ye nahi keh sakte ki tumhe access hai ya '
    + 'nahi. Thodi der mein dobara try karo.';
  if (!generic && detail.trim()) return `${base} (Server: ${detail.trim().slice(0, 200)})`;
  return base;
}

const COUNT_LABELS = [
  ['totalUsers', 'Total users'],
  ['users', 'Total users'],
  ['userCount', 'Total users'],
  ['totalQuestions', 'Total questions'],
  ['questions', 'Total questions'],
  ['questionCount', 'Total questions'],
  ['pendingReview', 'Pending review'],
  ['pendingReviewCount', 'Pending review'],
  ['pendingQuestions', 'Pending review'],
  ['questionsPendingReview', 'Pending review'],
  ['approvedQuestions', 'Approved questions'],
  ['rejectedQuestions', 'Rejected questions'],
  ['totalQuizResults', 'Quiz results'],
  ['quizResults', 'Quiz results'],
  ['totalBattles', 'Battles'],
  ['battles', 'Battles'],
  ['totalCoins', 'Coins in circulation'],
  ['coinsInCirculation', 'Coins in circulation'],
];

// Overview -> [{key, label, value}] sirf asal numeric counts ke
// saath, duplicate label ek hi baar.
export function normalizeOverview(data) {
  if (!data || typeof data !== 'object') return [];
  const source = (data.counts && typeof data.counts === 'object')
    ? { ...data, ...data.counts }
    : data;
  const seen = new Set();
  const out = [];
  COUNT_LABELS.forEach(([key, label]) => {
    if (seen.has(label)) return;
    const value = source[key];
    if (typeof value === 'number' && Number.isFinite(value)) {
      seen.add(label);
      out.push({ key, label, value });
    }
  });
  return out;
}

function asList(data, keys) {
  if (Array.isArray(data)) return data;
  if (data && typeof data === 'object') {
    for (const key of keys) {
      if (Array.isArray(data[key])) return data[key];
    }
  }
  return [];
}

function text(value) {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function epochToIso(value) {
  if (typeof value === 'number' && value > 0) {
    // Seconds ya milliseconds dono sambhalo.
    const ms = value > 1e12 ? value : value * 1000;
    const d = new Date(ms);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }
  return text(value);
}

export function normalizeReviewQuestions(data) {
  return asList(data, ['questions', 'items', 'reviewQueue', 'pending', 'results'])
    .filter((q) => q && typeof q === 'object')
    .map((q) => ({
      id: q.id ?? q.questionId ?? q._id ?? null,
      question: text(q.question) || text(q.text) || '(Question text not provided by server)',
      subject: text(q.subject),
      topic: text(q.topic),
      options: Array.isArray(q.options)
        ? q.options.map((o) => (typeof o === 'string' ? o : text(o?.text) || String(o ?? '')))
        : [],
      correctAnswer: text(q.correctAnswer) || text(q.correct_answer)
        || (typeof q.correctIndex === 'number' && Array.isArray(q.options)
          ? text(q.options[q.correctIndex]) : null),
      explanation: text(q.explanation),
      status: text(q.reviewStatus) || text(q.status),
      createdAt: epochToIso(q.createdAtEpoch ?? q.createdAt ?? q.created_at),
    }))
    .filter((q) => q.id !== null && q.id !== undefined && q.id !== '');
}

export function normalizeAdminUsers(data) {
  return asList(data, ['users', 'items', 'results'])
    .filter((u) => u && typeof u === 'object')
    .map((u) => ({
      id: u.uid ?? u.id ?? u._id ?? null,
      name: text(u.displayName) || text(u.name),
      email: text(u.email),
      coins: typeof u.jeeCoins === 'number' ? u.jeeCoins
        : (typeof u.coins === 'number' ? u.coins : null),
      streak: typeof u.streak === 'number' ? u.streak : null,
      isAdmin: u.admin === true || u.isAdmin === true,
      disabled: u.disabled === true,
      createdAt: epochToIso(u.createdAtEpoch ?? u.createdAt ?? u.created_at),
    }))
    .filter((u) => u.id !== null && u.id !== undefined && u.id !== '');
}
