// Audit round-2 slice A: backendError ke asal unit test +
// baaki fix ke source-pattern test (React render harness nahi hai).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import { apiErrorMessage, isUncertainError } from '../lib/backendError.js';

const root = path.dirname(fileURLToPath(import.meta.url));
const src = (rel) => readFileSync(path.join(root, '..', rel), 'utf8');
const FALLBACK = 'Could not load. Please try again.';

// ---- 1. backendError -------------------------------------------------

test('backendError: ECONNABORTED timeout par fallback, kachcha message nahi', () => {
  const err = Object.assign(new Error('timeout of 15000ms exceeded'), { code: 'ECONNABORTED' });
  assert.equal(apiErrorMessage(err, FALLBACK), FALLBACK);
});

test('backendError: AbortError par fallback', () => {
  const err = new Error('The user aborted a request.');
  err.name = 'AbortError';
  assert.equal(apiErrorMessage(err, FALLBACK), FALLBACK);
});

test('backendError: timeout message wala local Error fallback par', () => {
  assert.equal(apiErrorMessage(new Error('Request timed out'), FALLBACK), FALLBACK);
  assert.equal(apiErrorMessage(new Error('socket timeout'), FALLBACK), FALLBACK);
});

test('backendError: Network Error par fallback', () => {
  const err = Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK', request: {} });
  assert.equal(apiErrorMessage(err, FALLBACK), FALLBACK);
});

test('backendError: bina-response axios error fallback par, message jo bhi ho', () => {
  const err = Object.assign(new Error('Something odd from the library'), {
    isAxiosError: true, request: {},
  });
  assert.equal(apiErrorMessage(err, FALLBACK), FALLBACK);
});

test('backendError: server response ka asal message barkarar', () => {
  const err = Object.assign(new Error('Request failed with status code 400'), {
    response: { status: 400, data: { detail: 'Not enough coins' } },
  });
  assert.equal(apiErrorMessage(err, FALLBACK), 'Not enough coins');
});

test('backendError: server detail mein timeout shabd ho toh bhi asal message', () => {
  const err = Object.assign(new Error('Request failed with status code 504'), {
    response: { status: 504, data: { detail: 'The scoring service timed out. Try again.' } },
  });
  assert.equal(
    apiErrorMessage(err, FALLBACK),
    'The scoring service timed out. Try again.'
  );
});

test('backendError: AUTH_REQUIRED barkarar', () => {
  const err = Object.assign(new Error('Please sign in again.'), { code: 'AUTH_REQUIRED' });
  assert.equal(apiErrorMessage(err, FALLBACK), 'Please sign in again.');
});

test('backendError: bina-response local Error ka saaf message barkarar', () => {
  assert.equal(
    apiErrorMessage(new Error('Choose a photo first.'), FALLBACK),
    'Choose a photo first.'
  );
});

test('backendError: technical pattern wala local message fallback par', () => {
  assert.equal(apiErrorMessage(new Error('Fetch aborted by browser'), FALLBACK), FALLBACK);
  assert.equal(apiErrorMessage(new Error('network unreachable'), FALLBACK), FALLBACK);
});

test('backendError: generic status message aur khaali error fallback par', () => {
  assert.equal(
    apiErrorMessage(new Error('Request failed with status code 500'), FALLBACK),
    FALLBACK
  );
  assert.equal(apiErrorMessage(null, FALLBACK), FALLBACK);
  assert.equal(apiErrorMessage(new Error(''), FALLBACK), FALLBACK);
});

test('isUncertainError: bina server response = uncertain, response = certain', () => {
  assert.equal(isUncertainError(new Error('Network Error')), true);
  assert.equal(isUncertainError(Object.assign(new Error('x'), { request: {} })), true);
  assert.equal(isUncertainError(null), true);
  assert.equal(
    isUncertainError(Object.assign(new Error('x'), { response: { status: 500, data: {} } })),
    false
  );
});

// ---- 2. PhotoUploadSolver ---------------------------------------------

test('photo: authFetch ko timeoutMs 60000, timeout message cancel se alag', () => {
  const s = src('components/PhotoUploadSolver.js');
  assert.match(s, /timeoutMs: 60000/);
  assert.match(s, /Photo solving took too long\./);
  assert.match(s, /controller\.signal\.aborted/);
  assert.match(s, /Cancelled\. Your photo is still here/);
  // Kachcha err.message seedha fail mein nahi jaata.
  assert.doesNotMatch(s, /err\.message \|\| 'An unexpected error occurred/);
  assert.match(s, /apiErrorMessage\(/);
});

// ---- 3. Dashboard ------------------------------------------------------

test('dashboard: 3s force-band gaya, 12s par error state + retry', () => {
  const s = src('pages/dashboard.js');
  assert.doesNotMatch(s, /Force loading to false after 3 seconds/);
  assert.doesNotMatch(s, /\}, 3000\);/);
  assert.match(s, /\}, 12000\);/);
  assert.match(s, /taking too long to load/);
  assert.match(s, /!hasLoadedData && error/);
  assert.match(s, /Dashboard could not load/);
});

test('dashboard: refresh par setLoading(true) nahi jab pehla load ho chuka', () => {
  const s = src('pages/dashboard.js');
  assert.match(s, /if \(!hasLoadedRef\.current\) setLoading\(true\)/);
});

