// Panel/admin round ke tests (node:test).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { createAuthGateListener, needsAuthSdk } from '../lib/authGate.js';
import {
  isForbiddenError, isAuthRequiredError,
  normalizeOverview, normalizeReviewQuestions, normalizeAdminUsers,
} from '../lib/adminPanel.js';
import { logoutWithBackend } from '../lib/logout.js';

const src = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
const tick = () => new Promise((r) => setImmediate(r));

// ── F1: _app auth gate freeze ────────────────────────────────────
function fakeGate() {
  const events = [];
  let listener = null;
  let unsubscribed = 0;
  let loads = 0;
  const gate = createAuthGateListener({
    loadSdk: async () => {
      loads += 1;
      return {
        isFirebaseInitialized: true,
        apiPost: async () => ({}),
        auth: {
          onAuthStateChanged: (cb) => {
            listener = cb;
            return () => { unsubscribed += 1; };
          },
        },
      };
    },
    onAuthState: (s) => events.push(`state:${s}`),
    setCurrentUid: (uid) => events.push(`uid:${uid}`),
    clearClientSessionData: () => events.push('clear'),
    syncSession: async () => { events.push('sync'); },
    onError: () => {},
  });
  return {
    gate, events,
    emit: (user) => listener(user),
    loads: () => loads,
    unsubscribed: () => unsubscribed,
  };
}

test('auth gate: navigation par listener nahi marta, login ke baad authed milta hai', async () => {
  const f = fakeGate();
  // Guest deep link /dashboard -> gate start, guest mila.
  f.gate.start();
  await tick();
  f.emit(null);
  // /login par navigation: start dobara (idempotent), koi unsubscribe nahi.
  f.gate.start();
  await tick();
  assert.equal(f.loads(), 1);
  assert.equal(f.unsubscribed(), 0);
  // Login success -> wahi listener authed deta hai (loop nahi).
  f.emit({ uid: 'u1' });
  await tick();
  // /dashboard navigation par phir start — listener zinda.
  f.gate.start();
  f.emit({ uid: 'u1' });
  await tick();
  assert.deepEqual(
    f.events.filter((e) => e.startsWith('state:')),
    ['state:guest', 'state:authed', 'state:authed']
  );
  // Session sync per-uid ek hi baar.
  assert.equal(f.events.filter((e) => e === 'sync').length, 1);
  // Sirf asal unmount par unsubscribe.
  f.gate.stop();
  assert.equal(f.unsubscribed(), 1);
});

test('auth gate: logout par local data saaf, account switch par bhi', async () => {
  const f = fakeGate();
  f.gate.start();
  await tick();
  f.emit(null); // pehla guest: kuch saaf nahi
  assert.ok(!f.events.includes('clear'));
  f.emit({ uid: 'u1' });
  await tick();
  f.emit(null); // logout
  assert.equal(f.events.filter((e) => e === 'clear').length, 1);
  f.emit({ uid: 'u2' });
  await tick();
  f.emit({ uid: 'u3' }); // seedha account switch
  await tick();
  assert.equal(f.events.filter((e) => e === 'clear').length, 2);
  f.gate.stop();
});

test('auth gate: SDK load ke beech navigation ho toh bhi listener lagta hai', async () => {
  let resolveLoad;
  let listener = null;
  const states = [];
  const gate = createAuthGateListener({
    loadSdk: () => new Promise((r) => { resolveLoad = r; }),
    onAuthState: (s) => states.push(s),
    setCurrentUid: () => {},
    clearClientSessionData: () => {},
    syncSession: async () => {},
    onError: () => {},
  });
  gate.start(); // /dashboard
  gate.start(); // turant /login navigation (load abhi pending)
  await tick(); // loadSdk bulaya gaya, promise abhi pending hai
  resolveLoad({
    isFirebaseInitialized: true,
    apiPost: async () => ({}),
    auth: { onAuthStateChanged: (cb) => { listener = cb; return () => {}; } },
  });
  await tick();
  assert.ok(listener, 'listener lagna chahiye');
  listener({ uid: 'u1' });
  assert.deepEqual(states, ['authed']);
  gate.stop();
});

