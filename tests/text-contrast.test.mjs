import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

function luminance(hex) {
  const c = hex.replace('#', '');
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(c.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const ratio = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

test('core text tokens pass WCAG AA in light and dark', () => {
  // light: ink/text/muted/blue-text/alert on bg + card
  for (const fg of ['#0F1E3D', '#334155', '#52637A', '#1D4ED8', '#B91C1C', '#92400E', '#0F766E']) {
    assert.ok(ratio(fg, '#F6F8FC') >= 4.5, `${fg} on light bg`);
    assert.ok(ratio(fg, '#FFFFFF') >= 4.5, `${fg} on white card`);
  }
  for (const fg of ['#EAF0FA', '#C9D6EA', '#A8B8D0', '#7AA7FF', '#F87171', '#FCD34D', '#2DD4BF']) {
    assert.ok(ratio(fg, '#0A1220') >= 4.5, `${fg} on dark bg`);
    assert.ok(ratio(fg, '#111C30') >= 4.5, `${fg} on dark card`);
  }
  assert.ok(ratio('#FFFFFF', '#2563EB') >= 4.5, 'white on primary blue');
});

test('no pale gradient headings or pale quiz text remain', () => {
  for (const p of ['pages/photo-ai.js', 'pages/ncert-mock.js', 'pages/revision-shorts.js', 'pages/mock-results.js', 'pages/offline-quiz.js']) {
    const s = read(p);
    assert.ok(!s.includes('#e2e8f0') && !s.includes('#fbcfe8'), `${p} pale heading`);
  }
  const quiz = read('pages/quiz.js');
  assert.ok(quiz.includes('--primary-text: var(--app-ink)'));
  assert.ok(quiz.includes('--secondary-text: var(--app-muted)'));
  assert.ok(!quiz.includes('background: rgba(30, 41, 59, 0.5)'));
});

test('landing navbar and badge stay readable in light mode', () => {
  const landing = read('styles/landing.module.css');
  assert.ok(!landing.includes('rgba(8, 11, 16, 0.85)'));
  assert.ok(!landing.includes('color: #93C5FD'));
});

test('dashboard shell does not force light tokens in dark mode', () => {
  assert.ok(!read('components/DashboardLayout.js').includes('data-theme="light"'));
  assert.ok(!read('styles/globals.css').includes("[data-theme='light']"));
});

test('conditional white text only on filled background', () => {
  assert.ok(read('pages/quiz.js').includes("color: roughMode === mode ? '#fff' : 'var(--app-ink)'"));
  assert.ok(read('pages/mock-results.js').includes("color: reviewFilter === value ? '#fff' : 'var(--app-ink)'"));
});
