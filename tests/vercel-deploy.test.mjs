// Vercel deploy fix: NEXT_PUBLIC_API_URL missing/invalid hone par
// production build fail NAHI hona chahiye (PR #10-#12 deployment
// isi wajah se fail hue the). Server features imaandaari se band
// rehte hain: banner + apiAuth ka saaf not-configured error.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('config: invalid env par throw nahi, isApiConfigured export hai', () => {
  const config = src('lib/config.js');
  assert.ok(!config.includes('throw new Error(`[jee-solver]'));
  assert.match(config, /export const isApiConfigured/);
  assert.match(config, /export const apiConfigError/);
  assert.match(config, /API_BASE_URL = checked\.ok \? checked\.url : ''/);
});

test('apiAuth: backend configured na ho toh call saaf error se rukti hai', () => {
  const apiAuth = src('lib/apiAuth.js');
  assert.match(apiAuth, /ApiNotConfiguredError/);
  assert.match(apiAuth, /if \(!isApiConfigured\)/);
});

test('_app: API configured na ho toh imaandaar banner dikhta hai', () => {
  const app = src('pages/_app.js');
  assert.match(app, /!isApiConfigured/);
  assert.match(app, /Server features are unavailable/);
});