test('needsAuthSdk: protected + login par haan, public par nahi', () => {
  const titles = { '/dashboard': 'x', '/admin': 'y' };
  assert.equal(needsAuthSdk('/dashboard', titles), true);
  assert.equal(needsAuthSdk('/admin', titles), true);
  assert.equal(needsAuthSdk('/login', titles), true);
  assert.equal(needsAuthSdk('/', titles), false);
  assert.equal(needsAuthSdk('/offline-quiz', titles), false);
});

test('_app source: route-change cleanup mein unsubscribe nahi, /admin protected hai', () => {
  const app = src('pages/_app.js');
  assert.ok(app.includes("'/admin': 'Admin Panel | JEE Solver'"));
  assert.ok(app.includes('createAuthGateListener'));
  assert.ok(app.includes('gateRef.current.start()'));
  // stop sirf unmount effect mein.
  assert.ok(app.includes('useEffect(() => () => gateRef.current.stop(), [])'));
  assert.ok(!app.includes('sdkStartedRef'));
});

// ── Admin normalizers ────────────────────────────────────────────
test('normalizeOverview: nested counts + top-level, nakli value nahi', () => {
  assert.deepEqual(
    normalizeOverview({ counts: { totalUsers: 10, pendingReview: 3 }, totalQuestions: 29 }),
    [
      { key: 'totalUsers', label: 'Total users', value: 10 },
      { key: 'totalQuestions', label: 'Total questions', value: 29 },
      { key: 'pendingReview', label: 'Pending review', value: 3 },
    ]
  );
  assert.deepEqual(normalizeOverview(null), []);
  assert.deepEqual(normalizeOverview({ totalUsers: 'bahut' }), []);
  // Duplicate label ek baar.
  assert.equal(normalizeOverview({ users: 5, totalUsers: 5 }).length, 1);
});

test('normalizeReviewQuestions: shapes, id bina wala drop', () => {
  const out = normalizeReviewQuestions({
    questions: [
      {
        id: 'q1', question: '2+2?', subject: 'Maths', topic: 'Algebra',
        options: ['3', '4'], correctIndex: 1, reviewStatus: 'pending_review',
      },
      { question: 'id nahi hai' },
      'kuch aur',
    ],
  });
  assert.equal(out.length, 1);
  assert.equal(out[0].correctAnswer, '4');
  assert.equal(out[0].status, 'pending_review');
  assert.deepEqual(normalizeReviewQuestions(null), []);
  assert.equal(normalizeReviewQuestions([{ id: 7, text: 'Q?' }])[0].question, 'Q?');
});

test('normalizeAdminUsers: uid/email/coins/admin flag', () => {
  const out = normalizeAdminUsers({
    users: [
      { uid: 'a', displayName: 'Asha', email: 'a@x.in', jeeCoins: 50, streak: 3, admin: true },
      { id: 'b', email: 'b@x.in' },
      { email: 'id-nahi@x.in' },
    ],
  });
  assert.equal(out.length, 2);
  assert.equal(out[0].isAdmin, true);
  assert.equal(out[0].coins, 50);
  assert.equal(out[1].isAdmin, false);
  assert.equal(out[1].coins, null);
});

test('admin error pehchan: 403 forbidden, 401/auth-required alag', () => {
  assert.equal(isForbiddenError({ response: { status: 403 } }), true);
  assert.equal(isForbiddenError({ response: { status: 500 } }), false);
  assert.equal(isAuthRequiredError({ code: 'AUTH_REQUIRED' }), true);
  assert.equal(isAuthRequiredError({ response: { status: 401 } }), true);
  assert.equal(isAuthRequiredError(null), false);
});

test('admin page source: contract endpoints + 403 imaandaar state', () => {
  const page = src('pages/admin.js');
  for (const frag of [
    '/admin/overview',
    '/admin/questions/review',
    '/admin/questions/${encodeURIComponent(question.id)}/${action}',
    '/admin/users',
    'Admin access nahi hai',
    'useAuthGuard',
  ]) {
    assert.ok(page.includes(frag), frag);
  }
  // Dashboard card sirf probe success par.
  const dash = src('pages/dashboard.js');
  assert.ok(dash.includes('/admin/overview'));
  // Probe jawab per-uid cache hota hai; card sirf admin jawab par.
  assert.ok(dash.includes('adminProbeCache'));
  assert.ok(dash.includes('setIsAdmin(result)'));
  const layout = src('components/DashboardLayout.js');
  assert.ok(layout.includes('isAdmin ? [...CARDS, ADMIN_CARD] : CARDS'));
});

