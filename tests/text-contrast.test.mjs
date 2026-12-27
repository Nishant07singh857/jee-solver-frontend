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
  // Filter bar shared ResultsReview mein gaya; wahi guarantee wahan.
  assert.ok(read('components/ResultsReview.js').includes("color: filter === value ? '#fff' : 'var(--app-ink)'"));
});

test('gayab text wale pattern dobara nahi aayenge', () => {
  // Login: typed text safed card par safed nahi
  const login = read('pages/login.js');
  assert.ok(login.includes('color: var(--app-ink);'));
  assert.ok(!login.includes('color: #a7f3d0'));
  // Gradient heading: halka/navy stop nahi, token stop hai
  for (const p of ['pages/practice.js', 'pages/progress.js', 'pages/revision.js', 'components/PhotoUploadSolver.js']) {
    assert.ok(!read(p).includes('#60a5fa'), `${p} pale gradient stop`);
  }
  for (const p of ['pages/ncert-mock.js', 'pages/photo-ai.js', 'pages/mock-results.js', 'pages/revision-shorts.js', 'pages/offline-quiz.js']) {
    assert.ok(!read(p).includes('var(--app-navy)'), `${p} navy gradient stop dark mein gayab`);
  }
  assert.ok(!read('pages/results.js').includes('from-blue-300'));
  assert.ok(!read('pages/results.js').includes('bg-[var(--app-muted)]'));
  // Neela button par ink text nahi, safed hai
  const revision = read('pages/revision.js');
  assert.ok(!revision.includes('background: #ef4444;\n                    color: var(--app-ink)'));
  assert.ok(revision.includes('background: var(--app-amber-soft)'));
  // Kaala overlay panel light card ko grey nahi karega
  for (const p of ['pages/revision.js', 'pages/quiz.js', 'components/PhotoUploadSolver.js']) {
    assert.ok(!read(p).includes('background: rgba(0, 0, 0, 0.2)'), `${p} black overlay`);
    assert.ok(!read(p).includes('background: rgba(0, 0, 0, 0.3)'), `${p} black overlay`);
  }
  // Mock palette number safed, error toast alert-soft par
  assert.ok(read('pages/mock-test.js').includes('.b-not_answered { background: #b91c1c; color: #fff;'));
  assert.ok(read('pages/practice.js').includes('background-color: var(--app-alert-soft)'));
  // Logo light mein gayab nahi: currentColor + ink
  assert.ok(!read('pages/index.js').includes('fill="white"'));
  assert.ok(read('styles/landing.module.css').includes('color: var(--text-1);'));
  // Loading text halke tint par safed nahi
  assert.ok(!read('pages/photo-ai.js').includes("loading ? 'rgba(37, 99, 235,0.3)'"));
  assert.ok(!read('pages/ncert-mock.js').includes("loading ? 'rgba(37, 99, 235,0.3)'"));
  // Border/skeleton pehchan layak contrast
  assert.ok(ratio('#7C8DA6', '#FFFFFF') >= 3, 'light border-strong');
  assert.ok(ratio('#6E8FBE', '#111C30') >= 3, 'dark border-strong');
});
