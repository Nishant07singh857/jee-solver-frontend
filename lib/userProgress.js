// lib/userProgress.js — userProgress ki do entity pehchanna.
//
// DB-05 (db-design audit): ek hi collection mein topic aggregate
// docs ({uid}_{subject}_{topic}, server counters) aur per-question
// revision docs ({uid}_revision_{questionId}, client) rehte hain.
// Revision docs mein bhi subject/topic/totalAttempts=0 hota hai,
// isliye sirf field dekh kar weak-area hisaab mein woh 0% wale
// nakli topic ghusa dete the.
//
// Backend rules ki validProgress allowlist mein ab `kind`
// discriminator hai ('revision' | 'topic_aggregate'), isliye
// client revision writes par kind='revision' stamp hota hai
// (pages/revision.js ke teeno writes). Reader pehle kind dekhta
// hai; legacy docs (bina kind) par doc-id pattern hi pehchan hai,
// aur aggregate hisaab sirf totalAttempts > 0 par chale.

export const REVISION_PROGRESS_KIND = 'revision';

export function isRevisionProgressDoc(docId, uid, data) {
  if (data && typeof data === 'object') {
    if (data.kind === 'revision') return true;
    if (data.kind === 'topic_aggregate') return false;
  }
  if (typeof docId !== 'string' || !docId) return false;
  if (uid) return docId.startsWith(`${uid}_revision_`);
  return docId.includes('_revision_');
}

// Topic aggregate hai? Revision doc nahi, aur asal attempts hon
// (0-attempt aggregate 0% accuracy ka jhootha weak topic hai).
export function isTopicAggregateDoc(docId, data, uid) {
  if (!data || typeof data !== 'object') return false;
  if (isRevisionProgressDoc(docId, uid, data)) return false;
  return typeof data.totalAttempts === 'number' && data.totalAttempts > 0
    && typeof data.correctAttempts === 'number';
}
