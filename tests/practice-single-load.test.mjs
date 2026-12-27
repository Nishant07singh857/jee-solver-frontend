// Practice: AI generation band hai — sawal sirf reviewed question
// bank (database) se. Subject select par koi loading overlay
// nahi, bank start synchronous lock se ek hi call, overlay
// navigation pura hone tak.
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
});

test('practice ke sawal database se, AI generation ka koi raasta nahi', () => {
  // generate-quiz ab database session hai (stock sawal); ek hi
  // call site hai aur student ko AI wala koi message nahi dikhta.
  assert.equal((practice.match(/questions\/generate-quiz/g) || []).length, 1);
  assert.doesNotMatch(practice, /AI-generated|No AI/);
  assert.doesNotMatch(practice, /fetchTopics/);
});

test('bank start synchronous lock se ek hi call bhejta hai', () => {
  const bank = section('const handleJsonYearSelect', 'const goBack');
  assert.match(bank, /if \(startLockRef\.current\) return;/);
  assert.match(bank, /startLockRef\.current = true;/);
  assert.equal((bank.match(/questions\/bank-quiz/g) || []).length, 1);
});

test('overlay navigation pura hone tak rehta hai, beech me flash nahi', () => {
  assert.match(practice, /await router\.push\('\/quiz'\);\n            navigated = true;/);
  assert.match(practice, /if \(!navigated\) \{/);
});

test('overlay ka label asal kaam se milta hai', () => {
  assert.match(practice, /Loading questions/);
  assert.match(practice, /Fetching questions from the question bank/);
  assert.doesNotMatch(practice, /Generating your AI questions/);
});
