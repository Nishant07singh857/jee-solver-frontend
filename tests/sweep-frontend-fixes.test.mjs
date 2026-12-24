// Final-sweep phase-2 frontend fixes ke tests (node:test).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { validateApiUrl } from '../lib/config.js';
import { buildGenerateQuizRequest } from '../lib/quizContract.js';
import {
  buildOfflineResultPayload, newAttemptId,
} from '../lib/quizResultRecord.js';
import {
  cachedFetch, invalidateCache, clientCacheSize,
  CLIENT_CACHE_MAX_ENTRIES,
} from '../lib/clientCache.js';
import { saveAttempt, loadAttempt } from '../lib/attemptStorage.js';
import { dailyGoalProgress } from '../lib/uiLogic.js';
import { scrubEvent, scrubBreadcrumb, scrubText } from '../lib/errorTracking.js';
import {
  validatePhotoFile, checkPhotoDimensions, backendErrorMessage,
} from '../lib/photoValidation.js';
import { isAllowedApiUrl } from '../lib/apiAuth.js';

const src = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

test('validateApiUrl: production fail-fast, dev localhost default', () => {
  assert.deepEqual(validateApiUrl(undefined, { nodeEnv: 'development' }),
    { ok: true, url: 'http://localhost:8000/api/v1' });
  assert.deepEqual(validateApiUrl('https://api.example.com/api/v1/', { nodeEnv: 'production' }),
    { ok: true, url: 'https://api.example.com/api/v1' });
  assert.match(validateApiUrl(undefined, { nodeEnv: 'production' }).error, /required/);
  assert.match(validateApiUrl('http://api.example.com/api/v1', { nodeEnv: 'production' }).error, /https/);
  assert.match(validateApiUrl('https://localhost:8000/api/v1', { nodeEnv: 'production' }).error, /localhost/);
  assert.match(validateApiUrl('https://api.example.com', { nodeEnv: 'production' }).error, /api\/v1/);
  assert.match(validateApiUrl('not a url', { nodeEnv: 'production' }).error, /valid absolute URL/);
  // Local production-build smoke escape hatch.
  assert.deepEqual(validateApiUrl('http://localhost:8000/api/v1',
    { nodeEnv: 'production', allowLocal: true }),
    { ok: true, url: 'http://localhost:8000/api/v1' });
});

test('buildGenerateQuizRequest: pyq/coaching backend-valid topic mode', () => {
  const pyq = buildGenerateQuizRequest({ subject: 'Physics', mode: 'pyq', topic: '2024' });
  assert.equal(pyq.mode, 'topic');
  assert.match(pyq.topic, /previous year/);
  assert.ok(pyq.topic.length <= 200);
  const coaching = buildGenerateQuizRequest({ subject: 'Maths', mode: 'coaching', topic: 'FIITJEE' });
  assert.equal(coaching.mode, 'topic');
  assert.match(coaching.topic, /FIITJEE/);
  for (const mode of ['quick', 'topic', 'full']) {
    assert.equal(buildGenerateQuizRequest({ subject: 'Physics', mode }).mode, mode);
  }
});

test('quizResultRecord: offline payload sirf ids+indexes, server likhta hai', () => {
  const payload = buildOfflineResultPayload({
    attemptId: 'attempt-1234',
    questions: [{ id: '2022_phy_1' }, { id: '2024_chem_5' }],
    answersByKey: { '2022_phy_1': { selectedIndex: 0 } },
    keyOf: (q) => q.id,
    timeSpentSeconds: 999999,
  });
  assert.deepEqual(payload, {
    attemptId: 'attempt-1234',
    answers: [
      { questionId: '2022_phy_1', selectedIndex: 0 },
      { questionId: '2024_chem_5', selectedIndex: null },
    ],
    timeSpentSeconds: 86400,
  });
  // Client kabhi score/answer-key claim nahi bhejta.
  assert.ok(!JSON.stringify(payload).includes('correct'));
  assert.ok(newAttemptId().length >= 8);
  assert.notEqual(newAttemptId(), newAttemptId());
});

test('clientCache: bounded LRU + force-refresh race surakshit', async () => {
  invalidateCache();
  for (let i = 0; i < CLIENT_CACHE_MAX_ENTRIES + 10; i += 1) {
    await cachedFetch(`k${i}`, 60000, async () => i);
  }
  assert.ok(clientCacheSize() <= CLIENT_CACHE_MAX_ENTRIES);

  // Dheema purana refresh naye value ko overwrite nahi karega.
  invalidateCache();
  let releaseSlow;
  const slow = cachedFetch('race', 60000, () => new Promise((r) => { releaseSlow = r; }),
    { force: true });
  const fast = await cachedFetch('race', 60000, async () => 'new', { force: true });
  assert.equal(fast, 'new');
  releaseSlow('stale');
  await slow;
  assert.equal(await cachedFetch('race', 60000, async () => 'other'), 'new');

  // Invalidate ke baad in-flight result cache nahi hota.
  let release2;
  const pending = cachedFetch('gone', 60000, () => new Promise((r) => { release2 = r; }));
  invalidateCache('gone');
  release2('late');
  await pending;
  assert.equal(await cachedFetch('gone', 60000, async () => 'fresh'), 'fresh');
});

