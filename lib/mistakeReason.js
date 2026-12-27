// lib/mistakeReason.js — galti ki wajah: concept / calculation /
// time / silly. Mock par server andaza deta hai (backend
// _suggested_mistake_reason, wahi thresholds yahan hain taaki quiz
// results par bhi wahi hisaab lage jahan samay data nahi hai —
// wahan sirf jawab ki numeric nazdeeki se andaza banta hai).
// Student ki chuni wajah hi sach hai; andaza sirf sujhav hai aur
// UI mein "suggested" bol kar dikhta hai, kabhi chup-chaap save
// nahi hota.

export const MISTAKE_REASONS = [
  {
    id: 'concept',
    label: 'Concept gap',
    help: 'I did not know the concept or formula',
    fix: 'Relearn the concept, then redo this question',
  },
  {
    id: 'calculation',
    label: 'Calculation slip',
    help: 'Method was right, arithmetic went wrong',
    fix: 'Slow down on the last steps and recheck units/signs',
  },
  {
    id: 'time',
    label: 'Ran out of time',
    help: 'I got stuck or the clock beat me',
    fix: 'Practise this topic timed; skip and return sooner',
  },
  {
    id: 'silly',
    label: 'Silly mistake',
    help: 'Misread the question or marked the wrong option',
    fix: 'Underline what is asked before solving',
  },
];

export const REASON_IDS = MISTAKE_REASONS.map((r) => r.id);

export function reasonLabel(id) {
  return MISTAKE_REASONS.find((r) => r.id === id)?.label || null;
}

// Backend thresholds (users.py): budget 180s/sawal.
export const MISTAKE_FAST_SECONDS = 20;
export const MISTAKE_BUDGET_SECONDS = 180;
export const MISTAKE_SLOW_SECONDS = 360;

const NUMBER_RE = /-?\d+(?:\.\d+)?(?:[eE][-+]?\d+)?/;
const FRACTION_RE = /^(-?\d+(?:\.\d+)?)\s*\/\s*(-?\d+(?:\.\d+)?)$/;

export function parseOptionNumber(text) {
  if (typeof text !== 'string') return null;
  const stripped = text.trim().replace(/,/g, '');
  const frac = FRACTION_RE.exec(stripped);
  if (frac) {
    const denominator = Number(frac[2]);
    return denominator ? Number(frac[1]) / denominator : null;
  }
  const match = NUMBER_RE.exec(stripped);
  return match ? Number(match[0]) : null;
}

export function numericallyClose(selectedText, correctText) {
  const selected = parseOptionNumber(selectedText);
  const correct = parseOptionNumber(correctText);
  if (selected === null || correct === null || selected === correct) {
    return false;
  }
  if (correct === 0) return Math.abs(selected) <= 1;
  if (selected === -correct) return true;
  const ratio = Math.abs(selected / correct);
  if (ratio >= 0.9 && ratio <= 1.1) return true;
  return [10, 100, 1000].some(
    (factor) =>
      Math.abs(ratio - factor) / factor <= 0.02 ||
      Math.abs(ratio - 1 / factor) * factor <= 0.02
  );
}

// Backend _suggested_mistake_reason ka aynaa. timeSpentSeconds na ho
// toh sirf numeric nazdeeki bolti hai, baaki andaza nahi.
export function suggestMistakeReason({
  selectedText,
  correctText,
  isCorrect,
  attempted,
  timeSpentSeconds,
} = {}) {
  if (isCorrect) return null;
  const spent =
    typeof timeSpentSeconds === 'number' && Number.isFinite(timeSpentSeconds)
      ? timeSpentSeconds
      : null;
  if (!attempted) {
    return spent !== null && spent >= MISTAKE_BUDGET_SECONDS ? 'time' : null;
  }
  if (numericallyClose(selectedText, correctText)) return 'calculation';
  if (spent === null) return null;
  if (spent <= MISTAKE_FAST_SECONDS) return 'silly';
  if (spent >= MISTAKE_SLOW_SECONDS) return 'time';
  if (spent >= MISTAKE_BUDGET_SECONDS) return 'concept';
  return null;
}

// Analysis summary: kitne galat/chhode, kitno ki wajah chuni gayi,
// har wajah ke kitne, aur samay ka asal hisaab (sirf jahan data hai).
// entries: [{ isCorrect, attempted, mistakeReason, suggestedReason,
//             timeSpentSeconds, subject, topic }]
export function mistakeAnalysis(entries) {
  const list = Array.isArray(entries) ? entries : [];
  const misses = list.filter((e) => e && !e.isCorrect);
  const byReason = Object.fromEntries(REASON_IDS.map((id) => [id, 0]));
  const bySuggested = Object.fromEntries(REASON_IDS.map((id) => [id, 0]));
  let tagged = 0;
  const topicMisses = new Map();
  for (const miss of misses) {
    if (REASON_IDS.includes(miss.mistakeReason)) {
      byReason[miss.mistakeReason] += 1;
      tagged += 1;
    } else if (REASON_IDS.includes(miss.suggestedReason)) {
      bySuggested[miss.suggestedReason] += 1;
    }
    const topic = miss.topic && miss.topic !== 'Unknown' ? miss.topic : null;
    if (topic) {
      const key = `${miss.subject || 'Mixed'} · ${topic}`;
      topicMisses.set(key, (topicMisses.get(key) || 0) + 1);
    }
  }
  const timed = list.filter(
    (e) => e && typeof e.timeSpentSeconds === 'number'
  );
  const timeOf = (rows) =>
    rows.length
      ? Math.round(
          rows.reduce((sum, e) => sum + e.timeSpentSeconds, 0) / rows.length
        )
      : null;
  return {
    total: list.length,
    misses: misses.length,
    wrong: misses.filter((e) => e.attempted).length,
    unattempted: misses.filter((e) => !e.attempted).length,
    tagged,
    untagged: misses.length - tagged,
    byReason,
    bySuggested,
    // Sabse zyada miss wala topic pehle; barabar ho toh naam se.
    topMissTopics: [...topicMisses.entries()]
      .map(([topic, count]) => ({ topic, count }))
      .sort((a, b) => b.count - a.count || a.topic.localeCompare(b.topic))
      .slice(0, 3),
    avgSecondsCorrect: timeOf(timed.filter((e) => e.isCorrect)),
    avgSecondsWrong: timeOf(timed.filter((e) => !e.isCorrect && e.attempted)),
    slowest: timed.length
      ? timed.reduce((a, b) =>
          b.timeSpentSeconds > a.timeSpentSeconds ? b : a
        )
      : null,
  };
}

export function formatSeconds(seconds) {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds)) return null;
  const total = Math.max(0, Math.round(seconds));
  if (total < 60) return `${total}s`;
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  return rest ? `${minutes}m ${rest}s` : `${minutes}m`;
}
