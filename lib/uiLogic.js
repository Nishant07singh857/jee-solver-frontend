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

// Audit round 2: goal chup-chaap clamp NAHI hota — jo number
// student ne likha wahi dikhta hai (9999 likha toh 9999), aur
// range ki galti save par inline error se saaf hoti hai
// (dailyGoalRangeError). Pehle 9999 chup-chaap 500 ban jaata tha
// aur student ko pata hi nahi chalta tha.
export function parseDailyGoal(value) {
  if (value === '' || value === null || value === undefined) return '';
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return '';
  return Math.trunc(parsed);
}

export function dailyGoalRangeError(value, { min = 1, max = 500 } = {}) {
  if (value === '' || value === null || value === undefined
    || !Number.isFinite(Number(value))
    || Number(value) < min || Number(value) > max) {
    return `Choose a goal between ${min} and ${max} questions a day.`;
  }
  return '';
}

export function displayInitial(name) {
  const value = String(name ?? '').trim();
  return value ? value.charAt(0).toUpperCase() : '?';
}

// Leaderboard mein "main kahan hoon" — server isCurrentUser bhejta
// hai, lekin purana deploy woh field bhejta hi nahi tha (sirf uid),
// isliye rank #3 par hone ke baad bhi footer "You are not in the
// top 5 yet" bolta tha. Dono sanket maano: isCurrentUser YA apna
// uid kisi row se mile. Footer ka text bhi yahin se banta hai taaki
// list chhoti ho (kul 5 khiladi) toh "top 5" jhooth na bole —
// tab seedha "not on the leaderboard yet" hai; list limit tak
// bhari ho tabhi "top N" kehna sahi hai.
export function isCurrentPlayer(player, currentUid) {
  if (!player || typeof player !== 'object') return false;
  if (player.isCurrentUser) return true;
  if (!currentUid) return false;
  return [player.uid, player.userId, player.id]
    .some((value) => value !== null && value !== undefined
      && String(value) === String(currentUid));
}

export function leaderboardStanding(players, currentUid, limit = 25) {
  const list = Array.isArray(players) ? players : [];
  const mine = list.find((player) => isCurrentPlayer(player, currentUid));
  if (mine) {
    const rank = Number(mine.rank);
    return {
      inList: true,
      rank: Number.isFinite(rank) && rank > 0 ? rank : list.indexOf(mine) + 1,
      message: null,
    };
  }
  if (list.length === 0) return { inList: false, rank: null, message: null };
  const cap = Number(limit) > 0 ? Number(limit) : list.length;
  return {
    inList: false,
    rank: null,
    message: list.length >= cap
      ? `You are not in the top ${cap} yet.`
      : 'You are not on the leaderboard yet.',
  };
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
