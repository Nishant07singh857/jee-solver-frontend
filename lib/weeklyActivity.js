// lib/weeklyActivity.js — "Last 7 days" ka ek hi hisaab.
//
// Dashboard (components/DashboardLayout.js lastSevenDays) pichhle
// 7 din mein har din complete hue quizzes ginata hai. Progress page
// pehle usi "Last 7 days" naam se din ki accuracy% dikhata tha —
// ek naam, do number, student confuse. Ab progress bhi yahi
// hisaab use karta hai (DashboardLayout chhuna mana tha, isliye
// wahan ki copy waisi hai; hisaab ek hai: localDateKey par
// quizResults ki ginti, aakhri din "Today").
import { localDateKey } from './uiLogic.js';

// dates: Date | string | number | Firestore Timestamp jaisi values.
export function lastSevenDaysActivity(dates, now = new Date()) {
  const counts = {};
  (dates || []).forEach((value) => {
    const date =
      value && typeof value.toDate === 'function' ? value.toDate() : value;
    const key = localDateKey(date);
    if (key) counts[key] = (counts[key] || 0) + 1;
  });
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(today);
    date.setDate(today.getDate() - (6 - index));
    const key = localDateKey(date);
    return {
      key,
      day: index === 6 ? 'Today' : dayNames[date.getDay()],
      count: counts[key] || 0,
      isToday: index === 6,
    };
  });
}
