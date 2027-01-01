// Step-wise explanation display + naye sawal ka explanation format.
// Parser pure hai (lib/explanationSteps), isliye seedha test hota
// hai; wiring ke liye source pins hain taaki koi jagah plain
// paragraph par wapas na jaaye.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
  parseExplanation,
  splitSentences,
  validateExplanationFormat,
  EXPLANATION_FORMAT,
} from '../lib/explanationSteps.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('parse: Step markers par todo, Common mistake alag block', () => {
  const parsed = parseExplanation(
    'Step 1: Least count = 1 mm/100 = 0.01 mm. '
    + 'Step 2: Zero error is +3 x 0.01 = +0.03 mm. '
    + 'Step 3: Observed reading = 2.45 mm. Corrected diameter = 2.45 - 0.03 = 2.42 mm. '
    + 'Common mistake: treating a zero below the line as a negative error.'
  );
  assert.equal(parsed.steps.length, 3);
  assert.match(parsed.steps[0], /Least count/);
  assert.match(parsed.steps[2], /2\.42 mm/);
  assert.match(parsed.commonMistake, /treating a zero below the line/);
  assert.equal(parsed.finalAnswer, null);
  assert.equal(parsed.isEmpty, false);
});

test('parse: pura naya format — Given, Concept/Formula, steps, Final answer, Common mistake', () => {
  const parsed = parseExplanation(
    'Given: u = 0, a = 2.42 m/s^2, t = 5 s. '
    + 'Concept/Formula: v = u + at. '
    + 'Step 1: Substitute the values, e.g. v = 0 + 2.42 x 5. '
    + 'Step 2: v = 12.1 m/s. '
    + 'Final answer: 12.1 m/s. '
    + 'Common mistake: forgetting the unit.'
  );
  assert.match(parsed.given, /u = 0/);
  assert.match(parsed.concept, /v = u \+ at/);
  assert.equal(parsed.steps.length, 2);
  assert.match(parsed.finalAnswer, /12\.1 m\/s/);
  assert.match(parsed.commonMistake, /forgetting the unit/);
});

test('parse: newline wali lines alag steps, bullet/number prefix hata', () => {
  const parsed = parseExplanation(
    '1. First substitute x = 3.33\n- Then simplify the fraction\nFinally check the sign'
  );
  assert.deepEqual(parsed.steps, [
    'First substitute x = 3.33',
    'Then simplify the fraction',
    'Finally check the sign',
  ]);
});

test('parse: paragraph sentences steps banein, decimal/abbreviation par galat tod nahi', () => {
  const parsed = parseExplanation(
    'The reading is 2.42 mm, i.e. 0.242 cm. '
    + 'Use approx. 3.14 for pi, e.g. in area = pi r^2. '
    + 'So the area is 12.56 cm^2.'
  );
  assert.equal(parsed.steps.length, 3);
  assert.match(parsed.steps[0], /2\.42 mm, i\.e\. 0\.242 cm\./);
  assert.match(parsed.steps[1], /approx\. 3\.14/);
  assert.match(parsed.steps[2], /12\.56/);
});

test('splitSentences: formula aur initials surakshit', () => {
  assert.deepEqual(
    splitSentences('f(2) = f(-2) = 4, so not one-one. Range is [0, ∞), not all R.'),
    ['f(2) = f(-2) = 4, so not one-one.', 'Range is [0, ∞), not all R.']
  );
  assert.equal(splitSentences('Dr. A. P. J. Abdul Kalam said it. Then he left.').length, 2);
  assert.deepEqual(splitSentences(''), []);
});

test('parse: khaali explanation isEmpty, koi step nahi', () => {
  for (const value of ['', '   ', null, undefined]) {
    const parsed = parseExplanation(value);
    assert.equal(parsed.isEmpty, true);
    assert.deepEqual(parsed.steps, []);
    assert.equal(parsed.commonMistake, null);
    assert.equal(parsed.finalAnswer, null);
  }
});

test('parse: stored HTML plain text banta hai, script content gayab', () => {
  const parsed = parseExplanation(
    '<p>Step 1: a &lt; b and H<sub>2</sub>O forms.</p>'
    + '<script>alert(1)</script><p>Step 2: done.</p>'
  );
  assert.equal(parsed.steps.length, 2);
  assert.match(parsed.steps[0], /a < b and H2O/);
  assert.ok(!JSON.stringify(parsed).includes('alert'));
  assert.ok(!JSON.stringify(parsed).includes('<script'));
});

