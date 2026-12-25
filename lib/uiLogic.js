// Pure UI helpers shared by pages. Keeping these decisions here makes
// edge cases (empty totals, stale indexes, invalid query values and
// local calendar dates) testable without rendering a page.

export function safePercent(numerator, denominator) {
  const total = Number(denominator);
  const value = Number(numerator);
  if (!Number.isFinite(total) || total <= 0 || !Number.isFinite(value)) return 0;
  return Math.min(100, Math.max(0, Math.round((value / total) * 100)));
}

export function clampIndex(index, length) {
  const size = Number(length);
  if (!Number.isFinite(size) || size <= 0) return 0;
  const value = Number(index);
  if (!Number.isFinite(value)) return 0;
  return Math.min(Math.max(Math.trunc(value), 0), Math.trunc(size) - 1);
}

export function localDateKey(date) {
  const value = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(value.getTime())) return null;
  const pad = (part) => String(part).padStart(2, '0');
  return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;
}

export function parseAnimatedStat(text) {
  const value = String(text ?? '').trim();
  const match = value.match(/^(\d+(?:\.\d+)?)(.*)$/);
  if (!match) return null;
  return { value: Number(match[1]), suffix: match[2] };
}

export function validTab(tab, allowed, fallback) {
  return allowed.includes(tab) ? tab : fallback;
}

export function countEnabledFlags(flags) {
  if (!flags || typeof flags !== 'object') return 0;
  return Object.values(flags).filter(Boolean).length;
}

export function normalizeFlashcards(payload) {
  const cards = Array.isArray(payload) ? payload : payload?.flashcards;
  if (!Array.isArray(cards)) return [];
  return cards
    .filter((card) => card && typeof card === 'object')
    .map((card) => ({
      front: String(card.front ?? card.question ?? '').trim(),
      back: String(card.back ?? card.answer ?? '').trim(),
      category: String(card.category ?? card.topic ?? 'Revision').trim() || 'Revision',
    }))
    .filter((card) => card.front && card.back);
}

export function subjectFromQuery(value, subjects = ['Physics', 'Chemistry', 'Maths']) {
  if (Array.isArray(value)) value = value[0];
  if (typeof value !== 'string') return null;
  const wanted = value.trim().toLowerCase();
  return subjects.find((subject) => subject.toLowerCase() === wanted) || null;
}

export function parseDailyGoal(value, { min = 1, max = 100 } = {}) {
  if (value === '' || value === null || value === undefined) return '';
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return '';
  return Math.min(max, Math.max(min, Math.trunc(parsed)));
}

export function displayInitial(name) {
  const value = String(name ?? '').trim();
  return value ? value.charAt(0).toUpperCase() : '?';
}

export function dailyGoalProgress(todayQuestions, goal) {
  const target = Number(goal);
  const done = Math.max(0, Math.trunc(Number(todayQuestions) || 0));
  if (!Number.isFinite(target) || target <= 0) {
    return { done, goal: null, percent: 0, remaining: null, reached: false };
  }
  const goalInt = Math.trunc(target);
  return {
    done,
    goal: goalInt,
    percent: safePercent(done, goalInt),
    remaining: Math.max(0, goalInt - done),
    reached: done >= goalInt,
  };
}
