// Runtime-fix pure helpers ke tests (node:test, koi network nahi).
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { safeInternalPath } from '../lib/navigation.js';
import {
  validatePhotoFile, backendErrorMessage, MAX_PHOTO_BYTES,
} from '../lib/photoValidation.js';
import {
  buildQuizSubmitPayload, normalizeQuizSubmitResult, normalizeSubject,
  bankQuizStartPlan, buildBankQuizRequest, buildLocalBankQuizData,
} from '../lib/quizContract.js';
import {
  saveAttempt, loadAttempt, clearAttempt,
} from '../lib/attemptStorage.js';
import { shouldSkipHeavyAnimation } from '../lib/particleBackground.js';

test('safeInternalPath: internal path honor, open-redirect band', () => {
  assert.equal(safeInternalPath('/battle'), '/battle');
  assert.equal(safeInternalPath('/photo-ai?tab=ncert'), '/photo-ai?tab=ncert');
  assert.equal(safeInternalPath('https://evil.example'), '/dashboard');
  assert.equal(safeInternalPath('//evil.example'), '/dashboard');
  assert.equal(safeInternalPath('/\\evil.example'), '/dashboard');
  assert.equal(safeInternalPath('javascript:alert(1)'), '/dashboard');
  assert.equal(safeInternalPath('/login'), '/dashboard');
  assert.equal(safeInternalPath('/login?next=/battle'), '/dashboard');
  assert.equal(safeInternalPath(''), '/dashboard');
  assert.equal(safeInternalPath(null), '/dashboard');
  assert.equal(safeInternalPath(undefined, '/practice'), '/practice');
  assert.equal(safeInternalPath('/quiz\nhttps://evil.example'), '/dashboard');
});

test('validatePhotoFile: PNG/JPG ok, HEIC/GIF/badi file saaf mana', () => {
  assert.equal(validatePhotoFile({ name: 'q.png', type: 'image/png', size: 1000 }).ok, true);
  assert.equal(validatePhotoFile({ name: 'q.jpg', type: 'image/jpeg', size: 1000 }).ok, true);
  // type khaali ho toh extension se
  assert.equal(validatePhotoFile({ name: 'q.jpeg', type: '', size: 1000 }).ok, true);

  const heic = validatePhotoFile({ name: 'IMG_1.HEIC', type: 'image/heic', size: 1000 });
  assert.equal(heic.ok, false);
  assert.match(heic.error, /HEIC/);

  const gif = validatePhotoFile({ name: 'q.gif', type: 'image/gif', size: 1000 });
  assert.equal(gif.ok, false);
  assert.match(gif.error, /PNG, JPG or WebP/);

  const big = validatePhotoFile({
    name: 'q.png', type: 'image/png', size: MAX_PHOTO_BYTES + 1,
  });
  assert.equal(big.ok, false);
  assert.match(big.error, /10MB/);

  assert.equal(validatePhotoFile(null).ok, false);
  assert.equal(validatePhotoFile({ name: 'q.png', type: 'image/png', size: 0 }).ok, false);
});

test('backendErrorMessage: asal detail dikhta hai', () => {
  assert.equal(
    backendErrorMessage({ detail: 'File provided is not a valid image' }, 'fallback'),
    'File provided is not a valid image'
  );
  assert.equal(
    backendErrorMessage({ detail: [{ msg: 'field required' }] }, 'fallback'),
    'field required'
  );
  assert.equal(backendErrorMessage({}, 'fallback'), 'fallback');
  assert.equal(backendErrorMessage(null, 'fallback'), 'fallback');
});

test('quiz-submit payload: unsaved/chuna jawab shaamil, blank null', () => {
  const questions = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  const payload = buildQuizSubmitPayload(
    'sess-1',
    questions,
    { a: { selectedIndex: 2 }, b: { selectedIndex: 0 } },
    (q) => q.id
  );
  assert.deepEqual(payload, {
    sessionId: 'sess-1',
    answers: [
      { questionId: 'a', selectedIndex: 2 },
      { questionId: 'b', selectedIndex: 0 },
      { questionId: 'c', selectedIndex: null },
    ],
  });
});

test('normalizeQuizSubmitResult: score/explanation dono shapes se', () => {
  const questions = [{ id: 'a', options: ['x', 'y'] }, { id: 'b', options: ['x', 'y'] }];
  const r = normalizeQuizSubmitResult({
    correct: 1,
    total: 2,
    accuracy: 50,
    results: [
      { questionId: 'a', isCorrect: true, correctIndex: 1, explanation: 'kyunki' },
      { questionId: 'b', isCorrect: false, correctIndex: 0, correctAnswer: 'x' },
    ],
  }, questions);
  assert.equal(r.correct, 1);
  assert.equal(r.total, 2);
  assert.equal(r.accuracy, 50);
  assert.equal(r.resultsById.get('a').explanation, 'kyunki');
  assert.equal(r.resultsById.get('b').correctAnswer, 'x');

  // correct na aaye toh results se gin lo
  const r2 = normalizeQuizSubmitResult({
    results: [{ questionId: 'a', correct: true }, { questionId: 'b', correct: false }],
  }, questions);
  assert.equal(r2.correct, 1);
  assert.equal(r2.accuracy, 50);
});