// ── Logout ───────────────────────────────────────────────────────
test('logout: backend revoke pehle, fail ho toh bhi signOut', async () => {
  const order = [];
  await logoutWithBackend({
    apiPost: async (url) => { order.push(`post:${url}`); throw new Error('offline'); },
    apiBaseUrl: 'https://api.example.com/api/v1',
    signOut: async () => { order.push('signOut'); },
    clearClientSessionData: async () => { order.push('clear'); },
  });
  assert.deepEqual(order, [
    'post:https://api.example.com/api/v1/auth/logout',
    'signOut',
    'clear',
  ]);
});

test('logout: signOut fail ho toh error caller ko jaata hai', async () => {
  await assert.rejects(
    logoutWithBackend({
      apiPost: async () => ({}),
      apiBaseUrl: 'https://api.example.com/api/v1',
      signOut: async () => { throw new Error('nope'); },
      clearClientSessionData: async () => {},
    }),
    /nope/
  );
});

// ── Baaki panel fixes (source pins) ──────────────────────────────
test('offline-quiz: hydration shuffle nahi, guest redirect nahi, retry+login hai', () => {
  const page = src('pages/offline-quiz.js');
  assert.ok(!page.includes('useState(() => shuffleArray'));
  assert.ok(page.includes('redirectOnAuthRequired: false'));
  assert.ok(page.includes('Log in to save this result'));
  assert.ok(page.includes('Retry saving to history'));
});

test('quiz: history retry button asal hai, mistake duplicate guard hai', () => {
  const page = src('pages/quiz.js');
  assert.ok(page.includes('Retry saving to history'));
  assert.ok(page.includes('retryHistorySave'));
  assert.ok(page.includes('mistakesSavedRef'));
  assert.ok(page.includes('bookmarkNote'));
  assert.ok(page.includes('mistakeNote'));
});

test('orphan panel: dashboard cards mein photo-ai/questions/results', () => {
  const layout = src('components/DashboardLayout.js');
  // solve/examiner card Hub ki dohar the — gaya; tool Hub ke
  // tab mein aur route par dono jagah zinda hain.
  for (const path of ["path: 'photo-ai'", "path: 'questions'", "path: 'results'"]) {
    assert.ok(layout.includes(path), path);
  }
});

test('notifications: mark-all-read button + error note', () => {
  assert.ok(src('components/NotificationBell.js').includes('Mark all read'));
  assert.ok(src('lib/useNotifications.js').includes('/users/notifications/read-all'));
  assert.ok(src('components/NotificationBell.js').includes('markAllError'));
});

test('JARVIS: panel band par mic band, save-memory sirf success par', () => {
  const vm = src('components/VoiceMentor.js');
  assert.ok(vm.includes('stopListening'));
  assert.ok(vm.includes('mentorSucceeded'));
  assert.ok(!vm.includes('if (query.trim()) {\n                apiPost(`${API_BASE_URL}/users/save-memory`'));
});

test('confirm-submit stale reset: mock/assessment/quiz', () => {
  assert.ok(src('pages/mock-test.js').includes('setConfirmingSubmit(false);\n        setAnswers'));
  assert.ok(src('pages/assessment.js').includes('setConfirmingSubmit(false); setAnswers'));
  assert.ok(src('pages/quiz.js').includes('setConfirmingFinish(false);'));
});

test('chup-chaap fail par note: assessment history, profile, revision', () => {
  assert.ok(src('pages/assessment.js').includes('historyError'));
  assert.ok(src('pages/profile.js').includes('saved profile details could not load'));
  assert.ok(src('pages/profile.js').includes('unlockError'));
  assert.ok(src('pages/revision.js').includes('That revision could not be recorded'));
});
