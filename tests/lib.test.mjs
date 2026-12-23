// Frontend unit tests (P3 final integration) — node:test, koi extra
// dependency nahi. Chalao: npm test
// Sirf pure lib helpers test hote hain (koi network/Firebase nahi).
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { sanitizeHtml } from '../lib/sanitize.js';
import { isErrorTrackingEnabled, captureError, initErrorTracking } from '../lib/errorTracking.js';

test('sanitizeHtml: khaali input par khaali string', () => {
  assert.equal(sanitizeHtml(''), '');
  assert.equal(sanitizeHtml(null), '');
  assert.equal(sanitizeHtml(undefined), '');
});

test('sanitizeHtml: SSR (window nahi) par HTML escape hota hai, XSS nahi', () => {
  const out = sanitizeHtml('<script>alert(1)</script><b>bold</b>');
  assert.ok(!out.includes('<script>'), out);
  assert.ok(!out.includes('<b>'), out);
  assert.ok(out.includes('&lt;script&gt;'), out);
});

test('sanitizeHtml: quotes aur ampersand escape hote hain', () => {
  const out = sanitizeHtml(`a & "b" 'c' <d>`);
  assert.equal(out, 'a &amp; &quot;b&quot; &#39;c&#39; &lt;d&gt;');
});

test('sanitizeHtml: non-string input string ban kar escape hota hai', () => {
  assert.equal(sanitizeHtml(42), '42');
});

test('config: env na ho toh localhost default, trailing slash nahi', async () => {
  delete process.env.NEXT_PUBLIC_API_URL;
  const mod = await import('../lib/config.js?case=default');
  assert.equal(mod.API_BASE_URL, 'http://localhost:8000/api/v1');
});

test('config: NEXT_PUBLIC_API_URL trim + trailing slash hat-ta hai', async () => {
  process.env.NEXT_PUBLIC_API_URL = '  https://api.example.com/api/v1///  ';
  try {
    const mod = await import('../lib/config.js?case=env');
    assert.equal(mod.API_BASE_URL, 'https://api.example.com/api/v1');
  } finally {
    delete process.env.NEXT_PUBLIC_API_URL;
  }
});

test('config: sirf whitespace wala env default par girta hai', async () => {
  process.env.NEXT_PUBLIC_API_URL = '   ';
  try {
    const mod = await import('../lib/config.js?case=blank');
    assert.equal(mod.API_BASE_URL, 'http://localhost:8000/api/v1');
  } finally {
    delete process.env.NEXT_PUBLIC_API_URL;
  }
});

test('errorTracking: DSN na ho toh disabled aur capture/init no-op', () => {
  // Test env mein NEXT_PUBLIC_SENTRY_DSN set nahi hai.
  assert.equal(isErrorTrackingEnabled(), false);
  assert.equal(captureError(new Error('boom')), undefined);
  assert.equal(initErrorTracking(), undefined);
});

import { cachedFetch, invalidateCache } from '../lib/clientCache.js';
import { isOnline, subscribeOnlineStatus } from '../lib/onlineStatus.js';

test('clientCache: TTL ke andar dobara fetch nahi, force par fresh', async () => {
  invalidateCache();
  let calls = 0;
  const fetcher = async () => ++calls;
  assert.equal(await cachedFetch('k1', 60000, fetcher), 1);
  assert.equal(await cachedFetch('k1', 60000, fetcher), 1);
  assert.equal(await cachedFetch('k1', 60000, fetcher, { force: true }), 2);
  assert.equal(calls, 2);
});

test('clientCache: TTL khatm hone par stale entry dobara fetch hoti hai', async () => {
  invalidateCache();
  let calls = 0;
  let clock = 1000;
  const fetcher = async () => ++calls;
  assert.equal(await cachedFetch('k2', 100, fetcher, { now: () => clock }), 1);
  clock = 1050;
  assert.equal(await cachedFetch('k2', 100, fetcher, { now: () => clock }), 1);
  clock = 1200;
  assert.equal(await cachedFetch('k2', 100, fetcher, { now: () => clock }), 2);
});

test('clientCache: parallel calls dedupe, error cache nahi hota', async () => {
  invalidateCache();
  let calls = 0;
  const slow = async () => { calls++; await new Promise((r) => setTimeout(r, 10)); return 'v'; };
  const [a, b] = await Promise.all([cachedFetch('k3', 60000, slow), cachedFetch('k3', 60000, slow)]);
  assert.equal(a, 'v'); assert.equal(b, 'v'); assert.equal(calls, 1);
  let fails = 0;
  const flaky = async () => { if (++fails === 1) throw new Error('net'); return 'ok'; };
  await assert.rejects(cachedFetch('k4', 60000, flaky));
  assert.equal(await cachedFetch('k4', 60000, flaky), 'ok');
});

test('clientCache: invalidate ek key ya sab saaf karta hai', async () => {
  invalidateCache();
  let calls = 0;
  const fetcher = async () => ++calls;
  await cachedFetch('k5', 60000, fetcher);
  invalidateCache('k5');
  assert.equal(await cachedFetch('k5', 60000, fetcher), 2);
  invalidateCache();
  assert.equal(await cachedFetch('k5', 60000, fetcher), 3);
});

test('onlineStatus: navigator na ho toh online, onLine false toh offline', () => {
  assert.equal(isOnline(null), true);
  assert.equal(isOnline({ onLine: true }), true);
  assert.equal(isOnline({ onLine: false }), false);
});

test('onlineStatus: online/offline events sunta hai, unsubscribe saaf karta hai', () => {
  const listeners = {};
  const target = {
    addEventListener: (name, fn) => { listeners[name] = fn; },
    removeEventListener: (name) => { delete listeners[name]; },
  };
  const seen = [];
  const unsubscribe = subscribeOnlineStatus((v) => seen.push(v), target);
  listeners.offline();
  listeners.online();
  assert.deepEqual(seen, [false, true]);
  unsubscribe();
  assert.deepEqual(Object.keys(listeners), []);
  // Target na ho (SSR) toh no-op unsubscribe.
  assert.equal(typeof subscribeOnlineStatus(() => {}, null), 'function');
});
