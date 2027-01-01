// Start Practice ke saare 7 purane option wapas, sawal database
// (reviewed question bank) se — student ke liye naam/flow/ginati
// pehle jaise, peeche sirf source database. Koi AI generation
// nahi, aur "AI band hai" type ka message student ko nahi.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  buildGenerateQuizRequest,
  DATABASE_QUIZ_MODES,
  practicePyqYearsFromBank,
  practiceTopicsFromBank,
} from '../lib/quizContract.js';

const practice = readFileSync(new URL('../pages/practice.js', import.meta.url), 'utf8');
const bank = (name) => JSON.parse(
  readFileSync(new URL(`../data/${name}Questions.json`, import.meta.url), 'utf8')
);

test('saare 7 purane option, pehle wale naam aur ginati ke saath', () => {
  const expected = [
    ['Quick Quiz', 'quick', '5 random questions'],
    ['Topic-wise Practice', 'topic', '10 questions'],
    ['Full Mock Test', 'full', '30-question'],
    ['Previous Year Papers', 'pyq', 'previous years'],
    ['Coaching Modal Papers', 'coaching', '25-question modal'],
    ['Question Bank Practice', 'json', '1384 questions'],
    ['Offline Questions', 'offline', 'works offline'],
  ];
  for (const [name, mode, countText] of expected) {
    assert.ok(practice.includes(`name: '${name}', mode: '${mode}'`), name);
    assert.ok(practice.includes(countText), `${name}: ${countText}`);
  }
  assert.equal((practice.match(/\{ name: '/g) || []).length >= 7, true);
});

test('student ko AI band/generation wala koi message nahi', () => {
  assert.doesNotMatch(practice, /AI-generated|No AI|AI band|generating/i);
});

test('buildGenerateQuizRequest: quick/full/coaching mein topic nahi jaata', () => {
  assert.deepEqual(buildGenerateQuizRequest('Physics', 'quick'),
    { subject: 'Physics', mode: 'quick' });
  assert.deepEqual(buildGenerateQuizRequest('Chemistry', 'full'),
    { subject: 'Chemistry', mode: 'full' });
  assert.deepEqual(buildGenerateQuizRequest('Maths', 'coaching'),
    { subject: 'Maths', mode: 'coaching' });
  assert.deepEqual(DATABASE_QUIZ_MODES, ['quick', 'topic', 'full', 'pyq', 'coaching']);
});

test('buildGenerateQuizRequest: topic aur pyq_YYYY sahi jaata hai', () => {
  assert.deepEqual(buildGenerateQuizRequest('Physics', 'topic', 'Optics'),
    { subject: 'Physics', mode: 'topic', topic: 'Optics' });
  assert.deepEqual(buildGenerateQuizRequest('Physics', 'pyq', 'pyq_2024'),
    { subject: 'Physics', mode: 'pyq', topic: 'pyq_2024' });
  // Khaali topic field hi nahi bhejta.
  assert.deepEqual(buildGenerateQuizRequest('Physics', 'topic', '  '),
    { subject: 'Physics', mode: 'topic' });
});

test('topic list local bank se: naam + ginati, khaali topic nahi', () => {
  const topics = practiceTopicsFromBank({
    2026: [{ topic: 'Optics' }, { topic: 'Optics' }, { topic: 'Waves' }, { topic: ' ' }, {}],
    2024: [{ topic: 'Optics' }],
  });
  assert.deepEqual(topics, [
    { name: 'Optics', count: 3 },
    { name: 'Waves', count: 1 },
  ]);
  assert.deepEqual(practiceTopicsFromBank({}), []);
  assert.deepEqual(practiceTopicsFromBank(null), []);
});

test('asal bank: har subject ke topic ginati ke saath milte hain', () => {
  for (const name of ['physics', 'chemistry', 'maths']) {
    const topics = practiceTopicsFromBank(bank(name));
    assert.ok(topics.length >= 14, name);
    assert.ok(topics.every((t) => t.name && t.count > 0), name);
    const total = topics.reduce((sum, t) => sum + t.count, 0);
    const bankTotal = Object.values(bank(name)).reduce((sum, qs) => sum + qs.length, 0);
    assert.equal(total, bankTotal, name);
  }
});

test('PYQ saal: sirf asal purane saal, 2026 original set kabhi nahi', () => {
  assert.deepEqual(
    practicePyqYearsFromBank({ 2026: [{}], 2024: [{}, {}], 2023: [{}], 2022: [] }),
    [{ year: 2024, count: 2 }, { year: 2023, count: 1 }]
  );
  assert.deepEqual(practicePyqYearsFromBank({ 2026: [{}] }), []);
  // Asal bank ke saal ginati ke saath.
  assert.deepEqual(practicePyqYearsFromBank(bank('physics')), [
    { year: 2024, count: 4 },
    { year: 2023, count: 4 },
    { year: 2022, count: 3 },
  ]);
  assert.deepEqual(practicePyqYearsFromBank(bank('chemistry')), [
    { year: 2024, count: 4 },
    { year: 2023, count: 3 },
  ]);
  assert.deepEqual(practicePyqYearsFromBank(bank('maths')), [
    { year: 2024, count: 5 },
    { year: 2023, count: 3 },
  ]);
});

test('server mode start: ek hi generate-quiz call, lock, ownerUid, /quiz', () => {
  assert.equal((practice.match(/questions\/generate-quiz/g) || []).length, 1);
  const start = practice.indexOf('const startServerQuiz');
  const end = practice.indexOf('const handleModeSelect', start);
  const body = practice.slice(start, end);
  assert.match(body, /if \(startLockRef\.current\) return;/);
  assert.match(body, /startLockRef\.current = true;/);
  assert.match(body, /buildGenerateQuizRequest\(selectedSubject\.name, mode, topic\)/);
  assert.match(body, /ownerUid: getCurrentUid\(\)/);
  assert.match(body, /sessionStorage\.setItem\('currentQuiz'/);
  assert.match(body, /await router\.push\('\/quiz'\);/);
  // Khaali/adhura server jawab nakli quiz nahi kholta.
  assert.match(body, /data\.questions\.length === 0/);
});

test('server na mile toh imaandaar error + Try again, wahi mode dobara', () => {
  assert.match(practice, /You are offline right now/);
  assert.match(practice, /could not load from the server/);
  // Purana backend detail bhi student tak band-wala sandesh na laaye.
  assert.match(practice, /generation is closed\|AI generation/);
  assert.match(practice, /lastAttempt\.kind === 'server'\) startServerQuiz\(lastAttempt\.mode, lastAttempt\.topic\)/);
  assert.match(practice, /Try again/);
});

test('topic/pyq picker step 3 hai, json/offline pehle jaise', () => {
  assert.match(practice, /mode\.mode === 'topic'[\s\S]{0,120}setStep\(3\)/);
  assert.match(practice, /mode\.mode === 'pyq'[\s\S]{0,120}setStep\(4\)/);
  assert.match(practice, /mode\.mode === 'json'[\s\S]{0,120}setStep\(6\)/);
  assert.match(practice, /router\.push\('\/offline-quiz'\)/);
  assert.match(practice, /startServerQuiz\('pyq', `pyq_\$\{year\}`\)/);
  assert.match(practice, /startServerQuiz\('topic', topic\.name\)/);
  // Khaali topic/saal par imaandaar haalat.
  assert.match(practice, /No topics with questions for/);
  assert.match(practice, /No previous-year questions for/);
  // Step progress ginati: 1/2/3 of 3.
  assert.match(practice, /1 of 3: choose a subject/);
  assert.match(practice, /2 of 3: choose how to practise/);
  assert.match(practice, /3 of 3: pick the details/);
});
