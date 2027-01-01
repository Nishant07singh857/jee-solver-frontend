// lib/progressStats.js — /progress ka hisaab ek jagah, test ke saath.
//
// Asal masla (2027-01-01 live check): student ke 10 sawal, 0 sahi,
// topic mein "Rotational Mechanics · Physics — 0/10 correct" dikh
// raha tha, lekin subject chart par "No subject data yet" tha.
// 0% accuracy bhi asal data hai, isliye chart ka gate attempts par
// hai, accuracy par kabhi nahi.
//
// Dusri kamzori jo yahin band hoti hai: pehle progress ka total
// sirf questions snapshot ki lambai se banta tha, jabki dashboard
// aur profile doc ke totalQuestions field se gin te hain. Snapshot
// doc-size budget mein kata ho ya purane doc mein questions array
// hi na ho, to progress khaali dikhta tha jabki baaki page par
// data tha. Ab doc ka totalQuestions/correctAnswers sach hai aur
// snapshot se bacha hua hissa doc ke subject mein judta hai —
// topic kabhi andaze se nahi banta, woh sirf asal entries se aata hai.

import { normalizeSubject } from './quizContract.js';

const SUBJECT_COLORS = {
  Physics: '#2563EB',
  Chemistry: '#22c55e',
  Maths: '#f97316',
  General: 'var(--app-muted)',
};

function num(value) {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function entryIsCorrect(entry) {
  if (!entry || typeof entry !== 'object') return false;
  if (typeof entry.isCorrect === 'boolean') return entry.isCorrect;
  if (typeof entry.correct === 'boolean') return entry.correct;
  if (typeof entry.is_correct === 'boolean') return entry.is_correct;
  return false;
}

export function summarizeQuizResults(results) {
  const subjectStats = {
    Physics: { total: 0, correct: 0 },
    Chemistry: { total: 0, correct: 0 },
    Maths: { total: 0, correct: 0 },
    General: { total: 0, correct: 0 },
  };
  const topicStats = { Physics: {}, Chemistry: {}, Maths: {}, General: {} };
  let totalQuestions = 0;
  let correctAnswers = 0;

  for (const result of results || []) {
    if (!result || typeof result !== 'object') continue;
    const entries = Array.isArray(result.questions)
      ? result.questions
      : Array.isArray(result.results)
        ? result.results
        : [];
    const docTotal = num(result.totalQuestions);
    const docCorrect = num(result.correctAnswers);
    // Doc ka total snapshot se bada ho toh snapshot kata hua hai;
    // chhota ho toh entries hi sach hain (purana doc galat total
    // rakhe toh entries se kam ginna jhooth hoga).
    const total = Math.max(entries.length, docTotal || 0);
    const entriesCorrect = entries.filter(entryIsCorrect).length;
    const correct = docCorrect === null
      ? entriesCorrect
      : Math.min(total, Math.max(0, docCorrect));
    totalQuestions += total;
    correctAnswers += correct;

    for (const entry of entries) {
      if (!entry || typeof entry !== 'object') continue;
      const subject = normalizeSubject(entry.subject || result.subject);
      const topic = typeof entry.topic === 'string' && entry.topic.trim()
        ? entry.topic.trim()
        : 'General';
      subjectStats[subject].total += 1;
      if (entryIsCorrect(entry)) subjectStats[subject].correct += 1;
      if (!topicStats[subject][topic]) {
        topicStats[subject][topic] = { total: 0, correct: 0 };
      }
      topicStats[subject][topic].total += 1;
      if (entryIsCorrect(entry)) topicStats[subject][topic].correct += 1;
    }

    // Snapshot se bacha hua hissa: subject doc wala, topic koi nahi.
    const remainder = total - entries.length;
    if (remainder > 0) {
      const subject = normalizeSubject(result.subject);
      const remainderCorrect = Math.min(
        remainder,
        Math.max(0, correct - entriesCorrect),
      );
      subjectStats[subject].total += remainder;
      subjectStats[subject].correct += remainderCorrect;
    }
  }

  const subjectPerformance = ['Physics', 'Chemistry', 'Maths']
    .map((name) => ({
      name,
      accuracy: subjectStats[name].total > 0
        ? Math.round((subjectStats[name].correct / subjectStats[name].total) * 100)
        : 0,
      attempts: subjectStats[name].total,
      color: SUBJECT_COLORS[name],
    }));
  if (subjectStats.General.total > 0) {
    subjectPerformance.push({
      name: 'General',
      accuracy: Math.round(
        (subjectStats.General.correct / subjectStats.General.total) * 100,
      ),
      attempts: subjectStats.General.total,
      color: SUBJECT_COLORS.General,
    });
  }

  const topicHeatmapData = { Physics: [], Chemistry: [], Maths: [], General: [] };
  for (const subject of Object.keys(topicStats)) {
    for (const [topic, stats] of Object.entries(topicStats[subject])) {
      if (stats.total >= 2 && topic !== 'Unknown' && topic !== 'General') {
        topicHeatmapData[subject].push({
          topic,
          score: Math.round((stats.correct / stats.total) * 100),
          attempts: stats.total,
          correct: stats.correct,
        });
      }
    }
    topicHeatmapData[subject].sort((a, b) => b.score - a.score);
    topicHeatmapData[subject] = topicHeatmapData[subject].slice(0, 5);
    if (topicHeatmapData[subject].length === 0) {
      topicHeatmapData[subject].push({
        topic: 'Practice more to see topics',
        score: 0,
      });
    }
  }

  return {
    overallStats: {
      totalQuestions,
      correctAnswers,
      accuracy: totalQuestions > 0
        ? Math.round((correctAnswers / totalQuestions) * 100)
        : 0,
    },
    subjectPerformance,
    topicHeatmapData,
    // Chart dikhe ya nahi — ek hi faisla, attempts par. 0% accuracy
    // wale student ka chart bhi dikhega.
    hasSubjectData: subjectPerformance.some((s) => (s.attempts || 0) > 0),
  };
}
