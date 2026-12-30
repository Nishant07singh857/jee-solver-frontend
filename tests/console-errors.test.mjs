import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('manifest icons point to existing svg, no png 404 paths', () => {
  const manifest = JSON.parse(read('public/manifest.json'));
  assert.ok(manifest.icons.length >= 1);
  for (const icon of manifest.icons) {
    assert.equal(icon.src, '/icon.svg');
    assert.equal(icon.type, 'image/svg+xml');
  }
  assert.ok(existsSync(new URL('../public/icon.svg', import.meta.url)));
  assert.match(read('public/icon.svg'), /<svg[^>]*viewBox="0 0 512 512"/);
});

test('app head uses svg favicon, no favicon.ico or png icon links', () => {
  const app = read('pages/_app.js');
  assert.match(app, /rel="icon" href="\/icon\.svg" type="image\/svg\+xml"/);
  assert.doesNotMatch(app, /favicon\.ico|\/icons\//);
});

test('dashboard admin probe is cached per uid, no repeat 403 calls', () => {
  const dash = read('pages/dashboard.js');
  assert.match(dash, /adminProbeCache/);
  assert.match(dash, /sessionStorage/);
  assert.match(dash, /jeeSolverAdminProbeByUid/);
});

test('gsap call sites are guarded, warnings not silenced by config', () => {
  const files = [
    'pages/battle.js', 'pages/leaderboard.js', 'pages/login.js',
    'pages/practice.js', 'pages/progress.js', 'pages/results.js',
    'pages/revision.js', 'pages/profile.js',
    'components/VoiceMentor.js', 'components/PhotoUploadSolver.js',
  ];
  for (const f of files) {
    const src = read(f);
    assert.doesNotMatch(src, /nullTargetWarn/, f);
  }
  assert.match(read('pages/profile.js'), /querySelector\("\.profile-card, \.profile-header"\)/);
});
