// Audit round 2, slice B: source-pattern checks + uiLogic unit tests.
// Har test ek audit finding ko bandhta hai taaki woh chup-chaap
// wapas na aaye.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { parseDailyGoal, dailyGoalRangeError } from '../lib/uiLogic.js';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const read = (rel) => readFileSync(path.join(root, rel), 'utf8');

test('uiLogic daily goal: asal value, chup-chaap clamp nahi', () => {
  assert.equal(parseDailyGoal(''), '');
  assert.equal(parseDailyGoal(null), '');
  assert.equal(parseDailyGoal('abc'), '');
  assert.equal(parseDailyGoal('25'), 25);
  // Pehle 9999 -> 500 aur 0 -> 1 chup-chaap ho jaata tha.
  assert.equal(parseDailyGoal('9999'), 9999);
  assert.equal(parseDailyGoal('0'), 0);
  assert.equal(parseDailyGoal('-5'), -5);
  assert.equal(parseDailyGoal('12.9'), 12);
});

test('uiLogic dailyGoalRangeError: 1-500 ke bahar saaf error', () => {
  assert.equal(dailyGoalRangeError(1), '');
  assert.equal(dailyGoalRangeError(500), '');
  assert.equal(dailyGoalRangeError(25), '');
  assert.match(dailyGoalRangeError(0), /between 1 and 500/);
  assert.match(dailyGoalRangeError(501), /between 1 and 500/);
  assert.match(dailyGoalRangeError(''), /between 1 and 500/);
  assert.match(dailyGoalRangeError('abc'), /between 1 and 500/);
});

test('mock-test + VoiceMentor: unlock loading/error/Retry, coming soon sirf server par', () => {
  for (const file of ['pages/mock-test.js', 'components/VoiceMentor.js']) {
    const src = read(file);
    assert.match(src, /loading: unlockLoading/, file);
    assert.match(src, /error: unlockError/, file);
    assert.match(src, /Checking unlock state…/, file);
    assert.match(src, /unlock state could not load/, file);
    assert.match(src, /refreshUnlocks\(\)/, file);
    assert.match(src, />\s*Retry\s*</, file);
    assert.match(src, /status === 'coming_soon'/, file);
  }
});

test('mock-test: start timeout uncertain, leave dialog Escape + focus return', () => {
  const src = read('pages/mock-test.js');
  assert.doesNotMatch(src, /no attempt was used/);
  assert.match(src, /could not confirm whether your mock test started/);
  assert.match(src, /Refresh this page to check/);
  assert.match(src, /e\.key === 'Escape'\) closeLeave\(\)/);
  assert.match(src, /leaveBtnRef\.current\?\.focus\(\)/);
});

test('store: purchase fail uncertain + empty state practice link', () => {
  const src = read('pages/store.js');
  assert.doesNotMatch(src, /That purchase did not go through and no coins were spent/);
  assert.match(src, /could not confirm that purchase/);
  assert.match(src, /may have been spent/);
  assert.match(src, /Nothing in the store yet[\s\S]*?href="\/practice"[\s\S]*?Go to practice/);
});

test('practice: empty topic/year/bank par Go back button wahi par', () => {
  const src = read('pages/practice.js');
  const empties = src.match(/<p>No (topics|previous-year|bank questions)/g) || [];
  const buttons = src.match(/onClick=\{goBack\}[\s\S]{0,300}?Go back/g) || [];
  assert.equal(empties.length, 3);
  assert.equal(buttons.length, 3);
});