test('parse: markers se pehle ka hissa intro, Answer: final block', () => {
  const parsed = parseExplanation(
    'This uses conservation of momentum.\nStep 1: Write m1u1 = m2v2.\nAnswer: 4 m/s.'
  );
  assert.deepEqual(parsed.intro, ['This uses conservation of momentum.']);
  assert.equal(parsed.steps.length, 1);
  assert.match(parsed.finalAnswer, /4 m\/s/);
});

test('validate: pura format sahi order mein pass', () => {
  const result = validateExplanationFormat(
    'Given: m = 2 kg. Concept/Formula: F = ma. Step 1: F = 2 x 3. '
    + 'Step 2: F = 6 N. Final answer: 6 N. Common mistake: using weight instead of mass.'
  );
  assert.deepEqual(result, { ok: true, missing: [], outOfOrder: false });
  // Concept ya Formula akela bhi chalega.
  assert.equal(validateExplanationFormat(
    'Given: x = 1. Formula: y = 2x. Step 1: y = 2. Step 2: check. '
    + 'Final answer: 2. Common mistake: sign error.'
  ).ok, true);
});

test('validate: bina format ke missing sections saaf naam ke saath', () => {
  const result = validateExplanationFormat(
    'Step 1: Least count = 0.01 mm. Step 2: Reading = 2.42 mm. '
    + 'Common mistake: sign of zero error.'
  );
  assert.equal(result.ok, false);
  assert.deepEqual(result.missing, ['Given', 'Concept/Formula', 'Final answer']);
  assert.deepEqual(validateExplanationFormat('').missing, [
    'Given', 'Concept/Formula', 'Step 1', 'Step 2', 'Final answer', 'Common mistake',
  ]);
  assert.equal(validateExplanationFormat('Just one paragraph answer.').ok, false);
});

test('validate: sections galat order mein hon toh outOfOrder', () => {
  const result = validateExplanationFormat(
    'Given: x = 1. Step 1: a. Step 2: b. Concept/Formula: y = 2x. '
    + 'Final answer: 2. Common mistake: sign error.'
  );
  assert.equal(result.ok, false);
  assert.equal(result.outOfOrder, true);
  assert.deepEqual(result.missing, []);
});

test('wiring: har explanation jagah StepwiseExplanation use karti hai', () => {
  const sites = [
    'components/ResultsReview.js',
    'components/PhotoUploadSolver.js',
    'components/VoiceMentor.js',
    'pages/quiz.js',
    'pages/offline-quiz.js',
    'pages/assessment.js',
    'pages/revision.js',
    'pages/photo-ai.js',
    'pages/admin.js',
  ];
  for (const site of sites) {
    assert.match(read(site), /StepwiseExplanation/, site);
  }
  // Quiz mein do jagah (instant check + submit review), photo-ai
  // mein do tabs — dono par component hona chahiye.
  assert.ok((read('pages/quiz.js').match(/<StepwiseExplanation/g) || []).length >= 2);
  assert.ok((read('pages/photo-ai.js').match(/<StepwiseExplanation/g) || []).length >= 2);
});

