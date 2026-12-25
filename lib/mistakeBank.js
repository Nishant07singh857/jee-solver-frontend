// lib/mistakeBank.js — mistakeBank create payload + reader helpers.
//
// DB-04/DB-08 (db-design audit): har galat jawab addDoc se naya
// auto-id doc banata tha — wahi sawal dobara galat = duplicate,
// aur duplicates revision ki limit(200) window kha jaate the.
// Ab stable question id ho toh deterministic doc id
// {uid}_{questionId} hai: ek sawal, ek doc; dobara galat hone
// par caller sirf rules-allowed update fields se review cycle
// restart karta hai (mistakeReviewReset). questionId FIELD bhi
// ab payload mein jaata hai — backend rules ki create allowlist
// mein woh aa gaya hai (id-shaped, <=200) — lekin sirf stable
// non-temp id par: temp_ id har session badalta hai, usey field
// mein likhna jhootha dedupe key hoga, aur text-key rules ke
// pattern se deny ho jaayega. Aisi haalat mein field gayab
// rehta hai (rules mein optional hai).
//
// Payload caps rules ke caps se milte hain (question 5000,
// explanation 10000, options list <= 10, subject/topic 100,
// answers 2000) aur options ke har element par bhi cap hai
// (rules wahan sirf list size dekhti hain — DB-08). Lamba AI
// sawal truncate hoga, poora save deny nahi hoga.

import { isStableBookmarkKey } from './bookmarks.js';

export function mistakeDocId(uid, questionId) {
  if (!uid || !isStableBookmarkKey(questionId)) return null;
  // temp_ ids har session badalte hain — unpar deterministic id
  // dedupe nahi karega, sirf jhootha bharosa dega.
  if (questionId.startsWith('temp_')) return null;
  return `${uid}_${questionId}`;
}

// Field mein likhne layak questionId: wahi shart jo deterministic
// id ki hai, taaki doc id aur field kabhi alag kahani na kahein.
function payloadQuestionId(questionId) {
  if (!isStableBookmarkKey(questionId)) return null;
  if (questionId.startsWith('temp_')) return null;
  return questionId;
}

const cap = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');

export function buildMistakePayload({
  userId,
  questionId,
  question,
  options,
  correctAnswer,
  userAnswer,
  explanation,
  subject,
  topic,
  addedAt,
  reviewDates,
}) {
  const dates = Array.isArray(reviewDates)
    ? reviewDates.slice(0, 10).map((d) => cap(String(d ?? ''), 64))
    : [];
  const payload = {
    userId,
    question: cap(question, 5000),
    options: Array.isArray(options)
      ? options.slice(0, 10).map((o) => cap(String(o ?? ''), 1000))
      : [],
    correctAnswer: cap(correctAnswer, 2000),
    userAnswer: cap(userAnswer, 2000),
    explanation: cap(explanation, 10000),
    subject: cap(subject, 100) || 'General',
    topic: cap(topic, 100) || 'Unknown',
    addedAt,
    nextReviewDate: dates[0] || '',
    reviewSchedule: dates,
    reviewCount: 0,
    mastered: false,
  };
  const stableQuestionId = payloadQuestionId(questionId);
  if (stableQuestionId) payload.questionId = stableQuestionId;
  return payload;
}

// Dobara galat jawab par existing doc ka update — sirf wahi
// fields jo rules ki update allowlist mein hain
// (reviewCount/mastered/nextReviewDate/lastReviewed). Review
// cycle shuru se: mastered bhi wapas false, warna mastered sawal
// dobara galat hone par bhi review list se gayab rehta.
// questionId yahan nahi aata: woh identity field hai, update
// allowlist mein nahi — create par hi likhta hai.
export function mistakeReviewReset(reviewDates) {
  const first = Array.isArray(reviewDates) ? reviewDates[0] : '';
  return {
    reviewCount: 0,
    mastered: false,
    nextReviewDate: cap(String(first ?? ''), 64),
  };
}

// Reader dedupe: purane auto-id duplicates (ek hi sawal, ek hi
// sahi jawab) list mein ek baar dikhein — sabse pehle due wala
// bachta hai. Server docs delete nahi hote (woh migration ka
// kaam hai); yeh sirf display ki imaandaari hai.
export function dedupeMistakes(mistakes) {
  if (!Array.isArray(mistakes)) return [];
  const byKey = new Map();
  for (const mistake of mistakes) {
    if (!mistake || typeof mistake !== 'object') continue;
    const key = `${String(mistake.question || '').trim()}|${String(mistake.correctAnswer || '').trim()}`;
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, mistake);
      continue;
    }
    const due = (m) => {
      const t = new Date(m.nextReviewDate).getTime();
      return Number.isFinite(t) ? t : Number.POSITIVE_INFINITY;
    };
    if (due(mistake) < due(existing)) byKey.set(key, mistake);
  }
  return [...byKey.values()];
}
