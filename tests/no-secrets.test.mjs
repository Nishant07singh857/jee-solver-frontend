// Leak audit F4/F5: secret-scan guard npm test ke andar chalta
// hai (existing CI mein free, naya workflow nahi chahiye).
// Synthetic samples tukdon mein bane hain taaki is file mein bhi
// koi asli-jaisa literal na pade; findings mein value kabhi nahi
// aati, sirf path:line + rule id.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import {
  forbiddenFilename,
  scanText,
  scanTree,
} from '../scripts/check-secrets.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const joinParts = (...parts) => parts.join('');

test('no-secrets: poora frontend tree pattern-clean hai', () => {
  const findings = scanTree(ROOT);
  assert.deepEqual(
    findings,
    [],
    `secret-scan findings (values hidden): ${JSON.stringify(findings)}`
  );
});

test('no-secrets: scanner har pattern class pakadta hai, value leak kiye bina', () => {
  const samples = [
    ['pem-private-key', joinParts('-----BEGIN ', 'PRIVATE KEY-----')],
    ['gcp-service-account', joinParts('{"type": "', 'service', '_account"}')],
    ['gcp-private-key-field', joinParts('{"private', '_key": "x"}')],
    ['aws-access-key', joinParts('AKIA', '1234567890ABCDEF')],
    ['github-token', joinParts('ghp', '_', 'a'.repeat(36))],
    ['google-api-key', joinParts('AIza', 'a'.repeat(35))],
    ['groq-key', joinParts('gsk', '_', 'a'.repeat(24))],
    ['openai-key', joinParts('sk', '-', 'a'.repeat(40))],
    ['slack-token', joinParts('xoxb', '-', '1234567890ab')],
    ['stripe-live-key', joinParts('sk', '_live_', 'a'.repeat(20))],
    ['razorpay-live-key', joinParts('rzp', '_live_', 'a'.repeat(14))],
    ['jwt', joinParts('eyJ', 'a'.repeat(10), '.', 'b'.repeat(10), '.', 'c'.repeat(10))],
    ['literal-secret-assignment', joinParts('const API', '_KEY = "', 'a'.repeat(20), '";')],
    ['url-embedded-credentials', joinParts('postgres://dbuser:', 's3cret-value', '@db.example.com/app')],
    ['bearer-literal', joinParts('Authorization: Bearer ', 'a'.repeat(24))],
  ];
  for (const [rule, sample] of samples) {
    const findings = scanText(`line one\n${sample}\n`, 'some/file.js');
    assert.ok(
      findings.some((f) => f.rule === rule && f.line === 2),
      `${rule} pakda jaana chahiye tha: ${JSON.stringify(findings)}`
    );
    assert.ok(
      !JSON.stringify(findings).includes(sample),
      `${rule}: finding mein value nahi aani chahiye`
    );
  }
});

test('no-secrets: placeholder values aur aam code false-positive nahi', () => {
  const clean = [
    joinParts('const API', '_KEY = "your-api-key-here";'),
    'const url = "https://api.example.com/api/v1";',
    'headers: { Authorization: `Bearer ${token}` }',
    'NEXT_PUBLIC_FIREBASE_API_KEY=your-web-api-key',
  ].join('\n');
  assert.deepEqual(scanText(clean, 'lib/example.js'), []);
});

test('no-secrets: allowlist exact path+rule hai, blanket nahi', () => {
  const jwt = joinParts('eyJ', 'a'.repeat(10), '.', 'b'.repeat(10), '.', 'c'.repeat(10));
  assert.deepEqual(scanText(jwt, 'tests/sweep-frontend-fixes.test.mjs'), []);
  assert.equal(scanText(jwt, 'tests/kuch-aur.test.mjs').length, 1);
  assert.equal(scanText(jwt, 'lib/kuch.js').length, 1);
});

test('no-secrets: credential filenames tree mein mana hain (F4)', () => {
  for (const name of [
    'serviceAccountKey.json',
    'jee-solver-firebase-adminsdk-abc123.json',
    'my-service-account.json',
    'credentials.json',
    'id_rsa',
    'id_ed25519.pub',
    'server.pem',
    'private.key',
    '.env',
    '.env.local',
  ]) {
    assert.equal(forbiddenFilename(name), true, name);
  }
  for (const name of ['.env.example', 'lib/firebase.js', 'data/physicsQuestions.json']) {
    assert.equal(forbiddenFilename(name), false, name);
  }
});

test('no-secrets: .gitignore/.dockerignore F4 patterns pakke hain', () => {
  const required = [
    '*firebase-adminsdk*.json',
    '*service-account*.json',
    'credentials*.json',
    'id_rsa*',
    'id_ed25519*',
    '*.ppk',
    'serviceAccountKey.json',
    '*serviceAccount*.json',
  ];
  for (const file of ['.gitignore', '.dockerignore']) {
    const lines = readFileSync(join(ROOT, file), 'utf8')
      .split('\n')
      .map((l) => l.trim());
    for (const pattern of required) {
      assert.ok(lines.includes(pattern), `${file} mein ${pattern} hona chahiye`);
    }
  }
});
