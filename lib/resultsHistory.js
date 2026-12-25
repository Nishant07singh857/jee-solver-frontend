// lib/resultsHistory.js — /results history list ke pure hisse (M-12).
//
// Data wahi server-written quizResults hai jo detail page padhta
// hai; ye sirf row ka imaandaar summary banata hai. Jo field server
// ne nahi bheja woh andaze se nahi bharta: score na ho toh score
// gayab, date na ho toh date gayab.

export function resultHistoryRow(id, data) {
  if (!id || !data || typeof data !== 'object') return null;
  const correct = typeof data.correctAnswers === 'number'
    ? data.correctAnswers : null;
  const total = typeof data.totalQuestions === 'number'
    && data.totalQuestions > 0 ? data.totalQuestions : null;
  const rawDate = data.completedAt;
  const date = rawDate && typeof rawDate.toDate === 'function'
    ? rawDate.toDate()
    : (rawDate ? new Date(rawDate) : null);
  const validDate = date && !Number.isNaN(date.getTime()) ? date : null;
  return {
    id: String(id),
    title: typeof data.quizTitle === 'string' && data.quizTitle.trim()
      ? data.quizTitle.trim()
      : 'JEE practice session',
    correct,
    total,
    percent: correct !== null && total !== null
      ? Math.min(100, Math.max(0, Math.round((correct / total) * 100)))
      : null,
    completedAt: validDate,
  };
}

export function mergeHistoryRows(existing, incoming) {
  const seen = new Set();
  const out = [];
  for (const row of [...(existing || []), ...(incoming || [])]) {
    if (!row || !row.id || seen.has(row.id)) continue;
    seen.add(row.id);
    out.push(row);
  }
  return out;
}

export function historyDateLabel(date) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString('en-IN', {
    day: 'numeric', month: 'short', year: 'numeric',
  });
}
