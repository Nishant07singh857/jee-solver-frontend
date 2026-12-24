// lib/quizResultRecord.js — quiz history ka server contract.
//
// Final sweep contract milan: quizResults sirf server likhta hai.
// - Server session (AI quick/topic/full, PYQ/coaching style, bank,
//   NCERT mock): POST /questions/quiz-submit apni scoring se
//   quizResults record usi transaction mein likhta hai.
// - Offline/local bank attempt: client quizResults create kar hi
//   nahi sakta (firestore.rules forge-proof deny), isliye online
//   hote hi POST /questions/offline-result ko sirf bank question
//   ids + selected indexes jaate hain; server apne bank se
//   re-score karke record likhta hai (source: "offline", koi coin
//   ya userProgress counter nahi).
// Is file mein sirf woh payload builder hai — koi Firestore write
// yahan ya kahin client par quizResults ke liye nahi hai.

export function newAttemptId() {
  // Exactly-once ki chaabi: retry par wahi id jaaye toh server
  // duplicate history nahi banata.
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `attempt-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

export function buildOfflineResultPayload({
  attemptId,
  questions,
  answersByKey,
  keyOf,
  timeSpentSeconds,
}) {
  const answers = (questions || []).map((q) => {
    const key = keyOf ? keyOf(q) : q.id;
    const mine = answersByKey ? answersByKey[key] : undefined;
    const selectedIndex =
      mine && typeof mine.selectedIndex === 'number'
        ? mine.selectedIndex
        : typeof mine === 'number'
          ? mine
          : null;
    return { questionId: String(q.id), selectedIndex };
  });
  return {
    attemptId,
    answers,
    timeSpentSeconds: Math.min(
      86400,
      Math.max(0, Math.round(timeSpentSeconds || 0))
    ),
  };
}
