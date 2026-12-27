// Mock mistake analysis + progress dohraapan tests.
// Lib logic asal data par; page wiring source par (route zinda,
// shared iskelet, dashboard wale card progress se gayab).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
  suggestMistakeReason,
  numericallyClose,
  mistakeAnalysis,
  formatSeconds,
} from '../lib/mistakeReason.js';
import { lastSevenDaysActivity } from '../lib/weeklyActivity.js';

const read = (path) =>
  readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('suggestMistakeReason: backend thresholds ka aynaa', () => {
  assert.equal(
    suggestMistakeReason({ isCorrect: true, attempted: true, timeSpentSeconds: 5 }),
    null
  );
  assert.equal(
    suggestMistakeReason({ selectedText: '9.8', correctText: '10', attempted: true, timeSpentSeconds: 300 }),
    'calculation'
  );
  assert.equal(
    suggestMistakeReason({ selectedText: 'x', correctText: 'y', attempted: true, timeSpentSeconds: 12 }),
    'silly'
  );
  assert.equal(
    suggestMistakeReason({ selectedText: 'x', correctText: 'y', attempted: true, timeSpentSeconds: 400 }),
    'time'
  );
  assert.equal(
    suggestMistakeReason({ selectedText: 'x', correctText: 'y', attempted: true, timeSpentSeconds: 200 }),
    'concept'
  );
  // Beech ka samay / samay hi nahi: andaza nahi, student chune.
  assert.equal(
    suggestMistakeReason({ selectedText: 'x', correctText: 'y', attempted: true, timeSpentSeconds: 90 }),
    null
  );
  assert.equal(
    suggestMistakeReason({ selectedText: 'x', correctText: 'y', attempted: true }),
    null
  );
  // Chhoda sawal: poora budget khaya toh time, warna null.
  assert.equal(
    suggestMistakeReason({ attempted: false, timeSpentSeconds: 240 }),
    'time'
  );
  assert.equal(suggestMistakeReason({ attempted: false }), null);
});

test('numericallyClose: sign flip, factor 10, fraction', () => {
  assert.equal(numericallyClose('-5', '5'), true);
  assert.equal(numericallyClose('50 m', '5 m'), true);
  assert.equal(numericallyClose('1/2', '0.5'), false); // barabar hai
  assert.equal(numericallyClose('1/3', '0.31'), true);
  assert.equal(numericallyClose('7', '5'), false);
  assert.equal(numericallyClose('Newton', 'Joule'), false);
});

test('mistakeAnalysis: chuni wajah aur sujhav alag ginte hain', () => {
  const analysis = mistakeAnalysis([
    { isCorrect: true, attempted: true, timeSpentSeconds: 60, subject: 'Physics', topic: 'Optics' },
    { isCorrect: false, attempted: true, mistakeReason: 'concept', timeSpentSeconds: 200, subject: 'Physics', topic: 'Optics' },
    { isCorrect: false, attempted: true, suggestedReason: 'silly', timeSpentSeconds: 10, subject: 'Maths', topic: 'Algebra' },
    { isCorrect: false, attempted: false, subject: 'Physics', topic: 'Optics' },
  ]);
  assert.equal(analysis.misses, 3);
  assert.equal(analysis.wrong, 2);
  assert.equal(analysis.unattempted, 1);
  assert.equal(analysis.tagged, 1);
  assert.equal(analysis.untagged, 2);
  assert.equal(analysis.byReason.concept, 1);
  assert.equal(analysis.bySuggested.silly, 1);
  assert.equal(analysis.topMissTopics[0].topic, 'Physics · Optics');
  assert.equal(analysis.topMissTopics[0].count, 2);
  assert.equal(analysis.avgSecondsCorrect, 60);
  assert.equal(analysis.avgSecondsWrong, 105);
  assert.equal(analysis.slowest.timeSpentSeconds, 200);
});

test('formatSeconds: imaandaar label', () => {
  assert.equal(formatSeconds(45), '45s');
  assert.equal(formatSeconds(125), '2m 5s');
  assert.equal(formatSeconds(180), '3m');
  assert.equal(formatSeconds(undefined), null);
});

test('lastSevenDaysActivity: dashboard hisaab (quizzes/day, Today)', () => {
  const now = new Date(2026, 11, 27, 15, 0, 0); // local
  const days = lastSevenDaysActivity(
    [
      new Date(2026, 11, 27, 9, 0),
      new Date(2026, 11, 27, 20, 0),
      new Date(2026, 11, 25, 10, 0),
      new Date(2026, 11, 1, 10, 0), // 7 din se bahar
      { toDate: () => new Date(2026, 11, 26, 8, 0) }, // Firestore jaisa
      null,
      'garbage',
    ],
    now
  );
  assert.equal(days.length, 7);
  assert.equal(days[6].day, 'Today');
  assert.equal(days[6].count, 2);
  assert.equal(days[5].count, 1);
  assert.equal(days[4].count, 1);
  assert.equal(days.reduce((sum, d) => sum + d.count, 0), 4);
});

test('progress: streak/performance card gayab, accuracy ek jagah', () => {
  const src = read('pages/progress.js');
  assert.ok(!src.includes('Daily streak'), 'streak card ab bhi hai');
  assert.ok(!src.includes('Performance level'), 'performance card ab bhi hai');
  assert.ok(!src.includes('performanceLabel'));
  // Accuracy sirf correct card ke subvalue mein (badge mein nahi).
  assert.equal(src.match(/overallStats\.accuracy/g).length, 1);
  // Last 7 days dashboard hisaab se.
  assert.ok(src.includes('lastSevenDaysActivity'));
  assert.ok(src.includes('same count as your dashboard'));
  // Gehra page bacha hai: subject + topic.
  assert.ok(src.includes('Subject performance'));
  assert.ok(src.includes('Topic performance'));
});

test('results + mock-results: shared iskelet, dono route zinda', () => {
  for (const page of ['pages/results.js', 'pages/mock-results.js']) {
    const src = read(page);
    assert.ok(src.includes("from '../components/ResultsReview'"), page);
    assert.ok(src.includes('<QuestionReviewCard'), page);
    assert.ok(src.includes('<ReviewFilterBar'), page);
    assert.ok(src.includes('<MistakeAnalysisSummary'), page);
  }
  // Mock wajah server endpoint se, quiz wajah mistakeBank doc se.
  assert.ok(read('pages/mock-results.js').includes('/users/mock/mistake-reason'));
  assert.ok(read('pages/results.js').includes("doc(db, 'mistakeBank'"));
});

test('mock-test: per-question samay submit mein jaata hai', () => {
  const src = read('pages/mock-test.js');
  assert.ok(src.includes('timeSpentSeconds'));
  assert.ok(src.includes("document.visibilityState !== 'visible'"));
});