test('attemptStorage: UID mismatch par attempt saaf', () => {
  const map = new Map();
  const storage = {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
  const attempt = { attemptId: 'a1', questions: [{ id: 'q' }], answers: {} };
  saveAttempt(storage, 'k', attempt, 'user-a');
  assert.equal(loadAttempt(storage, 'k', Date.now(), 'user-a').attemptId, 'a1');
  assert.equal(loadAttempt(storage, 'k', Date.now(), 'user-b'), null);
  assert.equal(storage.getItem('k'), null);
});

test('dailyGoalProgress: done/remaining/reached', () => {
  assert.deepEqual(dailyGoalProgress(7, 10),
    { done: 7, goal: 10, percent: 70, remaining: 3, reached: false });
  assert.equal(dailyGoalProgress(12, 10).reached, true);
  assert.equal(dailyGoalProgress(5, 0).goal, null);
  assert.equal(dailyGoalProgress('x', 'y').done, 0);
});

test('Sentry scrub: token/email/JWT/query/user saaf', () => {
  const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.signaturepart';
  assert.ok(!scrubText(`Bearer abc.def ${jwt} a@b.com`).includes('a@b.com'));
  assert.ok(!scrubText(`token ${jwt}`).includes(jwt));
  const event = scrubEvent({
    user: { id: 'u1', email: 'a@b.com' },
    request: {
      url: 'https://x.example/api?token=secret',
      headers: { Authorization: 'Bearer x' },
      data: { password: 'p' },
    },
    extra: { apiKey: 'k', note: 'mail a@b.com' },
    exception: { values: [{ value: `failed for a@b.com ${jwt}` }] },
    breadcrumbs: [{ message: 'open', data: { url: 'https://x.example/?q=1' } }],
  });
  assert.equal(event.user, undefined);
  assert.equal(event.request.headers, undefined);
  assert.equal(event.request.data, undefined);
  assert.ok(!event.request.url.includes('secret'));
  assert.equal(event.extra.apiKey, '[redacted]');
  assert.ok(!event.extra.note.includes('a@b.com'));
  assert.ok(!event.exception.values[0].value.includes(jwt));
  assert.ok(!event.breadcrumbs[0].data.url.includes('q=1'));
  assert.ok(!scrubBreadcrumb({ category: 'console', message: 'hi a@b.com' }).message.includes('a@b.com'));
});

test('photo: WebP ok, HEIC imaandaar, dimensions, detail cap', () => {
  assert.equal(validatePhotoFile({ name: 'q.webp', type: 'image/webp', size: 1000 }).ok, true);
  const heic = validatePhotoFile({ name: 'q.heic', type: 'image/heic', size: 1000 });
  assert.equal(heic.ok, false);
  assert.match(heic.error, /convert/i);
  assert.equal(checkPhotoDimensions(100, 100).ok, false);
  assert.equal(checkPhotoDimensions(9000, 100).ok, false);
  assert.equal(checkPhotoDimensions(1200, 900).ok, true);
  assert.ok(backendErrorMessage({ detail: 'x'.repeat(1000) }, 'f').length <= 301);
});

test('apiAuth: token sirf API origin ko', () => {
  const base = 'https://api.example.com/api/v1';
  assert.equal(isAllowedApiUrl('/users/me', base), true);
  assert.equal(isAllowedApiUrl('https://api.example.com/api/v1/users/me', base), true);
  assert.equal(isAllowedApiUrl('https://evil.example/api/v1/users/me', base), false);
});

test('source invariants: signup route, offline bank, result save', () => {
  const landing = src('pages/index.js');
  assert.ok(!landing.includes('href="/signup"'));
  assert.ok(landing.includes('/login?mode=signup'));
  const config = src('next.config.js');
  assert.ok(config.includes("destination: '/login?mode=signup'"));

  const offline = src('pages/offline-quiz.js');
  assert.ok(!offline.includes("collection(db, 'questions')"));
  // Contract milan: client quizResults likhta hi nahi (rules deny);
  // offline history server endpoint se jaati hai.
  assert.ok(offline.includes('/questions/offline-result'));
  assert.ok(!offline.includes("collection(db, 'quizResults')"));

  const quiz = src('pages/quiz.js');
  assert.ok(!quiz.includes("quizData.mode === 'json' ||"));
  assert.ok(quiz.includes('/questions/offline-result'));
  assert.ok(!quiz.includes("doc(db, 'quizResults'"));
  assert.ok(!quiz.includes("collection(db, 'quizResults')"));
  const ncert = src('pages/ncert-mock.js');
  assert.ok(!ncert.includes("doc(db, 'quizResults'"));

  const photo = src('pages/photo-ai.js');
  assert.ok(!photo.includes('OFFICIAL SOLUTION'));
  assert.ok(photo.includes('not textbook-verified'));
});
