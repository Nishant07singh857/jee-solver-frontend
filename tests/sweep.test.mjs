import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  safePercent, clampIndex, localDateKey, parseAnimatedStat, validTab,
  countEnabledFlags, normalizeFlashcards, subjectFromQuery, parseDailyGoal, displayInitial,
} from '../lib/uiLogic.js';

test('safePercent handles zero/invalid denominator', () => {
  assert.equal(safePercent(1, 0), 0);
  assert.equal(safePercent(1, Number.NaN), 0);
  assert.equal(safePercent(3, 4), 75);
  assert.equal(safePercent(9, 4), 100);
});

test('clampIndex keeps flashcard index in range', () => {
  assert.equal(clampIndex(5, 3), 2);
  assert.equal(clampIndex(-2, 3), 0);
  assert.equal(clampIndex(1, 0), 0);
});

test('localDateKey uses local calendar date and rejects invalid', () => {
  assert.equal(localDateKey(new Date(2026, 0, 5, 23, 30)), '2026-01-05');
  assert.equal(localDateKey(new Date('nope')), null);
});

test('parseAnimatedStat only animates pure numbers', () => {
  assert.deepEqual(parseAnimatedStat('29'), { value: 29, suffix: '' });
  assert.equal(parseAnimatedStat('PCM'), null);
  assert.deepEqual(parseAnimatedStat('1v1'), { value: 1, suffix: 'v1' });
});

test('validTab falls back for unknown tab', () => {
  assert.equal(validTab('mistakes', ['mistakes', 'bookmarks'], 'bookmarks'), 'mistakes');
  assert.equal(validTab('bogus', ['mistakes', 'bookmarks'], 'bookmarks'), 'bookmarks');
});

test('countEnabledFlags ignores false bookmarks', () => {
  assert.equal(countEnabledFlags({ a: true, b: false, c: true }), 2);
  assert.equal(countEnabledFlags(null), 0);
});

test('normalizeFlashcards tolerates malformed payloads', () => {
  assert.deepEqual(normalizeFlashcards(null), []);
  assert.deepEqual(normalizeFlashcards({ flashcards: 'no' }), []);
  assert.deepEqual(
    normalizeFlashcards([{ front: 'Q', back: 'A' }, { question: 'Q2', answer: 'A2' }, { front: '', back: 'x' }, null]),
    [{ front: 'Q', back: 'A', category: 'Revision' }, { front: 'Q2', back: 'A2', category: 'Revision' }],
  );
});

test('subjectFromQuery is case-insensitive and validates', () => {
  assert.equal(subjectFromQuery('physics'), 'Physics');
  assert.equal(subjectFromQuery(['Maths']), 'Maths');
  assert.equal(subjectFromQuery('Biology'), null);
});

test('parseDailyGoal allows empty editing, asal value rakhta hai (clamp nahi)', () => {
  assert.equal(parseDailyGoal('', { max: 500 }), '');
  // Audit round 2: chup-chaap clamp band — 9999 likha toh 9999 hi
  // rahega aur save par range error dikhega, jhootha 500 nahi banega.
  assert.equal(parseDailyGoal('9999', { max: 500 }), 9999);
  assert.equal(parseDailyGoal('0', { max: 500 }), 0);
  assert.equal(parseDailyGoal('abc', { max: 500 }), '');
});

test('displayInitial never crashes on missing name', () => {
  assert.equal(displayInitial('asha'), 'A');
  assert.equal(displayInitial(''), '?');
  assert.equal(displayInitial(undefined), '?');
});

test('bundled question bank schema: 662 questions, at least 3 per syllabus chapter', () => {
  const banks = ['physicsQuestions.json', 'chemistryQuestions.json', 'mathsQuestions.json']
    .map((name) => JSON.parse(readFileSync(new URL(`../data/${name}`, import.meta.url), 'utf8')));
  const all = banks.flatMap((bank) => Object.values(bank).flat());
  assert.equal(all.length, 662);
  assert.equal(new Set(all.map((q) => q.id)).size, 662);
  const bySubject = {};
  const byChapter = {};
  for (const q of all) {
    bySubject[q.subject] = (bySubject[q.subject] || 0) + 1;
    const key = `${q.subject}|${q.topic}`;
    byChapter[key] = (byChapter[key] || 0) + 1;
    // JEE-Advanced-only (Main-deleted) topics never ship to clients.
    assert.notEqual(q.syllabus, 'jee-advanced-only', `hidden topic shipped ${q.id}`);
  }
  assert.deepEqual(bySubject, { Physics: 214, Chemistry: 238, Maths: 210 });
  assert.equal(Object.keys(byChapter).length, 54);
  assert.ok(Object.values(byChapter).every((n) => n >= 3), 'every chapter has at least 3 questions');
  for (const q of all) {
    assert.ok(q.subject && q.topic && q.question && q.hint && q.explanation, `missing fields ${q.id}`);
    assert.equal(q.options.length, 4, `options ${q.id}`);
    assert.ok(q.options.includes(q.correctAnswer), `answer in options ${q.id}`);
  }
});
