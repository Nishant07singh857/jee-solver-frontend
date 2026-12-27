import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('quiz: instant check, lock, green/red, solution, sticky next', () => {
  const s = read('pages/quiz.js');
  assert.match(s, /questions\/quiz-check/);
  assert.match(s, /checkedAnswers\[key\] \|\| checkingKey/);
  assert.match(s, /✓ Correct answer/);
  assert.match(s, /✗ Your answer/);
  assert.match(s, /Not quite — correct answer:/);
  assert.match(s, /<strong>Solution:<\/strong>/);
  assert.match(s, /\.navigation-buttons \{[^}]*position: sticky/s);
  assert.match(s, /\.next-btn \{[^}]*flex: 1/s);
  assert.match(s, /min-height: 52px/);
});

test('offline quiz: sticky next full visible, labels, solution', () => {
  const s = read('pages/offline-quiz.js');
  assert.match(s, /position: 'sticky'/);
  assert.doesNotMatch(s, /opacity: !answered \? 0\.45/);
  assert.match(s, /✓ Correct answer/);
  assert.match(s, /✗ Your answer/);
  assert.match(s, />Solution<\/strong>/);
});

test('ncert practice: instant check + sticky next question', () => {
  const s = read('pages/ncert-mock.js');
  assert.match(s, /questions\/quiz-check/);
  assert.match(s, /Next question →/);
  assert.match(s, /position: 'sticky', bottom:/);
  assert.match(s, /✓ Correct answer/);
  assert.match(s, /<strong>Solution:<\/strong>/);
});

test('timed mock: no instant reveal, sticky save-next, review colours', () => {
  const mock = read('pages/mock-test.js');
  assert.doesNotMatch(mock, /quiz-check/);
  assert.match(mock, /\.bottom-bar \{[^}]*position: sticky/s);
  assert.match(mock, /Checked after submit/);
  // Review card ab shared iskelet mein hai (results + mock-results).
  const results = read('components/ResultsReview.js');
  assert.match(results, /✓ Correct answer/);
  assert.match(results, /✗ Your answer/);
  assert.match(results, /<strong>Solution:<\/strong>/);
  assert.match(results, /Solution is not available/);
});
