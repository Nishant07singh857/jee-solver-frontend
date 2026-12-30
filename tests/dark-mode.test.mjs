// Dark mode round: research rang, toggle, pasand save,
// device setting se shuruaat, flash nahi. Saath mein niche
// wali "Aaj ka kaam" patti hati aur admin navigation mein
// "Back to dashboard" sirf icon raha.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { resolveTheme, nextTheme, THEME_STORAGE_KEY } from '../lib/theme.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = (rel) => readFileSync(join(root, rel), 'utf8');

test('theme faisla: saved pasand jeetti hai, warna device setting', () => {
  assert.equal(resolveTheme('dark', false), 'dark');
  assert.equal(resolveTheme('light', true), 'light');
  assert.equal(resolveTheme(null, true), 'dark');
  assert.equal(resolveTheme(null, false), 'light');
  assert.equal(resolveTheme('garbage', true), 'dark');
  assert.equal(nextTheme('dark'), 'light');
  assert.equal(nextTheme('light'), 'dark');
  assert.equal(THEME_STORAGE_KEY, 'jee-solver-theme');
});

test('flash nahi: _document pehle paint se pehle theme lagata hai', () => {
  const doc = src('pages/_document.js');
  assert.ok(doc.includes('jee-solver-theme'));
  assert.ok(doc.includes('prefers-color-scheme: dark'));
  assert.ok(doc.includes('data-premium-theme'));
  assert.ok(doc.indexOf('data-premium-theme') < doc.indexOf('<Main />'));
});

test('toggle dono top bar mein, label ke saath', () => {
  const toggle = src('components/ThemeToggle.js');
  assert.ok(toggle.includes('aria-pressed'));
  assert.ok(toggle.includes('Switch to dark mode'));
  assert.ok(toggle.includes('Switch to light mode'));
  assert.ok(src('components/DashboardLayout.js').includes('<ThemeToggle'));
  assert.ok(src('pages/admin.js').includes('<ThemeToggle'));
});

test('dark rang research wale: navy-charcoal, bright neela, teal, amber', () => {
  for (const file of ['styles/Dashboard.module.css', 'styles/AdminPremium.module.css']) {
    const css = src(file).toLowerCase();
    assert.ok(css.includes("html[data-premium-theme='dark']"), file);
    assert.ok(css.includes('#0a1220'), `${file} bg`);
    assert.ok(css.includes('#111c30'), `${file} card`);
    assert.ok(css.includes('#eaf0fa'), `${file} text`);
    assert.ok(css.includes('#2dd4bf'), `${file} teal progress`);
    assert.ok(css.includes('prefers-reduced-motion'), file);
  }
  const dash = src('styles/Dashboard.module.css').toLowerCase();
  assert.ok(dash.includes('#fbbf24'), 'amber coins');
  assert.ok(dash.includes('#7aa7ff'), 'bright neela accent');
});

test('niche wali Aaj ka kaam patti hati', () => {
  const page = src('pages/dashboard.js');
  assert.ok(!page.includes('Aaj ka kaam'));
  assert.ok(!page.includes("Today's main action"));
});

test('admin navigation: Back to dashboard sirf icon, label salamat', () => {
  const page = src('pages/admin.js');
  assert.ok(page.includes('aria-label="Back to dashboard"'));
  assert.ok(page.includes('promoBtnIcon'));
  assert.ok(!page.includes('Back to dashboard <Icon'));
});

test('dark stat number off-white, malformed selector nahi', () => {
  const css = src('styles/Dashboard.module.css');
  // Do baar :global ghusane se selector kabhi match nahi hota tha,
  // number navy (#0B2A5B) dark card par 1.11:1 contrast par reh jata tha.
  assert.ok(!css.includes(":global(html[data-premium-theme='dark']) :global"));
  assert.ok(css.includes(
    ":global(html[data-premium-theme='dark']) .statCardValue {\n    color: #EAF0FA;\n}"));
});

test('voice button ke liye niche jagah: container bottom padding', () => {
  const css = src('styles/Dashboard.module.css');
  assert.ok(css.includes('padding: 20px 28px 112px;'));
  assert.ok(css.includes('padding: 18px 20px 112px;'));
});