test('results: history empty practice link + donut svg aria-hidden', () => {
  const src = read('pages/results.js');
  assert.match(src, /No past results yet[\s\S]*?href="\/practice"/);
  assert.match(src, /<svg className="w-40 h-40[^>]*aria-hidden="true"/);
});

test('profile: goal error chalta hai, name/password field error + ginati', () => {
  const src = read('pages/profile.js');
  assert.match(src, /dailyGoalRangeError\(dailyGoal, \{ min: 1, max: 500 \}\)/);
  assert.match(src, /id="daily-goal-error" role="alert"/);
  assert.match(src, /aria-invalid=\{nameError/);
  assert.match(src, /display-name-help display-name-message/);
  assert.match(src, /\{nameInput\.length\} \/ 60 characters maximum/);
  assert.match(src, /role=\{nameError \? 'alert' : 'status'\}/);
  assert.match(src, /passwordErrorField === 'current-password'/);
  assert.match(src, /passwordErrorField === 'new-password'/);
  assert.match(src, /passwordErrorField === 'confirm-password'/);
  assert.match(src, /id="password-message" role=\{passwordErrorField \? 'alert' : 'status'\}/);
});

test('admin: refresh purana data, section retry loading, import validation, trap', () => {
  const src = read('pages/admin.js');
  assert.match(src, /hasLoadedRef/);
  assert.match(src, /if \(!hasLoadedRef\.current\) \{\s*\n\s*setPhase\('loading'\)/);
  assert.match(src, /refreshError/);
  assert.match(src, /busy=\{reviewLoading\}/);
  assert.match(src, /busy=\{usersLoading\}/);
  assert.match(src, /!reviewLoading && review\.length === 0/);
  assert.match(src, /validateImportQuestions/);
  assert.match(src, /options must contain exactly 4/);
  assert.match(src, /answer_index must be a whole number from 0 to 3/);
  assert.match(src, /subject is missing/);
  assert.match(src, /topic is missing/);
  assert.match(src, /aria-describedby=\{importResult \? 'admin-import-help admin-import-result'/);
  assert.doesNotMatch(src, /JSON sahi nahi hai|Sawalon ki list|Import ho gaya/);
  assert.match(src, /could not confirm whether that question was/);
  assert.match(src, /e\.key !== 'Tab'/);
  assert.match(src, /last\.focus\(\)/);
});

test('quiz: radio arrow/roving, rough toggle, leave Escape + focus', () => {
  const src = read('pages/quiz.js');
  assert.match(src, /tabIndex=\{index === rovingIndex \? 0 : -1\}/);
  assert.match(src, /ArrowDown.*ArrowRight/);
  assert.match(src, /ArrowUp.*ArrowLeft/);
  assert.match(src, /optionRefs\.current\[next\]\?\.focus\(\)/);
  assert.doesNotMatch(src, /role="tablist" aria-label="Rough work mode"/);
  assert.match(src, /role="group" aria-label="Rough work mode"/);
  assert.match(src, /aria-pressed=\{roughMode === mode\}/);
  assert.match(src, /e\.key === 'Escape'\) closeLeave\(\)/);
  assert.match(src, /leaveTriggerRef\.current\?\.focus/);
});

test('formulas: poora tab pattern, formula div bina-role aria-label nahi', () => {
  const src = read('pages/formulas.js');
  assert.match(src, /aria-controls="formula-panel"/);
  assert.match(src, /role="tabpanel" id="formula-panel"/);
  assert.match(src, /aria-labelledby=\{`formula-tab-\$\{activeSubject\}`\}/);
  assert.match(src, /e\.key === 'Home'/);
  assert.match(src, /e\.key === 'End'/);
  // aria-selected aur tabIndex ek hi shart par (search mein asangat nahi)
  assert.match(src, /aria-selected=\{activeSubject === sub\}/);
  assert.match(src, /tabIndex=\{activeSubject === sub \? 0 : -1\}/);
  assert.doesNotMatch(src, /className="formula-value" aria-label/);
});

test('assessment: legend Question N + sawal, history retry + loading', () => {
  const src = read('pages/assessment.js');
  assert.match(src, /Question \{i \+ 1\} of \{questions\.length\}/);
  assert.match(src, /<legend[\s\S]*?\{q\.question\}\s*\n\s*<\/legend>/);
  assert.match(src, /Loading your previous assessment history…/);
  assert.match(src, /Retry loading history/);
  assert.match(src, /onClick=\{loadHistory\}/);
});

test('login: alag show-password label, naam maxLength 100 + note', () => {
  const src = read('pages/login.js');
  assert.match(src, /aria-label=\{showPassword \? 'Hide password' : 'Show password'\}/);
  assert.match(src, /aria-label=\{showConfirmPassword \? 'Hide confirm password' : 'Show confirm password'\}/);
  assert.match(src, /maxLength=\{100\}/);
  assert.match(src, /\{formData\.fullName\.length\} \/ 100 characters maximum/);
  assert.match(src, /fullName\.trim\(\)\.length > 100/);
});

test('wellness/cosmicfocus: nested main ek, hero chips role group', () => {
  const wellness = read('pages/wellness.js');
  const cosmic = read('components/cosmicfocus.js');
  assert.equal((wellness.match(/<main>/g) || []).length, 1);
  assert.equal((cosmic.match(/<main[\s>]/g) || []).length, 0);
  assert.match(cosmic, /heroChips\} role="group" aria-label="Current sound status"/);
});

test('index: apni meta description, JSON-LD, 1284, decorative svg aria-hidden', () => {
  const src = read('pages/index.js');
  assert.match(src, /name="description"[\s\S]*?1284 checked questions/);
  assert.match(src, /application\/ld\+json/);
  assert.match(src, /'@type': 'WebSite'/);
  assert.match(src, /'@type': 'SoftwareApplication'/);
  assert.match(src, />1284</);
  const svgs = src.match(/<svg [^>]*>/g) || [];
  assert.ok(svgs.length >= 6);
  for (const svg of svgs) assert.match(svg, /aria-hidden="true"/, svg);
});

test('manifest: icon live par maujood (SVG), theme page se milta hai', () => {
  const manifest = JSON.parse(read('public/manifest.json'));
  // PNG icon files repo copy mein hain par live par 404 hain
  // (binary snapshot push nahi le jaata) — manifest sirf wahi
  // icon de jo live par sach mein mile, warna PWA install tootta hai.
  for (const icon of manifest.icons) {
    assert.equal(icon.src, '/icon.svg');
    assert.ok(existsSync(path.join(root, 'public', icon.src)), icon.src);
  }
  assert.equal(manifest.theme_color, '#F6F8FC');
  assert.equal(manifest.background_color, '#F6F8FC');
});
