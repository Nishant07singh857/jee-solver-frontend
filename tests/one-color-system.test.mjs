// Ek rang system: dashboard aur andar ke page ek hi research
// palette par — neela focus, teal progress, amber coins/streak,
// laal sirf alert. Purana kaala-baingani cosmic rang wapas nahi.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = (rel) => readFileSync(join(root, rel), 'utf8');

test('globals: --app-* research token light + dark', () => {
  const css = src('styles/globals.css');
  for (const frag of ['--app-bg: #F6F8FC', '--app-navy: #0B2A5B', '--app-blue: #2563EB', '--app-teal: #0F766E', '--app-amber: #F59E0B']) {
    assert.ok(css.includes(frag), frag);
  }
  assert.match(css, /html\[data-premium-theme='dark'\] \{[^}]*--app-bg: #0A1220;[^}]*--app-card: #111C30;/s);
  // Purane semantic naam ek hi system se
  assert.ok(css.includes('--color-bg: var(--app-bg)'));
  assert.ok(css.includes('--color-action-primary: var(--app-blue)'));
});

test('andar ke page: purana cosmic dark/baingani nahi bacha', () => {
  const banned = ['#0F172A', '#1E1B4B', '#020617', '#4F46E5', '#7C3AED', '#8B5CF6'];
  const dirs = ['pages', 'components'];
  for (const dir of dirs) {
    for (const name of readdirSync(join(root, dir))) {
      if (!name.endsWith('.js')) continue;
      const body = src(join(dir, name)).toUpperCase();
      for (const hex of banned) {
        assert.ok(!body.includes(hex), `${dir}/${name} mein ${hex} bacha hai`);
      }
    }
  }
});

test('mobile safety: badge wrap, input 16px, bottom nav token par', () => {
  const css = src('styles/globals.css');
  assert.match(css, /\.badge \{ white-space: normal;/);
  assert.match(css, /input, select, textarea \{ font-size: 16px !important; \}/);
});

test('quiz activity: heatmap gaya, ek activity card (7 din / 4 hafte toggle)', () => {
  const layout = src('components/DashboardLayout.js');
  assert.ok(layout.includes('function StudyActivity'));
  assert.ok(layout.includes('Last 7 days') && layout.includes('Last 4 weeks'));
  assert.ok(!layout.includes('function WeeklyActivity'));
  assert.ok(layout.includes('This week'));
  assert.ok(!layout.includes('HeatmapWidget'));
  assert.ok(!layout.includes('91 days'));
  const css = src('styles/Dashboard.module.css');
  assert.ok(css.includes('.weekFillNow'));
  assert.ok(!css.toLowerCase().includes('heatmap'));
  // Pink/orange tone research palette par (amber/teal)
  assert.ok(!css.includes('#FDE7F1') && !css.includes('#EA580C'));
});

test('UI text English: wellness Hinglish nahi bacha', () => {
  const wellness = src('components/cosmicfocus.js');
  for (const frag of ['baj raha hai', 'Padhai ke beech', 'saans andar', 'mann shaant']) {
    assert.ok(!wellness.includes(frag), frag);
  }
  assert.ok(wellness.includes('is playing'));
});

test('premium background: mesh + grid token light/dark, har shell par', () => {
  const css = readFileSync(new URL('../styles/globals.css', import.meta.url), 'utf8');
  assert.equal((css.match(/--app-bg-image:/g) || []).length, 2);
  assert.ok(css.includes('radial-gradient(900px 520px at 8% -12%, rgba(37, 99, 235, 0.13)'));
  assert.ok(css.includes('repeating-linear-gradient(to right'));
  assert.ok(css.includes('.app-page-bg { background: var(--app-bg-image), var(--app-bg);'));
  for (const f of ['styles/Dashboard.module.css', 'styles/AdminPremium.module.css', 'styles/Wellness.module.css', 'pages/profile.js', 'pages/practice.js', 'pages/quiz.js']) {
    const src = readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
    assert.ok(src.includes('app-bg-image') || src.includes('app-page-bg'), f);
  }
});

test('profile: progress strip asal data se, settings samooh mein', () => {
  const src = readFileSync(new URL('../pages/profile.js', import.meta.url), 'utf8');
  for (const frag of ['Your progress', 'JEE Coins', 'Day streak', 'Questions solved', 'Accuracy', 'Study settings', 'Account &amp; security', "collection(db, 'quizResults')"]) {
    assert.ok(src.includes(frag), frag);
  }
});