test('dashboard: coins ?? 0 gaya, null layout tak jaata hai', () => {
  const s = src('pages/dashboard.js');
  assert.doesNotMatch(s, /resolveCoinBalance\(serverCoins, userData\) \?\? 0/);
  assert.match(s, /jeeCoins: resolveCoinBalance\(serverCoins, userData\)/);
  const layout = src('components/DashboardLayout.js');
  assert.match(layout, /value: stats\.jeeCoins \?\? null/);
  assert.match(layout, /value === null \|\| value === undefined\s*\n?\s*\? '—'/);
});

test('dashboard: streak fail note + onRetry streak aur fetch dono', () => {
  const s = src('pages/dashboard.js');
  assert.match(s, /streak and coins could not refresh/);
  assert.match(s, /error=\{error \|\| streakNote\}/);
  assert.match(s, /Promise\.allSettled\(\[\s*\n?\s*fetchUserData\(currentUser\),\s*\n?\s*updateStreak\(currentUser\)/);
  assert.match(s, /onRetry=\{handleRetryDashboard\}/);
});

test('dashboard: logout modal Escape + focus trap + focus wapas', () => {
  const s = src('pages/dashboard.js');
  assert.match(s, /event\.key === 'Escape'/);
  assert.match(s, /event\.key !== 'Tab'/);
  assert.match(s, /logoutModalRef/);
  assert.match(s, /logoutReturnFocusRef\.current = document\.activeElement/);
  assert.match(s, /target\.focus\(\)/);
});

// ---- 4. Battle ----------------------------------------------------------

test('battle: advance fail banner Try again, sync fail Reconnect', () => {
  const s = src('pages/battle.js');
  assert.match(s, /errorKind === 'advance'/);
  assert.match(s, /onClick=\{retryAdvance\}/);
  assert.match(s, /errorKind === 'sync'/);
  assert.match(s, /onClick=\{reconnectSync\}/);
  assert.match(s, /setSyncNonce/);
  assert.match(s, /syncNonce, setBattleError/);
});

test('battle: timer role=status gaya, aakhri 5s ek baar sr-only announce', () => {
  const s = src('pages/battle.js');
  assert.doesNotMatch(s, /<p role="status" style=\{\{ textAlign: 'center', fontWeight: 800/);
  assert.match(s, /timer <= 5 && timer > 0 && timerAnnouncedForRef\.current !== key/);
  assert.match(s, /left for this question\./);
  assert.match(s, /className="sr-only">\{timerAnnouncement\}/);
});

test('battle: score div par bina-role aria-label nahi', () => {
  const s = src('pages/battle.js');
  assert.doesNotMatch(s, /className="score p[12]" aria-label=/);
  assert.match(s, /className="sr-only">\{battleData\.player1\.name\} score/);
});

test('battle: radio arrow-key + roving tabindex, arrow se lock nahi', () => {
  const s = src('pages/battle.js');
  assert.match(s, /onKeyDown=\{onOptionsKeyDown\}/);
  assert.match(s, /ArrowDown.*ArrowRight/);
  assert.match(s, /ArrowUp.*ArrowLeft/);
  assert.match(s, /tabIndex=\{i === focusedOptionIndex \? 0 : -1\}/);
  assert.match(s, /optionButtonRefs\.current\[next\]\?\.focus\(\)/);
});

// ---- 5. Revision --------------------------------------------------------

test('revision: loadError par bookmarks/weak empty daava nahi, error state', () => {
  const s = src('pages/revision.js');
  assert.match(s, /loadError && bookmarkedQuestions\.length === 0/);
  assert.match(s, /does not mean you have no bookmarks/);
  assert.match(s, /loadError && weakSubjects\.length === 0/);
  assert.match(s, /cannot say whether you have any/);
});

// ---- 6. Leaderboard -----------------------------------------------------

test('leaderboard: focus refresh par purani list, skeleton sirf pehle load', () => {
  const s = src('pages/leaderboard.js');
  assert.match(s, /if \(!hasLoadedRef\.current\) setLoading\(true\)/);
  assert.match(s, /loading && leaderboard\.length === 0/);
  assert.match(s, /loadError && leaderboard\.length > 0/);
  assert.match(s, /Showing the last loaded list/);
});

// ---- 7. DashboardLayout -------------------------------------------------

test('layout: content main landmark, search empty par Clear search', () => {
  const s = src('components/DashboardLayout.js');
  assert.match(s, /<main className=\{styles\.container\}>/);
  assert.match(s, /<\/main>/);
  assert.match(s, /Clear search/);
  assert.match(s, /setQuery\(''\); searchRef\.current\?\.focus\(\)/);
});

// ---- 8. NotificationBell ------------------------------------------------

test('bell: empty par practice button, mark-read fail par note state', () => {
  const s = src('components/NotificationBell.js');
  assert.match(s, /Start practice/);
  assert.match(s, /router\.push\('\/practice'\)/);
  assert.match(s, /const \[markReadError, setMarkReadError\] = useState\(''\)/);
  assert.match(s, /could not be marked as read/);
  assert.match(s, /pendingMarkRef/);
});
