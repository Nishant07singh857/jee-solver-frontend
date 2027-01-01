// Deep-testing round: pehle bina-test wale important helpers/components
// (sessionCleanup, firebaseConfig, ErrorBoundary, charts, QuestionList/Form)
// + cross-browser fallback regression. Koi network/Firebase nahi.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('sessionCleanup: uid set/get, khaali par null', async () => {
  const m = await import('../lib/sessionCleanup.js');
  m.setCurrentUid('user-1');
  assert.equal(m.getCurrentUid(), 'user-1');
  m.setCurrentUid('');
  assert.equal(m.getCurrentUid(), null);
  m.setCurrentUid(undefined);
  assert.equal(m.getCurrentUid(), null);
});

test('sessionCleanup: logout par user-bound local/session keys + SW cache saaf', async () => {
  const removedLocal = [];
  const removedSession = [];
  const deletedCaches = [];
  globalThis.window = {
    localStorage: { removeItem: (k) => removedLocal.push(k) },
    sessionStorage: { removeItem: (k) => removedSession.push(k) },
  };
  globalThis.caches = {
    keys: async () => ['shell-v1', 'runtime-v1'],
    delete: async (n) => { deletedCaches.push(n); return true; },
  };
  try {
    const m = await import('../lib/sessionCleanup.js?case=clear');
    await m.clearClientSessionData();
  } finally {
    delete globalThis.window;
    delete globalThis.caches;
  }
  assert.equal(removedLocal.length, 4, removedLocal.join(','));
  assert.ok(removedSession.includes('mockResults'));
  assert.deepEqual(deletedCaches.sort(), ['runtime-v1', 'shell-v1']);
});

test('sessionCleanup: storage/caches fail ho toh bhi throw nahi (logout na ruke)', async () => {
  globalThis.window = {
    get localStorage() { throw new Error('private mode'); },
    get sessionStorage() { throw new Error('private mode'); },
  };
  globalThis.caches = { keys: async () => { throw new Error('no sw'); } };
  try {
    const m = await import('../lib/sessionCleanup.js?case=fail');
    await m.clearClientSessionData();
  } finally {
    delete globalThis.window;
    delete globalThis.caches;
  }
});

test('firebaseConfig: env na ho toh missing keys + imaandaar error, demo band', async () => {
  const saved = {};
  for (const k of Object.keys(process.env)) {
    if (k.startsWith('NEXT_PUBLIC_FIREBASE_')) { saved[k] = process.env[k]; delete process.env[k]; }
  }
  try {
    const m = await import('../lib/firebaseConfig.js?case=missing');
    assert.equal(m.isFirebaseConfigured, false);
    assert.deepEqual(m.firebaseMissingKeys, ['apiKey', 'authDomain', 'projectId', 'appId']);
    assert.match(m.firebaseConfigError, /not configured/);
    assert.equal(m.isDemoMode, false);
  } finally {
    Object.assign(process.env, saved);
  }
});

test('firebaseConfig: placeholder values configured nahi maane jaate', async () => {
  process.env.NEXT_PUBLIC_FIREBASE_API_KEY = 'your-api-key';
  process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN = 'example.firebaseapp.com';
  process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID = 'xxxx-project';
  process.env.NEXT_PUBLIC_FIREBASE_APP_ID = 'placeholder-app';
  try {
    const m = await import('../lib/firebaseConfig.js?case=placeholder');
    assert.equal(m.isFirebaseConfigured, false);
    assert.equal(m.firebaseMissingKeys.length, 4);
  } finally {
    for (const k of ['API_KEY', 'AUTH_DOMAIN', 'PROJECT_ID', 'APP_ID']) {
      delete process.env[`NEXT_PUBLIC_FIREBASE_${k}`];
    }
  }
});

test('ErrorBoundary: retry + dashboard rasta + 44px target, crash par safed screen nahi', () => {
  const src = read('components/ErrorBoundary.js');
  assert.match(src, /getDerivedStateFromError/);
  assert.match(src, /Try again/);
  assert.match(src, /href="\/dashboard"/);
  assert.match(src, /minHeight: 44/);
  assert.match(src, /role="alert"/);
});

test('ResultsPie/ProgressCharts: screen-reader table + aria-hidden chart', () => {
  for (const f of ['components/ResultsPie.js', 'components/ProgressCharts.js']) {
    const src = read(f);
    assert.match(src, /sr-only/, f);
    assert.match(src, /aria-hidden="true"/, f);
    assert.match(src, /ResponsiveContainer width="100%"/, f);
  }
  // total 0 par percent 0, NaN nahi
  assert.match(read('components/ResultsPie.js'), /total > 0 \?/);
});

test('QuestionList: jawab highlight nahi, 44px filter/search, imaandaar khaali state', () => {
  const src = read('components/QuestionList.js');
  assert.match(src, /correct answer is not shown/);
  assert.ok((src.match(/min-h-\[44px\]/g) || []).length >= 3);
  assert.match(src, /No questions match this filter/);
  assert.ok(!/correctAnswer|answer_index/.test(src), 'sahi jawab client par highlight/data mein nahi');
});

test('QuestionForm: nakli save form nahi, saaf not-available', () => {
  const src = read('components/QuestionForm.js');
  assert.match(src, /not available yet/);
  assert.ok(!/<form|onSubmit/.test(src));
});

test('cross-browser: har backdrop-filter ke saath -webkit prefix (Safari <18)', () => {
  for (const f of ['styles/globals.css', 'styles/landing.module.css',
    'styles/AdminPremium.module.css', 'pages/login.js', 'pages/quiz.js']) {
    const src = read(f);
    const plain = (src.match(/(?<!-webkit-)backdrop-filter:/g) || []).length;
    const prefixed = (src.match(/-webkit-backdrop-filter:/g) || []).length;
    assert.equal(prefixed, plain, `${f}: ${prefixed} prefixed vs ${plain} plain`);
    assert.ok(plain > 0, f);
  }
});

test('cross-browser: dvh se pehle vh fallback, color-mix se pehle solid fallback', () => {
  const bell = read('components/NotificationBell.js');
  assert.ok(bell.indexOf('calc(100vh - 92px)') < bell.indexOf('calc(100dvh - 92px)'));
  const landing = read('styles/landing.module.css');
  assert.match(landing, /\.navbar\.scrolled \{\s+background: var\(--app-card\);\s+background: color-mix\(/);
  for (const f of ['styles/Dashboard.module.css', 'styles/AdminPremium.module.css']) {
    const src = read(f);
    assert.ok(src.indexOf('height: 100vh') < src.indexOf('height: 100dvh'), f);
  }
});
