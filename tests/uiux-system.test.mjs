// Design-system infrastructure tests (UI/UX guide starter spec):
// 3-level tokens, AA contrast, toast event, skeleton, persistent
// nav, Tailwind token mapping. node:test, koi extra dependency
// nahi — baaki tests jaisa hi style.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

import { toast, TOAST_EVENT } from '../lib/toast.js';

const src = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
const globals = src('styles/globals.css');

// :root ke primitive HEX nikaalo, semantic var() chain follow karo.
function tokenValue(name, seen = new Set()) {
  const match = globals.match(new RegExp(`${name.replace(/[-]/g, '\\-')}:\\s*([^;]+);`));
  assert.ok(match, `${name} token globals.css mein hai`);
  const value = match[1].trim();
  const ref = value.match(/^var\((--[\w-]+)\)$/);
  if (ref && !seen.has(ref[1])) {
    seen.add(ref[1]);
    return tokenValue(ref[1], seen);
  }
  return value;
}

function luminance(hex) {
  const h = hex.replace('#', '');
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = parseInt(h.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a, b) {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

test('tokens: 3 level (primitive -> semantic -> component) maujood', () => {
  // Primitive
  for (const name of ['--indigo-600', '--slate-400', '--slate-950', '--green-700', '--red-600']) {
    assert.match(tokenValue(name), /^#[0-9A-Fa-f]{6}$/, name);
  }
  // Semantic
  for (const name of [
    '--color-action-primary', '--color-surface', '--color-text',
    '--color-text-muted', '--color-text-link', '--color-border',
    '--color-border-strong', '--color-success', '--color-warning',
    '--color-error', '--color-info', '--color-on-primary',
    '--color-on-success', '--color-on-error',
  ]) {
    assert.ok(globals.includes(`${name}:`), name);
  }
  // Component
  for (const name of ['--button-bg', '--button-radius', '--input-height', '--card-bg', '--card-radius']) {
    assert.ok(globals.includes(`${name}:`), name);
  }
  // Component token seedha HEX nahi, semantic se banta hai.
  assert.match(globals, /--button-bg:\s*var\(--color-action-primary\)/);
  assert.match(globals, /--card-bg:\s*var\(--color-surface\)/);
});

test('tokens: guide starter spec ke naap', () => {
  const expected = {
    '--text-xs': '12px', '--text-sm': '14px', '--text-base': '16px',
    '--text-lg': '20px', '--text-xl': '24px', '--text-2xl': '32px',
    '--text-display': '48px',
    '--leading-body': '1.5', '--leading-tight': '1.2',
    '--space-1': '4px', '--space-2': '8px', '--space-3': '12px',
    '--space-4': '16px', '--space-6': '24px', '--space-8': '32px',
    '--space-12': '48px', '--space-16': '64px',
    '--radius-sm': '4px', '--radius-md': '8px', '--radius-lg': '12px',
    '--radius-xl': '16px', '--radius-full': '999px',
    '--motion-fast': '150ms', '--motion-base': '250ms', '--motion-slow': '400ms',
    '--touch-target': '44px',
  };
  for (const [name, value] of Object.entries(expected)) {
    assert.equal(tokenValue(name), value, name);
  }
  assert.match(globals, /--font-sans:\s*'Inter'/);
  assert.match(globals, /--font-display:\s*'Syne'/);
  assert.ok(!globals.includes('DM Sans'), 'DM Sans gaya, body Inter hai');
  assert.match(globals, /color-scheme:\s*dark/);
  // Elevation 3 level
  for (const name of ['--shadow-1', '--shadow-2', '--shadow-3']) {
    assert.ok(globals.includes(`${name}:`), name);
  }
});

test('tokens: purane var naam alias hain (landing na toote)', () => {
  for (const name of ['--bg', '--surface', '--border', '--blue', '--text-1', '--text-3', '--font-body', '--r-md', '--transition']) {
    assert.ok(globals.includes(`${name}:`), name);
  }
  assert.match(globals, /--bg:\s*var\(--color-bg\)/);
  assert.match(globals, /--font-body:\s*var\(--font-sans\)/);
});

test('contrast: button/badge bg par safed text AA, hover par bhi', () => {
  const white = '#FFFFFF';
  for (const name of [
    '--color-action-primary', '--color-action-primary-hover',
    '--color-action-primary-active',
    '--color-success-bg', '--color-success-bg-hover',
    '--color-warning-bg', '--color-warning-bg-hover',
    '--color-error-bg', '--color-error-bg-hover',
    '--color-info-bg', '--color-info-bg-hover',
  ]) {
    const ratio = contrast(white, tokenValue(name));
    assert.ok(ratio >= 4.5, `${name} safed text ${ratio.toFixed(2)}:1 >= 4.5`);
  }
  // Hover gehra hai, isliye contrast rest se kam nahi hota.
  assert.ok(
    contrast(white, tokenValue('--color-action-primary-hover')) >=
      contrast(white, tokenValue('--color-action-primary'))
  );
});

test('contrast: dark par text/link/semantic AA, focus ring dono taraf', () => {
  const bg = tokenValue('--color-bg');
  for (const name of [
    '--color-text', '--color-text-strong', '--color-text-muted',
    '--color-text-link', '--color-text-link-hover',
    '--color-success', '--color-warning', '--color-error', '--color-info',
  ]) {
    const ratio = contrast(tokenValue(name), bg);
    assert.ok(ratio >= 4.5, `${name} dark par ${ratio.toFixed(2)}:1 >= 4.5`);
  }
  assert.ok(contrast(tokenValue('--focus-ring'), bg) >= 3, 'focus ring dark par >= 3:1');
  assert.ok(
    contrast(tokenValue('--focus-ring-strong'), '#FFFFFF') >= 3,
    'focus ring light par >= 3:1'
  );
});

test('utility classes: btn/link/badge/input/card + pressed + 44px', () => {
  for (const cls of [
    '.btn-primary', '.btn-secondary', '.btn-danger', '.btn-success',
    '.btn-ghost', '.link', '.badge', '.badge-error', '.card',
    '.input', '.label', '.helper-text', '.error-text', '.skeleton',
    '.breadcrumb', '.app-bottom-nav',
  ]) {
    assert.ok(globals.includes(cls), cls);
  }
  assert.match(globals, /\.btn-primary:active\s*\{[^}]*transform: scale\(0\.98\)/);
  assert.match(globals, /button:not\(:disabled\):active/);
  // Input/select/textarea bhi 44px, checkbox/radio label tap area
  assert.match(globals, /select,\s*\ntextarea \{\s*\n\s*min-height: var\(--touch-target\)/);
  assert.match(globals, /label:has\(> input\[type="checkbox"\]/);
  // Skeleton shimmer reduced-motion mein band
  assert.match(globals, /@keyframes skeleton-shimmer/);
  assert.match(
    globals,
    /prefers-reduced-motion: reduce\) \{[\s\S]*?\.skeleton::after \{ animation: none/
  );
  // Safe-area bottom nav mein
  assert.match(globals, /\.app-bottom-nav \{[\s\S]*?env\(safe-area-inset-bottom\)/);
});

test('toast lib: SSR par no-op, browser mein jee-toast event', () => {
  assert.equal(toast('hello'), false, 'window bina false');

  const target = new EventTarget();
  const received = [];
  target.addEventListener(TOAST_EVENT, (event) => received.push(event.detail));
  globalThis.window = target;
  try {
    assert.equal(toast('Save ho gaya'), true);
    assert.equal(received[0].message, 'Save ho gaya');
    assert.equal(received[0].type, 'success', 'default type success');
    assert.ok(received[0].duration > 0);

    toast('Galti hui', 'error');
    assert.equal(received[1].type, 'error');
    assert.ok(received[1].duration > received[0].duration, 'error zyada der');

    toast('Undo wala', 'info', { actionLabel: 'Undo', onAction: () => {} });
    assert.equal(received[2].actionLabel, 'Undo');
    assert.equal(typeof received[2].onAction, 'function');

    toast('Ajeeb type', 'rainbow');
    assert.equal(received[3].type, 'info', 'anjaan type info ban jata hai');

    assert.equal(toast('   '), false, 'khaali message nahi bhejta');
    assert.equal(received.length, 4);
  } finally {
    delete globalThis.window;
  }
});

test('toast UI: aria-live, icon+shabd, auto-dismiss, _app mount', () => {
  const toastUi = src('components/Toast.js');
  assert.match(toastUi, /aria-live="polite"/);
  assert.match(toastUi, /addEventListener\(TOAST_EVENT/);
  assert.match(toastUi, /setTimeout/);
  assert.match(toastUi, /meta\.label/, 'type shabd mein bhi, sirf rang nahi');
  assert.match(toastUi, /aria-label="Dismiss notification"/);

  const app = src('pages/_app.js');
  assert.match(app, /import Toast from '\.\.\/components\/Toast'/);
  assert.match(app, /<Toast \/>/);
  // theme-color light/dark dono research bg se match
  assert.ok(app.includes('media="(prefers-color-scheme: light)" content="#F6F8FC"'), 'light theme-color');
  assert.ok(app.includes('media="(prefers-color-scheme: dark)" content="#0A1220"'), 'dark theme-color');
  assert.match(app, /viewport-fit=cover/);
});

test('fonts: Inter primary, Syne display, DM Sans nahi', () => {
  const doc = src('pages/_document.js');
  assert.match(doc, /Inter:wght@400;500;600;700;800/);
  assert.match(doc, /Syne:wght@/);
  assert.ok(!doc.includes('family=DM'), 'DM Sans font load nahi hota');
});

test('tailwind: theme tokens se map hai', () => {
  const require = createRequire(import.meta.url);
  const config = require('../tailwind.config.js');
  const extend = config.theme.extend;
  assert.equal(extend.colors.primary.DEFAULT, 'var(--color-action-primary)');
  assert.equal(extend.colors.surface.DEFAULT, 'var(--color-surface)');
  assert.equal(extend.colors.error.bg, 'var(--color-error-bg)');
  assert.equal(extend.fontFamily.sans[0], 'Inter');
  assert.equal(extend.fontFamily.display[0], 'Syne');
  assert.equal(extend.borderRadius.lg, 'var(--radius-lg)');
  assert.equal(extend.borderRadius.full, 'var(--radius-full)');
  assert.equal(extend.spacing[4], 'var(--space-4)');
  assert.equal(extend.boxShadow[2], 'var(--shadow-2)');
});

test('PageStates: skeleton variant, purana API salamat', () => {
  const pageStates = src('components/PageStates.js');
  assert.match(pageStates, /export function LoadingState\(\{ label = 'Loading…', variant, rows \}\)/);
  assert.match(pageStates, /variant === 'skeleton'/);
  assert.match(pageStates, /export function SkeletonState/);
  assert.match(pageStates, /className="skeleton skeleton-title"/);
  assert.match(pageStates, /export function ErrorState\(\{ message, onRetry \}\)/);
  assert.match(pageStates, /export function EmptyState\(\{ title, message, children \}\)/);
  assert.match(pageStates, /role="status"/);
  assert.match(pageStates, /role="alert"/);
});

test('DashboardLayout: persistent nav, active state, props salamat', () => {
  const layout = src('components/DashboardLayout.js');
  assert.match(layout, /className="app-nav"/);
  assert.match(layout, /className="app-bottom-nav"/);
  assert.match(layout, /aria-current=\{pathname === href \? 'page' : undefined\}/);
  for (const href of ['/dashboard', '/practice', '/revision', '/progress', '/profile']) {
    assert.ok(layout.includes(`href: '${href}'`), href);
  }
  // Maujooda props/API nahi toota
  for (const prop of ['handleCardClick', 'handleLogout', 'isAdmin', 'dailyGoal', 'remainingChapters']) {
    assert.ok(layout.includes(prop), prop);
  }
  assert.ok(layout.includes('isAdmin ? [...CARDS, ADMIN_CARD] : CARDS'));
  // Badge ab .badge class (12px) + AA gehra bg
  assert.match(layout, /className="badge"/);
  assert.ok(!layout.includes("fontSize: '0.65rem'"), '10.4px badge gaya');
});
