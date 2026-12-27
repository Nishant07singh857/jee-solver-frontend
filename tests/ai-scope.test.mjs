// AI scope pin (user nirdesh): AI sirf JARVIS (voice mentor) aur
// photo scanning ke liye. Question generator / examiner / AI
// flashcards / AI mock / quiz AI chat student ke liye band hain;
// sawal reviewed question bank (database) se aate hain, aur
// naya sawal admin review/approve ke baad hi bank mein aata hai.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = (rel) => readFileSync(join(root, rel), 'utf8');

function allSource(dir) {
  return readdirSync(join(root, dir), { recursive: true })
    .filter((f) => String(f).endsWith('.js'))
    .map((f) => join(dir, String(f)));
}

test('band AI generation endpoint student code mein kahin nahi', () => {
  // /questions/generate-quiz ab AI generation nahi hai: woh
  // database (reviewed question bank) se stock sawal deta hai,
  // isliye sirf practice page use karta hai (neeche pin hai).
  const banned = [
    '/examiner/check-attempt',
    '/rag/generate-flashcards',
    '/rag/generate-mock-test',
    '/questions/chat',
  ];
  for (const rel of [...allSource('pages'), ...allSource('components'), ...allSource('lib')]) {
    const s = src(rel);
    for (const ep of banned) {
      assert.ok(!s.includes(ep), `${rel} mein band endpoint ${ep}`);
    }
  }
  assert.ok(!existsSync(join(root, 'components/AIQuestionGenerator.js')));
});

test('allowed AI raaste salamat: JARVIS + photo scanning', () => {
  assert.ok(src('components/VoiceMentor.js').includes('/mentor/ask'));
  assert.ok(src('pages/photo-ai.js').includes('/solutions/solve-image'));
  assert.ok(src('pages/photo-ai.js').includes('/rag/photo-solve'));
  assert.ok(src('pages/solve.js').includes('/solutions/solve-image'));
});

test('sawal database se: practice bank-quiz, mock/assessment/battle server', () => {
  assert.ok(src('pages/practice.js').includes('/questions/bank-quiz'));
  // Purane practice mode (quick/topic/full/pyq/coaching) database
  // session se chalte hain; generate-quiz sirf practice mein hai.
  assert.ok(src('pages/practice.js').includes('/questions/generate-quiz'));
  for (const rel of [...allSource('pages'), ...allSource('components')]) {
    if (rel === 'pages/practice.js') continue;
    assert.ok(!src(rel).includes('/questions/generate-quiz'), rel);
  }
  assert.doesNotMatch(src('pages/practice.js'), /AI-generated|No AI/);
  assert.ok(src('pages/mock-test.js').includes('/users/mock/start'));
  assert.ok(src('pages/assessment.js').includes('/users/assessment/start'));
  assert.ok(src('pages/battle.js').includes('/users/battle/matchmake'));
});

test('band feature ke route imaandaar closed page hain', () => {
  for (const rel of ['pages/examiner.js', 'pages/ncert-mock.js', 'pages/revision-shorts.js']) {
    assert.ok(src(rel).includes('FeatureClosed'), rel);
  }
  const layout = src('components/DashboardLayout.js');
  assert.ok(!layout.includes("path: 'ncert-mock'"));
  assert.ok(!layout.includes("path: 'revision-shorts'"));
  assert.ok(!layout.includes('AI-generated questions'));
});

test('admin review/approve raasta saaf aur kaam ka', () => {
  const admin = src('pages/admin.js');
  assert.ok(admin.includes('/admin/questions/review'));
  assert.ok(admin.includes('/admin/questions/${encodeURIComponent(question.id)}/${action}'));
  // Reject ki wajah server ko asal mein jaati hai, sirf note nahi.
  assert.ok(admin.includes("action === 'reject' && reason ? { reason } : {}"));
});