test('wiring: explanation HTML render nahi hota (XSS raasta band)', () => {
  for (const site of ['pages/quiz.js', 'pages/revision.js', 'components/StepwiseExplanation.js']) {
    assert.doesNotMatch(read(site), /dangerouslySetInnerHTML=\{\{/, site);
  }
  const component = read('components/StepwiseExplanation.js');
  assert.match(component, /<ol/);
  assert.match(component, /aria-label="Solution steps"/);
  assert.match(component, /--app-amber-soft/);
  assert.match(component, /--app-teal-soft/);
});

test('admin: form mein format saaf, bina format submit par field ke paas error', () => {
  const admin = read('pages/admin.js');
  assert.match(admin, /Every explanation must be in proper step-wise detail/);
  assert.match(admin, /Given, Concept\/Formula, Step 1, Step 2/);
  assert.match(admin, /validateExplanationFormat\(q\.explanation\)/);
  assert.match(admin, /explanation must be step-wise — missing/);
  assert.match(admin, /id="admin-import-result"/);
  assert.match(admin, /role=\{importError \? 'alert' : 'status'\}/);
  assert.ok(EXPLANATION_FORMAT.includes('Common mistake'));
  // Manual add wala placeholder bhi format batata hai, nakli form nahi.
  const form = read('components/QuestionForm.js');
  assert.match(form, /Given, Concept\/Formula, Step 1, Step 2/);
  assert.doesNotMatch(form, /<form|onSubmit/);
});

test('parse: pool ke Hinglish markers — Aam galti aur Sahi jawab alag block', () => {
  const parsed = parseExplanation(
    'Step 1: Optical path (mu-1)t badh jata hai. '
    + 'Step 2: Shift Delta y = (D/d)(mu-1)t = 6 mm. '
    + 'Aam galti: lambda ko formula mein ghusana ya fringe width ko hi shift samajh lena. '
    + 'Sahi jawab option 3 hai: 6 mm.'
  );
  assert.equal(parsed.steps.length, 2);
  assert.match(parsed.commonMistake, /lambda ko formula/);
  assert.match(parsed.finalAnswer, /6 mm/);

  const variant = parseExplanation(
    'Step 1: det(2A) = 8 x 5 = 40. Aam galtiyaan: sirf ek 2 bahar nikaalna. '
    + 'Sahi option: 40.'
  );
  assert.match(variant.commonMistake, /sirf ek 2/);
  assert.match(variant.finalAnswer, /40/);

  const dhyan = parseExplanation(
    'Step 1: Order n = 3 hai. Dhyan do, order usi matrix ka lena hai jiska adjoint hai.'
  );
  assert.match(dhyan.commonMistake, /order usi matrix/);
});

test('parse: Aam galti beech-step mein ghule nahi — comma, bracket, dash, hai ki', () => {
  // Live check wala asal fail: Physics Quick Quiz ke work-function
  // sawal mein steps 1-6 dikhe, lekin "Aam galti:" aakhri step ke
  // andar ghula raha aur Final Answer / Common mistake block
  // dikhe hi nahi. Pakke markers ab kisi bhi seema par alag
  // block bante hain.
  const comma = parseExplanation(
    'Step 1: E = hc/lambda = 6.2 eV. Step 2: Kmax = E - phi. '
    + 'Step 6: Kmax = 2.2 eV, Aam galti: work function ghatana bhool jaate hain.'
  );
  assert.equal(comma.steps.length, 3);
  assert.doesNotMatch(comma.steps[2], /Aam galti/);
  assert.match(comma.commonMistake, /work function ghatana/);

  const bracket = parseExplanation(
    'Step 1: E = 6.2 eV. Step 6: Kmax = 2.2 eV (Aam galti: phi nahi ghataya)'
  );
  assert.doesNotMatch(bracket.steps[1], /Aam galti|\(/);
  assert.match(bracket.commonMistake, /phi nahi ghataya/);

  const haiKi = parseExplanation(
    'Step 1: E = 6.2 eV. Step 6: jawab 2.2 eV hai Aam galti hai ki '
    + 'student photon energy ko hi Kmax maan leta hai, final answer: 2.2 eV'
  );
  assert.match(haiKi.commonMistake, /photon energy/);
  assert.match(haiKi.finalAnswer, /2\.2 eV/);
});

test('bank: har offline sawal ki explanation mein Final answer aur Common mistake parse hota hai', () => {
  let total = 0;
  for (const file of ['physicsQuestions.json', 'chemistryQuestions.json', 'mathsQuestions.json']) {
    const data = JSON.parse(read(`data/${file}`));
    for (const questions of Object.values(data)) {
      for (const q of questions) {
        total += 1;
        const parsed = parseExplanation(q.explanation);
        assert.ok(parsed.steps.length >= 2, `${q.id}: steps`);
        assert.ok(parsed.finalAnswer, `${q.id}: final answer block`);
        assert.ok(parsed.commonMistake, `${q.id}: common mistake block`);
      }
    }
  }
  assert.ok(total >= 700, `bank total ${total}`);
});

test('wiring: sawal wali har jagah correctAnswer jaata hai taaki dono block pakke dikhein', () => {
  for (const site of [
    'pages/quiz.js', 'components/ResultsReview.js', 'pages/assessment.js',
    'pages/revision.js', 'pages/offline-quiz.js',
  ]) {
    assert.match(read(site), /correctAnswer=/, site);
  }
  const component = read('components/StepwiseExplanation.js');
  assert.match(component, /GENERIC_COMMON_MISTAKE/);
  assert.match(component, /if \(!parsed\.finalAnswer\) parsed\.finalAnswer = answerText/);
  assert.match(component, /if \(!parsed\.commonMistake\) parsed\.commonMistake = GENERIC_COMMON_MISTAKE/);
  // Admin review mein asal text hi dikhe, nakli block nahi.
  assert.doesNotMatch(read('pages/admin.js'), /<StepwiseExplanation[^>]*correctAnswer=/);
});
