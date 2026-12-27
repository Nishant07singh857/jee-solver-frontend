// Practice double-load fix (user report 2026-12-27): subject
// choose karne par sirf static topics aate the, lekin poori screen
// par "Generating your AI questions" overlay dikhta tha; phir mode
// par asal AI load; phir quiz page par teesra loading flash.
// Yeh test usi teen-load wale pattern ko wapas aane se rokta hai.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const practice = readFileSync(new URL('../pages/practice.js', import.meta.url), 'utf8');

function section(start, end) {
  const a = practice.indexOf(start);
  const b = practice.indexOf(end, a);
  assert.ok(a >= 0 && b > a, `section ${start} .. ${end}`);
  return practice.slice(a, b);
}

test('subject select kabhi loading overlay nahi kholta, turant step 2', () => {
  const body = section('const handleSubjectSelect', 'useEffect(() => {\n        if (!router.isReady');
  assert.doesNotMatch(body, /setLoading\(true\)/);
  assert.match(body, /setStep\(2\)/);
  assert.match(body, /fetchTopics\(subject\.name\)/);
});

test('topics background me prefetch hote hain, cache ke saath', () => {
  assert.match(practice, /requestIdleCallback/);
  assert.match(practice, /SUBJECTS\.forEach/);
  assert.match(practice, /cachedFetch\(`topics:\$\{subject\.name\}`/);
  assert.match(practice, /router\.prefetch\('\/quiz'\)/);
});

test('AI/bank start synchronous lock se ek hi call bhejta hai', () => {
  const quiz = section('const startQuiz', 'const goBack');
  assert.match(quiz, /if \(startLockRef\.current\) return;/);
  assert.match(quiz, /startLockRef\.current = true;/);
  assert.equal((quiz.match(/questions\/generate-quiz/g) || []).length, 1);
  const bank = section('const handleJsonYearSelect', 'const startQuiz');
  assert.match(bank, /if \(startLockRef\.current\) return;/);
  assert.equal((bank.match(/questions\/bank-quiz/g) || []).length, 1);
});

test('overlay navigation pura hone tak rehta hai, beech me flash nahi', () => {
  assert.match(practice, /await router\.push\('\/quiz'\);\n            navigated = true;/);
  assert.match(practice, /if \(!navigated && generation === generationRef\.current\)/);
  assert.match(practice, /if \(!navigated\) \{/);
});

test('overlay ka label asal kaam se milta hai, subject se nahi', () => {
  assert.match(practice, /loadingKind === 'bank' \? 'Loading built-in questions' : 'Generating your AI questions'/);
  assert.doesNotMatch(practice, /selectedMode\?\.mode === 'json' \? 'Loading built-in questions'/);
});

test('topic step apna chhota skeleton dikhata hai, poori screen nahi', () => {
  assert.match(practice, /Loading topics…/);
  assert.match(practice, /topicsState\.status === 'error'/);
});
