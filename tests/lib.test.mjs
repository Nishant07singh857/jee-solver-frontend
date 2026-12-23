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
