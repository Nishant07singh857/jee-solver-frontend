// tests/design-system.test.mjs — inner-page ekroopta pin.
// Ek system: card radius 20 + --app-shadow, button pill 48,
// page title ek clamp size par solid, back pill "← Dashboard",
// shared PageHeader. Gradient/glow/emoji-nav sajawat inner
// page par nahi (gradient sirf landing/login hero par).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

const INNER_PAGES = [
  'pages/practice.js', 'pages/progress.js', 'pages/revision.js',
  'pages/formulas.js', 'pages/profile.js', 'pages/results.js',
  'pages/questions.js', 'pages/leaderboard.js', 'pages/assessment.js',
  'pages/battle.js', 'pages/store.js', 'pages/photo-ai.js',
  'pages/ncert-mock.js', 'pages/revision-shorts.js',
  'pages/offline-quiz.js', 'pages/mock-results.js',
];

test('globals: ek system tay hai (card 20, pill 48, title clamp, container tier)', () => {
  const css = src('styles/globals.css');
  assert.match(css, /--app-radius-card:\s*20px/);
  assert.match(css, /--app-radius-button:\s*999px/);
  assert.match(css, /--app-button-height:\s*48px/);
  assert.match(css, /--card-radius:\s*var\(--app-radius-card\)/);
  assert.match(css, /--card-shadow:\s*var\(--app-shadow\)/);
  assert.match(css, /--button-radius:\s*var\(--app-radius-button\)/);
  assert.match(css, /--app-container-narrow:\s*760px/);
  assert.match(css, /--app-container:\s*1120px/);
  assert.match(css, /--app-container-wide:\s*1280px/);
  assert.match(
    css,
    /\.page-title \{[^}]*font-size: clamp\(28px, 3\.4vw, 38px\)[^}]*font-weight: 800[^}]*color: var\(--app-ink\)/s
  );
  assert.match(css, /\.back-pill \{[^}]*min-height: 44px[^}]*border-radius: 999px/s);
  assert.match(css, /\.app-card \{[^}]*border-radius: var\(--app-radius-card\)[^}]*box-shadow: var\(--app-shadow\)/s);
});

test('PageHeader: back pill + title + subtitle + actions, har inner page par', () => {
  const header = src('components/PageHeader.js');
  assert.match(header, /backLabel = '← Dashboard'/);
  assert.match(header, /className="back-pill"/);
  assert.match(header, /className="page-title"/);
  assert.match(header, /className="page-subtitle"/);
  assert.match(header, /actions/);
  for (const rel of INNER_PAGES) {
    // Band AI feature (ncert-mock/revision-shorts) shared
    // FeatureClosed se aate hain, jo PageHeader hi use karta hai.
    assert.ok(
      src(rel).includes('<PageHeader') || src(rel).includes('<FeatureClosed'),
      `${rel} PageHeader use kare`
    );
  }
  assert.ok(src('components/FeatureClosed.js').includes('<PageHeader'));
  // solve shared component se aata hai
  assert.ok(src('components/PhotoUploadSolver.js').includes('<PageHeader'));
});

test('sticky emoji nav ki copy gayi (store/photo-ai/ncert-mock/revision-shorts)', () => {
  for (const rel of ['pages/store.js', 'pages/photo-ai.js',
    'pages/ncert-mock.js', 'pages/revision-shorts.js']) {
    const s = src(rel);
    assert.ok(!s.includes('🧠'), `${rel} emoji logo nav nahi`);
    assert.ok(!s.includes("position: 'sticky', top: 0"), `${rel} sticky nav nahi`);
  }
});

test('inner heading solid hai, gradient-text nahi; Inter 800 load hota hai', () => {
  for (const rel of [...INNER_PAGES, 'components/PhotoUploadSolver.js']) {
    const s = src(rel);
    assert.ok(!s.includes('WebkitTextFillColor'), `${rel} gradient heading nahi`);
    assert.ok(!s.includes('bg-clip-text'), `${rel} gradient heading nahi`);
    assert.ok(!/fontWeight: 900|font-weight: 900|font-black/.test(s),
      `${rel} 900 weight nahi (Inter 800 hi load hai)`);
  }
  assert.match(src('pages/_document.js'), /Inter:wght@400;500;600;700;800/);
});
