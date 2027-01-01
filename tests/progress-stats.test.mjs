// /progress hisaab ke asal case (2027-01-01 live check wala).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { summarizeQuizResults } from '../lib/progressStats.js';
import { normalizeSubject } from '../lib/quizContract.js';

const src = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('progress: 0/10 Physics student ko subject chart dikhta hai', () => {
  // Test account jaisa asal data: ek topic quiz, 10 sawal, 0 sahi.
  const summary = summarizeQuizResults([{
    subject: 'Physics',
    totalQuestions: 10,
    correctAnswers: 0,
    questions: Array.from({ length: 10 }, () => ({
      subject: 'Physics',
      topic: 'Rotational Mechanics',
      isCorrect: false,
    })),
  }]);
  assert.deepEqual(summary.overallStats, {
    totalQuestions: 10, correctAnswers: 0, accuracy: 0,
  });
  const physics = summary.subjectPerformance.find((s) => s.name === 'Physics');
  assert.equal(physics.attempts, 10);
  assert.equal(physics.accuracy, 0);
  assert.equal(summary.hasSubjectData, true);
  assert.deepEqual(summary.topicHeatmapData.Physics[0], {
    topic: 'Rotational Mechanics', score: 0, attempts: 10, correct: 0,
  });
});

test('progress: snapshot kata/na ho toh doc total se subject banta hai', () => {
  const summary = summarizeQuizResults([{
    subject: 'Physics', totalQuestions: 10, correctAnswers: 0,
  }]);
  assert.equal(summary.overallStats.totalQuestions, 10);
  assert.equal(
    summary.subjectPerformance.find((s) => s.name === 'Physics').attempts,
    10,
  );
  assert.equal(summary.hasSubjectData, true);
  // Topic andaze se nahi banta.
  assert.equal(
    summary.topicHeatmapData.Physics[0].topic,
    'Practice more to see topics',
  );
});

test('progress: subject naam ke case se data General mein nahi jaata', () => {
  assert.equal(normalizeSubject('physics'), 'Physics');
  assert.equal(normalizeSubject('PHYSICS'), 'Physics');
  assert.equal(normalizeSubject('Physics Unit 5: Rotational Motion'), 'Physics');
  assert.equal(normalizeSubject('chemistry'), 'Chemistry');
  assert.equal(normalizeSubject('Mathematics'), 'Maths');
  assert.equal(normalizeSubject('General'), 'General');
  assert.equal(normalizeSubject('Biology'), 'General');
  const summary = summarizeQuizResults([{
    subject: 'physics',
    totalQuestions: 10,
    correctAnswers: 0,
    questions: Array.from({ length: 10 }, () => ({
      subject: 'physics', topic: 'Rotational Mechanics', isCorrect: false,
    })),
  }]);
  assert.equal(
    summary.subjectPerformance.find((s) => s.name === 'Physics').attempts,
    10,
  );
});

test('progress: khaali data par imaandaar khaali haalat', () => {
  const summary = summarizeQuizResults([]);
  assert.equal(summary.overallStats.totalQuestions, 0);
  assert.equal(summary.hasSubjectData, false);
});

test('progress page lib wala hisaab aur attempts gate use karta hai', () => {
  const progress = src('pages/progress.js');
  assert.ok(progress.includes('summarizeQuizResults(results)'));
  assert.ok(progress.includes(
    'subjectPerformance.some(subject => (subject.attempts || 0) > 0)',
  ));
  assert.ok(!progress.includes('subject.accuracy > 0'));
});
