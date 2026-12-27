// Button-inventory fixes ke tests (node:test).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { apiErrorMessage, backendErrorMessage } from '../lib/backendError.js';

const src = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

test('apiErrorMessage: 422 detail array string banta hai, crash nahi', () => {
  const err = {
    message: 'Request failed with status code 422',
    response: {
      status: 422,
      data: {
        detail: [
          { loc: ['body', 'topic'], msg: 'String should have at most 200 characters', type: 'string_too_long' },
          { loc: ['body', 'subject'], msg: 'Field required', type: 'missing' },
        ],
      },
    },
  };
  assert.equal(
    apiErrorMessage(err, 'fallback'),
    'String should have at most 200 characters Field required'
  );
});

test('apiErrorMessage: detail string / object / message / fallback', () => {
  assert.equal(
    apiErrorMessage({ response: { data: { detail: 'Not enough coins' } } }, 'fb'),
    'Not enough coins'
  );
  assert.equal(
    apiErrorMessage({ response: { data: { detail: { msg: 'bad input' } } } }, 'fb'),
    'bad input'
  );
  assert.equal(
    apiErrorMessage({ response: { data: { message: 'server said no' } } }, 'fb'),
    'server said no'
  );
  // Server response hai lekin detail nahi: axios generic message nahi.
  assert.equal(
    apiErrorMessage(
      { message: 'Request failed with status code 500', response: { data: {} } },
      'fb'
    ),
    'fb'
  );
  // Local error apna message rakhta hai; AUTH_REQUIRED bhi.
  assert.equal(apiErrorMessage(new Error('No questions generated'), 'fb'),
    'No questions generated');
  const authErr = new Error('Please log in again');
  authErr.code = 'AUTH_REQUIRED';
  assert.equal(apiErrorMessage(authErr, 'fb'), 'Please log in again');
  assert.equal(apiErrorMessage(null, 'fb'), 'fb');
  assert.equal(apiErrorMessage(undefined, 'fb'), 'fb');
  assert.ok(apiErrorMessage(
    { response: { data: { detail: 'x'.repeat(1000) } } }, 'fb'
  ).length <= 301);
});

test('backendErrorMessage: purana contract waisa hi', () => {
  assert.equal(backendErrorMessage({ detail: 'oops' }, 'fb'), 'oops');
  assert.equal(backendErrorMessage({ detail: [{ msg: 'a' }, 'b'] }, 'fb'), 'a b');
  assert.equal(backendErrorMessage({}, 'fb'), 'fb');
  assert.equal(backendErrorMessage(null, 'fb'), 'fb');
});

test('koi site detail array seedha string state mein nahi daalti', () => {
  for (const rel of [
    'components/AIQuestionGenerator.js', 'components/VoiceMentor.js',
    'components/NotificationPreferences.js', 'pages/assessment.js',
    'pages/battle.js', 'pages/mock-test.js', 'pages/photo-ai.js',
    'pages/practice.js', 'pages/profile.js', 'pages/quiz.js',
    'pages/store.js', 'pages/ncert-mock.js', 'lib/useUnlocks.js',
  ]) {
    assert.ok(!src(rel).includes('response?.data?.detail'), rel);
    assert.ok(src(rel).includes('apiErrorMessage'), rel);
  }
});

test('input caps: AI topic 200, voice query 2000', () => {
  assert.match(src('components/AIQuestionGenerator.js'), /maxLength=\{200\}/);
  assert.match(src('components/VoiceMentor.js'), /slice\(0, 2000\)/);
});

test('dev CSP: localhost:8000 sirf development + bina API URL ke', () => {
  const config = src('next.config.js');
  assert.match(
    config,
    /NODE_ENV === 'development' && !process\.env\.NEXT_PUBLIC_API_URL\) \{\s*connectSrc\.push\('http:\/\/localhost:8000'\)/
  );
});

test('dashboard update-streak: r.ok check, dead coin fallbacks nahi', () => {
  const dash = src('pages/dashboard.js');
  assert.match(dash, /r\.ok \? r\.json\(\) : null/);
  assert.ok(!dash.includes('d.jeeCoins'));
  assert.ok(!dash.includes('d.coins'));
  assert.match(dash, /typeof d\.newBalance === 'number'/);
});

