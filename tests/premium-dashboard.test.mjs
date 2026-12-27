// Premium dashboard round: reel jaisa design, features asal.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = (rel) => readFileSync(join(root, rel), 'utf8');

test('student dashboard: premium shell + asal data cards', () => {
  const layout = src('components/DashboardLayout.js');
  const css = src('styles/Dashboard.module.css');
  for (const frag of ['#F6F8FC', '#0B2A5B', '#2563EB']) {
    assert.ok(css.toUpperCase().includes(frag), frag);
  }
  // Asal props se bane cards, nakli data nahi.
  for (const frag of ['jeeCoins', 'dailyStreak', 'quizDates', 'weaknesses', 'dailyGoal']) {
    assert.ok(layout.includes(frag), frag);
  }
  assert.ok(layout.includes('isAdmin ? [...CARDS, ADMIN_CARD] : CARDS'));
  assert.match(css, /prefers-reduced-motion/);
});

test('streak card: text kata nahi, pura dikhta hai', () => {
  const layout = src('components/DashboardLayout.js');
  const css = src('styles/Dashboard.module.css');
  // Sidebar streak: 1 par day, baaki par days — "3 days streak" pura.
  assert.ok(layout.includes("{dailyStreak === 1 ? 'day' : 'days'} streak"));
  // Tang card mein chip/sub wrap honge, overflow se katenga nahi.
  assert.match(css, /\.statTop \{[^}]*flex-wrap: wrap;/s);
  assert.match(css, /\.deltaChip \{[^}]*max-width: 100%;[^}]*white-space: normal;/s);
  assert.match(css, /\.statSub \{[^}]*overflow-wrap: anywhere;/s);
  assert.match(css, /@media \(max-width: 640px\) \{[^}]*\.statTop \{ flex-direction: column;/s);
  // Sidebar streak card sikudega nahi, title wrap hoga.
  assert.match(css, /\.sidePromo \{[^}]*flex: 0 0 auto;/s);
  assert.match(css, /\.sidePromoTitle \{[^}]*flex-wrap: wrap;/s);
});

test('admin panel: premium shell + gate salamat', () => {
  const page = src('pages/admin.js');
  const css = src('styles/AdminPremium.module.css');
  for (const frag of ['#F6F8FC', '#0B2A5B', '#2563EB']) {
    assert.ok(css.toUpperCase().includes(frag), frag);
  }
  for (const frag of [
    '/admin/overview',
    '/admin/questions/review',
    '/admin/users',
    'Admin access nahi hai',
    'useAuthGuard',
    'adminAccessErrorMessage(err)',
  ]) {
    assert.ok(page.includes(frag), frag);
  }
  assert.match(css, /prefers-reduced-motion/);
});