test('normalizeQuizSubmitResult: backend ka exact asal shape (QA pin)', () => {
  // Ye fixture backend ke asal quiz-submit response jaisa hai
  // (integration QA 2026-12-23 mein TestClient se liya gaya shape):
  // field naam badle toh ye test toote, chup-chaap score 0 na ho.
  const questions = [
    { id: 'bank-3', options: ['a', 'b', 'c', 'd'] },
    { id: 'bank-4', options: ['a', 'b', 'c', 'd'] },
  ];
  const r = normalizeQuizSubmitResult({
    sessionId: 'sess-qa',
    alreadySubmitted: false,
    total: 2,
    correct: 1,
    incorrect: 0,
    unattempted: 1,
    score: 1,
    maxScore: 2,
    accuracy: 50.0,
    results: [
      {
        questionId: 'bank-3', subject: 'Physics', topic: 'Optics',
        selectedIndex: 3, correctIndex: 3, correctAnswer: 'd',
        isCorrect: true, hint: 'hint 3', explanation: 'expl 3',
      },
      {
        questionId: 'bank-4', subject: 'Physics', topic: 'Optics',
        selectedIndex: null, correctIndex: 0, correctAnswer: 'a',
        isCorrect: false, hint: 'hint 4', explanation: 'expl 4',
      },
    ],
  }, questions);
  assert.equal(r.correct, 1);
  assert.equal(r.total, 2);
  assert.equal(r.accuracy, 50);
  assert.equal(r.score, 1);
  assert.equal(r.maxScore, 2);
  assert.equal(r.alreadySubmitted, false);
  assert.equal(r.resultsById.get('bank-3').isCorrect, true);
  assert.equal(r.resultsById.get('bank-3').correctIndex, 3);
  assert.equal(r.resultsById.get('bank-4').selectedIndex, null);
  assert.equal(r.resultsById.get('bank-4').explanation, 'expl 4');
});

test('normalizeSubject: General Chemistry nahi banta', () => {
  assert.equal(normalizeSubject('General'), 'General');
  assert.equal(normalizeSubject('Chemistry'), 'Chemistry');
  assert.equal(normalizeSubject('Mathematics'), 'Maths');
  assert.equal(normalizeSubject('Biology'), 'General');
  assert.equal(normalizeSubject(undefined), 'General');
});

function fakeStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

test('attemptStorage: resume expiry ke saath, expire par saaf', () => {
  const storage = fakeStorage();
  const attempt = {
    attemptId: 'att-1',
    questions: [{ id: 'q1' }],
    answers: { 0: 2 },
    expiresAtMs: 2000,
  };
  assert.equal(saveAttempt(storage, 'k', attempt), true);
  const loaded = loadAttempt(storage, 'k', 1000);
  assert.equal(loaded.attemptId, 'att-1');
  assert.deepEqual(loaded.answers, { 0: 2 });

  // expiry guzar gayi -> null aur copy saaf
  assert.equal(loadAttempt(storage, 'k', 3000), null);
  assert.equal(storage.getItem('k'), null);

  // galat shape -> null
  storage.setItem('k', '{"nope":true}');
  assert.equal(loadAttempt(storage, 'k', 1000), null);
  storage.setItem('k', 'not-json');
  assert.equal(loadAttempt(storage, 'k', 1000), null);

  saveAttempt(storage, 'k', attempt);
  clearAttempt(storage, 'k');
  assert.equal(loadAttempt(storage, 'k', 1000), null);
});

test('shouldSkipHeavyAnimation: reduced-motion/data-saver/2g', () => {
  const reduced = {
    window: { matchMedia: () => ({ matches: true }) },
    navigator: {},
  };
  assert.equal(shouldSkipHeavyAnimation(reduced), true);

  const saver = {
    window: { matchMedia: () => ({ matches: false }) },
    navigator: { connection: { saveData: true } },
  };
  assert.equal(shouldSkipHeavyAnimation(saver), true);

  const slow = {
    window: { matchMedia: () => ({ matches: false }) },
    navigator: { connection: { effectiveType: '2g' } },
  };
  assert.equal(shouldSkipHeavyAnimation(slow), true);

  const fine = {
    window: { matchMedia: () => ({ matches: false }) },
    navigator: { connection: { effectiveType: '4g', saveData: false } },
  };
  assert.equal(shouldSkipHeavyAnimation(fine), false);
});

test('bank quiz: online server session, offline imaandaar local', () => {
  // Online -> bank-quiz server session (quiz-submit se progress);
  // offline -> local practice, progress ka dawa nahi.
  assert.equal(bankQuizStartPlan(true), 'server');
  assert.equal(bankQuizStartPlan(false), 'local');

  // Request mein sirf subject+year; sawal/answer client nahi bhejta.
  assert.deepEqual(buildBankQuizRequest('Physics', 2024), {
    subject: 'Physics', year: 2024,
  });
  assert.deepEqual(buildBankQuizRequest('Maths', '2023'), {
    subject: 'Maths', year: 2023,
  });
});

test('buildLocalBankQuizData: sessionId nahi, progress flags sach', () => {
  const data = buildLocalBankQuizData({
    subject: 'Physics',
    year: 2024,
    questions: [
      { id: '2024_phy_1', question: 'Q?', options: ['a', 'b', 'c', 'd'],
        correctAnswer: 'a', topic: 'Optics' },
      { id: '2024_phy_2', question: 'Q2?', options: ['a', 'b', 'c', 'd'],
        correctAnswer: 'b', subject: 'Physics', hint: 'h',
        explanation: 'e', topic: 'Waves' },
    ],
  });
  assert.equal(data.mode, 'json');
  assert.equal(data.sessionId, undefined);
  assert.equal(data.offlinePractice, true);
  assert.equal(data.progressRecorded, false);
  assert.equal(data.questions.length, 2);
  assert.equal(data.questions[0].subject, 'Physics');
  assert.ok(data.questions[0].hint.length > 0);
  assert.equal(data.questions[0].explanation, null);
  assert.equal(data.questions[1].explanation, 'e');
  assert.match(data.quizTitle, /Physics/);
  assert.match(data.quizTitle, /2024/);
});