test('double-tap guards: revision, quiz bookmark, practice, retries', () => {
  const revision = src('pages/revision.js');
  assert.match(revision, /withBusy\(`review:/);
  assert.match(revision, /withBusy\(`mastered:/);
  assert.match(revision, /withBusy\(`remove:/);
  assert.match(src('pages/quiz.js'), /bookmarkBusyRef/);
  const practice = src('pages/practice.js');
  for (const cls of ['mode-card', 'topic-button', 'year-button',
    'institute-button', 'json-year-button']) {
    assert.match(practice, new RegExp(`disabled=\\{loading\\}[\\s\\S]{0,200}className="${cls}"`));
  }
  assert.match(src('components/NotificationBell.js'), /disabled=\{retrying\}/);
  assert.match(src('components/NotificationPreferences.js'), /disabled=\{retrying\}/);
  assert.match(src('pages/leaderboard.js'), /disabled=\{loading\} aria-busy=\{loading\}/);
  assert.match(src('pages/store.js'), /disabled=\{refreshing\}/);
});

test('menu/tabs/panels keyboard: aria sync, Escape, roving tabindex', () => {
  const index = src('pages/index.js');
  assert.match(index, /closeMenu = \(\) => \{[\s\S]{0,200}aria-expanded', 'false'/);
  assert.match(index, /e\.key === 'Escape'/);
  const photoAi = src('pages/photo-ai.js');
  assert.match(photoAi, /tabIndex=\{activeTab === tab\.id \? 0 : -1\}/);
  assert.match(photoAi, /ArrowRight/);
  assert.match(src('pages/quiz.js'), /e\.key !== 'Escape'/);
  assert.match(src('components/VoiceMentor.js'), /e\.key === 'Escape'/);
});

test('tap targets: global classes + hamburger + footer/nav CSS', () => {
  const globals = src('styles/globals.css');
  assert.match(globals, /\.tap-target \{[^}]*min-height: 44px/);
  assert.match(globals, /\.icon-tap-target \{[^}]*min-width: 44px/);
  const landing = src('styles/landing.module.css');
  assert.match(landing, /\.hamburger \{[^}]*min-width: 44px/);
  assert.match(landing, /\.footer-col a \{[^}]*min-height: 44px/);
  assert.match(landing, /\.nav-link \{[^}]*min-height: 44px/);
  // Inner page ab shared PageHeader/back-pill use karte hain
  // (globals mein 44px); baaki jagah tap-target class hai.
  assert.match(globals, /\.back-pill \{[^}]*min-height: 44px/);
  for (const rel of ['pages/ncert-mock.js', 'pages/photo-ai.js',
    'pages/revision-shorts.js', 'pages/store.js', 'pages/assessment.js',
    'pages/mock-test.js', 'components/OfflineBanner.js']) {
    const s = src(rel);
    assert.ok(
      s.includes('tap-target') || s.includes('back-pill') || s.includes('PageHeader'),
      rel
    );
  }
  // ncert-mock self-link gaya.
  assert.ok(!src('pages/ncert-mock.js').includes('href="/ncert-mock"'));
});

test('orphan pages ke inbound links + results producer', () => {
  const layout = src('components/DashboardLayout.js');
  // Photo tool ka ek entry Photo AI Hub hai; solve/examiner
  // uske tab hain aur unke route bhi zinda hain (card dohra tha).
  for (const path of ['photo-ai', 'questions']) {
    assert.ok(layout.includes(`path: '${path}'`), path);
  }
  const hub = src('pages/photo-ai.js');
  assert.ok(hub.includes('Photo solver'));
  assert.ok(hub.includes('/examiner/check-attempt'));
  assert.match(src('pages/quiz.js'), /router\.push\('\/results'\)/);
  assert.match(src('pages/results.js'), /href="\/progress"/);
  assert.match(src('pages/mock-results.js'), /href="\/progress"/);
});

test('notifications: mark all read endpoint + switch 44px tap area', () => {
  assert.match(src('lib/useNotifications.js'),
    /\/users\/notifications\/read-all/);
  const bell = src('components/NotificationBell.js');
  assert.match(bell, /unreadCount > 0 && \(/);
  assert.match(bell, /disabled=\{markingAllRead\}/);
  assert.match(bell, /Mark all read/);
  const prefs = src('components/NotificationPreferences.js');
  assert.match(prefs, /w-14 h-11/);
  assert.match(prefs, /w-14 h-8 rounded-full/);
});

test('login title ek hi string hai (hydration warning nahi)', () => {
  assert.match(src('pages/login.js'),
    /<title>\{`\$\{!viewReady \? 'Account' : isLoginView \? 'Login' : 'Sign Up'\} \| JEE Solver`\}<\/title>/);
});
